// ============================================================
// Lemmatization — dispatches to English (compromise.js) or French/Spanish/Korean (rule-based)
// ============================================================

import type { CoarsePOS, LemmatizedTerm, LemmaMatrixTerm } from '../types';
import { currentLanguage } from './state';
import { lemmatizeFr } from './lemmatizer-fr';
import { lemmatizeEs } from './lemmatizer-es';
import { createKoLemmatizer, isNounSuffix } from './lemmatizer-ko';
import nlp from 'compromise';

/**
 * Map fine-grained compromise.js tags to coarse POS categories.
 */
function toCoarsePOS(tags: string[] | undefined): CoarsePOS {
  if (!tags || !Array.isArray(tags) || tags.length === 0) {
    return 'Other';
  }
  if (
    tags.some(
      (t) =>
        t === 'Verb' ||
        t.includes('Tense') ||
        t === 'Gerund' ||
        t === 'Infinitive' ||
        t === 'PastParticiple' ||
        t === 'PresentParticiple'
    )
  ) {
    return 'Verb';
  }
  if (tags.some((t) => t === 'Adjective' || t === 'Comparable')) {
    return 'Adjective';
  }
  if (tags.some((t) => t === 'Adverb')) {
    return 'Adverb';
  }
  if (
    tags.some(
      (t) =>
        t === 'Noun' || t === 'Singular' || t === 'Plural' || t === 'Pronoun'
    )
  ) {
    return 'Noun';
  }
  return 'Other';
}


interface VerbConjugation {
  Infinitive?: string;
  PastTense?: string;
  PresentTense?: string;
  Gerund?: string;
  // Add other conjugation forms as needed
}

/**
 * Lemmatize a sentence while preserving pre/post punctuation and whitespace.
 * Uses compromise.js's compute('root') for better accuracy on verbs and nouns.
 * Returns an array of { text, lemma, pre, post } for each token.
 * @param text 
 * @returns { text: string; lemma: string; pre: string; post: string }[]
 */
export function lemmatizeEn(text: string): LemmaMatrixTerm[] {
  const doc = nlp(text)

  ;(doc as any).compute('root')

  const verbLemmas = new Map()
  doc.verbs().json().forEach((group: { verb: any; terms: any; }) => {
    const verb = group.verb
    if (!verb) return
    for (const term of group.terms) {
      const key = `${term.index[0]}_${term.index[1]}`
      if (term.tags.includes('Negative') || term.tags.includes('Adverb')) {
        continue
      } else {
        const conj = nlp(term.normal).verbs().conjugate()[0] as VerbConjugation | undefined
        verbLemmas.set(key, conj?.Infinitive || term.root || term.normal)
      }
    }
  })

  const json = doc.json()
  const result = []

  for (const sentence of json) {
    for (const term of sentence.terms) {
      if (term.tags.includes('Punctuation')) continue
      const key = `${term.index[0]}_${term.index[1]}`

      let lemma
      if (verbLemmas.has(key)) {
        lemma = verbLemmas.get(key)
      } else {
        lemma = term.root || term.normal || term.text.toLowerCase()
      }

      result.push({ text: term.text, lemma, pre: term.pre, post: term.post })
    }
  }

  return result
}

let lemmatizeKo: ((word: string) => string) | undefined;

/** Get the lemmatizer for French, Spanish or Korean. */
function getWordLemmatizer(): (word: string) => string {
  if (currentLanguage === 'fr') return lemmatizeFr;
  if (currentLanguage === 'es') return lemmatizeEs;
  // Built on first use, so pages in other languages don't pay for it
  return (lemmatizeKo ??= createKoLemmatizer(Object.values(CEFR_WORDS_KO).flat()));
}

// Ends in a letter or digit, then any closing marks: 서울, '학교', 서울(Seoul), 5%
const ENDS_IN_TEXT_RE = /[\p{L}\p{N}]["'”’)\]}」』》〉%]*$/u;
const ENDS_IN_NUMBER_RE = /\p{N}$/u;
const KO_COUNTERS = new Set(['일', '인', '도', '만', '과']); // Words of their own after a number: 3일

/** Whether a Korean token only continues the text before it, as in <a>서울</a>을. */
function isDetachedSuffix(token: string, before: string): boolean {
  if (currentLanguage !== 'ko' || !ENDS_IN_TEXT_RE.test(before)) return false;
  if (ENDS_IN_NUMBER_RE.test(before) && KO_COUNTERS.has(token)) return false;
  return isNounSuffix(token);
}

/**
 * Lemmatize a sentence dispatching to the correct language handler.
 * For English, uses lemmaMatrix (better accuracy with pre/post preservation).
 * For French/Spanish/Korean, falls back to word-by-word processing (no POS context).
 * 
 * `before` is the text right before this one on the page, e.g. of a link.
 *
 * Note: Return type varies by language:
 * - English: { text, lemma, pre, post }[]
 * - French/Spanish/Korean: { text, lemma, pos, isWord }[]
 */
export function lemmatizeSentence(
  text: string,
  before = ''
): LemmatizedTerm[] | LemmaMatrixTerm[] {
  if (currentLanguage === 'en') {
    return lemmatizeEn(text);
  }

  // Fallback for French/Spanish/Korean: word-by-word with their rule-based lemmatizers
  const tokens = text.match(/\p{L}+|[^\p{L}]+/gu) || [];
  const lemmatizer = getWordLemmatizer();
  const endOfBefore = before.slice(-10); // A few characters are enough to see how it ends

  return tokens.map((t, i) => {
    // Two tokens back, since the one before may be only a closing mark
    const textBefore = (i < 2 ? endOfBefore : '') + tokens.slice(Math.max(0, i - 2), i).join('');
    if (isDetachedSuffix(t, textBefore)) {
      return { text: t, lemma: '', pos: 'Other' as CoarsePOS, isWord: false };
    }
    const isWord = /\p{L}/u.test(t);
    return {
      text: t,
      lemma: isWord ? lemmatizer(t) : t,
      pos: 'Other' as CoarsePOS,
      isWord,
    };
  });
}
