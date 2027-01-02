// ============================================================
// Google Cloud Translation, with the user's own API key
// ============================================================

import type { Language } from '../types';

const API_URL = 'https://translation.googleapis.com/language/translate/v2';
const TIMEOUT_MS = 15_000; // A request that hangs would hold up the rest of the page

/** Google names Traditional Chinese by region. */
function toGoogleCode(language: string): string {
  return language === 'zh-Hant' ? 'zh-TW' : language;
}

/** Translate up to 128 texts, Google's limit per request, in the same order. */
export async function requestGoogleTranslations(
  apiKey: string,
  source: Language,
  target: string,
  texts: string[]
): Promise<string[]> {
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-goog-api-key': apiKey },
    body: JSON.stringify({ q: texts, source, target: toGoogleCode(target), format: 'text' }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch((error: Error) => {
    throw new Error(`Google Translate couldn't be reached: ${error.message}`);
  });
  // A proxy or login page may reply with something other than JSON
  const reply = await response.json().catch(() => null);
  const translations: { translatedText: string }[] | undefined = reply?.data?.translations;
  if (!response.ok || translations?.length !== texts.length) {
    throw new Error(`Google Translate: ${reply?.error?.message ?? `unexpected reply (${response.status})`}`);
  }
  return translations.map(({ translatedText }) => translatedText);
}
