// ============================================================
// Languages that words can be translated into
// ============================================================

export const TRANSLATION_LANGUAGES: Record<string, string> = {
  ar: 'العربية',
  de: 'Deutsch',
  en: 'English',
  es: 'Español',
  fr: 'Français',
  hi: 'हिन्दी',
  id: 'Bahasa Indonesia',
  it: 'Italiano',
  ja: '日本語',
  ko: '한국어',
  nl: 'Nederlands',
  pl: 'Polski',
  pt: 'Português',
  ru: 'Русский',
  th: 'ไทย',
  tr: 'Türkçe',
  uk: 'Українська',
  vi: 'Tiếng Việt',
  zh: '简体中文',
  'zh-Hant': '繁體中文',
};

/** Pick the language that fits the browser's language, or '' if none does. */
export function matchLanguage(browserLanguage: string): string {
  const locale = new Intl.Locale(browserLanguage).maximize();
  if (locale.language === 'zh') return locale.script === 'Hant' ? 'zh-Hant' : 'zh';
  return locale.language in TRANSLATION_LANGUAGES ? locale.language : '';
}
