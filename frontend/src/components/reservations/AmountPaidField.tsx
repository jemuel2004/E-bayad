import { formatPeso, toCentavos } from "../../utils/money";
import { amountPaidError } from "./amountPaid";

interface AmountPaidFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** The configured down payment - guidance only, the admin decides. */
  minimum: number | null;
  /** The room's monthly rent: you can't send more than that. */
  maximum: number | null;
  showErrors: boolean;
}

/**
 * "Amount you paid" for the reservation down payment. Visitors enter what
 * they actually sent; the admin confirms the amount received when approving.
 */
export function AmountPaidField({ value, onChange, minimum, maximum, showErrors }: AmountPaidFieldProps) {
  const error = amountPaidError(value, maximum);
  const belowMinimum =
    !error && minimum !== null && minimum > 0 && toCentavos(value) < toCentavos(minimum);

  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-slate-700">Amount you paid</span>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-500">₱</span>
        <input
          inputMode="decimal"
          value={value}
          onChange={(e) => {
            const raw = e.target.value.replace(/,/g, "");
            if (raw === "" || /^\d*\.?\d{0,2}$/.test(raw)) onChange(raw);
          }}
          aria-invalid={showErrors && Boolean(error)}
          className={`w-full rounded-lg border px-3 py-2 pl-7 text-base font-semibold ${
            showErrors && error ? "border-rose-400" : "border-slate-300"
          }`}
        />
      </div>
      {showErrors && error ? (
        <span className="mt-1 block text-sm text-rose-600">{error}</span>
      ) : belowMinimum && minimum !== null ? (
        <span className="mt-1 block text-sm text-amber-700">
          That's less than the {formatPeso(minimum)} minimum. The admin may ask you to pay the rest before approving.
        </span>
      ) : (
        <span className="mt-1 block text-sm text-slate-500">
          {minimum !== null ? `Minimum down payment ${formatPeso(minimum)}` : "Enter the exact amount you sent"}
          {maximum !== null && `. You can pay more, up to ${formatPeso(maximum)} (one month's rent).`}
        </span>
      )}
    </label>
  );
}
