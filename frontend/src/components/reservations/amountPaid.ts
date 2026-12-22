import { formatPeso, toCentavos } from "../../utils/money";

/** Null when the down payment amount is fine to submit, otherwise what's wrong with it. */
export function amountPaidError(value: string, maximum: number | null): string | null {
  const trimmed = value.trim();
  if (trimmed === "") return "Enter the amount you sent.";
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return "Use numbers only, with up to two decimals.";
  const centavos = toCentavos(trimmed);
  if (centavos <= 0) return "The amount must be more than ₱0.";
  if (maximum !== null && centavos > toCentavos(maximum)) {
    return `That's more than one month's rent for this room (${formatPeso(maximum)}).`;
  }
  return null;
}
