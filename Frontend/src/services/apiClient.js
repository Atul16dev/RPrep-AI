import axios from "axios";

// In production, an empty base URL keeps /api requests on the frontend origin.
export const apiBaseURL =
  import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:3000" : "");

export const api = axios.create({
  baseURL: apiBaseURL,
  // Include the HttpOnly session cookie in browser requests.
  withCredentials: true,
  timeout: 90_000,
});

let unauthorizedHandler = null;
let refreshPromise = null;

const NON_REFRESHABLE_ROUTES = [
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/google",
  "/api/auth/refresh",
  "/api/auth/logout",
  "/api/auth/logout-all",
  "/api/auth/verify-registration-otp",
  "/api/auth/resend-registration-otp",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
  "/api/auth/account",
];

const SKIP_REDIRECT_ROUTES = [
  "/api/auth/get-me",
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/google",
  "/api/auth/refresh",
];

export function registerUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) {
      unauthorizedHandler = null;
    }
  };
}

async function refreshAuthSession() {
  if (!refreshPromise) {
    refreshPromise = api.post("/api/auth/refresh").finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error.response?.status;
    const originalRequest = error.config;
    const requestUrl = originalRequest?.url || "";

    const canAttemptRefresh =
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !NON_REFRESHABLE_ROUTES.some((route) => requestUrl.includes(route));

    if (canAttemptRefresh) {
      originalRequest._retry = true;
      try {
        await refreshAuthSession();
        return api(originalRequest);
      } catch (refreshError) {
        if (
          typeof unauthorizedHandler === "function" &&
          !SKIP_REDIRECT_ROUTES.some((route) => requestUrl.includes(route))
        ) {
          unauthorizedHandler();
        }
        return Promise.reject(refreshError);
      }
    }

    if (
      status === 401 &&
      typeof unauthorizedHandler === "function" &&
      !SKIP_REDIRECT_ROUTES.some((route) => requestUrl.includes(route))
    ) {
      unauthorizedHandler();
    }

    return Promise.reject(error);
  }
);
