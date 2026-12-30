let sentryInstance = null;

function isSentryEnabled() {
  return Boolean(process.env.SENTRY_DSN && process.env.SENTRY_DSN.trim());
}

function initSentry() {
  if (!isSentryEnabled()) return null;
  if (sentryInstance) return sentryInstance;

  const Sentry = require("@sentry/node");
  Sentry.init({
    dsn: process.env.SENTRY_DSN.trim(),
    environment: process.env.NODE_ENV || "development",
    tracesSampleRate: 0.1,
    beforeSend(event) {
      if (event.request?.headers) {
        delete event.request.headers.cookie;
        delete event.request.headers.authorization;
      }
      if (event.request?.cookies) {
        delete event.request.cookies;
      }
      return event;
    },
  });

  sentryInstance = Sentry;
  return sentryInstance;
}

function captureException(error, context = {}) {
  if (!isSentryEnabled()) return;
  const Sentry = initSentry();
  if (!Sentry) return;

  Sentry.withScope((scope) => {
    for (const [key, value] of Object.entries(context || {})) {
      scope.setExtra(key, value);
    }
    Sentry.captureException(error);
  });
}

module.exports = {
  isSentryEnabled,
  initSentry,
  captureException,
};
