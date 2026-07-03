import { describe, it, expect, vi, afterEach } from 'vitest';
import { detectDefaultCurrency } from './localeCurrency';

function mockTimezone(tz: string) {
  vi.spyOn(Intl, 'DateTimeFormat').mockReturnValue({
    resolvedOptions: () => ({ timeZone: tz }),
  } as unknown as Intl.DateTimeFormat);
}

function mockLanguages(languages: string[]) {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
  vi.spyOn(navigator, 'language', 'get').mockReturnValue(languages[0] ?? '');
}

describe('detectDefaultCurrency', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns inr for the Indian timezone', () => {
    mockTimezone('Asia/Kolkata');
    mockLanguages(['en-US']);
    expect(detectDefaultCurrency()).toBe('inr');
  });

  it('returns inr for the legacy Asia/Calcutta timezone name', () => {
    mockTimezone('Asia/Calcutta');
    mockLanguages(['en-US']);
    expect(detectDefaultCurrency()).toBe('inr');
  });

  it('returns inr for an -IN region language even outside the timezone', () => {
    mockTimezone('Europe/London');
    mockLanguages(['en-IN', 'en']);
    expect(detectDefaultCurrency()).toBe('inr');
  });

  it('returns inr for a bare Indic language code', () => {
    mockTimezone('UTC');
    mockLanguages(['hi']);
    expect(detectDefaultCurrency()).toBe('inr');
  });

  it('returns eur for eurozone timezones', () => {
    mockTimezone('Europe/Dublin');
    mockLanguages(['en-IE']);
    expect(detectDefaultCurrency()).toBe('eur');
  });

  it('returns eur for a eurozone language region outside the timezone list', () => {
    mockTimezone('America/New_York');
    mockLanguages(['de-DE']);
    expect(detectDefaultCurrency()).toBe('eur');
  });

  it('returns gbp for the UK', () => {
    mockTimezone('Europe/London');
    mockLanguages(['en-GB']);
    expect(detectDefaultCurrency()).toBe('gbp');
  });

  it('does not treat non-euro EU or non-EU Europe as eurozone', () => {
    mockTimezone('Europe/Warsaw');
    mockLanguages(['pl-PL']);
    expect(detectDefaultCurrency()).toBe('usd');
  });

  it('returns usd for non-Indian locales', () => {
    mockTimezone('America/New_York');
    mockLanguages(['en-US', 'en']);
    expect(detectDefaultCurrency()).toBe('usd');
  });

  it('falls back to usd when detection throws', () => {
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(() => {
      throw new Error('unavailable');
    });
    expect(detectDefaultCurrency()).toBe('usd');
  });
});
