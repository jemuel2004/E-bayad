/** Peso amount with two decimals, e.g. "₱1,250.00". Accepts API decimal strings. */
export function formatPeso(value: string | number | null | undefined): string {
  const n = Number(value ?? 0);
  return `₱${(Number.isFinite(n) ? n : 0).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Peso math without floating-point drift: work in whole centavos. */
export function toCentavos(value: string | number | null | undefined): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function fromCentavos(centavos: number): number {
  return centavos / 100;
}

/**
 * Today's date as YYYY-MM-DD in the viewer's own timezone. (toISOString()
 * would give UTC - in the Philippines that is still "yesterday" until 8 AM.)
 */
export function localTodayIso(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
}

/** "Nov 23, 2026" from a YYYY-MM-DD string, without timezone shifting. */
export function formatDateOnly(value: string | null | undefined): string {
  if (!value) return "—";
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return value;
  return new Date(y, m - 1, d).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
}

export type PaymentProgress = "unpaid" | "partially_paid" | "paid";

/** Unpaid / Partially Paid / Fully Paid from a total and what has been paid. */
export function paymentProgress(total: string | number, paid: string | number): PaymentProgress {
  const t = toCentavos(total);
  const p = toCentavos(paid);
  if (p <= 0) return "unpaid";
  if (t > 0 && p >= t) return "paid";
  return "partially_paid";
}

/** "Nov 23, 2026, 3:28 AM" from an ISO date-time. */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString("en-PH", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })
    : value;
}
