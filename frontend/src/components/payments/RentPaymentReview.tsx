import { CheckCircle2, Clock3, Copy, Inbox, Maximize2, XCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  listRentSubmissions,
  notifyRentPaymentsChanged,
  rejectRentSubmission,
  verifyRentSubmission,
  type RentPaymentStatus,
  type RentPaymentSubmission,
} from "../../services/rentPaymentService";
import { fetchAuthenticatedImageUrl } from "../../utils/authenticatedImage";
import { getApiErrorMessage } from "../../utils/errorMessage";
import { Avatar } from "../Avatar";
import { Button } from "../Button";
import { EmptyState } from "../EmptyState";
import { ImagePreviewModal } from "../ImagePreviewModal";
import { LoadingSpinner } from "../LoadingSpinner";
import { Modal } from "../Modal";
import { StatusBadge } from "../StatusBadge";

function peso(amount: number | string): string {
  return `₱${Number(amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

function period(s: RentPaymentSubmission): string {
  return new Date(s.billing_year, s.billing_month - 1, 1).toLocaleString("en-PH", { month: "long", year: "numeric" });
}

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

const QUICK_REASONS = [
  "The screenshot is unclear",
  "Reference number doesn't match",
  "Payment not received in our account",
  "Amount is different from the receipt",
];

function ReviewModal({
  submission,
  onClose,
  onDone,
}: {
  submission: RentPaymentSubmission | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [mode, setMode] = useState<"review" | "reject" | "partial">("review");
  const [reason, setReason] = useState("");
  const [partial, setPartial] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!submission) return;
    setMode("review");
    setReason("");
    setPartial("");
    setError(null);
    setImageError(false);
    let cancelled = false;
    let objectUrl: string | null = null;
    fetchAuthenticatedImageUrl(submission.proof_url)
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
  }, [submission]);

  if (!submission) return null;
  const reviewable = submission.status === "submitted";

  async function act(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      notifyRentPaymentsChanged();
      onDone(message);
    } catch (err) {
      setError(getApiErrorMessage(err, "That didn't work. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  const client = submission.client;

  return (
    <Modal
      open
      onClose={onClose}
      title="Review online payment"
      size="lg"
      closeOnBackdrop={!busy}
      footer={
        reviewable ? (
          mode === "reject" ? (
            <>
              <Button variant="secondary" onClick={() => setMode("review")} disabled={busy}>Back</Button>
              <Button
                variant="danger"
                disabled={busy || !reason.trim()}
                onClick={() => void act(() => rejectRentSubmission(submission.id, reason.trim()), `Payment from ${client?.name ?? "the client"} was rejected. They've been notified.`)}
              >
                {busy ? "Rejecting…" : "Reject payment"}
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setMode("reject")} disabled={busy}>
                <XCircle size={16} /> Reject
              </Button>
              <Button
                disabled={busy || (mode === "partial" && !(Number(partial) > 0))}
                onClick={() =>
                  void act(
                    () => verifyRentSubmission(submission.id, mode === "partial" ? Number(partial).toFixed(2) : undefined),
                    `${mode === "partial" ? peso(partial) : peso(submission.amount)} from ${client?.name ?? "the client"} was verified and recorded.`,
                  )
                }
              >
                <CheckCircle2 size={16} /> {busy ? "Verifying…" : mode === "partial" ? `Verify ${partial ? peso(partial) : ""}` : "Verify & record payment"}
              </Button>
            </>
          )
        ) : undefined
      }
    >
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="relative flex min-h-[18rem] items-center justify-center overflow-hidden rounded-2xl bg-slate-100">
          {imageUrl ? (
            <>
              <img src={imageUrl} alt="Payment receipt screenshot" className="max-h-[60vh] w-full object-contain" />
              <button type="button" onClick={() => setZoom(true)} className="absolute right-2 top-2 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-sm font-semibold text-ink shadow">
                <Maximize2 className="h-4 w-4" /> Zoom
              </button>
            </>
          ) : imageError ? (
            <p className="text-sm text-rose-600">Couldn't load the screenshot.</p>
          ) : (
            <LoadingSpinner label="Loading receipt…" />
          )}
        </div>

        <div className="space-y-4">
          {client && (
            <div className="flex items-center gap-3">
              <Avatar name={client.name} avatarUrl={client.avatar_url} size="md" />
              <div className="min-w-0">
                <p className="truncate font-semibold text-ink">{client.name}</p>
                <p className="text-sm text-slate-500">{client.room_number ? `Room ${client.room_number}` : "No room"}</p>
              </div>
            </div>
          )}
          <dl className="space-y-2.5 rounded-2xl bg-slate-50 p-4 text-sm">
            <div className="flex justify-between gap-2"><dt className="text-slate-500">For</dt><dd className="text-right font-semibold text-ink">{period(submission)} rent</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-slate-500">Bill amount</dt><dd className="font-semibold text-ink">{peso(submission.amount_due)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-slate-500">Amount sent</dt><dd className="font-display text-lg font-bold text-brand-800">{peso(submission.amount)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-slate-500">Method</dt><dd className="font-semibold text-ink">{submission.method}</dd></div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500">Reference</dt>
              <dd className="flex items-center gap-1 font-mono font-semibold text-ink">
                {submission.reference_number}
                {submission.reference_number && (
                  <button type="button" onClick={() => void navigator.clipboard?.writeText(submission.reference_number ?? "")} aria-label="Copy reference number" className="text-slate-400 hover:text-brand-700">
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                )}
              </dd>
            </div>
            <div className="flex justify-between gap-2"><dt className="text-slate-500">Sent</dt><dd className="text-ink">{when(submission.created_at)}</dd></div>
          </dl>
          {submission.note && (
            <p className="rounded-2xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
              <span className="font-semibold">Note: </span>
              {submission.note}
            </p>
          )}
          {!reviewable && (
            <div className="space-y-1 text-sm">
              <StatusBadge status={submission.status} />
              {submission.reviewed_by_name && (
                <p className="text-slate-500">By {submission.reviewed_by_name}{submission.reviewed_at ? ` · ${when(submission.reviewed_at)}` : ""}</p>
              )}
              {submission.rejection_reason && <p className="text-rose-700">Reason: {submission.rejection_reason}</p>}
            </div>
          )}

          {reviewable && mode === "review" && (
            <p className="text-sm text-slate-500">
              Check that the reference number appears in your {submission.method} history before verifying.{" "}
              <button type="button" onClick={() => setMode("partial")} className="font-semibold text-brand-700 hover:underline">
                Received a different amount?
              </button>
            </p>
          )}
          {reviewable && mode === "partial" && (
            <div>
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-slate-700">Amount actually received (₱)</span>
              <input
                type="number"
                min={1}
                step="0.01"
                max={Number(submission.amount)}
                value={partial}
                onChange={(e) => setPartial(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-[0.95rem] focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
              />
            </label>
              <button type="button" onClick={() => setMode("review")} className="mt-1 text-sm text-slate-500 hover:underline">Cancel</button>
            </div>
          )}
          {reviewable && mode === "reject" && (
            <div>
              <p className="mb-2 text-sm font-semibold text-slate-700">Why is it being rejected?</p>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {QUICK_REASONS.map((r) => (
                  <button key={r} type="button" onClick={() => setReason(r)} className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${reason === r ? "bg-rose-600 text-white ring-rose-600" : "text-slate-600 ring-slate-300 hover:bg-slate-50"}`}>
                    {r}
                  </button>
                ))}
              </div>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={500}
                rows={3}
                placeholder="The tenant will see this message."
                className="w-full resize-none rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-rose-400 focus:outline-none focus:ring-4 focus:ring-rose-100"
              />
            </div>
          )}
          {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        </div>
      </div>

      <ImagePreviewModal open={zoom} onClose={() => setZoom(false)} imagePath={submission.proof_url} title="Payment receipt" />
    </Modal>
  );
}

const STATUS_TABS: { id: RentPaymentStatus; label: string; icon: typeof Clock3 }[] = [
  { id: "submitted", label: "To verify", icon: Clock3 },
  { id: "verified", label: "Verified", icon: CheckCircle2 },
  { id: "rejected", label: "Rejected", icon: XCircle },
];

/** Admin list of payments tenants sent online, with the review dialog. */
export function OnlinePaymentsPanel({ onChanged }: { onChanged: () => void }) {
  const [status, setStatus] = useState<RentPaymentStatus>("submitted");
  const [items, setItems] = useState<RentPaymentSubmission[] | null>(null);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<RentPaymentSubmission | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(() => {
    setItems(null);
    listRentSubmissions(status)
      .then((data) => {
        setItems(data.items);
        setError(false);
      })
      .catch(() => setError(true));
  }, [status]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(id);
  }, [toast]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        {STATUS_TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setStatus(id)}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition ${status === id ? "bg-brand-600 text-white shadow-sm" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {toast && (
        <p className="mb-4 flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-[0.95rem] text-emerald-800 ring-1 ring-emerald-200" role="status">
          <CheckCircle2 className="h-5 w-5" /> {toast}
        </p>
      )}

      {error && <EmptyState title="Couldn't load online payments" description="Please try again." action={<Button onClick={load}>Retry</Button>} />}
      {!error && items === null && <LoadingSpinner label="Loading…" />}
      {!error && items !== null && items.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-3xl border border-dashed border-slate-300 bg-white/60 px-6 py-14 text-center">
          <Inbox className="h-10 w-10 text-slate-300" />
          <p className="font-display text-lg font-semibold text-ink">
            {status === "submitted" ? "Nothing to verify" : status === "verified" ? "No verified payments yet" : "No rejected payments"}
          </p>
          <p className="max-w-sm text-sm text-slate-500">
            {status === "submitted" ? "When tenants pay online with GCash, Maya or bank transfer, their receipts appear here for you to check." : ""}
          </p>
        </div>
      )}
      {!error && items && items.length > 0 && (
        <ul className="grid gap-3 md:grid-cols-2">
          {items.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => setSelected(s)}
                className="flex w-full items-center gap-4 rounded-3xl border border-slate-200/80 bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md"
              >
                <Avatar name={s.client?.name ?? "Client"} avatarUrl={s.client?.avatar_url} size="md" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink">{s.client?.name}</span>
                  <span className="block truncate text-sm text-slate-500">
                    {s.client?.room_number ? `Room ${s.client.room_number} · ` : ""}
                    {period(s)} · {s.method}
                  </span>
                  <span className="block text-xs text-slate-400">{when(s.created_at)}</span>
                </span>
                <span className="text-right">
                  <span className="block font-display text-lg font-bold text-ink">{peso(s.amount)}</span>
                  {s.status === "submitted" ? (
                    <span className="text-sm font-semibold text-brand-700">Review →</span>
                  ) : (
                    <StatusBadge status={s.status} />
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <ReviewModal
        submission={selected}
        onClose={() => setSelected(null)}
        onDone={(message) => {
          setSelected(null);
          setToast(message);
          load();
          onChanged();
        }}
      />
    </div>
  );
}
