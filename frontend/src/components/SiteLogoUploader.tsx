import { isAxiosError } from "axios";
import { useCallback, useRef, useState } from "react";
import { useBranding } from "../context/BrandingContext";
import { API_ORIGIN } from "../services/apiClient";
import { resetSiteLogo, uploadSiteLogo } from "../services/adminSettingsService";
import { MAX_PROFILE_IMAGE_SIZE_BYTES, validateImageFile } from "../utils/imageValidation";
import { Button } from "./Button";
import { ImageCropModal } from "./ImageCropModal";
import { UploadSuccessToast } from "./UploadSuccessToast";

const DEFAULT_PREVIEW = "/ebayad-logo.svg";

export function SiteLogoUploader() {
  const { customLogoUrl, setCustomLogoUrl } = useBranding();
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSuccess, setShowSuccess] = useState(false);
  const [successMessage, setSuccessMessage] = useState("Successfully");
  const [isResetting, setIsResetting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentSrc = customLogoUrl
    ? customLogoUrl.startsWith("http")
      ? customLogoUrl
      : `${API_ORIGIN}${customLogoUrl}`
    : DEFAULT_PREVIEW;

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(null);
    setShowSuccess(false);
    const validationError = validateImageFile(file, MAX_PROFILE_IMAGE_SIZE_BYTES);
    if (validationError) {
      setError(validationError);
      return;
    }
    setCropSrc(URL.createObjectURL(file));
  }

  function closeCropper() {
    setCropSrc((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }

  const handleCroppedSave = useCallback(
    async (file: File) => {
      setError(null);
      try {
        const updated = await uploadSiteLogo(file);
        setCustomLogoUrl(updated.logo_url);
        setCropSrc((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return null;
        });
        setSuccessMessage("Successfully");
        setShowSuccess(true);
      } catch (err) {
        const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
        throw new Error(
          typeof detail === "string" ? detail : "Upload failed. Please try again.",
        );
      }
    },
    [setCustomLogoUrl],
  );

  async function handleReset() {
    setIsResetting(true);
    setError(null);
    setShowSuccess(false);
    try {
      await resetSiteLogo();
      setCustomLogoUrl(null);
      setSuccessMessage("Successfully");
      setShowSuccess(true);
    } catch {
      setError("Could not reset the logo. Please try again.");
    } finally {
      setIsResetting(false);
    }
  }

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <img
          src={currentSrc}
          alt="Site logo preview"
          className="h-20 w-20 flex-shrink-0 rounded-full object-cover shadow-sm ring-1 ring-brand-100 transition-transform duration-300 hover:scale-105"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-slate-600">
            This logo appears in the navbar, sidebar, login page, and footer. Crop it as a circle
            before saving — corners stay transparent, no white box.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={handleFileChange}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={() => fileInputRef.current?.click()}>
              Upload logo
            </Button>
            {customLogoUrl && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => void handleReset()}
                disabled={isResetting}
              >
                {isResetting ? "Resetting..." : "Use default"}
              </Button>
            )}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            JPG, PNG, or WEBP. Max 2MB. Circle crop with transparent edges.
          </p>
          {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
        </div>
      </div>

      {cropSrc && (
        <ImageCropModal
          open
          imageSrc={cropSrc}
          title="Crop site logo"
          aspect={1}
          circular
          onCancel={closeCropper}
          onConfirm={handleCroppedSave}
        />
      )}

      <UploadSuccessToast
        open={showSuccess}
        message={successMessage}
        onClose={() => setShowSuccess(false)}
      />
    </>
  );
}
