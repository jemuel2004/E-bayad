import os
from decimal import Decimal, InvalidOperation

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user, require_role
from app.core.config import settings
from app.core.database import get_db
from app.models.client_profile import ClientProfile
from app.models.rent_payment import RentPaymentStatus, RentPaymentSubmission
from app.models.room import Room
from app.models.user import User, UserRole
from app.schemas.rent_payment import (
    PendingCount,
    RejectRentPaymentRequest,
    RentPaymentClientInfo,
    RentPaymentSubmissionList,
    RentPaymentSubmissionOut,
    VerifyRentPaymentRequest,
)
from app.services import rent_payment_service

client_router = APIRouter(prefix="/client", tags=["client-rent-payments"])
admin_router = APIRouter(prefix="/admin/payments", tags=["admin-rent-payments"])
proof_router = APIRouter(prefix="/rent-payments", tags=["rent-payments"])


def _to_out(
    submission: RentPaymentSubmission,
    include_client: bool,
    rooms_by_user: dict[int, str | None] | None = None,
) -> RentPaymentSubmissionOut:
    record = submission.billing_record
    client = None
    if include_client and submission.user is not None:
        client = RentPaymentClientInfo(
            id=submission.user.id,
            name=submission.user.name,
            avatar_url=submission.user.avatar_url,
            room_number=(rooms_by_user or {}).get(submission.user.id),
        )
    return RentPaymentSubmissionOut(
        id=submission.id,
        billing_record_id=submission.billing_record_id,
        billing_month=record.billing_month,
        billing_year=record.billing_year,
        amount_due=record.amount_due,
        amount=submission.amount,
        method=submission.method,
        reference_number=submission.reference_number,
        note=submission.note,
        status=submission.status,
        rejection_reason=submission.rejection_reason,
        created_at=submission.created_at,
        reviewed_at=submission.reviewed_at,
        reviewed_by_name=submission.reviewed_by.name if submission.reviewed_by else None,
        proof_url=f"/rent-payments/{submission.id}/proof",
        client=client,
    )


def _with_relations(query):
    return query.options(
        selectinload(RentPaymentSubmission.billing_record),
        selectinload(RentPaymentSubmission.user),
        selectinload(RentPaymentSubmission.reviewed_by),
    )


# --------------------------------------------------------------------------
# Client
# --------------------------------------------------------------------------


@client_router.post(
    "/payments/{billing_id}/submit",
    response_model=RentPaymentSubmissionOut,
    status_code=status.HTTP_201_CREATED,
)
async def submit_rent_payment(
    billing_id: int,
    request: Request,
    amount: str = Form(...),
    method: str = Form(...),
    reference_number: str = Form(...),
    note: str | None = Form(default=None),
    file: UploadFile | None = File(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(require_role("client")),
) -> RentPaymentSubmissionOut:
    try:
        parsed_amount = Decimal(amount).quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Enter a valid amount.")

    record = rent_payment_service.get_own_billing_record_or_404(db, user, billing_id)
    file_bytes = await file.read() if file is not None else None
    submission = rent_payment_service.submit_rent_payment(
        db,
        user,
        record,
        parsed_amount,
        method,
        reference_number,
        note,
        file_bytes,
        file.content_type if file is not None else None,
        request,
    )
    db.commit()
    submission = rent_payment_service.get_submission_or_404(db, submission.id)
    return _to_out(submission, include_client=False)


@client_router.get("/payment-submissions", response_model=list[RentPaymentSubmissionOut])
def list_my_rent_payment_submissions(
    db: Session = Depends(get_db), user: User = Depends(require_role("client"))
) -> list[RentPaymentSubmissionOut]:
    submissions = (
        _with_relations(db.query(RentPaymentSubmission))
        .filter(RentPaymentSubmission.user_id == user.id)
        .order_by(RentPaymentSubmission.created_at.desc(), RentPaymentSubmission.id.desc())
        .limit(200)
        .all()
    )
    return [_to_out(s, include_client=False) for s in submissions]


# --------------------------------------------------------------------------
# Shared: the proof screenshot (owner or admin only, never public)
# --------------------------------------------------------------------------


@proof_router.get("/{submission_id}/proof")
def get_rent_payment_proof(
    submission_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FileResponse:
    submission = db.get(RentPaymentSubmission, submission_id)
    if submission is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Payment submission not found.")
    if user.role != UserRole.admin and submission.user_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You do not have access to this proof.")
    filename = os.path.basename(submission.proof_image_url)
    file_path = os.path.join(settings.upload_dir, rent_payment_service.PROOF_SUBFOLDER, filename)
    if not os.path.isfile(file_path):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Proof image file is missing.")
    return FileResponse(file_path)


# --------------------------------------------------------------------------
# Admin
# --------------------------------------------------------------------------


def _rooms_by_user(db: Session, user_ids: list[int]) -> dict[int, str | None]:
    if not user_ids:
        return {}
    rows = (
        db.query(ClientProfile.user_id, Room.room_number)
        .outerjoin(Room, Room.id == ClientProfile.assigned_room_id)
        .filter(ClientProfile.user_id.in_(user_ids))
        .all()
    )
    return {user_id: room_number for user_id, room_number in rows}


@admin_router.get("/submissions", response_model=RentPaymentSubmissionList)
def list_rent_payment_submissions(
    status_filter: RentPaymentStatus | None = Query(None, alias="status"),
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_role("admin")),
) -> RentPaymentSubmissionList:
    query = db.query(RentPaymentSubmission)
    if status_filter is not None:
        query = query.filter(RentPaymentSubmission.status == status_filter)
    total = query.count()
    order = (
        RentPaymentSubmission.created_at.asc()
        if status_filter == RentPaymentStatus.submitted
        else RentPaymentSubmission.created_at.desc()
    )
    submissions = _with_relations(query).order_by(order).limit(limit).all()
    rooms = _rooms_by_user(db, list({s.user_id for s in submissions}))
    return RentPaymentSubmissionList(
        items=[_to_out(s, include_client=True, rooms_by_user=rooms) for s in submissions],
        total=total,
    )


@admin_router.get("/submissions/count", response_model=PendingCount)
def count_pending_rent_payments(
    db: Session = Depends(get_db), _admin: User = Depends(require_role("admin"))
) -> PendingCount:
    pending = (
        db.query(RentPaymentSubmission)
        .filter(RentPaymentSubmission.status == RentPaymentStatus.submitted)
        .count()
    )
    return PendingCount(pending=pending)


@admin_router.post("/submissions/{submission_id}/verify", response_model=RentPaymentSubmissionOut)
def verify_rent_payment(
    submission_id: int,
    payload: VerifyRentPaymentRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> RentPaymentSubmissionOut:
    submission = rent_payment_service.get_submission_or_404(db, submission_id)
    rent_payment_service.verify_submission(db, admin, submission, request, payload.amount)
    db.commit()
    submission = rent_payment_service.get_submission_or_404(db, submission_id)
    rooms = _rooms_by_user(db, [submission.user_id])
    return _to_out(submission, include_client=True, rooms_by_user=rooms)


@admin_router.post("/submissions/{submission_id}/reject", response_model=RentPaymentSubmissionOut)
def reject_rent_payment(
    submission_id: int,
    payload: RejectRentPaymentRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_role("admin")),
) -> RentPaymentSubmissionOut:
    submission = rent_payment_service.get_submission_or_404(db, submission_id)
    rent_payment_service.reject_submission(db, admin, submission, payload.reason, request)
    db.commit()
    submission = rent_payment_service.get_submission_or_404(db, submission_id)
    rooms = _rooms_by_user(db, [submission.user_id])
    return _to_out(submission, include_client=True, rooms_by_user=rooms)

