import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';

// English-only (decision 2026-07-03): the Hindi locale and language switcher
// were removed — admin-managed content (campaigns, FAQs, CMS overrides) is
// single-language by design, so a second UI language gave a half-translated
// experience. All user-facing copy still routes through t()/en.json so it
// stays centralized and a locale could be reintroduced later if ever needed.
i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
    },
    lng: 'en',
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false, // React already escapes
    },
  });

if (typeof document !== 'undefined') {
  document.documentElement.lang = 'en';
}

export default i18n;
