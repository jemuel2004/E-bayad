from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, selectinload

from app.core.database import get_db
from app.models.room import Room, RoomStatus
from app.schemas.occupancy import RoomWithOccupancy
from app.schemas.room import RoomPublic
from app.services import occupancy_service

router = APIRouter(prefix="/rooms", tags=["rooms"])


def _to_public_with_occupancy(db: Session, room: Room) -> RoomWithOccupancy:
    # Occupant counts only - never names or any other Client detail. Only
    # the Admin (via /admin/rooms/{id}/occupants) can see who is inside.
    occupancy = occupancy_service.get_room_occupancy(db, room)
    return RoomWithOccupancy(**RoomPublic.model_validate(room).model_dump(), occupancy=occupancy)


@router.get("", response_model=list[RoomWithOccupancy])
def list_rooms(db: Session = Depends(get_db)) -> list[RoomWithOccupancy]:
    rooms = (
        db.query(Room)
        .options(selectinload(Room.images))
        .filter(Room.status != RoomStatus.archived)
        .order_by(Room.room_number)
        .all()
    )
    return [_to_public_with_occupancy(db, room) for room in rooms]


@router.get("/{room_id}", response_model=RoomWithOccupancy)
def get_room(room_id: int, db: Session = Depends(get_db)) -> RoomWithOccupancy:
    room = db.get(Room, room_id, options=[selectinload(Room.images)])
    if room is None or room.status == RoomStatus.archived:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Room not found.")
    return _to_public_with_occupancy(db, room)
