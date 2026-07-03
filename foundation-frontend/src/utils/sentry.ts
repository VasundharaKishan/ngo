import * as Sentry from '@sentry/react';

const DSN = import.meta.env.VITE_SENTRY_DSN;

/**
 * Initialise Sentry error monitoring.
 *
 * Error capture itself is cookieless and runs for everyone; session replay
 * records the user's screen, so it is only enabled when the visitor has
 * accepted the cookie/analytics consent.
 */
export function initSentry(withReplay = false) {
  if (!DSN) return;

  Sentry.init({
    dsn: DSN,
    environment: import.meta.env.MODE,
    integrations: withReplay
      ? [
          Sentry.browserTracingIntegration(),
          Sentry.replayIntegration({ maskAllText: true, blockAllMedia: true }),
        ]
      : [Sentry.browserTracingIntegration()],
    tracesSampleRate: import.meta.env.PROD ? 0.2 : 1.0,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 1.0,
    beforeSend(event) {
      if (event.request?.url?.includes('/admin')) {
        event.tags = { ...event.tags, area: 'admin' };
      }
      return event;
    },
  });
}

export function captureError(error: unknown, context?: Record<string, unknown>) {
  if (!DSN) return;
  Sentry.captureException(error, { extra: context });
}

export { Sentry };
