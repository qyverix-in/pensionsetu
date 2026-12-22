import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import te from './locales/te.json';
import hi from './locales/hi.json';

const savedLang = (() => {
  try {
    const val = localStorage.getItem('ps_ui_lang');
    if (val === 'en' || val === 'te' || val === 'hi') return val;
  } catch {
    // ignore
  }
  return 'en';
})();

i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    te: { translation: te },
    hi: { translation: hi },
  },
  lng: savedLang,
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
});

export function setAppLanguage(lang: 'en' | 'te' | 'hi') {
  i18n.changeLanguage(lang);
  document.documentElement.lang = lang;
  try {
    // Store ONLY non-sensitive UI language preference
    localStorage.setItem('ps_ui_lang', lang);
  } catch {
    // ignore
  }
}

document.documentElement.lang = savedLang;

export default i18n;
