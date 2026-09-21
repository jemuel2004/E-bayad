import { Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useState } from "react";
import { fetchAuthenticatedImageUrl } from "../utils/authenticatedImage";
import { Modal } from "./Modal";

interface ImagePreviewModalProps {
  open: boolean;
  onClose: () => void;
  /** API path (relative to the API base URL) the image is fetched from,
   * e.g. `/reservations/9/proof-image`. Fetched via the authenticated
   * client so the Authorization header is attached - never a raw <img
   * src>, since the backend does not serve this file publicly. */
  imagePath: string | null;
  title?: string;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const SCALE_STEP = 0.5;

/**
 * Single shared, secure image preview: fetches the image as an
 * authenticated blob (never downloads automatically, never a public URL),
 * and offers Zoom In / Zoom Out / Reset / Open Full Size / Close controls.
 */
export function ImagePreviewModal({ open, onClose, imagePath, title }: ImagePreviewModalProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    if (!open || !imagePath) return;
    setError(null);
    setScale(1);
    let cancelled = false;
    let objectUrl: string | null = null;

    fetchAuthenticatedImageUrl(imagePath)
      .then((url) => {
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        objectUrl = url;
        setBlobUrl(url);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load this image. It may have been removed.");
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setBlobUrl(null);
    };
  }, [open, imagePath]);

  if (!open) return null;

  return (
    <Modal open={open} onClose={onClose} title={title ?? "Payment Proof"} size="lg">
      <div className="flex flex-col items-center gap-4">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(MIN_SCALE, s - SCALE_STEP))}
            disabled={!blobUrl || scale <= MIN_SCALE}
            aria-label="Zoom out"
            title="Zoom out"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ZoomOut className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="w-14 text-center text-sm text-slate-600">{Math.round(scale * 100)}%</span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(MAX_SCALE, s + SCALE_STEP))}
            disabled={!blobUrl || scale >= MAX_SCALE}
            aria-label="Zoom in"
            title="Zoom in"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ZoomIn className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setScale(1)}
            disabled={!blobUrl || scale === 1}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Reset Zoom
          </button>
          <button
            type="button"
            onClick={() => blobUrl && window.open(blobUrl, "_blank", "noopener,noreferrer")}
            disabled={!blobUrl}
            aria-label="Open full size in a new tab"
            title="Open Full Size"
            className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-sm text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Maximize2 className="h-4 w-4" aria-hidden="true" />
            Open Full Size
          </button>
        </div>

        <div className="flex h-[60vh] w-full items-center justify-center overflow-auto rounded-lg border border-slate-200 bg-slate-50">
          {error && <p className="px-4 text-sm text-red-600">{error}</p>}
          {!error && !blobUrl && <p className="text-sm text-slate-500">Loading image...</p>}
          {!error && blobUrl && (
            <img
              src={blobUrl}
              alt="Payment proof"
              className="max-h-full max-w-full object-contain transition-transform duration-150"
              style={{ transform: `scale(${scale})` }}
            />
          )}
        </div>
      </div>
    </Modal>
  );
}
