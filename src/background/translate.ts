// ============================================================
// Translation with Google, or Chrome's built-in, on-device Translator
// ============================================================

import * as store from '../storage/store';
import { cacheTranslations, getCachedTranslations } from '../storage/translation-cache';
import type { Language } from '../types';
import { requestGoogleTranslations } from './google-translate';

// Both last until Chrome stops the worker; translating again takes only milliseconds
const translators = new Map<string, Promise<Translator>>();
const translations = new Map<string, string>();

/** Tidy a translated word. Empty if there is nothing useful to show, as for most names. */
export function cleanTranslation(word: string, translated: string): string {
  const text = translated.trim().replace(/[.。]+$/, '');
  return text.toLowerCase() === word.toLowerCase() ? '' : text;
}

function getTranslator(source: Language, target: string): Promise<Translator> {
  const pair = `${source}:${target}`;
  let translator = translators.get(pair);
  if (!translator) {
    translator = Translator.create({ sourceLanguage: source, targetLanguage: target });
    // Let a later request try again, e.g. once the language pack is downloaded
    translator.catch(() => translators.delete(pair));
    translators.set(pair, translator);
  }
  return translator;
}

/** Translate texts one by one. Fails if the popup hasn't downloaded the language pack. */
async function translateWithChrome(source: Language, target: string, texts: string[]): Promise<Map<string, string>> {
  if (typeof Translator === 'undefined') throw new Error('Translation needs a newer Chrome');
  const translator = await getTranslator(source, target);
  const result = new Map<string, string>();
  for (const text of texts) {
    const key = `${source}:${target}:${text}`;
    let translated = translations.get(key);
    if (translated === undefined) {
      translated = await translator.translate(text).catch((error) => {
        translators.delete(`${source}:${target}`); // it may be broken, so make a new one next time
        throw error;
      });
      translations.set(key, translated);
    }
    result.set(text, translated);
  }
  return result;
}

/** Translate the texts that weren't translated before in one request. */
async function translateWithGoogle(
  apiKey: string,
  source: Language,
  target: string,
  texts: string[]
): Promise<Map<string, string>> {
  if (!apiKey) throw new Error('Add a Google API key, or translate with Chrome');
  const getKey = (text: string) => `${source}:${target}:${text}`;
  const cached = await getCachedTranslations(texts.map(getKey));
  const missing = texts.filter((_, i) => cached[i] === undefined);
  const added = missing.length > 0 ? await requestGoogleTranslations(apiKey, source, target, missing) : [];
  await cacheTranslations(missing.map((text, i) => [getKey(text), added[i]]));
  const addedByText = new Map(missing.map((text, i) => [text, added[i]]));
  return new Map(texts.map((text, i) => [text, cached[i] ?? addedByText.get(text)!]));
}

async function translateTexts(source: Language, target: string, texts: string[]): Promise<Map<string, string>> {
  const { translationProvider, googleApiKey } = await store.getMany(['translationProvider', 'googleApiKey']);
  return translationProvider === 'google'
    ? translateWithGoogle(googleApiKey, source, target, texts)
    : translateWithChrome(source, target, texts);
}

/** Translate words, returned by word. */
export async function translateWords(
  source: Language,
  target: string,
  words: string[]
): Promise<Record<string, string>> {
  const translated = await translateTexts(source, target, words);
  return Object.fromEntries([...translated].map(([word, text]) => [word, cleanTranslation(word, text)]));
}

/** Translate sentences, returned in the same order. Empty for one that stayed the same. */
export async function translateSentences(source: Language, target: string, sentences: string[]): Promise<string[]> {
  const translated = await translateTexts(source, target, sentences);
  return sentences.map((sentence) => {
    const text = translated.get(sentence)!.trim();
    return text === sentence ? '' : text;
  });
}
