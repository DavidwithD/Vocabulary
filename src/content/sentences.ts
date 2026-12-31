// ============================================================
// Splitting text into sentences
// ============================================================

import type { Language } from '../types';

// Intl.Segmenter also ends a sentence after these: "Mr. Smith", "J. Smith"
const ABBREVIATION_RE =
  /(?<!\p{L})(Mr|Mrs|Ms|Dr|Prof|St|Jr|Sr|vs|Gen|Rep|Sen|Capt|Lt|Col|Sgt|Rev|Mme|Mlle|MM|Sra|Srta|Dña|Ud|Uds|\p{Lu})\.\s*$/u;
const LETTER_RE = /\p{L}/u;
const LOWERCASE_START_RE = /^\P{L}*\p{Ll}/u;

/** Whether two segments are one sentence, as in `1. | The cat` or `"Why?" | she asked.` */
function belongTogether(segment: string, next: string): boolean {
  if (segment.endsWith('\n')) return false;
  if (!LETTER_RE.test(segment) || !LETTER_RE.test(next)) return true;
  return ABBREVIATION_RE.test(segment) || LOWERCASE_START_RE.test(next);
}

/** Split text into sentences that add up to the same text. A line break always ends a sentence. */
export function splitSentences(text: string, language: Language): string[] {
  const sentences: string[] = [];
  for (const { segment } of new Intl.Segmenter(language, { granularity: 'sentence' }).segment(text)) {
    const last = sentences.length - 1;
    if (last >= 0 && belongTogether(sentences[last], segment)) sentences[last] += segment;
    else sentences.push(segment);
  }
  return sentences;
}
