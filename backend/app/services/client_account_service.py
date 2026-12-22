import re
import unicodedata
from dataclasses import dataclass

from fastapi import HTTPException, Request, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import generate_temp_password, hash_password, validate_password_strength
from app.models.billing import BillingRecord
from app.models.client_profile import ClientProfile
from app.models.credential import UserCredential
from app.models.reservation import Reservation
from app.models.room import Room, RoomStatus
from app.models.user import User, UserRole, UserStatus
from app.schemas.client import ClientUpdate
from app.services import email_service, occupancy_service, site_settings_service
from app.services.audit_service import log_action
from app.services.notification_service import create_notification


def get_client_or_404(db: Session, client_id: int) -> User:
    client = db.query(User).filter(User.id == client_id, User.role == UserRole.client).one_or_none()
    if client is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Client not found.")
    return client


def get_credential_or_404(db: Session, client: User) -> UserCredential:
    credential = db.query(UserCredential).filter(UserCredential.user_id == client.id).one_or_none()
    if credential is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This client has no login credential.")
    return credential


def has_related_records(db: Session, client: User) -> bool:
    """True if deleting this Client would touch payment/rental history that
    must never disappear - the sole authority for whether Delete Account is
    actually allowed, checked again server-side even if the frontend already
    disabled the button."""
    has_reservations = (
        db.query(Reservation.id).filter(Reservation.user_id == client.id).first() is not None
    )
    if has_reservations:
        return True

    profile = db.query(ClientProfile).filter(ClientProfile.user_id == client.id).one_or_none()
    if profile is not None:
        has_billing = (
            db.query(BillingRecord.id)
            .filter(BillingRecord.client_profile_id == profile.id)
            .first()
            is not None
        )
        if has_billing:
            return True

    return False


def update_client_profile(
    db: Session, admin: User, client: User, payload: ClientUpdate, request: Request
) -> ClientProfile:
    # exclude_unset (not "is not None") so a field the Admin explicitly left
    # out of the request is untouched, while a field explicitly sent as
    # null (e.g. clearing the room assignment) is honored.
    fields = payload.model_dump(exclude_unset=True)

    profile = db.query(ClientProfile).filter(ClientProfile.user_id == client.id).one_or_none()
    if profile is None:
        profile = ClientProfile(user_id=client.id, created_by_admin_id=admin.id)
        db.add(profile)
        db.flush()

    if "name" in fields and fields["name"] is not None:
        client.name = fields["name"]
    if "phone_number" in fields:
        profile.phone_number = fields["phone_number"]
    if "rental_start_date" in fields:
        profile.rental_start_date = fields["rental_start_date"]
    if "monthly_rent" in fields:
        profile.monthly_rent = fields["monthly_rent"]

    if "assigned_room_id" in fields:
        new_room_id = fields["assigned_room_id"]
        if new_room_id is None:
            if profile.assigned_room_id is not None:
                occupancy_service.checkout_client(
                    db,
                    admin,
                    profile,
                    profile.assigned_room_id,
                    "Other",
                    request,
                    notes="Room cleared from the client's details",
                )
        elif new_room_id != profile.assigned_room_id:
            if db.get(Room, new_room_id) is None:
                raise HTTPException(status.HTTP_404_NOT_FOUND, "Assigned room not found.")
            occupancy_service.assign_client_to_room(db, admin, profile, new_room_id, request)

    log_action(db, admin, "update_client", "user", client.id, request)
    return profile


def change_password(
    db: Session, admin: User, client: User, new_password: str, request: Request
) -> None:
    """Admin sets an exact password the Client can use immediately - unlike
    reset_password, this does not force a change on next login, since the
    Admin is presumed to be communicating this password directly."""
    credential = get_credential_or_404(db, client)

    strength_error = validate_password_strength(new_password)
    if strength_error is not None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, strength_error)

    credential.password_hash = hash_password(new_password)
    credential.must_change_password = False
    credential.failed_login_attempts = 0
    credential.locked_until = None

    log_action(db, admin, "admin_change_client_password", "user", client.id, request)


def reset_password(
    db: Session, admin: User, client: User, new_password: str | None, request: Request
) -> str:
    """Returns the plaintext password exactly once, for the caller to show
    the Admin - it is never stored or logged anywhere except as a hash."""
    credential = get_credential_or_404(db, client)

    password = new_password or generate_temp_password()
    strength_error = validate_password_strength(password)
    if strength_error is not None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, strength_error)

    credential.password_hash = hash_password(password)
    credential.must_change_password = True
    credential.failed_login_attempts = 0
    credential.locked_until = None

    log_action(db, admin, "reset_client_password", "user", client.id, request)
    return password


def deactivate_client(db: Session, admin: User, client: User, request: Request) -> None:
    if client.status == UserStatus.deactivated:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This client is already deactivated.")
    client.status = UserStatus.deactivated
    log_action(db, admin, "deactivate_client", "user", client.id, request)


def reactivate_client(db: Session, admin: User, client: User, request: Request) -> None:
    if client.status != UserStatus.deactivated:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This client is not deactivated.")
    client.status = UserStatus.approved
    log_action(db, admin, "reactivate_client", "user", client.id, request)
    create_notification(
        db,
        client.id,
        "Welcome back! Your account has been reactivated.",
        "account_reactivated",
        link="/client",
    )


def delete_client(db: Session, admin: User, client: User, request: Request) -> None:
    if has_related_records(db, client):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This client has payment or rental history and cannot be deleted. "
            "Deactivate the account instead to preserve their records.",
        )

    profile = db.query(ClientProfile).filter(ClientProfile.user_id == client.id).one_or_none()
    if profile is not None and profile.assigned_room_id is not None:
        room = db.get(Room, profile.assigned_room_id)
        if room is not None and room.status == RoomStatus.occupied:
            room.status = RoomStatus.available

    # Logged before the row is gone; entity_id is a loose reference (no FK),
    # so the audit trail survives the deletion intact.
    log_action(db, admin, "delete_client", "user", client.id, request)
    db.delete(client)


# ---------------------------------------------------------------------------
# Automatic accounts (created when a reservation payment is approved)
# ---------------------------------------------------------------------------

USERNAME_BASE_MAX = 20
MAX_USERNAME_ATTEMPTS = 25


@dataclass
class ProvisionedAccount:
    user_id: int
    username: str
    # False = the person already had login details; nothing new was made.
    created: bool
    # Plaintext temporary password, only right after creation. It is never
    # stored (only its bcrypt hash) and must not be logged.
    temporary_password: str | None


def _username_base(name: str | None, email: str | None) -> str:
    """Lowercase ASCII letters/digits from the first name ("María José" ->
    "maria"), falling back to the email's local part, then "client"."""
    parts = (name or "").strip().split()
    raw = parts[0] if parts else (email or "").split("@")[0]
    ascii_only = unicodedata.normalize("NFKD", raw).encode("ascii", "ignore").decode()
    base = re.sub(r"[^a-z0-9]", "", ascii_only.lower())[:USERNAME_BASE_MAX]
    return base or "client"


def generate_unique_username(db: Session, name: str | None, email: str | None) -> str:
    base = _username_base(name, email)
    taken = {
        username
        for (username,) in db.query(UserCredential.username)
        .filter(UserCredential.username.like(f"{base}%"))
        .all()
    }
    if base not in taken:
        return base
    number = 2
    while f"{base}{number}" in taken:
        number += 1
    return f"{base}{number}"


def provision_client_account(
    db: Session, admin: User, user: User, request: Request
) -> ProvisionedAccount:
    """Turns the person into an active Client with login details. Safe to
    call more than once: if they already have a credential, it is kept as
    is (no duplicate account, no surprise password change)."""
    user.role = UserRole.client
    user.status = UserStatus.approved

    existing = db.query(UserCredential).filter(UserCredential.user_id == user.id).one_or_none()
    if existing is not None:
        return ProvisionedAccount(user.id, existing.username, False, None)

    password = generate_temp_password()
    password_hash = hash_password(password)
    for _ in range(MAX_USERNAME_ATTEMPTS):
        username = generate_unique_username(db, user.name, user.email)
        savepoint = db.begin_nested()
        try:
            db.add(
                UserCredential(
                    user_id=user.id,
                    username=username,
                    password_hash=password_hash,
                    must_change_password=True,
                    failed_login_attempts=0,
                )
            )
            db.flush()
            savepoint.commit()
            break
        except IntegrityError:
            # Either another request took this username a moment ago (try
            # the next number) or this person was given an account by a
            # concurrent request (reuse it - never create a second one).
            savepoint.rollback()
            existing = (
                db.query(UserCredential).filter(UserCredential.user_id == user.id).one_or_none()
            )
            if existing is not None:
                return ProvisionedAccount(user.id, existing.username, False, None)
    else:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Couldn't create a unique username. Please try again."
        )

    log_action(
        db,
        admin,
        "create_client_account",
        "user",
        user.id,
        request,
        extra={"username": username, "via": "payment_approval"},
    )
    return ProvisionedAccount(user.id, username, True, password)


def send_login_details(
    db: Session, user: User, username: str, password: str, is_new: bool
) -> email_service.EmailResult:
    """Emails the login details. Call only after the account change is
    committed - a failed email never undoes or duplicates the account; the
    Admin can resend, which issues a fresh temporary password."""
    business = site_settings_service.get_contact(db).business_name or "E-Bayad"
    subject, text_body, html_body = email_service.login_details_email(
        business=business,
        name=user.name,
        username=username,
        password=password,
        login_url=settings.login_url,
        is_new=is_new,
    )
    return email_service.send_email(
        to_email=user.email,
        subject=subject,
        text_body=text_body,
        html_body=html_body,
        kind="login_details",
        user_id=user.id,
    )
