// ============================================================
// Downloading Chrome's language packs
// ============================================================

import type { Language } from '../types';

function getAvailability(source: Language, target: string): Promise<TranslatorAvailability> {
  return Translator.availability({ sourceLanguage: source, targetLanguage: target });
}

export async function isLanguagePackReady(source: Language, target: string): Promise<boolean> {
  return typeof Translator !== 'undefined' && (await getAvailability(source, target)) === 'available';
}

/** Throw a message meant for the user if this pair can't be translated by any service. */
export function checkLanguagePair(source: Language, target: string): void {
  if (!target) throw new Error('Choose a language to translate into, then turn translation on.');
  if (source === target) {
    throw new Error("You can't translate into the language you are learning. Choose another, then turn translation on.");
  }
}

/**
 * Download the language pack for a pair if needed. Once downloaded, it works on every site.
 * Call it from a click: Chrome refuses to start a download without one.
 */
export async function downloadLanguagePack(
  source: Language,
  target: string,
  onProgress: (fraction: number) => void
): Promise<void> {
  if (typeof Translator === 'undefined') throw new Error('Translation needs Chrome 138 or later.');
  if ((await getAvailability(source, target)) === 'unavailable') {
    throw new Error("Chrome can't translate this pair of languages on this computer.");
  }
  const translator = await Translator.create({
    sourceLanguage: source,
    targetLanguage: target,
    monitor: (m) => m.addEventListener('downloadprogress', (e) => onProgress(e.loaded)),
  });
  translator.destroy();
}
