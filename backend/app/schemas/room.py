from pydantic import BaseModel, ConfigDict, Field

from app.models.room import RoomStatus


class RoomImagePublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    file_path: str
    is_primary: bool


class RoomPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    room_number: str
    type: str
    price: float
    capacity: int
    status: RoomStatus
    description: str | None
    amenities: list | None
    images: list[RoomImagePublic] = []


class RoomCreate(BaseModel):
    room_number: str = Field(min_length=1, max_length=20)
    type: str = Field(min_length=1, max_length=100)
    price: float = Field(gt=0)
    capacity: int = Field(ge=1, le=4)
    status: RoomStatus = RoomStatus.available
    description: str | None = None
    amenities: list[str] | None = None


class RoomUpdate(BaseModel):
    room_number: str | None = Field(default=None, min_length=1, max_length=20)
    type: str | None = Field(default=None, min_length=1, max_length=100)
    price: float | None = Field(default=None, gt=0)
    capacity: int | None = Field(default=None, ge=1, le=4)
    status: RoomStatus | None = None
    description: str | None = None
    amenities: list[str] | None = None


class PaginatedRooms(BaseModel):
    items: list[RoomPublic]
    total: int
    page: int
    page_size: int
    total_pages: int


class RoomDeletionCheck(BaseModel):
    """Single source of truth for whether a room can be safely deleted -
    returned both from the standalone check endpoint (so the frontend can
    disable the Delete button proactively) and embedded in the 409 response
    if Delete is attempted anyway."""

    can_delete: bool
    reason: str | None = None
    pending_reservations: int = 0
    approved_reservations: int = 0
    inactive_reservations: int = 0
    has_assigned_client: bool = False
    has_billing_history: bool = False
