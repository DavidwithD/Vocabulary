// ============================================================
// Word translation with a downloaded dictionary or Chrome's built-in, on-device Translator
// ============================================================

import { readDictionary, type Dictionary } from '../storage/dictionary';
import type { Language } from '../types';

// These last until Chrome stops the worker; translating again takes only milliseconds
const translators = new Map<string, Promise<Translator>>();
const translations = new Map<string, string>();
const dictionaries = new Map<string, Dictionary>();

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

async function getDictionary(source: Language, target: string): Promise<Dictionary | undefined> {
  const pair = `${source}:${target}`;
  const dictionary = dictionaries.get(pair) ?? (await readDictionary(source, target));
  // Don't remember a missing one, since the popup may download it later
  if (dictionary) dictionaries.set(pair, dictionary);
  return dictionary;
}

/**
 * Translate words one by one, with the dictionary first if there is one.
 * Fails if the popup hasn't downloaded the language pack.
 */
export async function translateWords(
  source: Language,
  target: string,
  words: string[]
): Promise<Record<string, string>> {
  if (typeof Translator === 'undefined') throw new Error('Translation needs a newer Chrome');
  const translator = await getTranslator(source, target);
  const dictionary = await getDictionary(source, target);
  const result: Record<string, string> = {};
  for (const word of words) {
    const key = `${source}:${target}:${word}`;
    let text = dictionary?.[word] ?? translations.get(key);
    if (text === undefined) {
      const translated = await translator.translate(word).catch((error) => {
        translators.delete(`${source}:${target}`); // it may be broken, so make a new one next time
        throw error;
      });
      text = cleanTranslation(word, translated);
      translations.set(key, text);
    }
    result[word] = text;
  }
  return result;
}
