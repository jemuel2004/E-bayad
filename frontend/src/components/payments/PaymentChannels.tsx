import { Check, Copy, Landmark, Smartphone, Wallet } from "lucide-react";
import { useState } from "react";
import { useSiteSettings } from "../../context/SiteSettingsContext";
import { resolveImageUrl } from "../../utils/imageUrl";

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard
          ?.writeText(value.replace(/\s+/g, ""))
          .then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
          })
          .catch(() => undefined);
      }}
      aria-label={`Copy ${label}`}
      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50"
    >
      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

function Channel({
  icon: Icon,
  title,
  name,
  number,
  tone,
  children,
}: {
  icon: typeof Wallet;
  title: string;
  name: string;
  number: string;
  tone: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-2">
        <span className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${tone}`}>
          <Icon className="h-4 w-4" />
        </span>
        <p className="font-semibold text-ink">{title}</p>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-bold tracking-wide text-ink">{number}</p>
          {name && <p className="truncate text-sm text-slate-500">{name}</p>}
        </div>
        <CopyButton value={number} label={`${title} number`} />
      </div>
      {children}
    </div>
  );
}

/** Where to send money - the Admin's configured channels (Settings > Payment methods). */
export function PaymentChannels() {
  const { settings } = useSiteSettings();
  const p = settings?.payment;
  const [qrOpen, setQrOpen] = useState(false);

  if (!p) return null;
  const hasAny = Boolean(p.gcash_number || p.maya_number || p.bank_account_number);

  return (
    <div className="space-y-3">
      {!hasAny && (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          The admin hasn't added the payment account details yet. Message the admin to ask where to send your payment.
        </p>
      )}
      {p.gcash_number && (
        <Channel icon={Smartphone} title="GCash" name={p.gcash_name} number={p.gcash_number} tone="bg-blue-50 text-blue-600">
          {p.gcash_qr_url && (
            <button type="button" onClick={() => setQrOpen((v) => !v)} className="mt-3 w-full text-left">
              <img
                src={resolveImageUrl(p.gcash_qr_url) ?? ""}
                alt="GCash QR code"
                className={`mx-auto rounded-xl border border-slate-200 bg-white object-contain transition-all ${qrOpen ? "w-full max-w-xs" : "h-28 w-28"}`}
              />
              <span className="mt-1 block text-center text-xs text-slate-500">
                {qrOpen ? "Tap to shrink" : "Tap to enlarge · scan with GCash"}
              </span>
            </button>
          )}
        </Channel>
      )}
      {p.maya_number && (
        <Channel icon={Wallet} title="Maya" name={p.maya_name} number={p.maya_number} tone="bg-emerald-50 text-emerald-600" />
      )}
      {p.bank_account_number && (
        <Channel
          icon={Landmark}
          title={p.bank_name ? `Bank transfer · ${p.bank_name}` : "Bank transfer"}
          name={p.bank_account_name}
          number={p.bank_account_number}
          tone="bg-violet-50 text-violet-600"
        />
      )}
      {p.instructions && (
        <p className="whitespace-pre-line rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-600">{p.instructions}</p>
      )}
    </div>
  );
}
