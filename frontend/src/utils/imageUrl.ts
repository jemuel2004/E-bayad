import { API_ORIGIN } from "../services/apiClient";

/**
 * Single place that turns a stored image path (or an already-absolute URL,
 * e.g. a Google avatar) into something an <img> tag can load. Every upload
 * gets a fresh UUID filename on the backend, so a genuinely new image
 * always has a new URL - no cache-busting query param is needed on top of
 * that.
 */
export function resolveImageUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return path.startsWith("http") ? path : `${API_ORIGIN}${path}`;
}
