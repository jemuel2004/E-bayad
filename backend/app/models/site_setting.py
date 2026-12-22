from sqlalchemy import JSON, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.mixins import TimestampMixin


class SiteSetting(Base, TimestampMixin):
    """One row per settings section (contact, location, payment, messaging).

    Values are always validated by the pydantic schemas in
    app/services/site_settings_service.py before being stored, so the JSON
    column never holds an arbitrary shape - and a section that was never
    saved simply falls back to its schema defaults.
    """

    __tablename__ = "site_settings"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[dict] = mapped_column(JSON)
    updated_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
