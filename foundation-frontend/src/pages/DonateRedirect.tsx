import { useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api';

/**
 * Handles bare `/donate` links (e.g. the homepage donation panel, campaign-less
 * CTAs, printed materials). Resolves the admin-configured spotlight campaign —
 * or its fallback — and forwards there, preserving query params such as
 * `?amount=` so the chosen amount survives the redirect.
 */
export default function DonateRedirect() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { search } = useLocation();

  useEffect(() => {
    let cancelled = false;
    api.getDonatePopup()
      .then((popup) => {
        if (cancelled) return;
        if (popup.campaign?.id) {
          navigate(`/donate/${popup.campaign.id}${search}`, { replace: true });
        } else {
          navigate('/campaigns', { replace: true });
        }
      })
      .catch(() => {
        if (!cancelled) navigate('/campaigns', { replace: true });
      });
    return () => {
      cancelled = true;
    };
  }, [navigate, search]);

  return (
    <div className="container">
      <p className="loading" role="status">{t('common.loading', 'Loading…')}</p>
    </div>
  );
}
