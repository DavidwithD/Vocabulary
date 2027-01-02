// ============================================================
// Typed wrapper around chrome.storage.local
// ============================================================

import type { CefrLevel, Language, TranslationMode, TranslationProvider, WordEntry } from '../types';

/** Shape of all active storage keys with their types and defaults */
export interface StoreData {
  words_en: WordEntry[];
  words_fr: WordEntry[];
  words_es: WordEntry[];
  words_ko: WordEntry[];
  words_ja: WordEntry[];
  language: Language;
  cefrLevel: CefrLevel;
  highlightEnabled: boolean;
  translationEnabled: boolean;
  /** Language to translate into, '' until one is chosen */
  translationLanguage: string;
  translationMode: TranslationMode;
  translationProvider: TranslationProvider;
  /** The user's own key for Google Cloud Translation, '' until entered */
  googleApiKey: string;
  /** When the last backup file was saved (ms since the epoch), 0 if never */
  lastBackupAt: number;
}

/** Typed change records passed to subscribe() listeners */
export type StoreChanges = {
  [K in keyof StoreData]?: { oldValue?: StoreData[K]; newValue?: StoreData[K] };
};

const DEFAULTS: StoreData = {
  words_en: [],
  words_fr: [],
  words_es: [],
  words_ko: [],
  words_ja: [],
  language: 'en',
  cefrLevel: 'B2',
  highlightEnabled: true,
  translationEnabled: false,
  translationLanguage: '',
  translationMode: 'words',
  translationProvider: 'google',
  googleApiKey: '',
  lastBackupAt: 0,
};

/** Get a single typed value, returning the built-in default if unset. */
export function get<K extends keyof StoreData>(key: K): Promise<StoreData[K]> {
  return new Promise((resolve) => {
    chrome.storage.local.get({ [key]: DEFAULTS[key] }, (data) => {
      resolve(data[key] as StoreData[K]);
    });
  });
}

/** Get multiple typed values in a single storage call. */
export function getMany<K extends keyof StoreData>(
  keys: K[]
): Promise<Pick<StoreData, K>> {
  const defaults = Object.fromEntries(keys.map((k) => [k, DEFAULTS[k]]));
  return new Promise((resolve) => {
    chrome.storage.local.get(defaults, (data) => {
      resolve(data as Pick<StoreData, K>);
    });
  });
}

/** Set a single typed value. */
export function set<K extends keyof StoreData>(
  key: K,
  value: StoreData[K]
): Promise<void> {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set({ [key]: value }, () => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve();
    });
  });
}

/** Remove a key from storage (for migrations). */
export function remove(key: string): Promise<void> {
  return new Promise((resolve) => {
    chrome.storage.local.remove(key, resolve);
  });
}

/** Get the word list for a language. */
export function getWords(lang: Language): Promise<WordEntry[]> {
  return get(`words_${lang}`);
}

/** Set the word list for a language. */
export function setWords(lang: Language, words: WordEntry[]): Promise<void> {
  return set(`words_${lang}`, words);
}

/**
 * Subscribe to storage changes for active keys.
 * Returns an unsubscribe function.
 */
export function subscribe(listener: (changes: StoreChanges) => void): () => void {
  const handler = (
    raw: Record<string, chrome.storage.StorageChange>,
    area: string
  ) => {
    if (area !== 'local') return;
    listener(raw as StoreChanges);
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
}
