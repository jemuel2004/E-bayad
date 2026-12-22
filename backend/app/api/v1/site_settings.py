import re
from datetime import datetime

from fastapi import APIRouter, Depends, File, Request, UploadFile
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app.api.deps import require_role
from app.core.config import settings
from app.core.database import get_db
from app.models.email_log import EmailLog
from app.models.user import User
from app.services import chat_service, email_service
from app.services import site_settings_service as svc
from app.services.audit_service import log_action
from app.services.image_service import (
    delete_uploaded_file,
    validate_and_persist_image,
    validate_content_type,
)

public_router = APIRouter(prefix="/site-settings", tags=["site-settings"])
admin_router = APIRouter(prefix="/admin/site-settings", tags=["admin-site-settings"])

QR_SUBFOLDER = "branding"  # already a public static mount; a pay-to QR is public info


class PublicPaymentInfo(BaseModel):
    reservation_fee: str
    gcash_name: str
    gcash_number: str
    gcash_qr_url: str | None
    maya_name: str
    maya_number: str
    bank_name: str
    bank_account_name: str
    bank_account_number: str
    accept_cash: bool
    instructions: str
    online_methods: list[str]


class PublicSiteSettings(BaseModel):
    contact: svc.ContactSettings
    location: svc.LocationSettings
    payment: PublicPaymentInfo


class AdminSiteSettings(BaseModel):
    contact: svc.ContactSettings
    location: svc.LocationSettings
    payment: svc.PaymentSettings
    messaging: svc.MessagingSettings


def _public_payment(payment: svc.PaymentSettings) -> PublicPaymentInfo:
    return PublicPaymentInfo(
        reservation_fee=f"{payment.reservation_fee:.2f}",
        gcash_name=payment.gcash_name,
        gcash_number=payment.gcash_number,
        gcash_qr_url=payment.gcash_qr_url,
        maya_name=payment.maya_name,
        maya_number=payment.maya_number,
        bank_name=payment.bank_name,
        bank_account_name=payment.bank_account_name,
        bank_account_number=payment.bank_account_number,
        accept_cash=payment.accept_cash,
        instructions=payment.instructions,
        online_methods=svc.online_payment_methods(payment),
    )


@public_router.get("", response_model=PublicSiteSettings)
def get_public_site_settings(db: Session = Depends(get_db)) -> PublicSiteSettings:
    """Everything the public site needs to render contact details, the map
    and the pay-to details - one request, no login."""
    return PublicSiteSettings(
        contact=svc.get_contact(db),
        location=svc.get_location(db),
        payment=_public_payment(svc.get_payment(db)),
    )


@admin_router.get("", response_model=AdminSiteSettings)
def get_admin_site_settings(
    db: Session = Depends(get_db), _admin: User = Depends(require_role("admin"))
) -> AdminSiteSettings:
    return AdminSiteSettings(
        contact=svc.get_contact(db),
        location=svc.get_location(db),
        payment=svc.get_payment(db),
        messaging=svc.get_messaging(db),
    )


def _save(db: Session, key: str, body: BaseModel, admin: User, request: Request) -> BaseModel:
    saved = svc.save_section(db, key, body, admin)
    log_action(db, admin, f"update_{key}_settings", "site_settings", None, request)
    db.commit()
    return saved


@admin_router.put("/contact", response_model=svc.ContactSettings)
def update_contact_settings(
    body: svc.ContactSettings,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> BaseModel:
    return _save(db, "contact", body, admin, request)


@admin_router.put("/location", response_model=svc.LocationSettings)
def update_location_settings(
    body: svc.LocationSettings,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> BaseModel:
    return _save(db, "location", body, admin, request)


@admin_router.put("/payment", response_model=svc.PaymentSettings)
def update_payment_settings(
    body: svc.PaymentSettings,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> BaseModel:
    return _save(db, "payment", body, admin, request)


@admin_router.put("/messaging", response_model=svc.MessagingSettings)
def update_messaging_settings(
    body: svc.MessagingSettings,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> BaseModel:
    saved = _save(db, "messaging", body, admin, request)
    assert isinstance(saved, svc.MessagingSettings)
    # Keep the community group's name in sync with the setting.
    chat_service.rename_default_group(db, saved.community_group_name)
    db.commit()
    return saved


@admin_router.post("/payment/qr", response_model=svc.PaymentSettings)
async def upload_payment_qr(
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> svc.PaymentSettings:
    validate_content_type(file.content_type)
    file_bytes = await file.read()
    new_url = validate_and_persist_image(file_bytes, QR_SUBFOLDER)
    previous = svc.get_payment(db).gcash_qr_url
    saved = svc.set_payment_qr(db, new_url, admin)
    log_action(db, admin, "upload_payment_qr", "site_settings", None, request)
    db.commit()
    if previous and previous != new_url:
        delete_uploaded_file(previous, QR_SUBFOLDER)
    return saved


@admin_router.delete("/payment/qr", response_model=svc.PaymentSettings)
def remove_payment_qr(
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> svc.PaymentSettings:
    previous = svc.get_payment(db).gcash_qr_url
    saved = svc.set_payment_qr(db, None, admin)
    log_action(db, admin, "remove_payment_qr", "site_settings", None, request)
    db.commit()
    if previous:
        delete_uploaded_file(previous, QR_SUBFOLDER)
    return saved



class EmailLogOut(BaseModel):
    to_email: str
    kind: str
    status: str
    error: str | None
    created_at: datetime


class EmailSettingsStatus(BaseModel):
    configured: bool
    host: str | None
    port: int
    security: str
    from_email: str | None
    from_name: str
    login_url: str
    recent: list[EmailLogOut]


_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class TestEmailRequest(BaseModel):
    to: str | None = Field(default=None, max_length=255)

    @field_validator("to")
    @classmethod
    def _valid_address(cls, value: str | None) -> str | None:
        # Empty means "send it to me". No whitespace/newlines, so nothing can
        # be smuggled into the mail headers.
        if value is None or not value.strip():
            return None
        value = value.strip()
        if not _EMAIL_RE.match(value):
            raise ValueError("Enter a valid email address.")
        return value


class TestEmailResult(BaseModel):
    to: str
    status: str
    error: str | None = None


@admin_router.get("/email", response_model=EmailSettingsStatus)
def email_status(
    db: Session = Depends(get_db), _admin: User = Depends(require_role("admin"))
) -> EmailSettingsStatus:
    """Read-only: SMTP is configured in backend/.env (it holds a password,
    so it is never stored in the database or shown here)."""
    recent = db.query(EmailLog).order_by(EmailLog.id.desc()).limit(10).all()
    return EmailSettingsStatus(
        configured=settings.email_configured,
        host=settings.smtp_host,
        port=settings.smtp_port,
        security=settings.smtp_security,
        from_email=settings.smtp_from_email or settings.smtp_username,
        from_name=settings.smtp_from_name,
        login_url=settings.login_url,
        recent=[
            EmailLogOut(
                to_email=r.to_email,
                kind=r.kind,
                status=r.status,
                error=r.error,
                created_at=r.created_at,
            )
            for r in recent
        ],
    )


@admin_router.post("/email/test", response_model=TestEmailResult)
def send_test_email(
    payload: TestEmailRequest,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> TestEmailResult:
    to = (payload.to or admin.email or "").strip()
    business = svc.get_contact(db).business_name or "E-Bayad"
    subject, text_body, html_body = email_service.test_email(business=business, admin_name=admin.name)
    result = email_service.send_email(
        to_email=to,
        subject=subject,
        text_body=text_body,
        html_body=html_body,
        kind="test",
        user_id=admin.id,
    )
    return TestEmailResult(to=to, status=result.status, error=result.error)
