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

export function registerUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) {
      unauthorizedHandler = null;
    }
  };
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const requestUrl = error.config?.url || "";
    const skipRedirectRoutes = [
      "/api/auth/get-me",
      "/api/auth/login",
      "/api/auth/register",
      "/api/auth/google",
    ];

    if (
      status === 401 &&
      typeof unauthorizedHandler === "function" &&
      !skipRedirectRoutes.some((route) => requestUrl.includes(route))
    ) {
      unauthorizedHandler();
    }

    return Promise.reject(error);
  }
);
