import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Cropper, { type Area } from "react-easy-crop";
import "react-easy-crop/react-easy-crop.css";
import { X } from "lucide-react";
import { Button } from "./Button";
import { getCroppedImageFile } from "../utils/cropImage";
import { acquireModalLock, releaseModalLock } from "../utils/modalLock";

interface ImageCropModalProps {
  open: boolean;
  imageSrc: string;
  title?: string;
  aspect?: number;
  circular?: boolean;
  onCancel: () => void;
  onConfirm: (file: File) => void | Promise<void>;
}

/**
 * Instagram-style crop, portaled above the whole app (same stacking as Modal).
 */
export function ImageCropModal({
  open,
  imageSrc,
  title = "Crop photo",
  aspect = 1,
  circular = true,
  onCancel,
  onConfirm,
}: ImageCropModalProps) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedArea, setCroppedArea] = useState<Area | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isProcessingRef = useRef(isProcessing);
  isProcessingRef.current = isProcessing;
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    if (!open) return;
    const onEscape = () => {
      if (!isProcessingRef.current) onCancelRef.current();
    };
    acquireModalLock(onEscape);
    return () => {
      releaseModalLock(onEscape);
    };
  }, [open]);

  const onCropComplete = useCallback((_: Area, croppedAreaPixels: Area) => {
    setCroppedArea(croppedAreaPixels);
  }, []);

  async function handleConfirm() {
    if (!croppedArea) return;
    setIsProcessing(true);
    setError(null);
    try {
      const file = await getCroppedImageFile(imageSrc, croppedArea, { circular });
      await onConfirm(file);
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Could not save this photo. Please try again.";
      setError(message);
    } finally {
      setIsProcessing(false);
    }
  }

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="modal-root fixed inset-0 z-[110] flex items-center justify-center p-4 sm:p-6">
      <div className="modal-backdrop absolute inset-0 bg-ink/55 backdrop-blur-[2px]" aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="modal-panel relative flex w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-brand-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-ink">{title}</h2>
            <p className="text-xs text-slate-500">
              Drag to reposition · zoom with the slider · circle crop
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isProcessing}
            aria-label="Close"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        <div className="relative h-72 w-full bg-slate-950 sm:h-80">
          <Cropper
            image={imageSrc}
            crop={crop}
            zoom={zoom}
            aspect={aspect}
            cropShape={circular ? "round" : "rect"}
            showGrid={!circular}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={onCropComplete}
            objectFit="contain"
          />
        </div>

        <div className="space-y-4 px-5 py-4">
          <label className="block">
            <span className="mb-2 flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Zoom</span>
              <span>{Math.round(zoom * 100)}%</span>
            </span>
            <input
              type="range"
              min={1}
              max={3}
              step={0.01}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="h-2 w-full cursor-pointer appearance-none rounded-full bg-brand-100 accent-brand-600"
            />
          </label>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onCancel} disabled={isProcessing}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleConfirm()} disabled={isProcessing}>
              {isProcessing ? "Saving..." : "Save photo"}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
