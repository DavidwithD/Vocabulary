// ============================================================
// Splitting text into sentences
// ============================================================

import type { Language } from '../types';

// Intl.Segmenter also ends a sentence after these: "Mr. Smith"
const ABBREVIATION_RE =
  /(?<!\p{L})(Mr|Mrs|Ms|Dr|Prof|St|Jr|Sr|vs|Gen|Rep|Sen|Capt|Lt|Col|Sgt|Rev|Mme|Mlle|MM|Sra|Srta|Dña|Ud|Uds)\.\s*$/u;
// "J. Smith", but "than I." and "the U.S." look the same, so the next word decides
const INITIAL_RE = /(?<!\p{L})\p{Lu}\.\s*$/u;
// Words that often start a sentence and are rarely names. Not "La" and "Le": "M. La Fontaine"
const SENTENCE_START_RE = new RegExp(
  `^\\P{L}*(${[
    'The|A|An|He|She|It|They|We|You|I|This|That|These|Those|There|Then|His|Her|Its|Their|Our|My|Your',
    'And|But|So|Or|If|When|While|After|Before|As|At|In|On|For|From|With|However|What|Why|How|Who|Where',
    'Il|Elle|Ils|Elles|Nous|Vous|Je|Tu|Les|Un|Une|Ce|Cette|Ces|Et|Mais|Puis|Dans|En|Pour',
    'El|Él|Ella|Ellos|Ellas|Los|Las|Una|Yo|Nosotros|Esto|Este|Esta|Pero|Entonces|Y',
  ].join('|')})(?![\\p{L}.])`,
  'u'
);
// 「元気？」と聞いた is one sentence, but とても and some others start a new one
const QUOTE_END_RE = /[」』]\s*$/;
const AFTER_QUOTE_RE = /^(と(?!ても|ころ|にかく|りあえず|もだち|もかく|もに|きどき|きに|うとう|つぜん|なり)|って|など|を)/;
const LETTER_RE = /\p{L}/u;
const LOWERCASE_START_RE = /^\P{L}*\p{Ll}/u;

/** Whether two segments are one sentence, as in `1. | The cat` or `"Why?" | she asked.` */
function belongTogether(segment: string, next: string): boolean {
  if (segment.endsWith('\n')) return false;
  if (!LETTER_RE.test(segment) || !LETTER_RE.test(next)) return true;
  if (ABBREVIATION_RE.test(segment) || LOWERCASE_START_RE.test(next)) return true;
  if (QUOTE_END_RE.test(segment) && AFTER_QUOTE_RE.test(next)) return true;
  return INITIAL_RE.test(segment) && !SENTENCE_START_RE.test(next);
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
