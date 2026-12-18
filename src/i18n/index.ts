import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import en from "./locales/en.json";
import am from "./locales/am.json";

const STORAGE_KEY = "app_lang";
const SUPPORTED_LANGS = ["en", "am"] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGS)[number];

const getInitialLanguage = (): SupportedLanguage => {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored && (SUPPORTED_LANGS as readonly string[]).includes(stored)) return stored as SupportedLanguage;

  const browserLang = navigator.language?.toLowerCase() || "";
  if (browserLang.startsWith("am")) return "am";
  return "en";
};

const applyDocumentLanguage = (lng: string) => {
  document.documentElement.lang = lng === "am" ? "am" : "en";
};

void i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      am: { translation: am }
    },
    lng: getInitialLanguage(),
    fallbackLng: "en",
    interpolation: { escapeValue: false }
  })
  .then(() => applyDocumentLanguage(i18n.language))
  .catch(console.error);

i18n.on("languageChanged", (lng) => {
  if ((SUPPORTED_LANGS as readonly string[]).includes(lng)) {
    localStorage.setItem(STORAGE_KEY, lng);
  }
  applyDocumentLanguage(lng);
});

export { STORAGE_KEY, SUPPORTED_LANGS };
export default i18n;

