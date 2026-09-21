import logging
import time
from collections.abc import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import settings

logger = logging.getLogger("ebayad")

# The one and only SQLAlchemy engine + session factory for the whole app.
# pool_pre_ping: checks a pooled connection is still alive before handing it
# out, so a stale connection (e.g. MySQL restarted, wait_timeout expired)
# raises a clean retry inside SQLAlchemy instead of surfacing mid-request.
# pool_recycle: proactively recycles connections before MySQL's own
# wait_timeout can drop them from under us.
# connect_timeout: fail fast (in seconds) if MySQL isn't reachable at all,
# rather than hanging the request while the OS retries the TCP handshake.
engine = create_engine(
    settings.database_url,
    pool_pre_ping=True,
    pool_recycle=280,
    pool_size=5,
    max_overflow=10,
    pool_timeout=10,
    connect_args={"connect_timeout": 5},
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db() -> Generator:
    db = SessionLocal()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def wait_for_database(attempts: int = 5, delay_seconds: float = 2.0) -> bool:
    """Bounded startup check only — logs a clear diagnostic if MySQL isn't
    reachable yet. Deliberately not used on the request path: a per-request
    retry loop is what the task explicitly warns against (it can hang or
    overload the app under an outage). Per-request DB unavailability is
    instead handled by the OperationalError -> 503 exception handler.
    """
    for attempt in range(1, attempts + 1):
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            return True
        except OperationalError as exc:
            logger.warning(
                "Database not reachable yet (attempt %d/%d): %s", attempt, attempts, exc.__cause__
            )
            if attempt < attempts:
                time.sleep(delay_seconds)
    logger.error(
        "Database is still unreachable after %d attempts. The API will start, but every "
        "endpoint that touches the database will return 503 until MySQL is available.",
        attempts,
    )
    return False
