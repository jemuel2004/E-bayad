"""Validation and storage for chat attachments (photos, videos, voice
messages and documents).

* The real file type is detected from the file's first bytes - never from
  the client-supplied name or Content-Type alone.
* Photos are re-encoded with Pillow: this applies the camera rotation,
  strips EXIF metadata (phones embed GPS coordinates in photos - those must
  not leak into a group chat) and scales very large photos down.
* Everything is saved under a server-generated name in uploads/chat/YYYY/MM,
  which is NOT a public static mount: files are only served through the
  signed /chat/files endpoint.
"""

from __future__ import annotations

import os
import shutil
import tempfile
import uuid
from dataclasses import dataclass
from datetime import date
from io import BytesIO
from typing import BinaryIO

from fastapi import HTTPException, status
from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.config import settings
from app.models.chat import MessageKind

CHAT_SUBFOLDER = "chat"
MAX_IMAGE_SIDE = 2560
_CHUNK = 1024 * 1024

_OFFICE_ZIP = {
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
}
_OFFICE_OLE = {
    "doc": "application/msword",
    "xls": "application/vnd.ms-excel",
    "ppt": "application/vnd.ms-powerpoint",
}


@dataclass
class DetectedType:
    kind: MessageKind
    mime: str
    ext: str


@dataclass
class StoredAttachment:
    relative_path: str
    original_name: str
    mime: str
    size: int
    kind: MessageKind
    meta: dict


def _mb(value: int) -> int:
    return value * 1024 * 1024


def limit_for(kind: MessageKind) -> int:
    return {
        MessageKind.image: _mb(settings.chat_max_image_mb),
        MessageKind.video: _mb(settings.chat_max_video_mb),
        MessageKind.audio: _mb(settings.chat_max_audio_mb),
    }.get(kind, _mb(settings.chat_max_file_mb))


def max_upload_bytes() -> int:
    return max(
        _mb(settings.chat_max_image_mb),
        _mb(settings.chat_max_video_mb),
        _mb(settings.chat_max_audio_mb),
        _mb(settings.chat_max_file_mb),
    )


def _extension(filename: str) -> str:
    return os.path.splitext(filename or "")[1].lower().lstrip(".")


def detect_type(head: bytes, filename: str, declared: str | None) -> DetectedType:
    declared = (declared or "").lower()
    ext = _extension(filename)
    is_audio_hint = declared.startswith("audio/") or ext in {"m4a", "weba", "oga", "opus"}

    if head.startswith(b"\xff\xd8\xff"):
        return DetectedType(MessageKind.image, "image/jpeg", "jpg")
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return DetectedType(MessageKind.image, "image/png", "png")
    if head.startswith((b"GIF87a", b"GIF89a")):
        return DetectedType(MessageKind.image, "image/gif", "gif")
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return DetectedType(MessageKind.image, "image/webp", "webp")

    if head[4:8] == b"ftyp":
        brand = head[8:12]
        if brand == b"M4A " or is_audio_hint:
            return DetectedType(MessageKind.audio, "audio/mp4", "m4a")
        if brand == b"qt  ":
            return DetectedType(MessageKind.video, "video/quicktime", "mov")
        return DetectedType(MessageKind.video, "video/mp4", "mp4")
    if head.startswith(b"\x1a\x45\xdf\xa3"):
        if is_audio_hint:
            return DetectedType(MessageKind.audio, "audio/webm", "webm")
        return DetectedType(MessageKind.video, "video/webm", "webm")
    if head.startswith(b"OggS"):
        return DetectedType(MessageKind.audio, "audio/ogg", "ogg")
    if head.startswith(b"ID3") or head[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"):
        return DetectedType(MessageKind.audio, "audio/mpeg", "mp3")
    if head[:4] == b"RIFF" and head[8:12] == b"WAVE":
        return DetectedType(MessageKind.audio, "audio/wav", "wav")

    if head.startswith(b"%PDF"):
        return DetectedType(MessageKind.file, "application/pdf", "pdf")
    if head.startswith(b"PK\x03\x04"):
        if ext in _OFFICE_ZIP:
            return DetectedType(MessageKind.file, _OFFICE_ZIP[ext], ext)
        if ext == "zip":
            return DetectedType(MessageKind.file, "application/zip", "zip")
    if head.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1") and ext in _OFFICE_OLE:
        return DetectedType(MessageKind.file, _OFFICE_OLE[ext], ext)
    if ext in {"txt", "csv"} and b"\x00" not in head:
        try:
            head.decode("utf-8")
            is_text = True
        except UnicodeDecodeError as exc:
            # Only a multi-byte character cut off at the end of the 64-byte
            # sample is acceptable; anything earlier means it isn't UTF-8 text.
            is_text = exc.start >= len(head) - 4
        if is_text:
            return DetectedType(
                MessageKind.file, "text/csv" if ext == "csv" else "text/plain", ext
            )

    raise HTTPException(
        status.HTTP_400_BAD_REQUEST,
        "This file type isn't supported. Send photos (JPG, PNG, GIF, WEBP), videos (MP4, MOV, "
        "WEBM), voice messages, or documents (PDF, Word, Excel, PowerPoint, TXT).",
    )


def _chat_dir() -> tuple[str, str]:
    today = date.today()
    relative_dir = os.path.join(CHAT_SUBFOLDER, f"{today:%Y}", f"{today:%m}")
    absolute_dir = os.path.join(settings.upload_dir, relative_dir)
    os.makedirs(absolute_dir, exist_ok=True)
    return relative_dir, absolute_dir


def _store_image(data: bytes, detected: DetectedType) -> tuple[bytes, str, str, dict]:
    try:
        with Image.open(BytesIO(data)) as probe:
            probe.verify()
        with Image.open(BytesIO(data)) as img:
            width, height = img.size
            if detected.mime == "image/gif":
                # Keep animations intact; GIFs carry no camera metadata.
                return data, detected.mime, detected.ext, {"width": width, "height": height}
            img = ImageOps.exif_transpose(img)
            img.thumbnail((MAX_IMAGE_SIDE, MAX_IMAGE_SIDE))
            out = BytesIO()
            if detected.mime == "image/png":
                img.save(out, format="PNG", optimize=True)
            elif detected.mime == "image/webp":
                img.save(out, format="WEBP", quality=85)
            else:
                if img.mode not in ("RGB", "L"):
                    img = img.convert("RGB")
                img.save(out, format="JPEG", quality=85, optimize=True, progressive=True)
            return out.getvalue(), detected.mime, detected.ext, {
                "width": img.width,
                "height": img.height,
            }
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This photo could not be read.")


def store_upload(
    stream: BinaryIO,
    filename: str,
    declared_type: str | None,
    allow_video: bool,
) -> StoredAttachment:
    """Reads the upload in chunks (aborting as soon as it is too big),
    validates it and moves it into place. Returns what to save on the
    message row."""
    head = stream.read(64)
    if not head:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The file is empty.")
    detected = detect_type(head, filename, declared_type)
    if detected.kind == MessageKind.video and not allow_video:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "Sending videos is turned off by the admin."
        )
    limit = limit_for(detected.kind)
    original_name = os.path.basename(filename or "").strip()[:255] or f"file.{detected.ext}"

    relative_dir, absolute_dir = _chat_dir()
    name = f"{uuid.uuid4().hex}.{detected.ext}"

    if detected.kind == MessageKind.image:
        data = bytearray(head)
        while chunk := stream.read(_CHUNK):
            data.extend(chunk)
            if len(data) > limit:
                raise HTTPException(
                    status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    f"Photos can be up to {settings.chat_max_image_mb}MB.",
                )
        stored, mime, ext, meta = _store_image(bytes(data), detected)
        name = f"{uuid.uuid4().hex}.{ext}"
        with open(os.path.join(absolute_dir, name), "wb") as out:
            out.write(stored)
        return StoredAttachment(
            relative_path=f"{relative_dir}/{name}".replace(os.sep, "/"),
            original_name=original_name,
            mime=mime,
            size=len(stored),
            kind=MessageKind.image,
            meta=meta,
        )

    size = len(head)
    fd, temp_path = tempfile.mkstemp(dir=absolute_dir, suffix=".part")
    try:
        with os.fdopen(fd, "wb") as out:
            out.write(head)
            while chunk := stream.read(_CHUNK):
                size += len(chunk)
                if size > limit:
                    label = {
                        MessageKind.video: f"Videos can be up to {settings.chat_max_video_mb}MB.",
                        MessageKind.audio: f"Voice messages can be up to {settings.chat_max_audio_mb}MB.",
                    }.get(detected.kind, f"Files can be up to {settings.chat_max_file_mb}MB.")
                    raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, label)
                out.write(chunk)
        final_path = os.path.join(absolute_dir, name)
        shutil.move(temp_path, final_path)
    except BaseException:
        try:
            os.remove(temp_path)
        except OSError:
            pass
        raise

    return StoredAttachment(
        relative_path=f"{relative_dir}/{name}".replace(os.sep, "/"),
        original_name=original_name,
        mime=detected.mime,
        size=size,
        kind=detected.kind,
        meta={},
    )


def absolute_path(relative_path: str) -> str | None:
    """Resolves a stored attachment path, refusing anything that would
    escape uploads/chat (defense in depth - we only ever store our own
    generated paths)."""
    base = os.path.realpath(os.path.join(settings.upload_dir, CHAT_SUBFOLDER))
    candidate = os.path.realpath(os.path.join(settings.upload_dir, relative_path))
    if not candidate.startswith(base + os.sep):
        return None
    return candidate


def delete_attachment(relative_path: str | None) -> None:
    if not relative_path:
        return
    path = absolute_path(relative_path)
    if path:
        try:
            os.remove(path)
        except OSError:
            pass
