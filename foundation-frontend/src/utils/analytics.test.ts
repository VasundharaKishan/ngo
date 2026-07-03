import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type * as AnalyticsModule from './analytics';

const GA_ID = 'G-TEST123';

function getGaScripts(): HTMLScriptElement[] {
  return Array.from(
    document.querySelectorAll<HTMLScriptElement>('script[src*="googletagmanager.com/gtag/js"]')
  );
}

// GA_ID is captured at import time and the module keeps a private
// `initialized` flag, so every test stubs the env and imports a fresh copy.
async function importAnalytics(gaId: string): Promise<typeof AnalyticsModule> {
  vi.stubEnv('VITE_GA_MEASUREMENT_ID', gaId);
  return await import('./analytics');
}

type GtagWindow = Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };
const win = window as GtagWindow;

describe('analytics utils', () => {
  beforeEach(() => {
    vi.resetModules();
    getGaScripts().forEach((s) => s.remove());
    delete win.dataLayer;
    delete win.gtag;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('initAnalytics', () => {
    it('does nothing when VITE_GA_MEASUREMENT_ID is not set', async () => {
      const { initAnalytics } = await importAnalytics('');
      initAnalytics();

      expect(getGaScripts()).toHaveLength(0);
      expect(win.gtag).toBeUndefined();
      expect(win.dataLayer).toBeUndefined();
    });

    it('injects the GA script and configures gtag with anonymised IPs', async () => {
      const { initAnalytics } = await importAnalytics(GA_ID);
      initAnalytics();

      const scripts = getGaScripts();
      expect(scripts).toHaveLength(1);
      expect(scripts[0].src).toBe(`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`);
      expect(scripts[0].async).toBe(true);

      expect(typeof win.gtag).toBe('function');
      expect(win.dataLayer).toHaveLength(2);
      expect((win.dataLayer as unknown[][])[0][0]).toBe('js');
      expect((win.dataLayer as unknown[][])[1]).toEqual([
        'config',
        GA_ID,
        { anonymize_ip: true, cookie_flags: 'SameSite=None;Secure' },
      ]);
    });

    it('is a no-op on the second call (script injected only once)', async () => {
      const { initAnalytics } = await importAnalytics(GA_ID);
      initAnalytics();
      initAnalytics();

      expect(getGaScripts()).toHaveLength(1);
      expect(win.dataLayer).toHaveLength(2);
    });
  });

  describe('trackPageView', () => {
    it('no-ops when the measurement id is not set', async () => {
      const { trackPageView } = await importAnalytics('');
      const gtagSpy = vi.fn();
      win.gtag = gtagSpy;

      trackPageView('/donate', 'Donate');
      expect(gtagSpy).not.toHaveBeenCalled();
    });

    it('does not throw before init (window.gtag undefined)', async () => {
      const { trackPageView } = await importAnalytics(GA_ID);
      expect(() => trackPageView('/donate')).not.toThrow();
    });

    it('pushes a page_view event after init', async () => {
      const { initAnalytics, trackPageView } = await importAnalytics(GA_ID);
      initAnalytics();
      trackPageView('/campaigns', 'Campaigns');

      expect((win.dataLayer as unknown[][])[2]).toEqual([
        'event',
        'page_view',
        { page_path: '/campaigns', page_title: 'Campaigns' },
      ]);
    });
  });

  describe('trackEvent', () => {
    it('no-ops when the measurement id is not set', async () => {
      const { trackEvent } = await importAnalytics('');
      const gtagSpy = vi.fn();
      win.gtag = gtagSpy;

      trackEvent('donate_click', 'engagement');
      expect(gtagSpy).not.toHaveBeenCalled();
    });

    it('does not throw before init (window.gtag undefined)', async () => {
      const { trackEvent } = await importAnalytics(GA_ID);
      expect(() => trackEvent('donate_click', 'engagement')).not.toThrow();
      expect(win.dataLayer).toBeUndefined();
    });

    it('forwards the event to gtag after init', async () => {
      const { initAnalytics, trackEvent } = await importAnalytics(GA_ID);
      initAnalytics();
      trackEvent('donate_click', 'engagement', 'hero-button', 500);

      expect((win.dataLayer as unknown[][])[2]).toEqual([
        'event',
        'donate_click',
        { event_category: 'engagement', event_label: 'hero-button', value: 500 },
      ]);
    });
  });
});
