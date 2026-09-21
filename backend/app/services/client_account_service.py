from fastapi import HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.security import generate_temp_password, hash_password, validate_password_strength
from app.models.billing import BillingRecord
from app.models.client_profile import ClientProfile
from app.models.credential import UserCredential
from app.models.reservation import Reservation
from app.models.room import Room, RoomStatus
from app.models.user import User, UserRole, UserStatus
from app.schemas.client import ClientUpdate
from app.services import occupancy_service
from app.services.audit_service import log_action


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
                occupancy_service.checkout_client(db, admin, profile, request)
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
