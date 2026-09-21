import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DBAPIError
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("ebayad")

DATABASE_UNAVAILABLE_MESSAGE = (
    "The database service is currently unavailable. Please start MySQL and try again."
)


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(request: Request, exc: StarletteHTTPException):
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError):
        return JSONResponse(status_code=422, content={"detail": "Invalid request data."})

    # Any failure to reach/query MySQL (connection refused, lost connection,
    # timeout, etc.) surfaces from SQLAlchemy as a DBAPIError. Caught here
    # specifically so it becomes a clear 503 instead of an opaque 500 that
    # the frontend would otherwise show as "invalid credentials" or a
    # generic server error — neither of which is what actually happened.
    @app.exception_handler(DBAPIError)
    async def database_unavailable_handler(request: Request, exc: DBAPIError):
        logger.error(
            "Database error on %s %s: %s", request.method, request.url.path, exc.__cause__
        )
        return JSONResponse(status_code=503, content={"detail": DATABASE_UNAVAILABLE_MESSAGE})

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception):
        logger.exception("Unhandled exception on %s %s", request.method, request.url.path)
        return JSONResponse(status_code=500, content={"detail": "Internal server error."})
