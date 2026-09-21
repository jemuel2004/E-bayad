from pydantic import BaseModel, ConfigDict

from app.models.user import UserRole, UserStatus


class UserPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    name: str
    avatar_url: str | None
    role: UserRole
    status: UserStatus
    google_id: str | None
