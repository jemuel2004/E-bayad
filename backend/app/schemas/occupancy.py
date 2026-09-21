from datetime import date

from pydantic import BaseModel, ConfigDict

from app.schemas.room import RoomPublic


class RoomOccupancySummary(BaseModel):
    capacity: int
    occupant_count: int
    reserved_count: int
    remaining_slots: int
    # available | partially_occupied | full | reserved | inactive | archived
    display_status: str


class RoomWithOccupancy(RoomPublic):
    """RoomPublic + a safe occupancy summary (counts only, never occupant
    names) - used for both the public Available Rooms page and the Admin
    Room Management table, so occupancy is computed in exactly one place."""

    occupancy: RoomOccupancySummary


class RoomOccupant(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    client_id: int
    name: str
    username: str | None
    email: str
    move_in_date: date | None
    rental_status: str
    payment_status: str | None
    # Current month's unpaid balance, if any - shown as a non-blocking
    # warning to the Admin before removal. Never erased by checkout; the
    # underlying billing/payment records are untouched.
    outstanding_balance: float | None = None
    # True when another occupant in this same room shares the same name -
    # surfaced so the Admin can investigate a likely duplicate Client
    # account rather than the list silently hiding it.
    possible_duplicate: bool = False


class RoomOccupantsResponse(BaseModel):
    room: RoomPublic
    occupancy: RoomOccupancySummary
    occupants: list[RoomOccupant]


class PaginatedRoomsWithOccupancy(BaseModel):
    items: list[RoomWithOccupancy]
    total: int
    page: int
    page_size: int
    total_pages: int


class OccupancySummaryCards(BaseModel):
    total_rooms: int
    available_rooms: int
    partially_occupied_rooms: int
    full_rooms: int
    reserved_rooms: int
    inactive_rooms: int
    archived_rooms: int
    total_capacity: int
    current_occupants: int
    remaining_slots: int
