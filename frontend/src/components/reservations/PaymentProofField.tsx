import { X } from "lucide-react";
import { useRef } from "react";
import { validateImageFile } from "../../utils/imageValidation";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface PaymentProofFieldProps {
  file: File | null;
  previewUrl: string | null;
  error: string | null;
  onSelect: (file: File, previewUrl: string) => void;
  onError: (message: string) => void;
  onRemove: () => void;
  /** Help text under the empty field. */
  hint?: string;
}

/**
 * Shared required-proof file field: select, local preview, filename, size,
 * Replace and Remove controls. Used by both the new-reservation flow and
 * the resubmit-after-rejection flow so there is exactly one upload UI and
 * one validation path (validateImageFile) on the frontend.
 */
export function PaymentProofField({
  file,
  previewUrl,
  error,
  onSelect,
  onError,
  onRemove,
  hint = "JPG, PNG, or WEBP, up to 5MB. Please upload your payment proof before submitting your reservation.",
}: PaymentProofFieldProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    event.target.value = "";
    if (!selected) return;
    const validationError = validateImageFile(selected);
    if (validationError) {
      onError(validationError);
      return;
    }
    onSelect(selected, URL.createObjectURL(selected));
  }

  return (
    <div className="block text-sm">
      <span className="mb-1 block font-medium text-slate-700">
        Proof of Payment <span className="text-red-600">*</span>
      </span>

      {!file && (
        <input
          ref={fileInputRef}
          required
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleChange}
          className="w-full text-sm"
        />
      )}

      {file && previewUrl && (
        <div className="flex items-start gap-3 rounded-lg border border-slate-200 p-3">
          <img
            src={previewUrl}
            alt="Selected payment proof preview"
            className="h-20 w-20 flex-shrink-0 rounded-md border border-slate-200 object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-800">{file.name}</p>
            <p className="text-xs text-slate-500">{formatFileSize(file.size)}</p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Replace
              </button>
              <button
                type="button"
                onClick={onRemove}
                className="flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
              >
                <X className="h-3 w-3" aria-hidden="true" />
                Remove
              </button>
            </div>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleChange}
            className="hidden"
          />
        </div>
      )}

      {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
      {!file && !error && (
        <p className="mt-1 text-xs text-slate-500">{hint}</p>
      )}
    </div>
  );
}
