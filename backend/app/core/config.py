from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Placeholder values that must never be used as a real signing secret.
_PLACEHOLDER_SECRETS = {"change-me-generate-your-own-secret", "changeme", "secret", "change-me"}
_MIN_SECRET_LENGTH = 32


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    env: str = "development"

    database_url: str

    google_client_id: str

    jwt_secret_key: str
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 7

    @field_validator("jwt_secret_key")
    @classmethod
    def _reject_weak_secret(cls, value: str) -> str:
        """Anyone who knows the signing secret can mint a valid token for
        any account (including the Admin), so a placeholder or short secret
        is refused outright instead of silently starting an insecure API."""
        if value.strip() in _PLACEHOLDER_SECRETS or len(value.strip()) < _MIN_SECRET_LENGTH:
            raise ValueError(
                "JWT_SECRET_KEY in backend/.env is missing, a placeholder, or shorter than "
                f"{_MIN_SECRET_LENGTH} characters. Generate one with: "
                'python -c "import secrets; print(secrets.token_urlsafe(64))"'
            )
        return value

    frontend_url: str = "http://localhost:5173"
    # Comma-separated list of origins allowed to call the API. Vite auto-
    # increments its port (5173 -> 5174 -> ...) whenever the previous one is
    # still occupied by another dev-server instance, so the default covers
    # both the primary port and its first fallback on both common loopback
    # hostnames — a single hardcoded origin makes CORS brittle to this.
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:5174,http://127.0.0.1:5174"
    )

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    upload_dir: str = "uploads"
    max_upload_size_mb: int = 5

    max_failed_login_attempts: int = 5
    lockout_duration_minutes: int = 15

    # Default reservation down payment amount. The Admin can override it in
    # Settings > Payment methods (stored in site_settings); this value is
    # only the fallback when no override has been saved yet.
    reservation_down_payment_amount: float = 400.00

    # Background billing jobs: create each month's bills on time, send
    # due-soon reminders and overdue notices. Idempotent, so running more
    # often than needed is harmless.
    billing_jobs_enabled: bool = True
    billing_job_interval_minutes: int = 60
    due_reminder_days: int = 3

    # Messaging upload limits (MB).
    chat_max_image_mb: int = 10
    chat_max_video_mb: int = 50
    chat_max_audio_mb: int = 10
    chat_max_file_mb: int = 20

    # Optional TURN relay for video calls between different networks. Public
    # STUN is always included; TURN is only needed when peers can't connect
    # directly (some mobile networks / strict routers).
    webrtc_turn_url: str | None = None
    webrtc_turn_username: str | None = None
    webrtc_turn_credential: str | None = None

    # Outgoing email (client login details). Optional: when not configured,
    # accounts are still created and the Admin is shown the login details
    # once to hand over in person. For Gmail use smtp.gmail.com, port 587,
    # starttls, and a Google "App password" (not the normal password).
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_from_email: str | None = None
    smtp_from_name: str = "E-Bayad"
    smtp_security: str = "starttls"  # starttls | ssl | none
    smtp_timeout_seconds: int = 15

    @property
    def email_configured(self) -> bool:
        return bool(self.smtp_host and (self.smtp_from_email or self.smtp_username))

    @property
    def login_url(self) -> str:
        return f"{self.frontend_url.rstrip('/')}/login"

    @property
    def is_production(self) -> bool:
        return self.env == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
