import { useEffect, useState, useRef, type FormEvent } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet-async';
import { api, type Campaign } from '../api';
import { useSiteName, useSiteLogo } from '../contexts/useConfig';
import { getCurrencySymbol, amountToCents, centsToAmount } from '../utils/currency';
import { isValidEmail, isEmpty } from '../utils/validators';
import { DONATION } from '../config/constants';
import { useDonationPresets } from '../hooks/useDonationPresets';
import { useRegistrationInfo } from '../hooks/useRegistrationInfo';
import { openCashfreeCheckout } from '../utils/cashfree';
import { detectDefaultCurrency } from '../utils/localeCurrency';
import { trackEvent } from '../utils/analytics';
import './DonationForm.css';

type DonationStep = 'amount' | 'personal' | 'payment';
// DonationFrequency: 'monthly' support is pending backend Stripe Subscription wiring

export default function DonationForm() {
  const { t } = useTranslation();
  const { campaignId } = useParams<{ campaignId: string }>();
  const [searchParams] = useSearchParams();
  const siteName = useSiteName();
  const logoUrl = useSiteLogo();
  const registration = useRegistrationInfo();
  // Foreign-currency gate: an India-registered trust may only accept INR until FCRA
  // is active; entities elsewhere can disable the gate in admin. The backend computes
  // the combined flag. Fail closed while the registration info loads.
  const foreignCurrencyOpen = registration?.foreignCurrencyEnabled === true;

  // Preset amounts come from the admin-managed list; fall back to the hardcoded
  // defaults so the form is never empty if the API is briefly unavailable.
  const { data: donationPresets } = useDonationPresets();
  const presetAmounts: number[] = donationPresets?.presets && donationPresets.presets.length > 0
    ? donationPresets.presets.map((p) => p.amountMinorUnits)
    : [...DONATION.PRESET_AMOUNTS];
  const presetLabels: Record<number, string | null> = donationPresets?.presets
    ? Object.fromEntries(donationPresets.presets.map((p) => [p.amountMinorUnits, p.label]))
    : {};
  const defaultAmount: number =
    donationPresets?.defaultAmountMinorUnits ??
    (presetAmounts.includes(DONATION.DEFAULT_AMOUNT) ? DONATION.DEFAULT_AMOUNT : presetAmounts[0] ?? DONATION.DEFAULT_AMOUNT);

  // Amount preselected via ?amount=<minor units> (e.g. from the homepage panel).
  const amountParam = (() => {
    const raw = Number(searchParams.get('amount'));
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null;
  })();

  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [currentStep, setCurrentStep] = useState<DonationStep>('amount');
  // frequency toggle removed — monthly recurring not yet supported by backend
  const [amount, setAmount] = useState<number>(amountParam ?? defaultAmount);
  const [amountDirty, setAmountDirty] = useState(amountParam !== null);
  const [currency, setCurrency] = useState<string>(DONATION.CURRENCY.toLowerCase());
  // Locale-based default (India → INR, elsewhere → USD), computed once per mount.
  const [localeDefaultCurrency] = useState(detectDefaultCurrency);
  const [currencyDirty, setCurrencyDirty] = useState(false);
  const [showAllCurrencies, setShowAllCurrencies] = useState(false);
  const [customAmount, setCustomAmount] = useState('');
  const [donorName, setDonorName] = useState('');
  const [donorEmail, setDonorEmail] = useState('');
  const [donorPhone, setDonorPhone] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [campaignLoadError, setCampaignLoadError] = useState('');
  const [redirectingUrl, setRedirectingUrl] = useState<string>('');
  const submittingRef = useRef(false);

  useEffect(() => {
    if (campaignId) {
      api.getCampaign(campaignId)
        .then((c) => { setCampaign(c); if (c.currency) setCurrency(c.currency.toLowerCase()); })
        .catch(() => setCampaignLoadError(t('donation.loadError')));
    }
  }, [campaignId]);

  // Enforce the FCRA gate even if the campaign's own currency is foreign.
  useEffect(() => {
    if (!foreignCurrencyOpen && currency !== 'inr') {
      setCurrency('inr');
    }
  }, [foreignCurrencyOpen, currency]);

  // Default the currency from the donor's locale once the FCRA gate opens.
  // Precedence: donor's explicit choice > campaign currency > locale default.
  useEffect(() => {
    if (foreignCurrencyOpen && !currencyDirty && campaign && !campaign.currency) {
      setCurrency(localeDefaultCurrency);
    }
  }, [foreignCurrencyOpen, currencyDirty, campaign, localeDefaultCurrency]);

  // If the donor navigates Back from the payment gateway, Safari/Firefox may
  // restore this page from the bfcache exactly as it was left — mid-"submit".
  // Reset the in-flight state so the form is usable again.
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        submittingRef.current = false;
        setLoading(false);
        setRedirectingUrl('');
      }
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  // When the admin-managed default loads after first render, move the selection to it
  // — but only if the user hasn't already touched the amount picker.
  useEffect(() => {
    if (!amountDirty && donationPresets?.defaultAmountMinorUnits) {
      setAmount(donationPresets.defaultAmountMinorUnits);
    }
  }, [amountDirty, donationPresets?.defaultAmountMinorUnits]);

  // Minimum amounts per currency (in minor units), matching backend DonationService
  const MIN_AMOUNTS: Record<string, number> = { inr: 5000, usd: 100, eur: 100, gbp: 100 };
  const minAmount = MIN_AMOUNTS[currency] ?? 100;

  // Admin-configured presets aren't validated against the per-currency minimum
  // on the backend, so a preset (or the default) below it would dead-end the
  // donor at step 1. Hide invalid presets and bump an invalid default.
  const validPresets = presetAmounts.filter((p) => p >= minAmount);
  useEffect(() => {
    if (!amountDirty && amount < minAmount) {
      setAmount(validPresets[0] ?? minAmount);
    }
    // validPresets is derived from presetAmounts + minAmount already in deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amountDirty, amount, minAmount]);

  const chooseCurrency = (next: string) => {
    setCurrency(next);
    setCurrencyDirty(true);
  };

  const handleNextStep = () => {
    if (currentStep === 'amount') {
      if (amount <= 0) {
        setError(t('donation.invalidAmount'));
        return;
      }
      if (amount < minAmount) {
        setError(t('donation.amountTooLow', `Minimum donation is ${getCurrencySymbol(currency)}${(minAmount / 100).toFixed(0)}`));
        return;
      }
      setError('');
      setCurrentStep('personal');
      // Funnel: donors who picked an amount but never reach payment are the
      // main drop-off cohort GA couldn't previously distinguish.
      trackEvent('donation_step_info', 'donation', campaign?.title, amount);
    } else if (currentStep === 'personal') {
      if (!anonymous && (isEmpty(donorName) || isEmpty(donorEmail))) {
        setError(t('donation.nameEmailRequired'));
        return;
      }
      if (!anonymous && donorEmail && !isValidEmail(donorEmail)) {
        setError(t('donation.invalidEmail'));
        return;
      }
      // Some gateways (e.g. Cashfree, used for INR) require a phone number.
      if (!anonymous && currency === 'inr' && isEmpty(donorPhone)) {
        setError(t('donation.phoneRequired', 'A phone number is required for donations in INR'));
        return;
      }
      if (donorPhone && !/^[+]?[0-9\s().-]{7,20}$/.test(donorPhone)) {
        setError(t('donation.invalidPhone', 'Please enter a valid phone number'));
        return;
      }
      setError('');
      setCurrentStep('payment');
      trackEvent('donation_step_payment', 'donation', campaign?.title, amount);
    }
  };

  const handlePreviousStep = () => {
    setError('');
    if (currentStep === 'personal') {
      setCurrentStep('amount');
    } else if (currentStep === 'payment') {
      setCurrentStep('personal');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!campaignId) return;

    // Prevent double-submit
    if (submittingRef.current) return;
    submittingRef.current = true;

    setLoading(true);
    setError('');

    try {
      const response = await api.createCheckout({
        amount,
        currency: currency,
        donorName: anonymous ? t('donation.anonymous') : donorName,
        donorEmail: anonymous ? undefined : donorEmail,
        donorPhone: anonymous ? undefined : (donorPhone || undefined),
        campaignId,
      });

      trackEvent('begin_checkout', 'donation', campaign?.title, amount);

      if (response.provider?.toUpperCase() === 'CASHFREE' && response.paymentSessionId) {
        setRedirectingUrl('cashfree');
        await openCashfreeCheckout(response.paymentSessionId, response.mode);
        // If the SDK opened a modal and the donor closed it, let them retry.
        setRedirectingUrl('');
        setLoading(false);
        submittingRef.current = false;
      } else if (response.url) {
        setRedirectingUrl(response.url);
        redirectToCheckout(response.url);
      } else {
        throw new Error('__missing_checkout_url__');
      }
    } catch (err) {
      // api.createCheckout surfaces the backend's donor-facing message
      // (minimum amount, campaign closed, rate limit, …). Internal errors
      // fall back to the generic translation.
      const message = err instanceof Error ? err.message : '';
      const isInternal = !message
        || message === '__missing_checkout_url__'
        || message === 'Failed to create checkout session'
        || message === 'Failed to fetch';
      setError(isInternal ? t('donation.checkoutError') : message);
      setRedirectingUrl('');
      setLoading(false);
      submittingRef.current = false;
    }
  };

  const handleCustomAmountChange = (value: string) => {
    setCustomAmount(value);
    setAmountDirty(true);
    const cents = amountToCents(value);
    setAmount(cents > 0 ? cents : 0);
  };

  if (campaignLoadError) {
    return (
      <div className="container">
        <div className="donation-form-container">
          <div className="form-header">
            <h1>{t('donation.campaignNotFound')}</h1>
          </div>
          <div style={{ padding: '2rem', textAlign: 'center' }}>
            <p className="error">{campaignLoadError}</p>
            <a href="/campaigns" style={{ marginTop: '1rem', display: 'inline-block' }}>{t('donation.browseCampaigns')}</a>
          </div>
        </div>
      </div>
    );
  }

  if (!campaign) {
    // Reserve roughly the final form's height while the campaign loads — a bare
    // one-line "Loading…" let the footer render high and then get shoved ~600px
    // down when the form arrived (measured CLS 1.0 on mobile Lighthouse).
    return (
      <div className="container">
        <div className="donation-form-container donation-form-container--loading" aria-busy="true">
          <p className="loading">{t('common.loading')}</p>
        </div>
      </div>
    );
  }

  // Safety check for campaign data
  if (!campaign.id || !campaign.title) {
    return (
      <div className="container">
        <p className="error">{t('donation.invalidCampaign')}</p>
      </div>
    );
  }

  // Check if campaign is inactive
  if (campaign.active === false) {
    return (
      <div className="container">
        <div className="donation-form-container">
          <div className="form-header">
            <h1>{t('donation.campaignNotAvailable')}</h1>
          </div>
          <div className="inactive-notice" style={{ padding: '2rem', textAlign: 'center' }}>
            <p className="inactive-message">{t('campaign.notAcceptingNotice')}</p>
            <a href="/campaigns" style={{ marginTop: '1rem', display: 'inline-block' }}>{t('donation.backToCampaigns')}</a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container">
      <Helmet>
        <title>Donate to {campaign.title} | {siteName}</title>
        <meta name="description" content={`Make a secure donation to support ${campaign.title}. Every contribution makes a difference.`} />
        <meta property="og:title" content={`Support ${campaign.title}`} />
        <meta property="og:description" content={`Make a secure donation to support ${campaign.title}. Every contribution makes a difference.`} />
        <meta property="og:type" content="website" />
        <meta property="og:image" content={campaign.imageUrl || logoUrl} />
        <meta property="og:site_name" content={siteName} />
        <meta property="og:url" content={typeof window !== 'undefined' ? window.location.href : ''} />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={`Support ${campaign.title}`} />
        <meta name="twitter:description" content={`Make a secure donation to support ${campaign.title}. Every contribution makes a difference.`} />
        <meta name="twitter:image" content={campaign.imageUrl || logoUrl} />
        <link rel="canonical" href={typeof window !== 'undefined' ? window.location.href : ''} />
        <meta name="robots" content="noindex" />
      </Helmet>
      <div className="donation-form-container">
        <div className="form-header">
          <h1>{t('donation.makeADonation')}</h1>
          <p className="campaign-name">
            {campaign.categoryIcon && <span className="category-icon">{campaign.categoryIcon}</span>}
            <strong>{campaign.title || 'Untitled Campaign'}</strong>
          </p>
        </div>

        {/* Progress Steps */}
        <div className="steps-indicator">
          <div className={`step ${currentStep === 'amount' ? 'active' : ''} ${currentStep !== 'amount' ? 'completed' : ''}`}>
            <div className="step-number">1</div>
            <div className="step-label">{t('donation.stepAmount')}</div>
          </div>
          <div className="step-line"></div>
          <div className={`step ${currentStep === 'personal' ? 'active' : ''} ${currentStep === 'payment' ? 'completed' : ''}`}>
            <div className="step-number">2</div>
            <div className="step-label">{t('donation.stepInfo')}</div>
          </div>
          <div className="step-line"></div>
          <div className={`step ${currentStep === 'payment' ? 'active' : ''}`}>
            <div className="step-number">3</div>
            <div className="step-label">{t('donation.stepPayment')}</div>
          </div>
        </div>

        {error && (
          <div className="error-message" data-testid="donation-error"
               role="alert" aria-live="assertive">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="donation-form" data-testid="donation-form">
          {/* Step 1: Amount Selection */}
          {currentStep === 'amount' && (
            <div className="form-step">
              <h2 className="step-title">{t('donation.chooseAmount')}</h2>

              {/* Frequency toggle: monthly recurring is not yet supported by the backend.
                  One-time is the only mode. Remove this comment and restore the toggle
                  once Stripe Subscriptions are wired up end-to-end. */}

              <div className="form-section">
                {foreignCurrencyOpen ? (
                  <>
                    <fieldset className="currency-toggle">
                      <legend className="form-label">{t('donation.selectCurrency')}</legend>
                      <label className={`currency-option ${currency === 'inr' ? 'active' : ''}`}>
                        <input
                          type="radio"
                          name="donation-currency"
                          value="inr"
                          checked={currency === 'inr'}
                          onChange={() => chooseCurrency('inr')}
                          data-testid="currency-inr"
                        />
                        <span className="currency-option-title">₹ {t('donation.donateInInr', 'Donate in INR')}</span>
                        <span className="currency-option-hint">{t('donation.inrMethods', 'UPI · Cards · Netbanking')}</span>
                      </label>
                      <label className={`currency-option ${currency === 'usd' ? 'active' : ''}`}>
                        <input
                          type="radio"
                          name="donation-currency"
                          value="usd"
                          checked={currency === 'usd'}
                          onChange={() => chooseCurrency('usd')}
                          data-testid="currency-usd"
                        />
                        <span className="currency-option-title">$ {t('donation.donateInUsd', 'Donate in USD')}</span>
                        <span className="currency-option-hint">{t('donation.usdMethods', 'International cards')}</span>
                      </label>
                      <label className={`currency-option ${currency === 'eur' ? 'active' : ''}`}>
                        <input
                          type="radio"
                          name="donation-currency"
                          value="eur"
                          checked={currency === 'eur'}
                          onChange={() => chooseCurrency('eur')}
                          data-testid="currency-eur"
                        />
                        <span className="currency-option-title">€ {t('donation.donateInEur', 'Donate in EUR')}</span>
                        <span className="currency-option-hint">{t('donation.eurMethods', 'European cards')}</span>
                      </label>
                    </fieldset>
                    {showAllCurrencies || (currency !== 'inr' && currency !== 'usd' && currency !== 'eur') ? (
                      <select
                        id="donation-currency"
                        className="currency-select"
                        aria-label={t('donation.otherCurrency', 'Other currency')}
                        value={currency === 'gbp' ? currency : ''}
                        onChange={(e) => chooseCurrency(e.target.value)}
                      >
                        <option value="" disabled>
                          {t('donation.otherCurrencyPlaceholder', 'Other currency…')}
                        </option>
                        <option value="gbp">GBP (£)</option>
                      </select>
                    ) : (
                      <button
                        type="button"
                        className="currency-more-btn"
                        onClick={() => setShowAllCurrencies(true)}
                      >
                        {t('donation.moreCurrencies', 'More currencies (GBP)')}
                      </button>
                    )}
                  </>
                ) : (
                  <p className="form-hint">
                    {t('donation.inrOnlyNote',
                      'We can currently accept donations in INR only. International donations will open once our FCRA registration is complete.')}
                  </p>
                )}
              </div>

              <div className="form-section">
                <label className="form-label" id="donation-amount-label">{t('donation.selectAmount', { currency: currency.toUpperCase() })}</label>
                <div className="amount-buttons" role="group" aria-labelledby="donation-amount-label">
                  {validPresets.map(preset => {
                    const label = presetLabels[preset];
                    return (
                      <button
                        key={preset}
                        type="button"
                        className={`amount-btn ${amount === preset ? 'active' : ''}`}
                        onClick={() => {
                          setAmount(preset);
                          setAmountDirty(true);
                          setCustomAmount('');
                        }}
                      >
                        {getCurrencySymbol(currency)}{(preset / 100).toFixed(0)}
                        {label ? <span className="amount-btn-label"> · {label}</span> : null}
                      </button>
                    );
                  })}
                </div>

                <div className="custom-amount">
                  <label className="form-label" htmlFor="donation-custom-amount">{t('donation.orEnterCustom')}</label>
                  <div className="input-with-prefix">
                    <span className="prefix">{getCurrencySymbol(currency)}</span>
                    <input
                      id="donation-custom-amount"
                      type="number"
                      className="form-input"
                      placeholder={t('donation.customPlaceholder')}
                      value={customAmount}
                      onChange={(e) => handleCustomAmountChange(e.target.value)}
                      min="1"
                      step="0.01"
                      data-testid="donation-amount"
                    />
                  </div>
                </div>

                <div className="amount-display">
                  {t('donation.yourDonation')} <strong>{getCurrencySymbol(currency)}{centsToAmount(amount).toFixed(2)}</strong> {currency.toUpperCase()}
                </div>

                {/* Honest tax messaging where the donor decides the amount. An admin-authored
                    note (e.g. for a non-Indian entity) takes precedence; otherwise claim 80G
                    only when the registration API confirms it. */}
                <p className="form-hint" data-testid="donation-tax-note">
                  {registration?.taxNote
                    ? registration.taxNote
                    : registration?.eightyGActive
                      ? t('donation.eightyGNote',
                          'Donations are eligible for tax deduction under Section 80G of the Income Tax Act.')
                      : t('donation.not80GNote',
                          'Please note: donations are not yet eligible for 80G tax deduction — our registration is in progress.')}
                </p>
              </div>

              <button
                type="button"
                className="submit-btn"
                onClick={handleNextStep}
                data-testid="donation-next-amount"
              >
                {t('donation.continueToInfo')}
              </button>
            </div>
          )}

          {/* Step 2: Personal Information */}
          {currentStep === 'personal' && (
            <div className="form-step">
              <h2 className="step-title">{t('donation.yourInformation')}</h2>

              <div className="anonymous-option">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={anonymous}
                    onChange={(e) => setAnonymous(e.target.checked)}
                  />
                  <span>{t('donation.donateAnonymously')}</span>
                </label>
              </div>

              {!anonymous && (
                <>
                  <div className="form-section">
                    <label className="form-label" htmlFor="donation-donor-name">{t('donation.donorName')} *</label>
                    <input
                      id="donation-donor-name"
                      type="text"
                      className="form-input"
                      placeholder={t('donation.namePlaceholder')}
                      value={donorName}
                      onChange={(e) => setDonorName(e.target.value)}
                      required={!anonymous}
                      data-testid="donation-name"
                    />
                  </div>

                  <div className="form-section">
                    <label className="form-label" htmlFor="donation-donor-email">{t('donation.donorEmail')} *</label>
                    <input
                      id="donation-donor-email"
                      type="email"
                      className="form-input"
                      placeholder={t('donation.emailPlaceholder')}
                      value={donorEmail}
                      onChange={(e) => setDonorEmail(e.target.value)}
                      required={!anonymous}
                      data-testid="donation-email"
                    />
                    <p className="form-hint">{t('donation.receiptHint')}</p>
                  </div>

                  <div className="form-section">
                    <label className="form-label" htmlFor="donation-donor-phone">
                      {t('donation.donorPhone', 'Phone number')}{currency === 'inr' ? ' *' : ''}
                    </label>
                    <input
                      id="donation-donor-phone"
                      type="tel"
                      className="form-input"
                      placeholder={t('donation.phonePlaceholder', '+91 98765 43210')}
                      value={donorPhone}
                      onChange={(e) => setDonorPhone(e.target.value)}
                      required={!anonymous && currency === 'inr'}
                      data-testid="donation-phone"
                    />
                  </div>

                </>
              )}

              <div className="form-actions">
                <button type="button" className="btn-secondary" onClick={handlePreviousStep}>
                  {t('donation.back')}
                </button>
                <button
                  type="button"
                  className="submit-btn"
                  onClick={handleNextStep}
                  data-testid="donation-next-personal"
                >
                  {t('donation.continueToPayment')}
                </button>
              </div>
            </div>
          )}

          {/* Step 3: Payment Summary */}
          {currentStep === 'payment' && (
            <div className="form-step">
              <h2 className="step-title">{t('donation.reviewPayment')}</h2>

              <div className="donation-summary">
                <h3>{t('donation.donationSummary')}</h3>
                <div className="summary-row">
                  <span>{t('donation.campaign')}:</span>
                  <strong>{campaign.title}</strong>
                </div>
                <div className="summary-row">
                  <span>{t('donation.frequency')}:</span>
                  <strong>{t('donation.oneTime')}</strong>
                </div>
                <div className="summary-row">
                  <span>{t('donation.amount')}:</span>
                  <strong>{getCurrencySymbol(currency)}{centsToAmount(amount).toFixed(2)} {currency.toUpperCase()}</strong>
                </div>
                {!anonymous && donorName && (
                  <div className="summary-row">
                    <span>{t('donation.donorLabel')}</span>
                    <strong>{donorName}</strong>
                  </div>
                )}
                {anonymous && (
                  <div className="summary-row">
                    <span>{t('donation.donorLabel')}</span>
                    <strong>{t('donation.anonymous')}</strong>
                  </div>
                )}
              </div>

              <div className="payment-info">
                <p>
                  🔒 {t('donation.paymentInfo')}
                </p>
              </div>

              <div className="form-actions">
                <button type="button" className="btn-secondary" onClick={handlePreviousStep}>
                  {t('donation.back')}
                </button>
                <button
                  type="submit"
                  className="submit-btn"
                  disabled={loading}
                  aria-busy={loading}
                  data-testid="donation-submit"
                >
                  {loading ? (
                    <span data-testid="donation-loading">{t('donation.processing')}</span>
                  ) : (
                    t('donation.proceedToPayment')
                  )}
                </button>
              </div>

              <p className="security-note">
                {t('donation.securePayment',
                  'Payments are processed securely by our payment partners. We never see or store your card details.')}
              </p>
            </div>
          )}
        </form>
        {redirectingUrl && (
          <p className="redirecting-message" data-testid="donation-redirecting"
             aria-live="polite">
            {t('donation.redirecting')}
          </p>
        )}
      </div>
    </div>
  );
}

export function redirectToCheckout(url: string) {
  if (typeof window === 'undefined') return;
  if (window.__SKIP_REDIRECT_TO_CHECKOUT) {
    window.__LAST_REDIRECT_URL = url;
    return;
  }
  window.location.href = url;
}

declare global {
  interface Window {
    __SKIP_REDIRECT_TO_CHECKOUT?: boolean;
    __LAST_REDIRECT_URL?: string;
  }
}
