import re
import secrets
import string
from datetime import datetime, timedelta, timezone
from typing import Any, Literal

import bcrypt
from jose import JWTError, jwt

from app.core.config import settings

TokenType = Literal["access", "refresh"]

COMMON_WEAK_PASSWORDS = {
    "password", "password1", "password123", "12345678", "123456789",
    "qwerty123", "admin1234", "admin123", "letmein1", "welcome123",
    "changeme", "changeme123", "iloveyou1", "monkey123", "football1",
}


def _create_token(subject: str, role: str, token_type: TokenType, expires_delta: timedelta) -> str:
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": subject,
        "role": role,
        "type": token_type,
        "iat": now,
        "exp": now + expires_delta,
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def create_access_token(subject: str, role: str) -> str:
    return _create_token(
        subject, role, "access", timedelta(minutes=settings.access_token_expire_minutes)
    )


def create_refresh_token(subject: str, role: str) -> str:
    return _create_token(
        subject, role, "refresh", timedelta(days=settings.refresh_token_expire_days)
    )


def decode_token(token: str) -> dict[str, Any] | None:
    try:
        return jwt.decode(token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
    except JWTError:
        return None


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


def validate_password_strength(password: str, current_hash: str | None = None) -> str | None:
    """Returns a user-facing error message if the password is unacceptable,
    or None if it passes. Kept as one shared rule set so every password-setting
    path (change-password, future admin-created accounts) stays consistent."""
    if len(password) < 8 or len(password) > 128:
        return "Password must be between 8 and 128 characters."

    categories = sum(
        bool(re.search(pattern, password))
        for pattern in (r"[a-z]", r"[A-Z]", r"\d", r"[^\w\s]")
    )
    if categories < 3:
        return (
            "Password must include at least 3 of the following: lowercase letters, "
            "uppercase letters, numbers, and special characters."
        )

    if password.lower() in COMMON_WEAK_PASSWORDS:
        return "This password is too common. Please choose a stronger password."

    if current_hash and verify_password(password, current_hash):
        return "New password must be different from your current password."

    return None


def generate_temp_password(length: int = 12) -> str:
    """Cryptographically random temporary password that always satisfies
    validate_password_strength (one of each character category, built in
    rather than hoped for). Used for Admin-triggered password resets - never
    persisted anywhere except as a bcrypt hash."""
    categories = [
        string.ascii_lowercase,
        string.ascii_uppercase,
        string.digits,
        "!@#$%^&*-_=+",
    ]
    required = [secrets.choice(pool) for pool in categories]
    pool_all = "".join(categories)
    remaining = [secrets.choice(pool_all) for _ in range(length - len(required))]
    chars = required + remaining
    secrets.SystemRandom().shuffle(chars)
    return "".join(chars)
