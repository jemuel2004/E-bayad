import { isAxiosError } from "axios";
import {
  AlertTriangle,
  CheckCircle2,
  Mail,
  Maximize2,
  UserPlus,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useSiteSettings } from "../../context/SiteSettingsContext";
import {
  approveReservationPayment,
  getProofImagePath,
  rejectPaymentProof,
  rejectReservation,
  type AdminReservation,
  type ApprovePaymentResult,
} from "../../services/reservationService";
import { fetchAuthenticatedImageUrl } from "../../utils/authenticatedImage";
import { Avatar } from "../Avatar";
import { Button } from "../Button";
import { ImagePreviewModal } from "../ImagePreviewModal";
import { LoadingSpinner } from "../LoadingSpinner";
import { Modal } from "../Modal";
import { StatusBadge } from "../StatusBadge";
import { CopyField } from "../ui/CopyField";

export type ReviewMode = "review" | "reject_proof" | "decline";

interface ReviewReservationModalProps {
  reservation: AdminReservation | null;
  initialMode?: ReviewMode;
  onClose: () => void;
  /** Called after any successful decision, with a short summary. */
  onDone: (message: string) => void;
}

const PROOF_REASONS = [
  "Unreadable screenshot",
  "Incorrect amount",
  "Invalid reference number",
  "Duplicate payment",
  "Wrong payment account",
  "Other",
];

function peso(value: number | string): string {
  return `₱${Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function dateLabel(iso: string | null | undefined): string {
  if (!iso) return "not specified";
  return new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function errorText(err: unknown, fallback: string): string {
  return isAxiosError(err) && typeof err.response?.data?.detail === "string"
    ? err.response.data.detail
    : fallback;
}

export function ReviewReservationModal({
  reservation,
  initialMode = "review",
  onClose,
  onDone,
}: ReviewReservationModalProps) {
  const { settings } = useSiteSettings();
  const [mode, setMode] = useState<ReviewMode>(initialMode);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("");
  const [reference, setReference] = useState("");
  const [proofReason, setProofReason] = useState("");
  const [proofCustom, setProofCustom] = useState("");
  const [declineReason, setDeclineReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ApprovePaymentResult | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState(false);
  const [zoom, setZoom] = useState(false);

  const payment = reservation?.down_payment ?? null;
  const roomPrice = Number(reservation?.room?.price ?? 0);
  const reviewable =
    reservation?.status === "pending" && (payment?.status === "submitted" || payment?.status === "verified");

  useEffect(() => {
    if (!reservation) return;
    setMode(initialMode);
    setAmount(payment ? Number(payment.amount).toFixed(2) : "");
    setMethod(payment?.method ?? "");
    setReference(payment?.reference_number ?? "");
    setProofReason("");
    setProofCustom("");
    setDeclineReason("");
    setError(null);
    setResult(null);
    setImageError(false);
    if (!payment) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    fetchAuthenticatedImageUrl(getProofImagePath(reservation.id))
      .then((url) => {
        if (cancelled) return URL.revokeObjectURL(url);
        objectUrl = url;
        setImageUrl(url);
      })
      .catch(() => !cancelled && setImageError(true));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setImageUrl(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reservation?.id]);

  if (!reservation) return null;

  const numeric = Number(amount);
  const amountValid = amount !== "" && !Number.isNaN(numeric) && numeric > 0 && numeric <= roomPrice;
  const remaining = Math.max(roomPrice - (Number.isNaN(numeric) ? 0 : numeric), 0);
  const previewStatus = !amountValid ? null : remaining === 0 ? "paid" : "partially_paid";
  const isNewAccount = reservation.user.role === "visitor";
  const firstName = reservation.user.name.split(" ")[0];
  const fee = Number(settings?.payment.reservation_fee ?? 0);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorText(err, "That didn't work. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  const approve = () =>
    run(async () => {
      const outcome = await approveReservationPayment(reservation.id, {
        amount_received: numeric.toFixed(2),
        method: method.trim() || null,
        reference_number: reference.trim() || null,
      });
      setResult(outcome);
    });

  const sendBackProof = () =>
    run(async () => {
      const reason = proofReason === "Other" ? proofCustom.trim() : proofReason;
      await rejectPaymentProof(reservation.id, reason);
      onDone(`${reservation.user.name} was asked to send a new payment proof.`);
      onClose();
    });

  const decline = () =>
    run(async () => {
      await rejectReservation(reservation.id, declineReason.trim());
      onDone(`${reservation.user.name}'s reservation was declined.`);
      onClose();
    });

  // ------------------------------------------------------------ result ---
  if (result) {
    const account = result.account;
    const remainingAfter = Number(result.remaining_balance);
    const finish = () => {
      onDone(`${reservation.user.name}'s payment was approved.`);
      onClose();
    };
    return (
      <Modal open onClose={finish} title="Payment approved" size="md" footer={<Button onClick={finish}>Done</Button>}>
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-2xl bg-emerald-50 px-4 py-3 text-emerald-900">
            <CheckCircle2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-emerald-600" />
            <div>
              <p className="font-semibold">
                {reservation.user.name} is now a tenant of Room {reservation.room?.room_number}.
              </p>
              <p className="text-sm">
                {peso(result.amount_received)} recorded · {remainingAfter > 0 ? `${peso(remainingAfter)} left` : "first payment fully paid"}{" "}
                <StatusBadge status={result.payment_status} />
              </p>
            </div>
          </div>

          {account.created ? (
            <p className="flex items-center gap-2 text-[0.95rem] text-slate-700">
              <UserPlus className="h-4 w-4 text-brand-700" /> New account created · username{" "}
              <span className="font-mono font-semibold text-ink">{account.username}</span>
            </p>
          ) : (
            <p className="text-[0.95rem] text-slate-700">
              {firstName} already had an account (<span className="font-mono font-semibold">{account.username}</span>), so their login stays the same.
            </p>
          )}

          {account.email_status === "sent" && (
            <p className="flex items-start gap-2 rounded-xl bg-brand-50 px-3.5 py-2.5 text-sm text-brand-900">
              <Mail className="mt-0.5 h-4 w-4 flex-shrink-0" /> Login details were emailed to {account.email}. They'll be asked to set their own password when they first sign in.
            </p>
          )}
          {(account.email_status === "failed" || account.email_status === "not_configured") && account.temporary_password && (
            <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
              <p className="flex items-start gap-2 text-sm text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                {account.email_status === "failed"
                  ? `The email couldn't be sent (${account.email_error}). Give these details to ${firstName} in person, or resend later from Clients › More › Send new login details.`
                  : `Email isn't set up yet (Settings › Email), so give these details to ${firstName} in person. They won't be shown again.`}
              </p>
              <CopyField label="Username" value={account.username} />
              <CopyField label="Temporary password" value={account.temporary_password} />
            </div>
          )}
        </div>
      </Modal>
    );
  }

  // ------------------------------------------------------------ footer ---
  let footer: React.ReactNode;
  if (mode === "reject_proof") {
    footer = (
      <>
        <Button variant="secondary" onClick={() => setMode("review")} disabled={busy}>Back</Button>
        <Button
          variant="danger"
          onClick={() => void sendBackProof()}
          disabled={busy || !proofReason || (proofReason === "Other" && !proofCustom.trim())}
        >
          {busy ? "Sending…" : "Ask for a new proof"}
        </Button>
      </>
    );
  } else if (mode === "decline") {
    footer = (
      <>
        <Button variant="secondary" onClick={() => (reviewable ? setMode("review") : onClose())} disabled={busy}>
          {reviewable ? "Back" : "Cancel"}
        </Button>
        <Button variant="danger" onClick={() => void decline()} disabled={busy || !declineReason.trim()}>
          {busy ? "Declining…" : "Decline reservation"}
        </Button>
      </>
    );
  } else {
    footer = (
      <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setMode("decline")} disabled={busy}>
            Decline
          </Button>
          {reviewable && payment?.status === "submitted" && (
            <Button variant="secondary" onClick={() => setMode("reject_proof")} disabled={busy}>
              Ask for a new proof
            </Button>
          )}
        </div>
        {reviewable && (
          <Button onClick={() => void approve()} disabled={busy || !amountValid}>
            <CheckCircle2 size={16} /> {busy ? "Approving…" : "Approve payment"}
          </Button>
        )}
      </div>
    );
  }

  return (
    <>
      <Modal
        open
        onClose={onClose}
        title={mode === "decline" ? "Decline reservation" : mode === "reject_proof" ? "Ask for a new payment proof" : "Review reservation"}
        size={mode === "review" ? "xl" : "md"}
        closeOnBackdrop={!busy}
        footer={footer}
      >
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <Avatar name={reservation.user.name} avatarUrl={reservation.user.avatar_url} size="md" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-lg font-semibold text-ink">{reservation.user.name}</p>
            <p className="truncate text-sm text-slate-500">{reservation.user.email}</p>
          </div>
          <div className="text-right text-sm text-slate-600">
            <p className="font-semibold text-ink">
              Room {reservation.room?.room_number ?? "—"} · {peso(roomPrice)}/month
            </p>
            <p>Move-in {dateLabel(reservation.move_in_date)} · requested {dateLabel(reservation.created_at)}</p>
          </div>
        </div>

        {mode === "reject_proof" && (
          <div className="space-y-3">
            <p className="text-[0.95rem] text-slate-600">
              The reservation stays pending and {firstName} is asked to upload a new screenshot.
            </p>
            <div className="flex flex-wrap gap-2">
              {PROOF_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => setProofReason(reason)}
                  className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 transition ${
                    proofReason === reason ? "bg-rose-600 text-white ring-rose-600" : "text-slate-700 ring-slate-300 hover:bg-slate-50"
                  }`}
                >
                  {reason}
                </button>
              ))}
            </div>
            {proofReason === "Other" && (
              <textarea
                value={proofCustom}
                onChange={(e) => setProofCustom(e.target.value)}
                rows={3}
                maxLength={500}
                placeholder="Describe the problem with the proof"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-[0.95rem] focus:border-rose-400 focus:outline-none focus:ring-4 focus:ring-rose-100"
              />
            )}
          </div>
        )}

        {mode === "decline" && (
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-slate-700">
              Reason ({firstName} will see this)
            </span>
            <textarea
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder="e.g. The room is no longer available on that date"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-[0.95rem] focus:border-rose-400 focus:outline-none focus:ring-4 focus:ring-rose-100"
            />
          </label>
        )}

        {mode === "review" && (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="relative flex min-h-[16rem] items-center justify-center overflow-hidden rounded-2xl bg-slate-100">
              {!payment ? (
                <p className="px-6 text-center text-sm text-slate-500">No payment proof has been sent yet.</p>
              ) : imageUrl ? (
                <>
                  <img src={imageUrl} alt="Down payment receipt" className="max-h-[58vh] w-full object-contain" />
                  <button
                    type="button"
                    onClick={() => setZoom(true)}
                    className="absolute right-2 top-2 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-sm font-semibold text-ink shadow"
                  >
                    <Maximize2 className="h-4 w-4" /> Zoom
                  </button>
                </>
              ) : imageError ? (
                <p className="text-sm text-rose-600">Couldn't load the receipt.</p>
              ) : (
                <LoadingSpinner label="Loading receipt…" />
              )}
            </div>

            <div className="space-y-4">
              {payment && (
                <div className="rounded-2xl bg-slate-50 p-4 text-sm">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">What the visitor sent</p>
                  <p className="font-display text-2xl font-bold text-ink">{peso(payment.amount)}</p>
                  <p className="text-slate-600">
                    {payment.method || "Method not given"}
                    {payment.reference_number ? ` · Ref ${payment.reference_number}` : ""} · {dateLabel(payment.proof_submitted_at)}
                  </p>
                  <div className="mt-2"><StatusBadge status={payment.status} /></div>
                  {payment.proof_rejection_reason && (
                    <p className="mt-2 text-rose-700">Previous proof rejected: {payment.proof_rejection_reason}</p>
                  )}
                </div>
              )}

              {reviewable && (
                <>
                  <div>
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-semibold text-slate-700">Amount you received (₱)</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={1}
                      step="0.01"
                      max={roomPrice}
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-lg font-semibold focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
                    />
                  </label>
                    <span className="mt-1.5 flex flex-wrap gap-1.5">
                      {[
                        payment ? { label: `Sent: ${peso(payment.amount)}`, value: Number(payment.amount) } : null,
                        fee > 0 && fee <= roomPrice ? { label: `Minimum: ${peso(fee)}`, value: fee } : null,
                        roomPrice > 0 ? { label: `Full: ${peso(roomPrice)}`, value: roomPrice } : null,
                      ]
                        .filter((chip): chip is { label: string; value: number } => chip !== null)
                        .filter((chip, i, all) => all.findIndex((c) => c.value === chip.value) === i)
                        .map((chip) => (
                          <button
                            key={chip.label}
                            type="button"
                            onClick={() => setAmount(chip.value.toFixed(2))}
                            className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-300 hover:bg-brand-50 hover:text-brand-800"
                          >
                            {chip.label}
                          </button>
                        ))}
                    </span>
                    {amount !== "" && !amountValid && (
                      <span className="mt-1 block text-sm text-rose-600">
                        Enter an amount above ₱0 and up to the room payment ({peso(roomPrice)}).
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold text-slate-600">Method</span>
                      <input value={method} onChange={(e) => setMethod(e.target.value)} maxLength={50} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none" />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold text-slate-600">Reference no.</span>
                      <input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none" />
                    </label>
                  </div>

                  <div className="rounded-2xl border border-brand-100 bg-brand-50/60 p-4 text-sm">
                    <div className="flex items-center justify-between"><span className="text-slate-600">Room payment</span><span className="font-semibold">{peso(roomPrice)}</span></div>
                    <div className="flex items-center justify-between"><span className="text-slate-600">Received now</span><span className="font-semibold">− {amountValid ? peso(numeric) : "—"}</span></div>
                    <div className="mt-1.5 flex items-center justify-between border-t border-brand-200 pt-1.5">
                      <span className="font-semibold text-brand-900">Remaining balance</span>
                      <span className="font-display text-lg font-bold text-brand-900">{amountValid ? peso(remaining) : "—"}</span>
                    </div>
                    {previewStatus && <div className="mt-1.5 text-right"><StatusBadge status={previewStatus} /></div>}
                  </div>

                  <p className="flex items-start gap-2 text-sm text-slate-600">
                    <UserPlus className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand-700" />
                    {isNewAccount
                      ? `Approving creates ${firstName}'s tenant account, emails the username and a temporary password to ${reservation.user.email}, and assigns Room ${reservation.room?.room_number}.`
                      : `${firstName} already has an account, so no new login is created. Room ${reservation.room?.room_number} is assigned and the payment recorded.`}
                  </p>
                </>
              )}

              {!reviewable && (
                <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
                  <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  {payment?.status === "rejected"
                    ? "This proof was sent back. You can approve once the visitor uploads a new one."
                    : "There's no payment proof to approve yet."}
                </p>
              )}
            </div>
          </div>
        )}

        {error && <p className="mt-4 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700" role="alert">{error}</p>}
      </Modal>

      <ImagePreviewModal
        open={zoom}
        onClose={() => setZoom(false)}
        imagePath={getProofImagePath(reservation.id)}
        title={`Payment proof — ${reservation.user.name}`}
      />
    </>
  );
}
