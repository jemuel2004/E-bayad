export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
export const MAX_PROFILE_IMAGE_SIZE_BYTES = 2 * 1024 * 1024;

export function validateImageFile(
  file: File,
  maxSizeBytes: number = MAX_IMAGE_SIZE_BYTES
): string | null {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return "Only JPEG, PNG, or WEBP images are allowed.";
  }
  if (file.size > maxSizeBytes) {
    return `Image must be smaller than ${Math.round(maxSizeBytes / (1024 * 1024))}MB.`;
  }
  return null;
}
