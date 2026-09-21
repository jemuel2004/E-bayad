import { apiClient } from "../services/apiClient";

/**
 * Fetches a protected image through the authenticated API client (so the
 * Authorization header is attached) and returns a local blob: URL for
 * display. Used anywhere an image is served from an endpoint that isn't a
 * public static mount - e.g. reservation payment proof.
 */
export async function fetchAuthenticatedImageUrl(path: string): Promise<string> {
  const response = await apiClient.get<Blob>(path, { responseType: "blob" });
  return URL.createObjectURL(response.data);
}
