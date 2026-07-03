import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getConsent, setConsent, onConsentChange } from '../utils/consent';

export default function CookieConsent() {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!getConsent()) {
      // Small delay to avoid layout shift on initial load
      const timer = setTimeout(() => setVisible(true), 1000);
      return () => clearTimeout(timer);
    }
  }, []);

  // Re-open when another part of the app resets the choice
  // (e.g. "Manage cookie preferences" on the cookie policy page).
  useEffect(() => onConsentChange((value) => {
    if (value === null) setVisible(true);
  }), []);

  // Basic dialog a11y: move focus into the banner, allow Escape to dismiss
  // for this page view (no choice is recorded, so it reappears next visit).
  useEffect(() => {
    if (!visible) return;
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVisible(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible]);

  const handleAccept = () => {
    setConsent('accepted');
    setVisible(false);
  };

  const handleDecline = () => {
    setConsent('declined');
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-label="Cookie consent"
      tabIndex={-1}
      style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        background: '#1e293b',
        color: '#e2e8f0',
        padding: '1rem 1.5rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '1rem',
        flexWrap: 'wrap',
        zIndex: 9999,
        boxShadow: '0 -4px 20px rgba(0,0,0,0.2)',
        fontSize: '0.9rem',
      }}
    >
      <p style={{ margin: 0, maxWidth: '600px' }}>
        {t('cookie.message')}{' '}
        <Link to="/cookies" style={{ color: '#93c5fd', textDecoration: 'underline' }}>{t('cookie.policyLink')}</Link>.
      </p>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <button
          onClick={handleAccept}
          style={{
            background: 'var(--color-trust-500)',
            color: 'white',
            border: 'none',
            padding: '0.5rem 1.25rem',
            borderRadius: '6px',
            cursor: 'pointer',
            fontWeight: 600,
            fontSize: '0.85rem',
          }}
        >
          {t('cookie.accept')}
        </button>
        <button
          onClick={handleDecline}
          style={{
            background: 'transparent',
            color: '#94a3b8',
            border: '1px solid #475569',
            padding: '0.5rem 1.25rem',
            borderRadius: '6px',
            cursor: 'pointer',
            fontSize: '0.85rem',
          }}
        >
          {t('cookie.decline')}
        </button>
      </div>
    </div>
  );
}
