import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from sqlalchemy import text
from sqlalchemy.exc import OperationalError

from app.api.v1 import api_router
from app.api.v1.auth import limiter
from app.core.config import settings
from app.core.database import engine, wait_for_database
from app.core.exceptions import register_exception_handlers
from app.core.logging_config import configure_logging
from app.core.middleware import register_middleware

configure_logging()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Bounded, one-time diagnostic check — does not block the API from
    # starting. This lets /health (liveness) and /docs stay reachable even
    # if MySQL is down, while /health/ready correctly reports the outage.
    # The orchestration script (start-ebayad.ps1) is what actually waits
    # for MySQL *before* launching this process in the first place.
    wait_for_database()
    yield


app = FastAPI(title="E-Bayad API", version="0.1.0", lifespan=lifespan)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

register_middleware(app)
register_exception_handlers(app)

os.makedirs(os.path.join(settings.upload_dir, "rooms"), exist_ok=True)
os.makedirs(os.path.join(settings.upload_dir, "profiles"), exist_ok=True)
os.makedirs(os.path.join(settings.upload_dir, "reservations"), exist_ok=True)
os.makedirs(os.path.join(settings.upload_dir, "branding"), exist_ok=True)
# Rooms and profile pictures are meant to be publicly visible, so they stay
# on a plain static mount. Reservation payment-proof screenshots are NOT
# mounted here - they are only ever served through the authenticated
# GET /api/v1/reservations/{id}/proof-image endpoint (see app/api/v1/reservations.py),
# which checks that the requester is the owning visitor/client or an admin.
app.mount(
    "/uploads/rooms",
    StaticFiles(directory=os.path.join(settings.upload_dir, "rooms")),
    name="uploads-rooms",
)
app.mount(
    "/uploads/profiles",
    StaticFiles(directory=os.path.join(settings.upload_dir, "profiles")),
    name="uploads-profiles",
)
app.mount(
    "/uploads/branding",
    StaticFiles(directory=os.path.join(settings.upload_dir, "branding")),
    name="uploads-branding",
)

app.include_router(api_router)


@app.get("/health")
def health_check() -> dict[str, str]:
    """Liveness only: is the FastAPI process itself up? Deliberately does
    not touch the database, so it stays accurate even during a DB outage."""
    return {"status": "ok"}


@app.get("/health/ready", response_model=None)
def readiness_check() -> dict[str, str] | JSONResponse:
    """Readiness: is the API able to actually serve requests that need the
    database? Never leaks credentials or a stack trace — just ok/unavailable."""
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return {"api": "ok", "database": "ok"}
    except OperationalError:
        return JSONResponse(
            status_code=503, content={"api": "ok", "database": "unavailable"}
        )
