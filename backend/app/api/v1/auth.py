from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from slowapi import Limiter
from slowapi.util import get_remote_address
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    validate_password_strength,
    verify_password,
)
from app.models.credential import UserCredential
from app.models.user import User, UserRole, UserStatus
from app.schemas.auth import (
    ChangePasswordRequest,
    GoogleLoginRequest,
    LoginRequest,
    TokenResponse,
)
from app.schemas.user import UserPublic
from app.services.audit_service import log_action
from app.services.google_oauth_service import InvalidGoogleTokenError, verify_google_id_token

router = APIRouter(prefix="/auth", tags=["auth"])
limiter = Limiter(key_func=get_remote_address)

REFRESH_COOKIE_NAME = "ebayad_refresh_token"


def _set_refresh_cookie(response: Response, refresh_token: str) -> None:
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=refresh_token,
        httponly=True,
        secure=settings.is_production,
        samesite="lax",
        max_age=settings.refresh_token_expire_days * 24 * 60 * 60,
        path="/api/v1/auth",
    )


def _get_credential(db: Session, user_id: int) -> UserCredential | None:
    return db.query(UserCredential).filter(UserCredential.user_id == user_id).one_or_none()


@router.post("/google", response_model=TokenResponse)
@limiter.limit("10/minute")
def login_with_google(
    request: Request, payload: GoogleLoginRequest, response: Response, db: Session = Depends(get_db)
) -> TokenResponse:
    try:
        profile = verify_google_id_token(payload.id_token)
    except InvalidGoogleTokenError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid Google credential.")

    user = db.query(User).filter(User.email == profile.email).one_or_none()

    if user is None:
        # First-time Google sign-in: auto-provision a verified, unprivileged
        # visitor account. Role is always hardcoded server-side to `visitor`
        # here — Google login can never grant admin or client access; only
        # an Admin action can promote this row to `client`.
        user = User(
            google_id=profile.google_id,
            email=profile.email,
            name=profile.name,
            avatar_url=profile.avatar_url,
            role=UserRole.visitor,
            status=UserStatus.approved,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    else:
        if user.role != UserRole.visitor:
            # Admin and Client accounts sign in with a username and password
            # (see /auth/login). Google is for visitors only — even if this
            # account has a Gmail address linked (e.g. an Admin's optional
            # recovery link in Settings), that link is never a login method.
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Please sign in with your username and password instead.",
            )

        if user.status == UserStatus.deactivated:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "This account is not active.")

        if user.google_id is None:
            user.google_id = profile.google_id

        # Keep name/avatar in sync with the verified Google profile on every
        # login (e.g. the visitor changed their Google photo) - the backend
        # never trusts anything but this freshly-verified token, and only
        # writes when something actually changed to avoid a no-op commit on
        # every single sign-in.
        if user.name != profile.name or user.avatar_url != profile.avatar_url:
            user.name = profile.name
            user.avatar_url = profile.avatar_url

        if db.is_modified(user):
            db.commit()
            db.refresh(user)

    access_token = create_access_token(str(user.id), user.role.value)
    refresh_token = create_refresh_token(str(user.id), user.role.value)
    _set_refresh_cookie(response, refresh_token)

    return TokenResponse(access_token=access_token, user=UserPublic.model_validate(user))


@router.post("/login", response_model=TokenResponse)
@limiter.limit("10/minute")
def login_with_credentials(
    request: Request, payload: LoginRequest, response: Response, db: Session = Depends(get_db)
) -> TokenResponse:
    credential = (
        db.query(UserCredential)
        .filter(UserCredential.username == payload.username.strip().lower())
        .one_or_none()
    )

    # Distinct messages per your explicit request (account not found / wrong
    # password / inactive account). Note the trade-off: this lets a caller
    # learn whether a username exists, which a single generic message would
    # have hidden. Acceptable here because accounts are only ever created by
    # the Admin (no public registration to enumerate against) and lockout
    # already throttles brute-force attempts regardless.
    if credential is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Account not found.")

    # MySQL doesn't preserve timezone info even on a DateTime(timezone=True)
    # column — it always hands back naive datetimes — so `now` here must
    # also be naive UTC to compare correctly.
    now = datetime.utcnow()
    if credential.locked_until is not None and credential.locked_until > now:
        remaining_minutes = max(1, int((credential.locked_until - now).total_seconds() // 60) + 1)
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"Too many failed attempts. Try again in {remaining_minutes} minute(s).",
        )

    if not verify_password(payload.password, credential.password_hash):
        credential.failed_login_attempts += 1
        if credential.failed_login_attempts >= settings.max_failed_login_attempts:
            credential.locked_until = now + timedelta(minutes=settings.lockout_duration_minutes)
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid username or password.")

    user = db.get(User, credential.user_id)
    if user is None or user.role not in (UserRole.admin, UserRole.client):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Account not found.")

    if user.status != UserStatus.approved:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Account is inactive.")

    credential.failed_login_attempts = 0
    credential.locked_until = None
    db.commit()

    access_token = create_access_token(str(user.id), user.role.value)
    refresh_token = create_refresh_token(str(user.id), user.role.value)
    _set_refresh_cookie(response, refresh_token)

    return TokenResponse(
        access_token=access_token,
        user=UserPublic.model_validate(user),
        must_change_password=credential.must_change_password,
    )


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, str]:
    credential = _get_credential(db, user.id)
    if credential is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "This account does not use a password."
        )

    if not verify_password(payload.current_password, credential.password_hash):
        log_action(db, user, "change_password_failed", "user", user.id, request)
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Current password is incorrect.")

    strength_error = validate_password_strength(payload.new_password, credential.password_hash)
    if strength_error is not None:
        log_action(db, user, "change_password_failed", "user", user.id, request)
        db.commit()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, strength_error)

    credential.password_hash = hash_password(payload.new_password)
    credential.must_change_password = False
    log_action(db, user, "change_password_success", "user", user.id, request)
    db.commit()

    # Start a fresh session for this browser (it just proved the password).
    # Previously the cookie was deleted while the app carried on, so a tenant
    # who set their own password on first login was silently logged out on
    # the next page refresh. Settings > Password still signs out on purpose.
    _set_refresh_cookie(response, create_refresh_token(str(user.id), user.role.value))

    return {"detail": "Password changed successfully."}


@router.post("/refresh", response_model=TokenResponse)
def refresh_access_token(request: Request, db: Session = Depends(get_db)) -> TokenResponse:
    refresh_token = request.cookies.get(REFRESH_COOKIE_NAME)
    if refresh_token is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Missing refresh token.")

    payload = decode_token(refresh_token)
    if payload is None or payload.get("type") != "refresh":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired refresh token.")

    user = db.get(User, int(payload["sub"]))
    if user is None or user.status != UserStatus.approved:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account is not active.")

    access_token = create_access_token(str(user.id), user.role.value)

    must_change_password = False
    if user.role in (UserRole.admin, UserRole.client):
        credential = _get_credential(db, user.id)
        must_change_password = credential.must_change_password if credential else False

    return TokenResponse(
        access_token=access_token,
        user=UserPublic.model_validate(user),
        must_change_password=must_change_password,
    )


@router.post("/logout")
def logout(response: Response) -> dict[str, str]:
    response.delete_cookie(REFRESH_COOKIE_NAME, path="/api/v1/auth")
    return {"detail": "Logged out."}
