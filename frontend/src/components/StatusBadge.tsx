const STATUS_STYLES: Record<string, string> = {
  available: "bg-emerald-50 text-emerald-700",
  approved: "bg-emerald-50 text-emerald-700",
  paid: "bg-emerald-50 text-emerald-700",
  verified: "bg-emerald-50 text-emerald-700",
  pending: "bg-amber-50 text-amber-700",
  unpaid: "bg-amber-50 text-amber-700",
  submitted: "bg-amber-50 text-amber-700",
  partially_paid: "bg-sky-50 text-sky-700",
  occupied: "bg-slate-100 text-slate-600",
  cancelled: "bg-slate-100 text-slate-600",
  archived: "bg-slate-100 text-slate-600",
  maintenance: "bg-amber-50 text-amber-700",
  inactive: "bg-amber-50 text-amber-700",
  partially_occupied: "bg-sky-50 text-sky-700",
  full: "bg-red-50 text-red-700",
  reserved: "bg-violet-50 text-violet-700",
  rejected: "bg-red-50 text-red-700",
  deactivated: "bg-red-50 text-red-700",
  overdue: "bg-red-50 text-red-700",
  failed: "bg-red-50 text-red-700",
  reversed: "bg-red-50 text-red-700",
  no_proof: "bg-slate-100 text-slate-500",
};

// Icons + text labels so status is never conveyed by color alone.
const STATUS_ICONS: Record<string, string> = {
  paid: "✓",
  verified: "✓",
  unpaid: "○",
  submitted: "○",
  partially_paid: "◐",
  partially_occupied: "◐",
  full: "⊘",
  reserved: "◔",
  inactive: "⏸",
  overdue: "⚠",
  failed: "⚠",
  reversed: "⚠",
  cancelled: "✕",
  rejected: "✕",
  no_proof: "○",
};

const STATUS_LABELS: Record<string, string> = {
  paid: "Fully Paid",
  partially_paid: "Partially Paid",
  partially_occupied: "Partially Occupied",
  submitted: "Submitted",
  verified: "Verified",
  rejected: "Rejected",
  no_proof: "No Proof",
};

export function StatusBadge({ status }: { status: string }) {
  const style = STATUS_STYLES[status] ?? "bg-slate-100 text-slate-600";
  const icon = STATUS_ICONS[status];
  const label = STATUS_LABELS[status] ?? status;
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-xs font-medium capitalize ${style}`}
    >
      {icon && <span aria-hidden="true">{icon}</span>}
      {label}
    </span>
  );
}
