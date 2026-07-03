import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { useTranslation } from 'react-i18next';
import { useSiteName, useSiteLogo } from '../contexts/useConfig';
import { useCMSContent } from '../hooks/useCMSContent';
import TrustBadges from '../components/TrustBadges';
import './ImpactPage.css';

export default function ImpactPage() {
  const siteName = useSiteName();
  const logoUrl = useSiteLogo();
  const { t } = useTranslation();
  const { content } = useCMSContent('impact');

  return (
    <div className="impact-page" data-testid="impact-page">
      <Helmet>
        <title>{t('impact.pageTitle')} | {siteName}</title>
        <meta name="description" content={`See how ${siteName} is making a difference — our reach, our process, and the trust we've built.`} />
        <meta property="og:title" content={`Our Impact | ${siteName}`} />
        <meta property="og:description" content={`See how ${siteName} is making a difference — our reach, our process, and the trust we've built.`} />
        <meta property="og:type" content="website" />
        <meta property="og:image" content={logoUrl} />
        <meta property="og:site_name" content={siteName} />
        <meta property="og:url" content={typeof window !== 'undefined' ? window.location.href : ''} />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={`Our Impact | ${siteName}`} />
        <meta name="twitter:description" content={`See how ${siteName} is making a difference — our reach, our process, and the trust we've built.`} />
        <meta name="twitter:image" content={logoUrl} />
        <link rel="canonical" href={typeof window !== 'undefined' ? window.location.href : ''} />
      </Helmet>

      {/* Hero — title + subtitle from /api/cms/content/impact */}
      <section className="impact-hero">
        <div className="impact-hero-inner">
          <h1>{content.heroTitle || t('impact.heroTitle')}</h1>
          <p>
            {content.heroSubtitle || t('impact.heroSubtitle')}
          </p>
        </div>
      </section>

      {/* How it works — every text block prefers a CMS record (section "impact")
          so admins can edit copy without a deploy; i18n text is the fallback. */}
      <section className="impact-section impact-how-it-works">
        <div className="impact-container">
          <h2 className="section-title">{content.howTitle || t('about.howTitle')}</h2>
          <p className="section-subtitle">
            {content.howSubtitle || t('about.howSubtitle')}
          </p>
          <div className="steps-grid">
            <div className="step-card">
              <div className="step-number">1</div>
              <div className="step-icon" aria-hidden="true">&hearts;</div>
              <h3>{content.step1Title || t('about.step1Title')}</h3>
              <p>{content.step1Desc || t('about.step1Desc')}</p>
            </div>
            <div className="step-connector" aria-hidden="true">&rarr;</div>
            <div className="step-card">
              <div className="step-number">2</div>
              <div className="step-icon" aria-hidden="true">&#128203;</div>
              <h3>{content.step2Title || t('about.step2Title')}</h3>
              <p>{content.step2Desc || t('about.step2Desc')}</p>
            </div>
            <div className="step-connector" aria-hidden="true">&rarr;</div>
            <div className="step-card">
              <div className="step-number">3</div>
              <div className="step-icon" aria-hidden="true">&#127775;</div>
              <h3>{content.step3Title || t('about.step3Title')}</h3>
              <p>{content.step3Desc || t('about.step3Desc')}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Where we work */}
      <section className="impact-section impact-where">
        <div className="impact-container">
          <h2 className="section-title">{content.whereTitle || t('about.whereTitle')}</h2>
          <p className="section-subtitle">
            {content.whereSubtitle || t('about.whereSubtitle')}
          </p>
          <div className="where-grid">
            <div className="where-card">
              <span className="where-flag" aria-hidden="true">&#127470;&#127475;</span>
              <h3>{content.region1Title || t('about.india')}</h3>
              <p>{content.region1Desc || t('about.indiaDesc')}</p>
            </div>
            <div className="where-card">
              <span className="where-flag" aria-hidden="true">&#127470;&#127466;</span>
              <h3>{content.region2Title || t('about.ireland')}</h3>
              <p>{content.region2Desc || t('about.irelandDesc')}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Trust & Transparency */}
      <section className="impact-section impact-trust">
        <div className="impact-container">
          <h2 className="section-title">{t('about.trustTitle')}</h2>
          <TrustBadges variant="grid" />
        </div>
      </section>

      {/* CTA — all labels + destinations from /api/cms/content/impact */}
      <section className="impact-cta">
        <div className="impact-container">
          <h2>{content.ctaTitle || t('impact.ctaTitle')}</h2>
          <p>{content.ctaText || t('impact.ctaText')}</p>
          <div className="impact-cta-buttons">
            <Link to={content.ctaPrimaryHref || '/campaigns'} className="btn-impact-primary">
              {content.ctaPrimaryLabel || t('impact.ctaPrimary')}
            </Link>
            <Link to={content.ctaSecondaryHref || '/about'} className="btn-impact-secondary">
              {content.ctaSecondaryLabel || t('impact.ctaSecondary')}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
