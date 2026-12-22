from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import require_role
from app.core.database import get_db
from app.core.security import verify_password
from app.models.credential import UserCredential
from app.models.user import User
from app.schemas.admin_settings import (
    AdminProfile,
    AdminProfileUpdate,
    LinkGoogleRequest,
    UnlinkGoogleRequest,
)
from app.schemas.branding import BrandingOut
from app.services import branding_service
from app.services.audit_service import log_action
from app.services.google_oauth_service import InvalidGoogleTokenError, verify_google_id_token
from app.services.image_service import (
    delete_uploaded_file,
    validate_and_persist_image,
    validate_content_type,
)

router = APIRouter(prefix="/admin/settings", tags=["admin-settings"])


def _get_own_credential(db: Session, admin: User) -> UserCredential:
    credential = (
        db.query(UserCredential).filter(UserCredential.user_id == admin.id).one_or_none()
    )
    if credential is None:
        # Should not happen for a properly bootstrapped admin, but fail safe
        # rather than leaking a 500 if it ever does.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Admin credential not found.")
    return credential


def _to_profile(admin: User, credential: UserCredential) -> AdminProfile:
    return AdminProfile(
        id=admin.id,
        email=admin.email,
        name=admin.name,
        avatar_url=admin.avatar_url,
        role=admin.role,
        status=admin.status,
        google_id=admin.google_id,
        username=credential.username,
    )


@router.get("/me", response_model=AdminProfile)
def get_my_admin_profile(
    db: Session = Depends(get_db), admin: User = Depends(require_role("admin"))
) -> AdminProfile:
    credential = _get_own_credential(db, admin)
    return _to_profile(admin, credential)


@router.patch("/me", response_model=AdminProfile)
def update_my_admin_profile(
    payload: AdminProfileUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> AdminProfile:
    name = payload.name.strip()
    if not name:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Name cannot be empty.")
    # Resolve the credential first so a failure can't leave a half-applied change.
    credential = _get_own_credential(db, admin)
    admin.name = name
    log_action(db, admin, "update_admin_profile", "user", admin.id, request)
    db.commit()
    db.refresh(admin)
    return _to_profile(admin, credential)


@router.post("/link-google", response_model=AdminProfile)
def link_google_account(
    payload: LinkGoogleRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> AdminProfile:
    credential = _get_own_credential(db, admin)

    if not verify_password(payload.current_password, credential.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Current password is incorrect.")

    try:
        profile = verify_google_id_token(payload.id_token)
    except InvalidGoogleTokenError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid Google credential.")

    conflict = (
        db.query(User)
        .filter(User.id != admin.id)
        .filter((User.email == profile.email) | (User.google_id == profile.google_id))
        .one_or_none()
    )
    if conflict is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This Google account is already linked to a different user.",
        )

    admin.google_id = profile.google_id
    admin.email = profile.email
    admin.avatar_url = profile.avatar_url
    log_action(db, admin, "link_google", "user", admin.id, request)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This Google account is already linked to a different user.",
        )

    db.refresh(admin)
    return _to_profile(admin, credential)


@router.post("/unlink-google", response_model=AdminProfile)
def unlink_google_account(
    payload: UnlinkGoogleRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> AdminProfile:
    credential = _get_own_credential(db, admin)

    if not verify_password(payload.current_password, credential.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Current password is incorrect.")

    admin.google_id = None
    log_action(db, admin, "unlink_google", "user", admin.id, request)
    db.commit()
    db.refresh(admin)
    return _to_profile(admin, credential)


@router.post("/profile-picture", response_model=AdminProfile)
async def upload_profile_picture(
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> AdminProfile:
    credential = _get_own_credential(db, admin)

    validate_content_type(file.content_type)
    file_bytes = await file.read()
    new_path = validate_and_persist_image(file_bytes, "profiles")

    # Only ever delete a previously locally-uploaded picture (never a Google
    # avatar URL, which isn't a file this server owns), and only after the DB
    # update below has committed successfully.
    previous_path = admin.avatar_url
    admin.avatar_url = new_path
    log_action(db, admin, "update_profile_picture", "user", admin.id, request)

    try:
        db.commit()
    except Exception:
        db.rollback()
        delete_uploaded_file(new_path, "profiles")
        raise

    db.refresh(admin)

    if previous_path and previous_path.startswith("/uploads/profiles/"):
        delete_uploaded_file(previous_path, "profiles")

    return _to_profile(admin, credential)


@router.get("/logo", response_model=BrandingOut)
def get_site_logo(_admin: User = Depends(require_role("admin"))) -> BrandingOut:
    return BrandingOut(logo_url=branding_service.get_logo_url())


@router.post("/logo", response_model=BrandingOut)
async def upload_site_logo(
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> BrandingOut:
    validate_content_type(file.content_type)
    file_bytes = await file.read()
    logo_url = branding_service.save_logo(file_bytes)
    log_action(db, admin, "update_site_logo", "branding", None, request)
    db.commit()
    return BrandingOut(logo_url=logo_url)


@router.delete("/logo", response_model=BrandingOut)
def reset_site_logo(
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> BrandingOut:
    branding_service.reset_logo()
    log_action(db, admin, "reset_site_logo", "branding", None, request)
    db.commit()
    return BrandingOut(logo_url=None)
