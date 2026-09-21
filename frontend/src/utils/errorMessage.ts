import { isAxiosError } from "axios";

/**
 * Turns a caught error from an auth-related API call into one safe,
 * user-friendly message.
 *
 * The backend already sends a deliberate, specific `detail` string for the
 * auth status codes it controls (401 "Invalid username or password.", 403
 * "Account is inactive.", 404 "Account not found.", 429 lockout) — those are
 * used as-is, since they're more precise than a generic per-status label.
 * The hardcoded fallbacks below only apply when the backend *can't* describe
 * the failure itself: the request never reached it at all (no response —
 * network/CORS failure), the request body itself was malformed (422, before
 * any business logic runs), or a genuine unhandled 5xx.
 */
export function getAuthErrorMessage(error: unknown, fallback: string): string {
  if (!isAxiosError(error)) {
    return "Something went wrong. Please try again.";
  }

  if (error.code === "ECONNABORTED") {
    // Our own client-side timeout (see apiClient.ts) fired — the request
    // never got a response in time, distinct from a connection refusal.
    return "The request timed out. Please check your connection and try again.";
  }

  if (!error.response) {
    // No response object at all means the request never completed a round
    // trip — the API server itself is unreachable, refused the connection,
    // or a CORS preflight was rejected before the browser could deliver a
    // real HTTP response to JavaScript. This is a genuine "can't reach the
    // API" problem, distinct from the API being up but its database being
    // down (that case returns a real 503 response, handled below).
    return "Cannot connect to the server. Please check your connection and try again.";
  }

  const status = error.response.status;
  const backendDetail: string | undefined = error.response.data?.detail;

  if (status === 422) {
    return "The login request format is invalid.";
  }
  if (status === 503) {
    // The API responded, so it's alive — but it couldn't reach MySQL. Never
    // describe this as a wrong password; it's an infrastructure outage.
    return (
      backendDetail ??
      "The database service is currently unavailable. Please start MySQL and try again."
    );
  }
  if (status >= 500) {
    return "The server encountered an internal error.";
  }
  if (status === 401) {
    return backendDetail ?? "Invalid username or password.";
  }
  if (status === 403) {
    return backendDetail ?? "Your account is inactive or you do not have permission.";
  }
  if (status === 404) {
    return backendDetail ?? "Login service not found.";
  }

  return backendDetail ?? fallback;
}

/**
 * Generic counterpart to getAuthErrorMessage for the rest of the app: pulls
 * the backend's `detail` string out of a caught error when there is one,
 * otherwise falls back to a caller-supplied message. Kept intentionally
 * simple (no per-status branching) since most admin actions don't need
 * auth's fine-grained per-status copy.
 */
export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (isAxiosError(error) && error.response) {
    const detail = error.response.data?.detail;
    if (typeof detail === "string") return detail;
  }
  return fallback;
}
