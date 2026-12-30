import * as Sentry from "@sentry/react";

let initialized = false;

export function isFrontendSentryEnabled() {
  return Boolean(
    import.meta.env.VITE_SENTRY_DSN && String(import.meta.env.VITE_SENTRY_DSN).trim()
  );
}

export function initFrontendSentry() {
  if (initialized || !isFrontendSentryEnabled()) return false;
  Sentry.init({
    dsn: String(import.meta.env.VITE_SENTRY_DSN).trim(),
    environment: import.meta.env.MODE || "production",
    tracesSampleRate: 0.1,
  });
  initialized = true;
  return true;
}

export function captureFrontendException(error, extra = {}) {
  if (!isFrontendSentryEnabled()) return;
  if (!initialized) initFrontendSentry();
  Sentry.captureException(error, { extra });
}
