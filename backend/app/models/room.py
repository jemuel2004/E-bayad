import enum

from sqlalchemy import JSON, ForeignKey, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import TimestampMixin


class RoomStatus(str, enum.Enum):
    available = "available"
    occupied = "occupied"
    maintenance = "maintenance"
    archived = "archived"


class Room(Base, TimestampMixin):
    __tablename__ = "rooms"

    id: Mapped[int] = mapped_column(primary_key=True)
    room_number: Mapped[str] = mapped_column(String(20), unique=True, index=True)
    type: Mapped[str] = mapped_column(String(100))
    price: Mapped[float] = mapped_column(Numeric(10, 2))
    capacity: Mapped[int] = mapped_column(default=1)
    status: Mapped[RoomStatus] = mapped_column(default=RoomStatus.available)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    amenities: Mapped[list | None] = mapped_column(JSON, nullable=True)

    images: Mapped[list["RoomImage"]] = relationship(
        back_populates="room", cascade="all, delete-orphan"
    )
    reservations: Mapped[list["Reservation"]] = relationship(back_populates="room")


class RoomImage(Base, TimestampMixin):
    __tablename__ = "room_images"

    id: Mapped[int] = mapped_column(primary_key=True)
    room_id: Mapped[int] = mapped_column(ForeignKey("rooms.id", ondelete="CASCADE"), index=True)
    file_path: Mapped[str] = mapped_column(String(512))
    is_primary: Mapped[bool] = mapped_column(default=False)

    room: Mapped["Room"] = relationship(back_populates="images")
