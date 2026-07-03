/**
 * Cookie-consent state, shared between the banner, analytics, and Sentry.
 *
 * The stored value gates anything that sets cookies or records the user's
 * session (GA, Sentry replay). Error-only Sentry monitoring is cookieless and
 * runs regardless. Listeners fire when the user makes or changes a choice so
 * analytics can start immediately after "Accept" without a reload.
 */

const CONSENT_KEY = 'cookie_consent';

export type ConsentValue = 'accepted' | 'declined' | null;

type Listener = (value: ConsentValue) => void;
const listeners = new Set<Listener>();

export function getConsent(): ConsentValue {
  try {
    const raw = localStorage.getItem(CONSENT_KEY);
    return raw === 'accepted' || raw === 'declined' ? raw : null;
  } catch {
    return null;
  }
}

export function setConsent(value: 'accepted' | 'declined'): void {
  try {
    localStorage.setItem(CONSENT_KEY, value);
  } catch {
    // Private mode — proceed in-memory so the session still respects the choice.
  }
  listeners.forEach((l) => l(value));
}

/** Clears the stored choice so the banner is shown again ("manage preferences"). */
export function resetConsent(): void {
  try {
    localStorage.removeItem(CONSENT_KEY);
  } catch {
    // ignore
  }
  listeners.forEach((l) => l(null));
}

export function onConsentChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function hasAnalyticsConsent(): boolean {
  return getConsent() === 'accepted';
}
