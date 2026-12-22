"""Real-time "something changed" signals, driven by the database itself.

SQLAlchemy session events watch every flush; once (and only once) the
transaction COMMITS, open browsers are told what changed:

* {"type": "data.changed", "topics": [...]} goes to every connected Admin
  and to the client(s) the change belongs to - e.g. an approved payment,
  an edited down payment, a new bill, a changed next payment date. Pages
  then re-fetch from the API, so the backend stays the source of truth and
  nothing unsaved or invalid is ever shown.
* {"type": "notification.new", "notification": {...}} goes to the person a
  new notification is for (the bell updates and a toast appears).
* {"type": "notifications.changed"} tells a user's other tabs that their
  notifications were read/removed.

Because it hangs off the session, every code path is covered (endpoints,
background jobs) without each one having to remember to publish. A rolled
back transaction publishes nothing.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import event, inspect, text
from sqlalchemy.orm import Session

from app.core.database import engine
from app.models.billing import BillingRecord, PaymentTransaction, PaymentTransactionEdit
from app.models.client_profile import ClientProfile
from app.models.credential import UserCredential
from app.models.notification import Notification
from app.models.rent_payment import RentPaymentSubmission
from app.models.reservation import Reservation, ReservationPayment
from app.models.room import Room, RoomImage
from app.models.user import User
from app.services.chat_realtime import hub

logger = logging.getLogger("ebayad")

_KEY = "ebayad_live_pending"


@dataclass
class _Pending:
    topics: set[str] = field(default_factory=set)
    user_ids: set[int] = field(default_factory=set)
    profile_ids: set[int] = field(default_factory=set)
    bill_ids: set[int] = field(default_factory=set)
    reservation_ids: set[int] = field(default_factory=set)
    new_notifications: list[dict[str, Any]] = field(default_factory=list)
    notification_users: set[int] = field(default_factory=set)


def _pending(session: Session) -> _Pending:
    pending = session.info.get(_KEY)
    if pending is None:
        pending = _Pending()
        session.info[_KEY] = pending
    return pending


def _credential_changed(obj: UserCredential) -> bool:
    # Logins touch failed_login_attempts/locked_until constantly; only a
    # change people can see on screen is worth a refresh.
    state = inspect(obj)
    return any(
        state.attrs[name].history.has_changes()
        for name in ("username", "must_change_password", "password_hash")
    )


def _track(p: _Pending, obj: Any, is_new: bool, session: Session) -> None:
    if isinstance(obj, Notification):
        if is_new:
            p.new_notifications.append(
                {
                    "id": obj.id,
                    "user_id": obj.user_id,
                    "message": obj.message,
                    "type": obj.type,
                    "link": obj.link,
                    "actor_id": obj.actor_user_id,
                }
            )
        else:
            p.notification_users.add(obj.user_id)
    elif isinstance(obj, BillingRecord):
        p.topics.add("payments")
        p.profile_ids.add(obj.client_profile_id)
    elif isinstance(obj, PaymentTransaction):
        p.topics.add("payments")
        p.bill_ids.add(obj.billing_record_id)
    elif isinstance(obj, PaymentTransactionEdit):
        p.topics.add("payments")
    elif isinstance(obj, RentPaymentSubmission):
        p.topics.add("payments")
        p.user_ids.add(obj.user_id)
    elif isinstance(obj, Reservation):
        p.topics.add("reservations")
        p.user_ids.add(obj.user_id)
    elif isinstance(obj, ReservationPayment):
        p.topics.add("reservations")
        p.reservation_ids.add(obj.reservation_id)
    elif isinstance(obj, ClientProfile):
        p.topics.update({"clients", "payments"})
        p.user_ids.add(obj.user_id)
    elif isinstance(obj, User):
        p.topics.add("clients")
        p.user_ids.add(obj.id)
    elif isinstance(obj, UserCredential):
        if is_new or obj in session.deleted or _credential_changed(obj):
            p.topics.add("clients")
            p.user_ids.add(obj.user_id)
    elif isinstance(obj, (Room, RoomImage)):
        p.topics.add("rooms")


@event.listens_for(Session, "after_flush")
def _collect(session: Session, _flush_context: Any) -> None:
    try:
        for obj in session.new:
            _track(_pending(session), obj, True, session)
        for obj in session.dirty:
            if session.is_modified(obj, include_collections=False):
                _track(_pending(session), obj, False, session)
        for obj in session.deleted:
            _track(_pending(session), obj, False, session)
    except Exception:  # noqa: BLE001 - live updates must never break a write
        logger.exception("Couldn't record a change for live updates.")


@event.listens_for(Session, "after_rollback")
def _discard(session: Session) -> None:
    session.info.pop(_KEY, None)


@event.listens_for(Session, "after_commit")
def _publish(session: Session) -> None:
    pending: _Pending | None = session.info.pop(_KEY, None)
    if pending is None or hub.loop is None:
        return
    try:
        _send(pending)
    except Exception:  # noqa: BLE001
        logger.exception("Couldn't send live updates.")


def _ids(values: set[int]) -> str:
    # Integers only (cast), so the IN list is safe to inline.
    return ",".join(str(int(v)) for v in values if v is not None)


def _select(conn: Any, sql: str, values: set[int]) -> list[Any]:
    ids = _ids(values)
    if not ids:
        return []
    return list(conn.execute(text(sql.format(ids=ids))))


def _send(p: _Pending) -> None:
    user_ids = set(p.user_ids)
    actors: dict[int, dict[str, Any]] = {}
    actor_ids = {n["actor_id"] for n in p.new_notifications if n["actor_id"]}

    if p.bill_ids or p.profile_ids or p.reservation_ids or actor_ids:
        with engine.connect() as conn:
            profile_ids = set(p.profile_ids)
            profile_ids.update(
                row[0]
                for row in _select(
                    conn, "SELECT client_profile_id FROM billing_records WHERE id IN ({ids})", p.bill_ids
                )
            )
            user_ids.update(
                row[0]
                for row in _select(
                    conn, "SELECT user_id FROM client_profiles WHERE id IN ({ids})", profile_ids
                )
            )
            user_ids.update(
                row[0]
                for row in _select(
                    conn, "SELECT user_id FROM reservations WHERE id IN ({ids})", p.reservation_ids
                )
            )
            for row in _select(
                conn, "SELECT id, name, avatar_url FROM users WHERE id IN ({ids})", actor_ids
            ):
                actors[row[0]] = {"id": row[0], "name": row[1], "avatar_url": row[2]}

    if p.topics:
        payload = {"type": "data.changed", "topics": sorted(p.topics)}
        hub.publish_to_role("admin", payload)
        if user_ids:
            hub.publish(user_ids, payload)

    now = datetime.now(timezone.utc).isoformat()
    for n in p.new_notifications:
        hub.publish(
            [n["user_id"]],
            {
                "type": "notification.new",
                "notification": {
                    "id": n["id"],
                    "message": n["message"],
                    "type": n["type"],
                    "is_read": False,
                    "created_at": now,
                    "link": n["link"],
                    "actor": actors.get(n["actor_id"]) if n["actor_id"] else None,
                },
            },
        )
    if p.notification_users:
        hub.publish(p.notification_users, {"type": "notifications.changed"})


def notify_notifications_changed(user_id: int) -> None:
    """For bulk updates the session can't see (e.g. mark all as read)."""
    hub.publish([user_id], {"type": "notifications.changed"})
