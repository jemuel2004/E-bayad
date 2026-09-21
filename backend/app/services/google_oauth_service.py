from dataclasses import dataclass

from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

from app.core.config import settings


@dataclass
class GoogleProfile:
    google_id: str
    email: str
    name: str
    avatar_url: str | None


class InvalidGoogleTokenError(Exception):
    pass


_request = google_requests.Request()


def verify_google_id_token(token: str) -> GoogleProfile:
    try:
        claims = google_id_token.verify_oauth2_token(
            token, _request, settings.google_client_id
        )
    except ValueError as exc:
        raise InvalidGoogleTokenError(str(exc)) from exc

    if claims.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
        raise InvalidGoogleTokenError("Invalid token issuer.")

    if not claims.get("email_verified", False):
        raise InvalidGoogleTokenError("Google email is not verified.")

    return GoogleProfile(
        google_id=claims["sub"],
        email=claims["email"],
        name=claims.get("name", claims["email"]),
        avatar_url=claims.get("picture"),
    )
