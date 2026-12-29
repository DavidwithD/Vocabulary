// ============================================================
// Word list changes (pure logic)
// ============================================================

import type { TrackedStatus, WordEntry } from '../types';

export function getStatus(words: WordEntry[], word: string): TrackedStatus {
  const entry = words.find((e) => e.word.toLowerCase() === word);
  return entry ? entry.status || 'familiar' : 'unknown';
}

/** Return the list with `word` moved to the given status; 'unknown' removes it. */
export function withStatus(
  words: WordEntry[],
  word: string,
  to: TrackedStatus
): WordEntry[] {
  if (to === 'unknown') {
    return words.filter((e) => e.word.toLowerCase() !== word);
  }
  if (getStatus(words, word) === 'unknown') {
    return [{ word, status: to }, ...words];
  }
  return words.map((e) =>
    e.word.toLowerCase() === word ? { ...e, status: to } : e
  );
}

/** Add the words that `current` lacks. Words in both keep their current status. */
export function mergeWords(
  current: WordEntry[],
  imported: WordEntry[]
): WordEntry[] {
  const known = new Set(current.map((e) => e.word.toLowerCase()));
  return [
    ...current,
    ...imported.filter((e) => !known.has(e.word.toLowerCase())),
  ];
}
