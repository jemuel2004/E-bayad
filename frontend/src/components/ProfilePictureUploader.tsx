import { isAxiosError } from "axios";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "./Avatar";
import { Button } from "./Button";
import { uploadProfilePicture, type AdminProfile } from "../services/adminSettingsService";
import { MAX_PROFILE_IMAGE_SIZE_BYTES, validateImageFile } from "../utils/imageValidation";

interface ProfilePictureUploaderProps {
  name: string;
  avatarUrl: string | null;
  onUploaded: (profile: AdminProfile) => void;
}

export function ProfilePictureUploader({ name, avatarUrl, onUploaded }: ProfilePictureUploaderProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setError(null);
    const validationError = validateImageFile(file, MAX_PROFILE_IMAGE_SIZE_BYTES);
    if (validationError) {
      setError(validationError);
      return;
    }
    setSelectedFile(file);
  }

  function handleCancel() {
    setSelectedFile(null);
    setError(null);
  }

  async function handleSave() {
    if (!selectedFile) return;
    setIsSaving(true);
    setError(null);
    try {
      const updated = await uploadProfilePicture(selectedFile);
      onUploaded(updated);
      setSelectedFile(null);
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setError(detail ?? "Upload failed. Please try again.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="flex items-center gap-4">
      {previewUrl ? (
        <img src={previewUrl} alt="Preview" className="h-14 w-14 flex-shrink-0 rounded-full object-cover" />
      ) : (
        <Avatar name={name} avatarUrl={avatarUrl} size="lg" />
      )}

      <div className="flex-1">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={handleFileChange}
        />
        {selectedFile ? (
          <div className="flex items-center gap-2">
            <Button type="button" onClick={handleSave} disabled={isSaving}>
              {isSaving ? "Saving..." : "Save Photo"}
            </Button>
            <Button type="button" variant="secondary" onClick={handleCancel} disabled={isSaving}>
              Cancel
            </Button>
          </div>
        ) : (
          <Button type="button" variant="secondary" onClick={() => fileInputRef.current?.click()}>
            Change Photo
          </Button>
        )}
        <p className="mt-2 text-xs text-slate-500">JPG, PNG, or WEBP. Max 2MB.</p>
        {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
      </div>
    </div>
  );
}
