"""Admin-editable site settings: contact details, map location, payment
channels and messaging rules.

Nothing here hardcodes the boarding house's real details - every section
starts from neutral defaults and the Admin fills it in under Settings. Each
section is validated by its pydantic schema on the way in AND on the way
out, so a hand-edited or outdated row can never break the public site.
"""

from __future__ import annotations

import logging
import re
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, ValidationError, field_validator
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.site_setting import SiteSetting
from app.models.user import User

logger = logging.getLogger("ebayad")

Basemap = Literal["streets", "satellite", "hybrid", "terrain", "light", "dark"]

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_PHONE_RE = re.compile(r"^[0-9+()\-.\s]{0,40}$")


def _clean(value: str | None) -> str:
    return (value or "").strip()


def _validate_url(value: str) -> str:
    value = _clean(value)
    if value and not value.lower().startswith(("https://", "http://")):
        raise ValueError("Links must start with https://")
    return value


class ContactSettings(BaseModel):
    business_name: str = Field("", max_length=120)
    owner_name: str = Field("", max_length=120)
    email: str = Field("", max_length=255)
    phone: str = Field("", max_length=40)
    address: str = Field("", max_length=255)
    office_hours: str = Field("", max_length=120)
    facebook_label: str = Field("", max_length=120)
    facebook_url: str = Field("", max_length=512)
    # Optional external map link (e.g. a Google Maps share link).
    maps_url: str = Field("", max_length=512)

    @field_validator("business_name", "owner_name", "address", "office_hours", "facebook_label")
    @classmethod
    def _strip(cls, value: str) -> str:
        return _clean(value)

    @field_validator("email")
    @classmethod
    def _email(cls, value: str) -> str:
        value = _clean(value)
        if value and not _EMAIL_RE.match(value):
            raise ValueError("Enter a valid email address.")
        return value

    @field_validator("phone")
    @classmethod
    def _phone(cls, value: str) -> str:
        value = _clean(value)
        if not _PHONE_RE.match(value):
            raise ValueError("Phone numbers can only contain digits, spaces, +, -, ( and ).")
        return value

    @field_validator("facebook_url", "maps_url")
    @classmethod
    def _url(cls, value: str) -> str:
        return _validate_url(value)


class LocationSettings(BaseModel):
    # False until the Admin drops a pin - the public map then shows the
    # address only and no directions, instead of pointing people to a
    # placeholder spot.
    is_pinned: bool = False
    latitude: float = Field(12.8797, ge=-90, le=90)
    longitude: float = Field(121.7740, ge=-180, le=180)
    zoom: int = Field(17, ge=3, le=19)
    default_basemap: Basemap = "streets"
    # "How to find us" notes shown under the map (landmarks, gate color...).
    landmarks: str = Field("", max_length=1000)

    @field_validator("landmarks")
    @classmethod
    def _strip(cls, value: str) -> str:
        return _clean(value)


class PaymentSettings(BaseModel):
    reservation_fee: Decimal = Field(
        default_factory=lambda: Decimal(str(settings.reservation_down_payment_amount)),
        ge=0,
        le=100000,
        decimal_places=2,
    )
    gcash_name: str = Field("", max_length=120)
    gcash_number: str = Field("", max_length=40)
    maya_name: str = Field("", max_length=120)
    maya_number: str = Field("", max_length=40)
    bank_name: str = Field("", max_length=120)
    bank_account_name: str = Field("", max_length=120)
    bank_account_number: str = Field("", max_length=60)
    accept_cash: bool = True
    instructions: str = Field("", max_length=1000)
    # Set only through the QR upload endpoint, never through the form save.
    gcash_qr_url: str | None = None

    @field_validator(
        "gcash_name",
        "maya_name",
        "bank_name",
        "bank_account_name",
        "bank_account_number",
        "instructions",
    )
    @classmethod
    def _strip(cls, value: str) -> str:
        return _clean(value)

    @field_validator("gcash_number", "maya_number")
    @classmethod
    def _phone(cls, value: str) -> str:
        value = _clean(value)
        if not _PHONE_RE.match(value):
            raise ValueError("Account numbers can only contain digits, spaces, +, - and ( ).")
        return value


class MessagingSettings(BaseModel):
    community_group_name: str = Field("Boarding House Community", min_length=1, max_length=120)
    # When False, Clients can message Admins directly and talk to each other
    # only inside groups the Admin manages.
    client_direct_messages: bool = False
    allow_video_uploads: bool = True
    allow_calls: bool = True

    @field_validator("community_group_name")
    @classmethod
    def _strip(cls, value: str) -> str:
        value = _clean(value)
        if not value:
            raise ValueError("Give the community group a name.")
        return value


SECTIONS: dict[str, type[BaseModel]] = {
    "contact": ContactSettings,
    "location": LocationSettings,
    "payment": PaymentSettings,
    "messaging": MessagingSettings,
}


def _schema_for(key: str) -> type[BaseModel]:
    schema = SECTIONS.get(key)
    if schema is None:
        raise KeyError(key)
    return schema


def get_section(db: Session, key: str) -> BaseModel:
    schema = _schema_for(key)
    row = db.get(SiteSetting, key)
    if row is None or not isinstance(row.value, dict):
        return schema()
    try:
        return schema.model_validate(row.value)
    except ValidationError:
        # Never let one bad stored value take the public site down - fall
        # back to defaults and leave a trace for whoever maintains it.
        logger.warning("Stored site setting %r is invalid; using defaults.", key)
        return schema()


def save_section(db: Session, key: str, data: BaseModel, user: User | None) -> BaseModel:
    schema = _schema_for(key)
    validated = schema.model_validate(data.model_dump())
    if isinstance(validated, PaymentSettings):
        # The QR image is managed by its own upload/remove endpoints.
        current = get_section(db, "payment")
        assert isinstance(current, PaymentSettings)
        validated.gcash_qr_url = current.gcash_qr_url

    row = db.get(SiteSetting, key)
    payload = validated.model_dump(mode="json")
    if row is None:
        row = SiteSetting(key=key, value=payload)
        db.add(row)
    else:
        row.value = payload
    row.updated_by_user_id = user.id if user else None
    db.flush()
    return validated


def set_payment_qr(db: Session, qr_url: str | None, user: User) -> PaymentSettings:
    current = get_section(db, "payment")
    assert isinstance(current, PaymentSettings)
    current.gcash_qr_url = qr_url
    row = db.get(SiteSetting, "payment")
    payload = current.model_dump(mode="json")
    if row is None:
        db.add(SiteSetting(key="payment", value=payload, updated_by_user_id=user.id))
    else:
        row.value = payload
        row.updated_by_user_id = user.id
    db.flush()
    return current


def get_contact(db: Session) -> ContactSettings:
    section = get_section(db, "contact")
    assert isinstance(section, ContactSettings)
    return section


def get_location(db: Session) -> LocationSettings:
    section = get_section(db, "location")
    assert isinstance(section, LocationSettings)
    return section


def get_payment(db: Session) -> PaymentSettings:
    section = get_section(db, "payment")
    assert isinstance(section, PaymentSettings)
    return section


def get_messaging(db: Session) -> MessagingSettings:
    section = get_section(db, "messaging")
    assert isinstance(section, MessagingSettings)
    return section


def get_reservation_fee(db: Session) -> Decimal:
    return get_payment(db).reservation_fee


DEFAULT_ONLINE_METHODS = ["GCash", "Maya", "Bank transfer", "Other"]


def online_payment_methods(payment: PaymentSettings) -> list[str]:
    """The channels a Client can pick when reporting an online payment with
    a screenshot: the ones the Admin configured, or a sensible general list
    until any are configured (so the feature works out of the box)."""
    methods: list[str] = []
    if payment.gcash_number:
        methods.append("GCash")
    if payment.maya_number:
        methods.append("Maya")
    if payment.bank_account_number:
        methods.append("Bank transfer")
    return methods or list(DEFAULT_ONLINE_METHODS)
