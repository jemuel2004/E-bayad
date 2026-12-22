"""Outgoing email over SMTP (Python standard library, no extra package).

Every attempt is recorded in email_logs (sent / failed / not_configured)
without the message body, since login emails carry a temporary password.
Sending never raises: callers get a result and decide what to show.
"""

from __future__ import annotations

import html
import logging
import smtplib
import ssl
from dataclasses import dataclass
from email.message import EmailMessage
from email.utils import formataddr

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.email_log import EmailLog

logger = logging.getLogger("ebayad")

BRAND = "#0F766E"


@dataclass
class EmailResult:
    status: str  # sent | failed | not_configured
    error: str | None = None

    @property
    def sent(self) -> bool:
        return self.status == "sent"


def is_configured() -> bool:
    return settings.email_configured


def _from_address() -> str:
    return settings.smtp_from_email or settings.smtp_username or ""


def _deliver(to_email: str, subject: str, text_body: str, html_body: str | None) -> None:
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = formataddr((settings.smtp_from_name, _from_address()))
    message["To"] = to_email
    message.set_content(text_body)
    if html_body:
        message.add_alternative(html_body, subtype="html")

    security = (settings.smtp_security or "starttls").lower()
    timeout = settings.smtp_timeout_seconds
    context = ssl.create_default_context()
    if security == "ssl":
        server: smtplib.SMTP = smtplib.SMTP_SSL(
            settings.smtp_host, settings.smtp_port, timeout=timeout, context=context
        )
    else:
        server = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=timeout)
    try:
        server.ehlo()
        if security == "starttls":
            server.starttls(context=context)
            server.ehlo()
        if settings.smtp_username:
            server.login(settings.smtp_username, settings.smtp_password or "")
        server.send_message(message)
    finally:
        try:
            server.quit()
        except (smtplib.SMTPException, OSError):
            pass


def _friendly_error(exc: Exception) -> str:
    if isinstance(exc, smtplib.SMTPAuthenticationError):
        return "The email server rejected the username or password (for Gmail, use an App password)."
    if isinstance(exc, smtplib.SMTPRecipientsRefused):
        return "The email address was refused by the mail server."
    if isinstance(exc, (TimeoutError, OSError)) and not isinstance(exc, smtplib.SMTPException):
        return "Couldn't reach the email server. Check the internet connection and SMTP settings."
    return f"The email server returned an error: {str(exc)[:200]}"


def send_email(
    *,
    to_email: str,
    subject: str,
    text_body: str,
    html_body: str | None,
    kind: str,
    user_id: int | None = None,
) -> EmailResult:
    """Sends one email and records the attempt in its own session, so the
    log row is saved no matter what the caller's transaction does (and the
    caller's pending changes are never committed by accident). Call it
    after committing your own work."""
    if not is_configured():
        result = EmailResult("not_configured", "Email sending isn't set up yet.")
    else:
        try:
            _deliver(to_email, subject, text_body, html_body)
            result = EmailResult("sent")
        except Exception as exc:  # noqa: BLE001 - any failure is reported, never raised
            logger.warning("Email to %s failed: %s", to_email, exc)
            result = EmailResult("failed", _friendly_error(exc))

    log_db = SessionLocal()
    try:
        log_db.add(
            EmailLog(
                user_id=user_id,
                to_email=to_email[:255],
                kind=kind,
                subject=subject[:255],
                status=result.status,
                error=result.error,
            )
        )
        log_db.commit()
    except Exception:  # noqa: BLE001 - a failed log must not hide the send result
        log_db.rollback()
        logger.exception("Could not record the email log entry.")
    finally:
        log_db.close()
    return result


# ---------------------------------------------------------------------------
# Templates
# ---------------------------------------------------------------------------


def _layout(business: str, heading: str, body_html: str) -> str:
    return f"""<!doctype html>
<html><body style="margin:0;background:#f7f6f3;font-family:'Segoe UI',Arial,sans-serif;color:#0c1a1a">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f6f3;padding:24px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #d5e6e2">
        <tr><td style="background:{BRAND};padding:22px 28px;color:#ffffff">
          <div style="font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#99f6e4">{html.escape(business)}</div>
          <div style="font-size:22px;font-weight:700;margin-top:4px">{html.escape(heading)}</div>
        </td></tr>
        <tr><td style="padding:26px 28px;font-size:15px;line-height:1.6">{body_html}</td></tr>
        <tr><td style="padding:14px 28px;background:#f0fdfa;font-size:12px;color:#4f6361">
          This is an automatic message from {html.escape(business)}. Please don't reply to this email.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>"""


def login_details_email(
    *, business: str, name: str, username: str, password: str, login_url: str, is_new: bool
) -> tuple[str, str, str]:
    """Subject, plain text and HTML for a client's login details."""
    first_name = (name or "").split(" ")[0] or "there"
    subject = (
        f"Your {business} account is ready" if is_new else f"Your new {business} login details"
    )
    intro = (
        "Your reservation payment has been approved and your tenant account is ready."
        if is_new
        else "The admin created new login details for your tenant account."
    )
    text_body = f"""Hi {first_name},

{intro}

Username: {username}
Temporary password: {password}
Sign in here: {login_url}

How to sign in:
1. Open the link above and choose "Admin / Client".
2. Enter your username and the temporary password.
3. You'll be asked to create your own password right away.

Keep these details private. If you didn't expect this email, contact the boarding house.

{business}
"""
    rows = "".join(
        f'<tr><td style="padding:8px 12px;color:#4f6361;width:44%">{label}</td>'
        f'<td style="padding:8px 12px;font-weight:700;font-family:Consolas,monospace;font-size:16px">{html.escape(value)}</td></tr>'
        for label, value in (("Username", username), ("Temporary password", password))
    )
    body_html = f"""
<p style="margin:0 0 12px">Hi {html.escape(first_name)},</p>
<p style="margin:0 0 18px">{html.escape(intro)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f0fdfa;border:1px solid #99f6e4;border-radius:12px">{rows}</table>
<p style="margin:22px 0;text-align:center">
  <a href="{html.escape(login_url)}" style="display:inline-block;background:{BRAND};color:#ffffff;text-decoration:none;font-weight:700;padding:12px 26px;border-radius:10px">Sign in to your account</a>
</p>
<p style="margin:0 0 6px;font-weight:700">How to sign in</p>
<ol style="margin:0 0 16px;padding-left:20px">
  <li>Open the sign-in page and choose <b>Admin / Client</b>.</li>
  <li>Enter your username and the temporary password above.</li>
  <li>Create your own password when asked (required the first time).</li>
</ol>
<p style="margin:0;color:#4f6361;font-size:13px">Keep these details private. If you didn't expect this email, contact the boarding house.</p>
"""
    return subject, text_body, _layout(business, "Welcome! Your account is ready" if is_new else "Your login details", body_html)


def test_email(*, business: str, admin_name: str) -> tuple[str, str, str]:
    subject = f"{business}: test email"
    text_body = (
        f"Hi {admin_name},\n\nThis is a test from {business}. Email sending works, so new "
        "tenants will receive their login details automatically.\n"
    )
    body_html = (
        f"<p style='margin:0 0 12px'>Hi {html.escape(admin_name)},</p>"
        "<p style='margin:0'>This is a test message. Email sending works, so new tenants will "
        "receive their login details automatically when you approve their payment.</p>"
    )
    return subject, text_body, _layout(business, "Email is working", body_html)
