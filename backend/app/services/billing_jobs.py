"""Background billing maintenance, run at startup and then on an interval
(see app.main). Every step is idempotent, so running it often - or from
more than one process - never double-bills or double-notifies:

1. Make sure every active Client has this month's bill (the same
   idempotent helper the pages already use).
2. Persist each open bill's derived status (so "overdue" is stored, not
   only computed when someone happens to open a page).
3. Send a one-time "due soon" reminder N days before the due date.
4. Send a one-time "now overdue" notice once the due date has passed with
   a balance left, plus one summary notification for the Admins.

Past months are deliberately NOT back-filled automatically: without a
per-stay history the app cannot know whether a Client was actually living
there in a month nobody billed. The Admin can still generate a past month
explicitly from Payment Management.
"""

from __future__ import annotations

import logging
from datetime import date, datetime, timedelta, timezone

from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.billing import BillingRecord, BillingStatus
from app.services import billing_service
from app.services.notification_service import create_notification, notify_admins

logger = logging.getLogger("ebayad")


def _open_records(db: Session) -> list[BillingRecord]:
    return (
        db.query(BillingRecord)
        .options(
            selectinload(BillingRecord.transactions),
            selectinload(BillingRecord.client_profile),
        )
        .filter(BillingRecord.status != BillingStatus.paid)
        .all()
    )


def run_billing_maintenance(db: Session, today: date | None = None) -> dict[str, int]:
    today = today or date.today()
    now = datetime.now(timezone.utc)
    reminder_window = timedelta(days=max(settings.due_reminder_days, 0))

    created = billing_service.generate_current_month_billing(db, today.month, today.year)
    db.flush()

    reminders = 0
    newly_overdue = 0
    for record in _open_records(db):
        billing_service.recompute_status(record, today)
        remaining = billing_service.remaining_balance(record)
        user_id = record.client_profile.user_id if record.client_profile else None
        if remaining <= 0 or user_id is None:
            continue

        label = billing_service.period_label(record)
        if record.due_date < today:
            if record.overdue_notice_sent_at is None:
                create_notification(
                    db,
                    user_id,
                    f"Your {label} rent is overdue - {billing_service.peso(remaining)} is still "
                    f"unpaid (due {record.due_date:%B %d}). Please settle it as soon as you can.",
                    "bill_overdue",
                    link="/client/payments",
                )
                record.overdue_notice_sent_at = now
                # A bill that went straight to overdue doesn't need the
                # "due soon" reminder afterwards.
                record.due_reminder_sent_at = record.due_reminder_sent_at or now
                newly_overdue += 1
        elif record.due_date - today <= reminder_window and record.due_reminder_sent_at is None:
            days_left = (record.due_date - today).days
            when = "today" if days_left == 0 else (
                "tomorrow" if days_left == 1 else f"in {days_left} days"
            )
            create_notification(
                db,
                user_id,
                f"Reminder: your {label} rent of {billing_service.peso(remaining)} is due {when} "
                f"({record.due_date:%B %d}). You can pay online from My Payments.",
                "bill_due_soon",
                link="/client/payments",
            )
            record.due_reminder_sent_at = now
            reminders += 1

    if newly_overdue:
        notify_admins(
            db,
            f"{newly_overdue} rent bill{'s' if newly_overdue != 1 else ''} became overdue. "
            "Open Payment Management to follow up.",
            "bill_overdue_summary",
            link="/admin/payments",
        )

    db.commit()
    return {"created": created, "reminders": reminders, "overdue": newly_overdue}


def run_billing_job_once() -> dict[str, int] | None:
    """Own session, own error handling - a failure (e.g. MySQL is down) is
    logged and retried on the next interval instead of crashing the API."""
    db = SessionLocal()
    try:
        result = run_billing_maintenance(db)
        if any(result.values()):
            logger.info(
                "Billing job: %(created)d bill(s) created, %(reminders)d reminder(s), "
                "%(overdue)d overdue notice(s).",
                result,
            )
        return result
    except Exception:
        db.rollback()
        logger.exception("Billing job failed; it will retry on the next run.")
        return None
    finally:
        db.close()
