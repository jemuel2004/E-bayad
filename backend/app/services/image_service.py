import os
import uuid
from io import BytesIO

from fastapi import HTTPException, status
from PIL import Image, UnidentifiedImageError

from app.core.config import settings

ALLOWED_IMAGE_FORMATS = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}
ALLOWED_CONTENT_TYPES = ("image/jpeg", "image/png", "image/webp")
MIN_IMAGE_DIMENSION = 50
MAX_IMAGE_DIMENSION = 8000


def validate_content_type(content_type: str | None) -> None:
    """Fast, cheap first check on the client-declared MIME type. Never
    trusted alone — validate_and_persist_image() re-verifies the actual
    file bytes below, since a Content-Type header can be spoofed."""
    if content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "Only JPEG, PNG, and WEBP images are allowed."
        )


def validate_and_persist_image(file_bytes: bytes, subfolder: str) -> str:
    """Validates image bytes (size, real content via Pillow — not just the
    claimed extension/MIME type) and saves under a server-generated UUID
    filename, never the client-supplied one. Shared by room images and
    admin profile pictures so this logic exists in exactly one place."""
    if len(file_bytes) > settings.max_upload_size_mb * 1024 * 1024:
        raise HTTPException(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            f"Image exceeds the {settings.max_upload_size_mb}MB limit.",
        )

    try:
        with Image.open(BytesIO(file_bytes)) as img:
            img.verify()
            image_format = img.format
        # verify() finalizes the file object, so dimensions must be read
        # from a fresh open() - this also re-confirms the file decodes
        # cleanly as a real image, not just a valid-looking header.
        with Image.open(BytesIO(file_bytes)) as img:
            width, height = img.size
    except (UnidentifiedImageError, OSError):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "File is not a valid image.")

    ext = ALLOWED_IMAGE_FORMATS.get(image_format or "")
    if ext is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "Only JPEG, PNG, and WEBP images are allowed."
        )
    if width < MIN_IMAGE_DIMENSION or height < MIN_IMAGE_DIMENSION:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Image is too small to be readable.")
    if width > MAX_IMAGE_DIMENSION or height > MAX_IMAGE_DIMENSION:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Image dimensions are too large.")

    filename = f"{uuid.uuid4().hex}.{ext}"
    dest_path = os.path.join(settings.upload_dir, subfolder, filename)
    with open(dest_path, "wb") as f:
        f.write(file_bytes)

    return f"/uploads/{subfolder}/{filename}"


def delete_uploaded_file(relative_url: str, subfolder: str) -> None:
    """Best-effort disk cleanup. Filename is derived with os.path.basename
    so a malicious stored value (which shouldn't occur, since we only ever
    write UUID names ourselves) can't traverse outside the upload dir."""
    disk_path = os.path.join(settings.upload_dir, subfolder, os.path.basename(relative_url))
    try:
        os.remove(disk_path)
    except OSError:
        pass
