import axios, { type AxiosInstance, type InternalAxiosRequestConfig } from "axios";

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api/v1";

// The origin (no /api/v1 suffix) that uploaded files (e.g. /uploads/rooms/...) are served from.
export const API_ORIGIN = API_BASE_URL.replace("/api/v1", "");

let accessToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

// Bounded so a hung connection (e.g. the backend is up but MySQL is stuck
// mid-handshake) fails fast with a clear error instead of leaving the UI
// stuck on a spinner indefinitely.
const REQUEST_TIMEOUT_MS = 10_000;

export const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: REQUEST_TIMEOUT_MS,
});

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

/**
 * Returns a fresh access token (refreshing once, shared between concurrent
 * callers). Used by the chat WebSocket, which can't go through the axios
 * 401-retry interceptor.
 */
export async function getFreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = refreshAccessToken().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

async function refreshAccessToken(): Promise<string | null> {
  try {
    const response = await axios.post(
      `${API_BASE_URL}/auth/refresh`,
      {},
      { withCredentials: true, timeout: REQUEST_TIMEOUT_MS }
    );
    const newToken: string = response.data.access_token;
    setAccessToken(newToken);
    return newToken;
  } catch {
    return null;
  }
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const isRefreshCall = originalRequest?.url?.includes("/auth/refresh");

    // A 401 from the refresh endpoint itself means there is no valid session
    // to refresh — attempting another refresh would just repeat the same
    // failure, so fail fast instead of doubling the request.
    if (error.response?.status === 401 && isRefreshCall) {
      onUnauthorized?.();
      return Promise.reject(error);
    }

    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;

      if (!refreshPromise) {
        refreshPromise = refreshAccessToken().finally(() => {
          refreshPromise = null;
        });
      }

      const newToken = await refreshPromise;
      if (newToken) {
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return apiClient(originalRequest);
      }

      onUnauthorized?.();
    }
    return Promise.reject(error);
  }
);
