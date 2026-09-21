import math
import os

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import require_role
from app.core.config import settings
from app.core.database import get_db
from app.models.room import Room, RoomImage, RoomStatus
from app.models.user import User
from app.schemas.occupancy import (
    OccupancySummaryCards,
    PaginatedRoomsWithOccupancy,
    RoomOccupantsResponse,
    RoomWithOccupancy,
)
from app.schemas.room import (
    RoomCreate,
    RoomDeletionCheck,
    RoomImagePublic,
    RoomPublic,
    RoomUpdate,
)
from app.services import occupancy_service, room_service
from app.services.audit_service import log_action
from app.services.image_service import validate_and_persist_image, validate_content_type

router = APIRouter(prefix="/admin/rooms", tags=["admin-rooms"])

# The Room Monitoring display statuses - computed, not stored - vs. the raw
# RoomStatus DB values an Admin can still set directly (available is the
# default; maintenance/archived are Admin-controlled operational states).
_DISPLAY_STATUSES = {"available", "partially_occupied", "full", "reserved", "inactive", "archived"}


def _get_room_or_404(db: Session, room_id: int) -> Room:
    room = db.get(Room, room_id, options=[selectinload(Room.images)])
    if room is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Room not found.")
    return room


@router.get("", response_model=PaginatedRoomsWithOccupancy)
def list_rooms(
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=50),
    display_status: str | None = Query(None, alias="status"),
    search: str | None = Query(None, max_length=100),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_role("admin")),
) -> PaginatedRoomsWithOccupancy:
    if display_status is not None and display_status not in _DISPLAY_STATUSES:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid status filter.")

    rooms = db.query(Room).options(selectinload(Room.images)).order_by(Room.room_number).all()

    needle = search.strip().lower() if search else None
    results: list[RoomWithOccupancy] = []
    for room in rooms:
        occupancy = occupancy_service.get_room_occupancy(db, room)

        if display_status is not None and occupancy.display_status != display_status:
            continue

        if needle:
            matches = needle in room.room_number.lower() or needle in room.type.lower()
            if not matches:
                occupant_names = [
                    o.name.lower() for o in occupancy_service.get_room_occupants(db, room.id)
                ]
                matches = any(needle in name for name in occupant_names)
            if not matches:
                continue

        results.append(
            RoomWithOccupancy(**RoomPublic.model_validate(room).model_dump(), occupancy=occupancy)
        )

    total = len(results)
    start = (page - 1) * page_size
    page_items = results[start : start + page_size]

    return PaginatedRoomsWithOccupancy(
        items=page_items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=math.ceil(total / page_size) if total else 0,
    )


@router.get("/occupancy-summary", response_model=OccupancySummaryCards)
def get_occupancy_summary(
    db: Session = Depends(get_db),
    _admin: User = Depends(require_role("admin")),
) -> OccupancySummaryCards:
    return occupancy_service.get_occupancy_summary_cards(db)


@router.get("/{room_id}/occupants", response_model=RoomOccupantsResponse)
def get_room_occupants(
    room_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_role("admin")),
) -> RoomOccupantsResponse:
    room = _get_room_or_404(db, room_id)
    occupancy = occupancy_service.get_room_occupancy(db, room)
    occupants = occupancy_service.get_room_occupants(db, room_id)
    return RoomOccupantsResponse(
        room=RoomPublic.model_validate(room), occupancy=occupancy, occupants=occupants
    )


@router.post("", response_model=RoomPublic, status_code=status.HTTP_201_CREATED)
def create_room(
    payload: RoomCreate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> Room:
    room = Room(**payload.model_dump())
    db.add(room)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Room number already exists.")

    log_action(db, admin, "create", "room", room.id, request)
    db.commit()
    db.refresh(room)
    return room


@router.put("/{room_id}", response_model=RoomPublic)
def update_room(
    room_id: int,
    payload: RoomUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> Room:
    room = _get_room_or_404(db, room_id)

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(room, field, value)

    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Room number already exists.")

    log_action(db, admin, "update", "room", room.id, request)
    db.commit()
    db.refresh(room)
    return room


@router.get("/{room_id}/deletion-check", response_model=RoomDeletionCheck)
def check_room_deletion(
    room_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_role("admin")),
) -> RoomDeletionCheck:
    _get_room_or_404(db, room_id)
    return room_service.can_delete_room(db, room_id)


@router.delete("/{room_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_room(
    room_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> None:
    room = _get_room_or_404(db, room_id)
    room_service.delete_room(db, admin, room, request)
    db.commit()


@router.post("/{room_id}/archive", response_model=RoomPublic)
def archive_room(
    room_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> Room:
    room = _get_room_or_404(db, room_id)
    room_service.archive_room(db, admin, room, request)
    db.commit()
    db.refresh(room)
    return room


@router.post("/{room_id}/reactivate", response_model=RoomPublic)
def reactivate_room(
    room_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> Room:
    room = _get_room_or_404(db, room_id)
    room_service.reactivate_room(db, admin, room, request)
    db.commit()
    db.refresh(room)
    return room


@router.post(
    "/{room_id}/images", response_model=RoomImagePublic, status_code=status.HTTP_201_CREATED
)
async def upload_room_image(
    room_id: int,
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> RoomImage:
    room = _get_room_or_404(db, room_id)

    validate_content_type(file.content_type)

    file_bytes = await file.read()
    file_path = validate_and_persist_image(file_bytes, "rooms")

    is_first_image = len(room.images) == 0
    image = RoomImage(room_id=room.id, file_path=file_path, is_primary=is_first_image)
    db.add(image)
    log_action(db, admin, "upload_image", "room", room.id, request)
    db.commit()
    db.refresh(image)
    return image


@router.delete("/{room_id}/images/{image_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_room_image(
    room_id: int,
    image_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> None:
    image = db.get(RoomImage, image_id)
    if image is None or image.room_id != room_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Image not found.")

    disk_path = os.path.join(settings.upload_dir, "rooms", os.path.basename(image.file_path))
    db.delete(image)
    log_action(db, admin, "delete_image", "room", room_id, request)
    db.commit()

    try:
        os.remove(disk_path)
    except OSError:
        pass


@router.patch("/{room_id}/images/{image_id}/primary", response_model=RoomImagePublic)
def set_primary_image(
    room_id: int,
    image_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> RoomImage:
    room = _get_room_or_404(db, room_id)
    target = next((img for img in room.images if img.id == image_id), None)
    if target is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Image not found.")

    for img in room.images:
        img.is_primary = img.id == image_id

    log_action(db, admin, "set_primary_image", "room", room.id, request)
    db.commit()
    db.refresh(target)
    return target
