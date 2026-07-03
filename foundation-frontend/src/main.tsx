import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HelmetProvider } from 'react-helmet-async'
import './index.css'
import './styles/ui-polish.css'
import './i18n'
import { initAnalytics } from './utils/analytics'
import { hasAnalyticsConsent, onConsentChange } from './utils/consent'
import App from './App.tsx'
import { ToastProvider } from './components/ToastProvider'
import { ConfigProvider } from './contexts/ConfigContext'

// Defer Sentry + analytics off the critical render path — they're heavy (tracing
// + replay) and not needed for first paint. The dynamic import keeps ~100KB gzip
// of @sentry/react out of the entry bundle entirely; it loads when the browser
// is idle, with a timeout fallback so it still initialises on busy pages.
//
// Consent gating: GA and Sentry session replay only run once the visitor has
// accepted cookies. Error-only Sentry monitoring is cookieless and always on.
const deferInit = () => {
  const consented = hasAnalyticsConsent();
  import('./utils/sentry')
    .then(({ initSentry }) => initSentry(consented))
    .catch(() => { /* monitoring is best-effort; never break the app for it */ });
  if (consented) initAnalytics();
};
if ('requestIdleCallback' in window) {
  window.requestIdleCallback(deferInit, { timeout: 3000 });
} else {
  setTimeout(deferInit, 1500);
}

// Start analytics immediately when the visitor accepts the banner —
// no reload required. (Replay joins on the next page load.)
onConsentChange((value) => {
  if (value === 'accepted') initAnalytics();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HelmetProvider>
      <ConfigProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </ConfigProvider>
    </HelmetProvider>
  </StrictMode>,
)
