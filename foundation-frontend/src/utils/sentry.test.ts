import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type * as SentryModule from './sentry';

const sentryMocks = vi.hoisted(() => ({
  init: vi.fn(),
  browserTracingIntegration: vi.fn(() => ({ name: 'BrowserTracing' })),
  replayIntegration: vi.fn(() => ({ name: 'Replay' })),
  captureException: vi.fn(),
}));

vi.mock('@sentry/react', () => ({
  init: sentryMocks.init,
  browserTracingIntegration: sentryMocks.browserTracingIntegration,
  replayIntegration: sentryMocks.replayIntegration,
  captureException: sentryMocks.captureException,
}));

const TEST_DSN = 'https://abc123@o0.ingest.sentry.io/1';

// The module captures VITE_SENTRY_DSN at import time, so each test stubs the
// env first and then dynamically imports a fresh copy of the module.
async function importSentry(dsn: string): Promise<typeof SentryModule> {
  vi.stubEnv('VITE_SENTRY_DSN', dsn);
  return await import('./sentry');
}

describe('sentry utils', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('initSentry', () => {
    it('is a no-op when VITE_SENTRY_DSN is not set', async () => {
      const { initSentry } = await importSentry('');
      initSentry();
      initSentry(true);
      expect(sentryMocks.init).not.toHaveBeenCalled();
    });

    it('initialises with tracing only (no replay) by default', async () => {
      const { initSentry } = await importSentry(TEST_DSN);
      initSentry();

      expect(sentryMocks.init).toHaveBeenCalledTimes(1);
      const config = sentryMocks.init.mock.calls[0][0];
      expect(config.dsn).toBe(TEST_DSN);
      expect(config.integrations).toEqual([{ name: 'BrowserTracing' }]);
      expect(sentryMocks.replayIntegration).not.toHaveBeenCalled();
      expect(config.replaysSessionSampleRate).toBe(0);
      expect(config.replaysOnErrorSampleRate).toBe(1.0);
    });

    it('adds the replay integration only when withReplay=true', async () => {
      const { initSentry } = await importSentry(TEST_DSN);
      initSentry(true);

      expect(sentryMocks.replayIntegration).toHaveBeenCalledWith({
        maskAllText: true,
        blockAllMedia: true,
      });
      const config = sentryMocks.init.mock.calls[0][0];
      expect(config.integrations).toEqual([
        { name: 'BrowserTracing' },
        { name: 'Replay' },
      ]);
    });

    it('beforeSend tags admin-area events and passes others through unchanged', async () => {
      const { initSentry } = await importSentry(TEST_DSN);
      initSentry();

      const { beforeSend } = sentryMocks.init.mock.calls[0][0];

      const adminEvent = { request: { url: 'https://site.org/admin/settings' } };
      expect(beforeSend(adminEvent)).toEqual(
        expect.objectContaining({ tags: { area: 'admin' } })
      );

      const publicEvent = { request: { url: 'https://site.org/donate' } };
      expect(beforeSend(publicEvent)).toBe(publicEvent);
      expect(publicEvent).not.toHaveProperty('tags');

      const bareEvent = {};
      expect(beforeSend(bareEvent)).toBe(bareEvent);
    });
  });

  describe('captureError', () => {
    it('forwards to captureException with context when DSN is set', async () => {
      const { captureError } = await importSentry(TEST_DSN);
      const error = new Error('boom');
      captureError(error, { donationId: 'd1' });

      expect(sentryMocks.captureException).toHaveBeenCalledWith(error, {
        extra: { donationId: 'd1' },
      });
    });

    it('does nothing when DSN is not set', async () => {
      const { captureError } = await importSentry('');
      captureError(new Error('boom'));
      expect(sentryMocks.captureException).not.toHaveBeenCalled();
    });
  });
});
