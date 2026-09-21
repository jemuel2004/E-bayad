from pydantic import BaseModel

from app.schemas.user import UserPublic


class AdminProfile(UserPublic):
    username: str


class LinkGoogleRequest(BaseModel):
    id_token: str
    current_password: str


class UnlinkGoogleRequest(BaseModel):
    current_password: str
