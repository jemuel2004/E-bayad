import { Check } from "lucide-react";
import { useEffect } from "react";
import { createPortal } from "react-dom";

interface UploadSuccessToastProps {
  open: boolean;
  message?: string;
  onClose: () => void;
  durationMs?: number;
}

/**
 * Aesthetic success pop: animated check ring + label after a successful upload.
 */
export function UploadSuccessToast({
  open,
  message = "Successfully",
  onClose,
  durationMs = 2200,
}: UploadSuccessToastProps) {
  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(onClose, durationMs);
    return () => window.clearTimeout(id);
  }, [open, durationMs, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[120] flex items-center justify-center p-4">
      <div className="upload-success-pop flex flex-col items-center gap-3 rounded-3xl bg-white/95 px-10 py-8 shadow-2xl ring-1 ring-brand-100 backdrop-blur-md">
        <span className="upload-success-ring relative flex h-16 w-16 items-center justify-center rounded-full bg-brand-50">
          <span className="upload-success-ring-spin absolute inset-0 rounded-full border-2 border-brand-200 border-t-brand-600" />
          <Check
            className="upload-success-check relative z-10 text-brand-700"
            size={32}
            strokeWidth={2.75}
          />
        </span>
        <p className="font-display text-base font-semibold tracking-tight text-ink">{message}</p>
      </div>
    </div>,
    document.body,
  );
}
