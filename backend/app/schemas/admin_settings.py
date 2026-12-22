from pydantic import BaseModel, Field

from app.schemas.user import UserPublic


class AdminProfile(UserPublic):
    username: str


class LinkGoogleRequest(BaseModel):
    id_token: str
    current_password: str


class UnlinkGoogleRequest(BaseModel):
    current_password: str


class AdminProfileUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
