import math
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import require_role
from app.core.database import get_db
from app.core.security import hash_password
from app.models.billing import BillingRecord, BillingStatus
from app.models.client_profile import ClientProfile
from app.models.credential import UserCredential
from app.models.email_log import EmailLog
from app.models.room import Room
from app.models.user import User, UserRole, UserStatus
from app.schemas.client import (
    AdminChangePasswordRequest,
    CheckoutClientRequest,
    ClientCreate,
    ClientDetail,
    ClientProfilePublic,
    ClientUpdate,
    LoginEmailStatus,
    NextPaymentDateRequest,
    NextPaymentDateResponse,
    PaginatedClients,
    ResetPasswordRequest,
    ResetPasswordResponse,
    SendLoginDetailsResponse,
    TransferRoomRequest,
)
from app.schemas.user import UserPublic
from app.services import client_account_service, occupancy_service
from app.services.audit_service import log_action
from app.services.notification_service import create_notification

router = APIRouter(prefix="/admin/clients", tags=["admin-clients"])


def _latest_login_emails(db: Session, user_ids: list[int]) -> dict[int, LoginEmailStatus]:
    if not user_ids:
        return {}
    latest: dict[int, LoginEmailStatus] = {}
    for row in (
        db.query(EmailLog)
        .filter(EmailLog.user_id.in_(user_ids), EmailLog.kind == "login_details")
        .order_by(EmailLog.id.desc())
        .all()
    ):
        if row.user_id not in latest:
            latest[row.user_id] = LoginEmailStatus(
                status=row.status, at=row.created_at, error=row.error
            )
    return latest


def _to_client_detail(
    client: User, can_delete: bool = True, login_email: LoginEmailStatus | None = None
) -> ClientDetail:
    return ClientDetail(
        **UserPublic.model_validate(client).model_dump(),
        username=client.credential.username if client.credential else None,
        profile=ClientProfilePublic.model_validate(client.client_profile)
        if client.client_profile
        else None,
        can_delete=can_delete,
        must_change_password=bool(client.credential and client.credential.must_change_password),
        login_email=login_email,
    )


@router.get("", response_model=PaginatedClients)
def list_clients(
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=50),
    search: str | None = Query(None, max_length=100),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_role("admin")),
) -> PaginatedClients:
    query = (
        db.query(User)
        .options(selectinload(User.client_profile), selectinload(User.credential))
        .filter(User.role == UserRole.client)
    )
    term = (search or "").strip()
    if term:
        # Escape LIKE wildcards so "50%" or "a_b" match literally.
        escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        like = f"%{escaped}%"
        query = query.outerjoin(UserCredential, UserCredential.user_id == User.id).filter(
            or_(
                User.name.ilike(like, escape="\\"),
                User.email.ilike(like, escape="\\"),
                UserCredential.username.ilike(like, escape="\\"),
            )
        )
    total = query.count()
    clients = (
        query.order_by(User.name).offset((page - 1) * page_size).limit(page_size).all()
    )
    emails = _latest_login_emails(db, [c.id for c in clients])

    return PaginatedClients(
        items=[
            _to_client_detail(
                c,
                can_delete=not client_account_service.has_related_records(db, c),
                login_email=emails.get(c.id),
            )
            for c in clients
        ],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=math.ceil(total / page_size) if total else 0,
    )


@router.post("", response_model=ClientDetail, status_code=status.HTTP_201_CREATED)
def create_or_promote_client(
    payload: ClientCreate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> ClientDetail:
    if payload.initial_balance is not None and payload.approved_reservation_id is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "An initial balance requires the approved reservation it belongs to.",
        )

    email = payload.email.strip().lower()
    username = payload.username.strip().lower()

    existing = db.query(User).filter(User.email == email).one_or_none()

    username_conflict = (
        db.query(UserCredential)
        .filter(UserCredential.username == username)
        .filter(UserCredential.user_id != (existing.id if existing else -1))
        .one_or_none()
    )
    if username_conflict is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This username is already taken.")

    if payload.assigned_room_id is not None and db.get(Room, payload.assigned_room_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Assigned room not found.")

    if existing is not None:
        # Already a legitimate account of some kind — promote in place rather
        # than creating a duplicate row for the same email (a verified
        # visitor becoming a client keeps their same id, google_id, and
        # reservation history).
        existing.role = UserRole.client
        existing.status = UserStatus.approved
        if payload.name:
            existing.name = payload.name
        client = existing
        action = "promote_to_client"
    else:
        client = User(
            email=email,
            name=payload.name or email,
            role=UserRole.client,
            status=UserStatus.approved,
        )
        db.add(client)
        try:
            db.flush()
        except IntegrityError:
            db.rollback()
            # Defense in depth against a race with a concurrent request — the
            # `existing` check above already covers the normal case.
            raise HTTPException(
                status.HTTP_409_CONFLICT, "A user with this email already exists."
            )
        action = "create_client"

    credential = (
        db.query(UserCredential).filter(UserCredential.user_id == client.id).one_or_none()
    )
    if credential is None:
        credential = UserCredential(user_id=client.id, username=username)
        db.add(credential)
    else:
        credential.username = username
    credential.password_hash = hash_password(payload.password)
    # Every admin-issued password is temporary until the client sets their own.
    credential.must_change_password = True
    credential.failed_login_attempts = 0
    credential.locked_until = None

    profile = (
        db.query(ClientProfile).filter(ClientProfile.user_id == client.id).one_or_none()
    )
    if profile is None:
        profile = ClientProfile(user_id=client.id, created_by_admin_id=admin.id)
        db.add(profile)
    if payload.phone_number is not None:
        profile.phone_number = payload.phone_number
    if payload.assigned_room_id is not None:
        occupancy_service.assign_client_to_room(db, admin, profile, payload.assigned_room_id, request)
    if payload.rental_start_date is not None:
        profile.rental_start_date = payload.rental_start_date
    if payload.monthly_rent is not None:
        profile.monthly_rent = payload.monthly_rent
    if payload.approved_reservation_id is not None:
        profile.approved_reservation_id = payload.approved_reservation_id

    if payload.initial_balance is not None:
        db.flush()  # profile.id must exist before it can be referenced by a billing record
        today = date.today()
        existing_current_billing = (
            db.query(BillingRecord)
            .filter(
                BillingRecord.client_profile_id == profile.id,
                BillingRecord.billing_month == today.month,
                BillingRecord.billing_year == today.year,
            )
            .one_or_none()
        )
        if existing_current_billing is None:
            db.add(
                BillingRecord(
                    client_profile_id=profile.id,
                    room_id=profile.assigned_room_id,
                    billing_month=today.month,
                    billing_year=today.year,
                    amount_due=payload.initial_balance,
                    due_date=payload.rental_start_date or today,
                    status=BillingStatus.unpaid,
                )
            )

    log_action(db, admin, action, "user", client.id, request)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "This username is already taken.")

    db.refresh(client)
    db.refresh(profile)
    return _to_client_detail(client)


@router.put("/{client_id}", response_model=ClientDetail)
def update_client(
    client_id: int,
    payload: ClientUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> ClientDetail:
    client = client_account_service.get_client_or_404(db, client_id)
    client_account_service.update_client_profile(db, admin, client, payload, request)
    db.commit()
    db.refresh(client)
    return _to_client_detail(client, can_delete=not client_account_service.has_related_records(db, client))


@router.post("/{client_id}/change-password")
def change_client_password(
    client_id: int,
    payload: AdminChangePasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> dict[str, str]:
    client = client_account_service.get_client_or_404(db, client_id)
    client_account_service.change_password(db, admin, client, payload.new_password, request)
    db.commit()
    return {"detail": "Password updated successfully."}


@router.post("/{client_id}/reset-password", response_model=ResetPasswordResponse)
def reset_client_password(
    client_id: int,
    payload: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> ResetPasswordResponse:
    client = client_account_service.get_client_or_404(db, client_id)
    temp_password = client_account_service.reset_password(
        db, admin, client, payload.new_password, request
    )
    db.commit()
    db.refresh(client)
    return ResetPasswordResponse(client=UserPublic.model_validate(client), temporary_password=temp_password)


@router.post("/{client_id}/send-login-details", response_model=SendLoginDetailsResponse)
def send_login_details(
    client_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> SendLoginDetailsResponse:
    """Issues a fresh temporary password and emails it with the username
    (e.g. the first email failed, or the client forgot their password). The
    old password stops working; the client must change the new one at
    their next sign-in. No new account is ever created here."""
    client = client_account_service.get_client_or_404(db, client_id)
    credential = client_account_service.get_credential_or_404(db, client)
    temporary_password = client_account_service.reset_password(db, admin, client, None, request)
    db.commit()

    result = client_account_service.send_login_details(
        db, client, credential.username, temporary_password, is_new=False
    )
    return SendLoginDetailsResponse(
        username=credential.username,
        email=client.email,
        email_status=result.status,
        email_error=result.error,
        temporary_password=None if result.sent else temporary_password,
    )


@router.put("/{client_id}/next-payment-date", response_model=NextPaymentDateResponse)
def set_next_payment_date(
    client_id: int,
    payload: NextPaymentDateRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> NextPaymentDateResponse:
    client = client_account_service.get_client_or_404(db, client_id)
    profile = db.query(ClientProfile).filter(ClientProfile.user_id == client.id).one_or_none()
    if profile is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This client has no rental profile yet.")
    new_date = payload.next_payment_date
    if new_date is not None and new_date < date.today():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Pick today or a future date.")
    if profile.next_payment_date == new_date:
        return NextPaymentDateResponse(next_payment_date=new_date)

    profile.next_payment_date = new_date
    log_action(
        db,
        admin,
        "set_next_payment_date",
        "user",
        client.id,
        request,
        extra={"next_payment_date": str(new_date) if new_date else None},
    )
    create_notification(
        db,
        client.id,
        f"Your next payment date is {new_date:%A, %B %d, %Y}."
        if new_date
        else "Your next payment date was cleared. The admin will set a new one.",
        "payment_schedule",
        link="/client",
    )
    db.commit()
    return NextPaymentDateResponse(next_payment_date=new_date)


@router.post("/{client_id}/deactivate", response_model=ClientDetail)
def deactivate_client(
    client_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> ClientDetail:
    client = client_account_service.get_client_or_404(db, client_id)
    client_account_service.deactivate_client(db, admin, client, request)
    db.commit()
    db.refresh(client)
    return _to_client_detail(client, can_delete=not client_account_service.has_related_records(db, client))


@router.post("/{client_id}/reactivate", response_model=ClientDetail)
def reactivate_client(
    client_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> ClientDetail:
    client = client_account_service.get_client_or_404(db, client_id)
    client_account_service.reactivate_client(db, admin, client, request)
    db.commit()
    db.refresh(client)
    return _to_client_detail(client, can_delete=not client_account_service.has_related_records(db, client))


@router.post("/{client_id}/checkout", response_model=ClientDetail)
def checkout_client(
    client_id: int,
    payload: CheckoutClientRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> ClientDetail:
    client = client_account_service.get_client_or_404(db, client_id)
    profile = db.query(ClientProfile).filter(ClientProfile.user_id == client.id).one_or_none()
    if profile is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This client has no rental profile.")
    occupancy_service.checkout_client(
        db,
        admin,
        profile,
        payload.room_id,
        payload.reason.strip(),
        request,
        notes=payload.notes,
        move_out_date=payload.move_out_date,
    )
    db.commit()
    db.refresh(client)
    return _to_client_detail(client, can_delete=not client_account_service.has_related_records(db, client))


@router.post("/{client_id}/transfer", response_model=ClientDetail)
def transfer_client(
    client_id: int,
    payload: TransferRoomRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> ClientDetail:
    client = client_account_service.get_client_or_404(db, client_id)
    profile = db.query(ClientProfile).filter(ClientProfile.user_id == client.id).one_or_none()
    if profile is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This client has no rental profile.")
    if db.get(Room, payload.new_room_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Room not found.")
    occupancy_service.transfer_client(db, admin, profile, payload.new_room_id, request)
    db.commit()
    db.refresh(client)
    return _to_client_detail(client, can_delete=not client_account_service.has_related_records(db, client))


@router.delete("/{client_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_client(
    client_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> None:
    client = client_account_service.get_client_or_404(db, client_id)
    client_account_service.delete_client(db, admin, client, request)
    db.commit()
