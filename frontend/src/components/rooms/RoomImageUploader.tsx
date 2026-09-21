import { RotateCcw, Star, X } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "../Button";
import { getApiErrorMessage } from "../../utils/errorMessage";
import { resolveImageUrl } from "../../utils/imageUrl";
import { validateImageFile } from "../../utils/imageValidation";
import {
  deleteRoomImage,
  setPrimaryImage,
  type RoomImage,
} from "../../services/roomService";

export type StagedImageStatus = "ready" | "uploading" | "uploaded" | "failed";

export interface StagedImage {
  localId: string;
  file: File;
  previewUrl: string;
  status: StagedImageStatus;
  error?: string;
  uploadedImage?: RoomImage;
  isPrimaryCandidate: boolean;
}

export function createStagedImage(file: File): StagedImage {
  return {
    localId: crypto.randomUUID(),
    file,
    previewUrl: URL.createObjectURL(file),
    status: "ready",
    isPrimaryCandidate: false,
  };
}

const STATUS_LABEL: Record<StagedImageStatus, string> = {
  ready: "Ready to Upload",
  uploading: "Uploading...",
  uploaded: "Uploaded",
  failed: "Upload Failed",
};

const STATUS_CLASS: Record<StagedImageStatus, string> = {
  ready: "bg-slate-100 text-slate-600",
  uploading: "bg-sky-50 text-sky-700",
  uploaded: "bg-emerald-50 text-emerald-700",
  failed: "bg-red-50 text-red-700",
};

interface RoomImageUploaderProps {
  /** null in Add Room before the first Save - existing-image actions never
   * apply yet since none exist. Always a real id in Edit Room. */
  roomId: number | null;
  existingImages: RoomImage[];
  onExistingImagesChange: (images: RoomImage[]) => void;
  stagedImages: StagedImage[];
  onStagedImagesChange: (staged: StagedImage[]) => void;
  onRetryStaged: (localId: string) => void;
  /** Disabled while the room/image save is in flight, to prevent editing
   * selections mid-submit and to prevent duplicate uploads. */
  disabled: boolean;
}

export function RoomImageUploader({
  roomId,
  existingImages,
  onExistingImagesChange,
  stagedImages,
  onStagedImagesChange,
  onRetryStaged,
  disabled,
}: RoomImageUploaderProps) {
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;

    setError(null);
    const validFiles: StagedImage[] = [];
    for (const file of files) {
      const validationError = validateImageFile(file);
      if (validationError) {
        setError(validationError);
        continue;
      }
      validFiles.push(createStagedImage(file));
    }
    if (validFiles.length === 0) return;

    // First image selected overall (no existing images, nothing staged
    // yet) defaults to primary so a brand-new room always has one, without
    // forcing the Admin to make an extra click for the common case.
    const noPrimaryYet =
      existingImages.length === 0 && !stagedImages.some((s) => s.isPrimaryCandidate);
    if (noPrimaryYet) {
      validFiles[0].isPrimaryCandidate = true;
    }

    onStagedImagesChange([...stagedImages, ...validFiles]);
  }

  function handleRemoveStaged(localId: string) {
    const target = stagedImages.find((s) => s.localId === localId);
    if (target) URL.revokeObjectURL(target.previewUrl);
    const remaining = stagedImages.filter((s) => s.localId !== localId);
    // If the removed image was the chosen primary, hand the slot to the
    // next available staged image so a primary is never silently lost.
    if (target?.isPrimaryCandidate && remaining.length > 0 && existingImages.length === 0) {
      remaining[0] = { ...remaining[0], isPrimaryCandidate: true };
    }
    onStagedImagesChange(remaining);
  }

  function handleSetStagedPrimary(localId: string) {
    onStagedImagesChange(
      stagedImages.map((s) => ({ ...s, isPrimaryCandidate: s.localId === localId }))
    );
  }

  async function handleDeleteExisting(imageId: number) {
    if (roomId === null) return;
    try {
      await deleteRoomImage(roomId, imageId);
      onExistingImagesChange(existingImages.filter((img) => img.id !== imageId));
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not delete image. Please try again."));
    }
  }

  async function handleSetExistingPrimary(imageId: number) {
    if (roomId === null) return;
    try {
      await setPrimaryImage(roomId, imageId);
      onExistingImagesChange(
        existingImages.map((img) => ({ ...img, is_primary: img.id === imageId }))
      );
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not update primary image. Please try again."));
    }
  }

  const hasAnyImages = existingImages.length > 0 || stagedImages.length > 0;

  return (
    <div>
      {hasAnyImages && (
        <div className="grid grid-cols-3 gap-3">
          {existingImages.map((image) => {
            const url = resolveImageUrl(image.file_path);
            return (
              <div key={`existing-${image.id}`} className="relative rounded-lg border border-slate-200 p-1">
                {url && <img src={url} alt="" className="h-20 w-full rounded object-cover" />}
                {image.is_primary && (
                  <span className="absolute left-1 top-1 rounded bg-brand-600 px-1.5 py-0.5 text-[10px] font-medium text-white">
                    Primary
                  </span>
                )}
                <div className="mt-1 flex items-center justify-between gap-1">
                  {!image.is_primary && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => handleSetExistingPrimary(image.id)}
                      aria-label="Set as primary image"
                      title="Set as primary image"
                      className="flex items-center gap-0.5 text-[11px] text-brand-700 hover:underline disabled:opacity-50"
                    >
                      <Star className="h-3 w-3" aria-hidden="true" />
                      Set primary
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleDeleteExisting(image.id)}
                    aria-label="Remove image"
                    title="Remove image"
                    className="ml-auto text-[11px] text-red-600 hover:underline disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })}

          {stagedImages.map((staged) => (
            <div key={staged.localId} className="relative rounded-lg border border-slate-200 p-1">
              <img
                src={staged.previewUrl}
                alt=""
                className="h-20 w-full rounded object-cover"
              />
              {staged.isPrimaryCandidate && (
                <span className="absolute left-1 top-1 rounded bg-brand-600 px-1.5 py-0.5 text-[10px] font-medium text-white">
                  Primary
                </span>
              )}
              <span
                className={`mt-1 block rounded px-1.5 py-0.5 text-center text-[10px] font-medium ${STATUS_CLASS[staged.status]}`}
              >
                {STATUS_LABEL[staged.status]}
              </span>
              <div className="mt-1 flex items-center justify-between gap-1">
                {!staged.isPrimaryCandidate && staged.status !== "failed" && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleSetStagedPrimary(staged.localId)}
                    aria-label="Set as primary image"
                    title="Set as primary image"
                    className="flex items-center gap-0.5 text-[11px] text-brand-700 hover:underline disabled:opacity-50"
                  >
                    <Star className="h-3 w-3" aria-hidden="true" />
                    Set primary
                  </button>
                )}
                {staged.status === "failed" && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onRetryStaged(staged.localId)}
                    aria-label="Retry upload"
                    title="Retry upload"
                    className="flex items-center gap-0.5 text-[11px] text-brand-700 hover:underline disabled:opacity-50"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    Retry
                  </button>
                )}
                {(staged.status === "ready" || staged.status === "failed") && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleRemoveStaged(staged.localId)}
                    aria-label="Remove selected image"
                    title="Remove selected image"
                    className="ml-auto flex items-center gap-0.5 text-[11px] text-red-600 hover:underline disabled:opacity-50"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                    Remove
                  </button>
                )}
              </div>
              {staged.error && <p className="mt-1 text-[10px] text-red-600">{staged.error}</p>}
            </div>
          ))}
        </div>
      )}

      <div className={hasAnyImages ? "mt-3" : ""}>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={handleFileChange}
        />
        <Button
          type="button"
          variant="secondary"
          disabled={disabled}
          onClick={() => fileInputRef.current?.click()}
          aria-label="Upload Images"
          title="Upload Images"
        >
          Upload Images
        </Button>
        <p className="mt-1 text-xs text-slate-500">JPG, PNG, or WEBP, up to 5MB each.</p>
      </div>

      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
