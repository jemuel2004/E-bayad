from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    env: str = "development"

    database_url: str

    google_client_id: str

    jwt_secret_key: str
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 7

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

    # Single source of truth for the reservation down payment amount - never
    # hardcode this value anywhere else. Stored as Numeric(10,2) in the
    # database; this is just the configured default.
    reservation_down_payment_amount: float = 400.00

    @property
    def is_production(self) -> bool:
        return self.env == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
