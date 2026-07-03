/**
 * Locale-based default currency detection.
 *
 * Picks the donation form's default currency from client-side signals only
 * (timezone + browser languages) — no IP geolocation service involved.
 * India → INR (routes to Cashfree: UPI, cards, netbanking); eurozone → EUR;
 * UK → GBP; everywhere else → USD (all card rails route to Stripe). This is
 * only a default: the donor can always switch, and the FCRA gate still forces
 * INR when inactive.
 */

// Indic language codes that imply an India-based donor even without an
// explicit -IN region subtag (e.g. plain "hi" or "ta").
const INDIC_LANGUAGES = new Set([
  'hi', 'bn', 'ta', 'te', 'mr', 'gu', 'kn', 'ml', 'pa', 'or', 'as', 'ur',
]);

// Eurozone country codes (currency = EUR). Non-euro EU members (SE, DK, PL, CZ,
// HU, RO, BG) intentionally fall through to USD — defaulting them to EUR would
// still be a foreign currency for the donor, so USD is no worse and simpler.
const EUROZONE = new Set([
  'IE', 'DE', 'FR', 'ES', 'IT', 'PT', 'NL', 'BE', 'LU', 'AT', 'FI', 'GR',
  'SK', 'SI', 'EE', 'LV', 'LT', 'CY', 'MT', 'HR',
]);

// Timezones that unambiguously imply a eurozone country. Deliberately NOT
// "Europe/*" — that would misfire for London (GBP), Zurich (CHF), Warsaw,
// Stockholm, Istanbul, Moscow…
const EUROZONE_TIMEZONES = new Set([
  'Europe/Dublin', 'Europe/Berlin', 'Europe/Paris', 'Europe/Madrid',
  'Europe/Rome', 'Europe/Lisbon', 'Europe/Amsterdam', 'Europe/Brussels',
  'Europe/Luxembourg', 'Europe/Vienna', 'Europe/Helsinki', 'Europe/Athens',
  'Europe/Bratislava', 'Europe/Ljubljana', 'Europe/Tallinn', 'Europe/Riga',
  'Europe/Vilnius', 'Europe/Nicosia', 'Europe/Malta', 'Europe/Zagreb',
]);

export type DefaultCurrency = 'inr' | 'usd' | 'eur' | 'gbp';

export function detectDefaultCurrency(): DefaultCurrency {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
    if (tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta') return 'inr';

    const languages =
      navigator.languages && navigator.languages.length > 0
        ? navigator.languages
        : [navigator.language];
    const regions: string[] = [];
    for (const lang of languages) {
      if (!lang) continue;
      const [base, ...subtags] = lang.split('-');
      // An Indian language/region wins over a European timezone: expats keep
      // their Indian bank/UPI rails, so INR is the better default for them.
      if (INDIC_LANGUAGES.has(base.toLowerCase())) return 'inr';
      const region = subtags.find((s) => /^[A-Za-z]{2}$/.test(s))?.toUpperCase();
      if (region === 'IN') return 'inr';
      if (region) regions.push(region);
    }

    if (EUROZONE_TIMEZONES.has(tz)) return 'eur';
    if (tz === 'Europe/London') return 'gbp';
    for (const region of regions) {
      if (region === 'GB') return 'gbp';
      if (EUROZONE.has(region)) return 'eur';
    }
  } catch {
    // Intl/navigator unavailable (SSR, very old browsers) — fall through.
  }
  return 'usd';
}
