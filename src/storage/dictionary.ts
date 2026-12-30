// ============================================================
// Downloaded dictionaries, kept in the extension's cache
// Only for extension contexts: in a content script, caches is the website's own.
// ============================================================

import type { Language } from '../types';

/** Translations by base form */
export type Dictionary = Record<string, string>;

// Built by scripts/build-dictionary-ko.js and published on a branch of its own
const BASE_URL = 'https://raw.githubusercontent.com/DavidwithD/Vocabulary/dictionaries';
const PAIRS = new Set(['ko-zh']);
const CACHE_NAME = 'dictionaries';
const DOWNLOAD_TIMEOUT_MS = 60_000;

function getUrl(source: Language, target: string): string | null {
  const pair = `${source}-${target}`;
  return PAIRS.has(pair) ? `${BASE_URL}/${pair}.json` : null;
}

/** Read the dictionary for a pair. Undefined if there is none, or it isn't downloaded. */
export async function readDictionary(
  source: Language,
  target: string
): Promise<Dictionary | undefined> {
  const url = getUrl(source, target);
  if (!url) return undefined;
  const cache = await caches.open(CACHE_NAME);
  return (await cache.match(url))?.json();
}

/** Whether this pair has a dictionary that still has to be downloaded. */
export async function isDictionaryMissing(source: Language, target: string): Promise<boolean> {
  const url = getUrl(source, target);
  if (!url) return false;
  const cache = await caches.open(CACHE_NAME);
  return !(await cache.match(url));
}

/** Download the dictionary for a pair, if it has one that isn't stored yet. */
export async function downloadDictionary(source: Language, target: string): Promise<void> {
  const url = getUrl(source, target);
  if (!url || !(await isDictionaryMissing(source, target))) return;
  const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`The server replied with ${response.status}`);
  // A Wi-Fi login page also counts as OK, so check that it is a dictionary before storing it
  await response.clone().json();
  const cache = await caches.open(CACHE_NAME);
  await cache.put(url, response);
}
