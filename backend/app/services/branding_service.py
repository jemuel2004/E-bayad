"""Site branding helpers — logo path stored as a small JSON pointer so the
public site can resolve the current logo without a DB migration."""

from __future__ import annotations

import json
import os
from typing import Any

from app.core.config import settings
from app.services.image_service import delete_uploaded_file, validate_and_persist_image

BRANDING_SUBFOLDER = "branding"
POINTER_FILENAME = "current.json"
DEFAULT_LOGO_PATH = "/ebayad-logo.svg"


def _branding_dir() -> str:
    path = os.path.join(settings.upload_dir, BRANDING_SUBFOLDER)
    os.makedirs(path, exist_ok=True)
    return path


def _pointer_path() -> str:
    return os.path.join(_branding_dir(), POINTER_FILENAME)


def _read_pointer() -> dict[str, Any]:
    try:
        with open(_pointer_path(), encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def _write_pointer(logo_url: str | None) -> None:
    with open(_pointer_path(), "w", encoding="utf-8") as f:
        json.dump({"logo_url": logo_url}, f)


def get_logo_url() -> str | None:
    """Custom uploaded logo path, or None to use the built-in default."""
    logo_url = _read_pointer().get("logo_url")
    if not logo_url or not isinstance(logo_url, str):
        return None
    if not logo_url.startswith(f"/uploads/{BRANDING_SUBFOLDER}/"):
        return None
    disk = os.path.join(settings.upload_dir, BRANDING_SUBFOLDER, os.path.basename(logo_url))
    if not os.path.isfile(disk):
        return None
    return logo_url


def save_logo(file_bytes: bytes) -> str:
    previous = get_logo_url()
    new_url = validate_and_persist_image(file_bytes, BRANDING_SUBFOLDER)
    _write_pointer(new_url)
    if previous and previous != new_url:
        delete_uploaded_file(previous, BRANDING_SUBFOLDER)
    return new_url


def reset_logo() -> None:
    previous = get_logo_url()
    _write_pointer(None)
    if previous:
        delete_uploaded_file(previous, BRANDING_SUBFOLDER)
