// ============================================================
// Japanese words, built from the output of the analyzer in the service worker
// ============================================================

import type { JaToken, LemmatizedTerm } from '../types';

/**
 * N noun, adverb or other word without endings, Q noun that する makes a verb, V verb or adjective,
 * D verb or adjective that continues another, X auxiliary (ます, ない), T particle that ends a verb (て),
 * S suffix, P prefix, U number, J other particle, O anything else
 */
type TokenKind = 'N' | 'Q' | 'V' | 'D' | 'X' | 'T' | 'S' | 'P' | 'U' | 'J' | 'O';

interface Token extends JaToken {
  kind: TokenKind;
}

// Tags of the IPA dictionary, which the analyzer uses
const KINDS: [RegExp, TokenKind][] = [
  [/^名詞,(非自立|特殊),助動詞語幹/, 'O'], // よう in 行くようだ
  [/^名詞,数/, 'U'],
  [/^名詞,接尾/, 'S'],
  [/^名詞,サ変接続/, 'Q'],
  [/^(名詞|副詞|連体詞|接続詞|感動詞)/, 'N'],
  [/^(動詞|形容詞),自立/, 'V'],
  [/^(動詞|形容詞)/, 'D'],
  [/^助動詞/, 'X'],
  [/^助詞/, 'J'],
  [/^接頭詞/, 'P'],
];

const VERB_ENDING_PARTICLES = new Set(['て', 'で', 'ば', 'ちゃ', 'じゃ', 'たり', 'だり', 'ながら', 'つつ']);
const VERB_ENDING_PARTICLE_RE = /^助詞,(接続助詞|並立助詞)/;

// Verbs that the analyzer takes for separate words, but are only grammar: かもしれない
const GRAMMAR_VERBS = new Set(['しれる']);

// Kinds that can start a word, and the ones that continue a verb or adjective
const STARTING_KINDS = 'NQVUP';
const WORD_KINDS = 'NQV';
const VERB_ENDING_KINDS = 'XDTS';

const MAX_JOINED_TOKENS = 6;
// した is listed for 下, but is also a form of する. Longer words rarely look like a form of another.
const MIN_LENGTH_WITH_GRAMMAR = 4;

// 行ける (can go) is made from 行く
const POTENTIAL_ENDINGS = new Map(
  ['えう', 'けく', 'げぐ', 'せす', 'てつ', 'ねぬ', 'べぶ', 'めむ', 'れる'].map(([from, to]) => [`${from}る`, to])
);

const KANJI_RE = /[一-龥々]/;
const JAPANESE_RE = /[ぁ-ゖァ-ヺ一-龥]/;
const SINGLE_KANA_RE = /^[ぁ-ゖァ-ヺー]$/;

export function hasJapanese(text: string): boolean {
  return JAPANESE_RE.test(text);
}

function toToken(token: JaToken): Token {
  const isVerbEnding = VERB_ENDING_PARTICLES.has(token.text) && VERB_ENDING_PARTICLE_RE.test(token.pos);
  const kind = KINDS.find(([tag]) => tag.test(token.pos))?.[1] ?? 'O';
  return { ...token, kind: isVerbEnding ? 'T' : GRAMMAR_VERBS.has(token.base) ? 'D' : kind };
}

/** Create a parser that turns the analysis of a text into terms, preferring the given words. */
export function createJaParser(words: string[]) {
  const known = new Set(words);

  /** The longest listed word that the analyzer splits, such as 誕生日 into 誕生 and 日. */
  function findJoinedWord(tokens: Token[], start: number): { lemma: string; end: number } | undefined {
    // The 一日 of 十一日 is not a word
    if (tokens[start].kind === 'U' && tokens[start - 1]?.kind === 'U') return undefined;
    for (let end = Math.min(tokens.length, start + MAX_JOINED_TOKENS); end > start + 1; end--) {
      const last = tokens[end - 1];
      const beginning = tokens.slice(start, end - 1).map(({ text }) => text).join('');
      const lemma = [beginning + last.text, beginning + last.base].find((word) => known.has(word));
      const hasGrammar = tokens.slice(start + 1, end).some(({ kind }) => 'XTJ'.includes(kind));
      if (lemma && (!hasGrammar || lemma.length >= MIN_LENGTH_WITH_GRAMMAR)) return { lemma, end };
    }
    return undefined;
  }

  /** The listed form of a word, or its base form if it isn't listed. */
  function getLemma({ base, kind }: Token): string {
    if (known.has(base)) return base;
    const plain = base.replace(/^[おご御]/, ''); // お願い
    if (KANJI_RE.test(plain) && known.has(plain)) return plain;
    if (kind === 'V' && known.has(`${base}る`)) return `${base}る`; // 愛する, which the analyzer reads as 愛す
    const ending = kind === 'V' && POTENTIAL_ENDINGS.get(base.slice(-2));
    const verb = ending && base.slice(0, -2) + ending;
    return verb && known.has(verb) ? verb : base;
  }

  /** Where the endings of a word stop: 食べ, させ, まし and た are one word. */
  function findWordEnd(tokens: Token[], start: number): number {
    let end = start;
    let { kind } = tokens[end - 1];
    if (kind === 'Q' && tokens[end]?.base === 'する') {
      kind = 'V';
      end++;
    }
    if (kind !== 'V' && kind !== 'D') return end;
    while (end < tokens.length && VERB_ENDING_KINDS.includes(tokens[end].kind)) end++;
    return end;
  }

  return function parse(analysis: JaToken[]): LemmatizedTerm[] {
    const tokens = analysis.map(toToken);
    const terms: LemmatizedTerm[] = [];
    let i = 0;
    while (i < tokens.length) {
      const token = tokens[i];
      const joined = STARTING_KINDS.includes(token.kind) ? findJoinedWord(tokens, i) : undefined;
      const end = joined || WORD_KINDS.includes(token.kind) ? findWordEnd(tokens, joined?.end ?? i + 1) : i + 1;
      const text = tokens.slice(i, end).map(({ text }) => text).join('');
      const isWord = (!!joined || WORD_KINDS.includes(token.kind)) && !SINGLE_KANA_RE.test(text);
      terms.push({ text, lemma: isWord ? joined?.lemma ?? getLemma(token) : text, isWord });
      i = end;
    }
    return terms;
  };
}

/** Divide terms over the texts they were joined from: 食べます over 食 and べます. */
export function divideTerms(terms: LemmatizedTerm[], texts: string[]): LemmatizedTerm[][] {
  const rest = [...terms].reverse();
  return texts.map((text) => {
    const parts: LemmatizedTerm[] = [];
    let room = text.length;
    while (room > 0) {
      const term = rest.pop()!;
      parts.push({ ...term, text: term.text.slice(0, room) });
      if (term.text.length > room) rest.push({ ...term, text: term.text.slice(room), isContinued: true });
      room -= term.text.length;
    }
    return parts;
  });
}
