from datetime import date

from fastapi import HTTPException, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session, selectinload

from app.models.billing import BillingRecord, BillingStatus
from app.models.client_profile import ClientProfile
from app.models.reservation import Reservation, ReservationStatus
from app.models.room import Room, RoomStatus
from app.models.user import User, UserStatus
from app.schemas.occupancy import OccupancySummaryCards, RoomOccupancySummary, RoomOccupant
from app.services import billing_service
from app.services.audit_service import log_action
from app.services.notification_service import create_notification

# Central source of truth for "how many people actually occupy a room right
# now": an active (non-deactivated) User whose ClientProfile is assigned to
# it. No separate occupied_count column exists anywhere - this is always
# computed live from the relationship, so it can never drift out of sync.


def get_occupant_count(db: Session, room_id: int) -> int:
    return (
        db.query(func.count(ClientProfile.id))
        .join(User, User.id == ClientProfile.user_id)
        .filter(ClientProfile.assigned_room_id == room_id, User.status == UserStatus.approved)
        .scalar()
        or 0
    )


def get_reserved_count(db: Session, room_id: int) -> int:
    """Approved reservations not yet converted into an occupant assignment
    still claim a slot - otherwise a second reservation could be approved
    into a room that is already effectively spoken for."""
    return (
        db.query(func.count(Reservation.id))
        .outerjoin(ClientProfile, ClientProfile.approved_reservation_id == Reservation.id)
        .filter(
            Reservation.room_id == room_id,
            Reservation.status == ReservationStatus.approved,
            ClientProfile.id.is_(None),
        )
        .scalar()
        or 0
    )


def get_display_status(room: Room, occupant_count: int, reserved_count: int) -> str:
    if room.status == RoomStatus.archived:
        return "archived"
    if room.status == RoomStatus.maintenance:
        return "inactive"
    if occupant_count + reserved_count >= room.capacity:
        return "full"
    if occupant_count > 0:
        return "partially_occupied"
    if reserved_count > 0:
        return "reserved"
    return "available"


def get_room_occupancy(db: Session, room: Room) -> RoomOccupancySummary:
    occupant_count = get_occupant_count(db, room.id)
    reserved_count = get_reserved_count(db, room.id)
    remaining = max(room.capacity - occupant_count - reserved_count, 0)
    return RoomOccupancySummary(
        capacity=room.capacity,
        occupant_count=occupant_count,
        reserved_count=reserved_count,
        remaining_slots=remaining,
        display_status=get_display_status(room, occupant_count, reserved_count),
    )


def get_room_occupants(db: Session, room_id: int) -> list[RoomOccupant]:
    today = date.today()
    profiles = (
        db.query(ClientProfile)
        .join(User, User.id == ClientProfile.user_id)
        .options(selectinload(ClientProfile.user).selectinload(User.credential))
        .filter(ClientProfile.assigned_room_id == room_id, User.status == UserStatus.approved)
        .order_by(User.name)
        .all()
    )

    occupants: list[RoomOccupant] = []
    name_counts: dict[str, int] = {}
    for profile in profiles:
        billing_record = (
            db.query(BillingRecord)
            .filter(
                BillingRecord.client_profile_id == profile.id,
                BillingRecord.billing_month == today.month,
                BillingRecord.billing_year == today.year,
            )
            .one_or_none()
        )
        payment_status = None
        outstanding_balance = None
        if billing_record is not None:
            billing_service.recompute_status(billing_record)
            payment_status = billing_record.status.value
            if billing_record.status != BillingStatus.paid:
                outstanding_balance = float(billing_service.remaining_balance(billing_record))

        name_key = profile.user.name.strip().lower()
        name_counts[name_key] = name_counts.get(name_key, 0) + 1

        occupants.append(
            RoomOccupant(
                client_id=profile.user.id,
                name=profile.user.name,
                username=profile.user.credential.username if profile.user.credential else None,
                email=profile.user.email,
                move_in_date=profile.rental_start_date,
                rental_status=profile.user.status.value,
                payment_status=payment_status,
                outstanding_balance=outstanding_balance,
            )
        )

    # Two DIFFERENT Client accounts sharing the same name in the same room
    # is a likely duplicate-account data issue (a single account can never
    # produce this - ClientProfile.user_id is unique and assigned_room_id
    # is a single column, so one Client can only ever occupy one room at a
    # time). Flagged for Admin review, never auto-merged or hidden.
    for occupant in occupants:
        if name_counts.get(occupant.name.strip().lower(), 0) > 1:
            occupant.possible_duplicate = True

    return occupants


def get_occupancy_summary_cards(db: Session) -> OccupancySummaryCards:
    rooms = db.query(Room).all()
    total_capacity = 0
    current_occupants = 0
    counts = {"available": 0, "partially_occupied": 0, "full": 0, "reserved": 0, "inactive": 0, "archived": 0}

    for room in rooms:
        summary = get_room_occupancy(db, room)
        total_capacity += room.capacity
        current_occupants += summary.occupant_count
        counts[summary.display_status] = counts.get(summary.display_status, 0) + 1

    return OccupancySummaryCards(
        total_rooms=len(rooms),
        available_rooms=counts["available"],
        partially_occupied_rooms=counts["partially_occupied"],
        full_rooms=counts["full"],
        reserved_rooms=counts["reserved"],
        inactive_rooms=counts["inactive"],
        archived_rooms=counts["archived"],
        total_capacity=total_capacity,
        current_occupants=current_occupants,
        remaining_slots=max(total_capacity - current_occupants, 0),
    )


def _lock_room_with_capacity_check(
    db: Session, room_id: int, client_profile: ClientProfile
) -> Room:
    """Row-locks the room and verifies a slot is actually free before the
    caller assigns/transfers a Client into it - prevents two concurrent
    requests from both taking the last slot."""
    room = db.query(Room).filter(Room.id == room_id).with_for_update().one_or_none()
    if room is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Room not found.")
    if room.status in (RoomStatus.maintenance, RoomStatus.archived):
        raise HTTPException(
            status.HTTP_409_CONFLICT, "This room is not available for client assignment."
        )

    already_in_this_room = client_profile.assigned_room_id == room_id
    if not already_in_this_room:
        occupant_count = get_occupant_count(db, room_id)
        reserved_count = get_reserved_count(db, room_id)
        if occupant_count + reserved_count >= room.capacity:
            raise HTTPException(status.HTTP_409_CONFLICT, "This room is already full.")

    return room


def assign_client_to_room(
    db: Session, admin: User, client_profile: ClientProfile, room_id: int, request: Request
) -> None:
    _lock_room_with_capacity_check(db, room_id, client_profile)
    client_profile.assigned_room_id = room_id
    # Being assigned means they're active again - any record of a past
    # checkout no longer describes their current state.
    client_profile.move_out_date = None
    client_profile.removal_reason = None
    log_action(
        db, admin, "assign_room", "user", client_profile.user_id, request, extra={"room_id": room_id}
    )


def transfer_client(
    db: Session, admin: User, client_profile: ClientProfile, new_room_id: int, request: Request
) -> None:
    """One transaction: validates the destination (exists, active, has a
    free slot - via the same row-locked capacity check used everywhere
    else), then moves the client in a single update. The caller commits
    once; if anything above raises, nothing here has been flushed, so the
    client is never left without a valid assignment."""
    old_room_id = client_profile.assigned_room_id
    if old_room_id == new_room_id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This client is already in that room.")
    _lock_room_with_capacity_check(db, new_room_id, client_profile)
    client_profile.assigned_room_id = new_room_id
    client_profile.move_out_date = None
    client_profile.removal_reason = None
    log_action(
        db,
        admin,
        "transfer_client",
        "user",
        client_profile.user_id,
        request,
        extra={"from_room_id": old_room_id, "to_room_id": new_room_id},
    )
    new_room = db.get(Room, new_room_id)
    if new_room is not None:
        create_notification(
            db,
            client_profile.user_id,
            f"You have been moved to Room {new_room.room_number}. "
            "Open My Room to see the details.",
            "room_transfer",
            link="/client/room",
        )


def checkout_client(
    db: Session,
    admin: User,
    client_profile: ClientProfile,
    room_id: int,
    reason: str,
    request: Request,
    notes: str | None = None,
    move_out_date: date | None = None,
) -> None:
    """Ends the active room assignment without touching the Client account,
    payment history, reservation history, or billing records - only
    ClientProfile.assigned_room_id (plus the move-out record) changes.
    Occupancy is always computed live from this column, so the room's
    count updates the instant this commits, with no separate counter to
    keep in sync."""
    if client_profile.assigned_room_id is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This client is not assigned to a room.")
    if client_profile.assigned_room_id != room_id:
        # The assignment the Admin saw has already changed (checked out or
        # transferred by someone else, or this is a repeated/duplicate
        # click after the first request already succeeded) - refuse rather
        # than silently act on a different room than the Admin confirmed.
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This client's room assignment has already changed. Refresh and try again.",
        )

    client_profile.assigned_room_id = None
    client_profile.move_out_date = move_out_date or date.today()
    client_profile.removal_reason = f"{reason}: {notes.strip()}" if reason == "Other" and notes else reason

    log_action(
        db,
        admin,
        "checkout_client",
        "user",
        client_profile.user_id,
        request,
        extra={
            "room_id": room_id,
            "reason": reason,
            "move_out_date": str(client_profile.move_out_date),
        },
    )
    create_notification(
        db,
        client_profile.user_id,
        f"Your checkout was recorded (move-out date: {client_profile.move_out_date:%B %d, %Y}). "
        "Your payment history stays available in your account.",
        "checkout",
        link="/client/payments?tab=history",
    )
