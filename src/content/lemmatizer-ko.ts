// ============================================================
// Korean words and phrases, built from the output of the analyzer in the service worker
// ============================================================

import type { KoToken, LemmatizedTerm, Phrase } from '../types';
import { findPhrase, type KoWord, type Morpheme, type MorphemeKind } from './phrases-ko';

// Tags of the Sejong tag set, which the analyzer uses
const KINDS: [RegExp, MorphemeKind][] = [
  [/^(VV|VA|VX|VCN)$/, 'V'],
  [/^(XSV|XSA)$/, 'X'],
  [/^VCP$/, 'C'],
  [/^NNB$/, 'B'],
  [/^(N|XR|XPN)/, 'N'],
  [/^XSN$/, 'S'],
  [/^(MA|MM|IC)/, 'A'],
  [/^J/, 'J'],
  [/^EP$/, 'P'],
  [/^ETM$/, 'T'],
  [/^E/, 'E'],
];

// Short forms that the analyzer leaves as they are
const CONTRACTED_FORMS = new Map([
  ['내가', '나'],
  ['내게', '나'],
  ['제가', '저'],
  ['제게', '저'],
  ['네가', '너'],
  ['네게', '너'],
  ['누가', '누구'],
  ['이를', '이'], // Not 이르다
  ['놔', '놓다'],
  ['놔요', '놓다'],
]);

// Listed words that the analyzer takes for a form of another word
const FIXED_FORMS = new Set([
  ...['이렇게', '그렇게', '저렇게', '이같이', '따라서', '주요', '진실로', '보고서', '마을', '담요', '나들이'],
  ...['파도', '편의', '주의', '명의', '대가', '피로', '가로', '시야', '올가을', '일자', '년도', '배우', '인하'],
  ...['사나이', '온돌', '등산로', '지하도', '소아과', '안과', '정신과'],
]);

// Verbs that aren't in the word list, with the listed verb they are made from or a form of
const LISTED_VERBS = new Map([
  ['도우다', '돕다'],
  ['보여주다', '보이다'],
  ['알려주다', '알리다'],
]);

// 들어요 is a form of both 듣다 (hear) and 들다 (lift), and the analyzer always picks 들다
const HEAR_OR_LIFT_RE = /^들[어었으은을]/;
const HEARD_RE = /(음악|노래|소리|목소리|소식|이야기|얘기|말|말씀|수업|강의|라디오|뉴스|설명|대답|질문|소문)[을를]$/;

// Kinds that can't start a word, only continue one
const CONTINUING_KINDS = 'JEPTCSX';

const HANGUL_RE = /[가-힣]/;
const LETTER_OR_DIGIT_RE = /[\p{L}\p{N}]/u;

export function hasKorean(text: string): boolean {
  return HANGUL_RE.test(text);
}

/** The start of the text's first word, if that is in the text before it, as in <a>서울</a>을. */
function getWordStart(text: string, before: string): string {
  return /^\s/.test(text) ? '' : /\S{0,20}$/.exec(before)![0];
}

/** What to analyze for a text, given the text right before it on the page. */
export function withWordStart(text: string, before: string): string {
  return getWordStart(text, before) + text;
}

function toMorpheme({ text, pos }: KoToken): Morpheme {
  return { text, kind: KINDS.find(([tag]) => tag.test(pos))?.[1] ?? 'O' };
}

/** Find the morphemes of each space-separated word. */
function groupByWord(text: string, starts: number[], tokens: KoToken[]): Morpheme[][] {
  // The analyzer counts an emoji as one character, but JavaScript as two
  const indexes: number[] = [];
  let index = 0;
  for (const char of text) {
    indexes.push(index);
    index += char.length;
  }

  const groups = starts.map((): Morpheme[] => []);
  let word = 0;
  for (const token of tokens) {
    while (word + 1 < starts.length && starts[word + 1] <= indexes[token.start]) word++;
    const morpheme = toMorpheme(token);
    // The ㄹ of 살 수 is sometimes given to the second word
    const isLate = word > 0 && !groups[word].length && morpheme.kind === 'T' && !HANGUL_RE.test(token.text);
    groups[isLate ? word - 1 : word]?.push(morpheme);
  }
  return groups;
}

/** Give each morpheme to the part of the word it is written in: '학교'는 has 학교 and 는. */
function splitByPart(word: string, parts: { text: string; start: number }[], morphemes: Morpheme[]): Morpheme[][] {
  if (parts.length === 1) return [morphemes.filter(({ kind }) => kind !== 'O')];
  const groups = parts.map((): Morpheme[] => []);
  let position = 0;
  for (const morpheme of morphemes) {
    // A stem and ending that share a syllable aren't written as they are here
    const found = word.indexOf(morpheme.text, position);
    const start = found >= 0 && found <= position + 1 ? found : position;
    if (start === found) position = found + morpheme.text.length;
    const part = parts.findIndex((p) => start < p.start + p.text.length);
    if (part < 0 || morpheme.kind === 'O') continue;
    // A noun may run on into the next part, as 서울역 in <a>서울</a>역
    const length = parts[part].start + parts[part].text.length - start;
    const isSplit = start === found && morpheme.kind === 'N' && morpheme.text.length > length && part + 1 < parts.length;
    groups[part].push(isSplit ? { ...morpheme, text: morpheme.text.slice(0, length) } : morpheme);
    if (isSplit) groups[part + 1].push({ ...morpheme, text: morpheme.text.slice(length) });
  }
  return groups;
}

/** Create a parser that turns a text and its analysis into terms, preferring the given words. */
export function createKoParser(words: string[]) {
  const known = new Set(words);

  /** The listed form of a verb or adjective, if there is one. */
  function getPredicate(stem: string): string | undefined {
    const predicate = `${stem}다`;
    if (known.has(predicate)) return predicate;
    const honorific = `${stem}시다`; // 주무시다 is listed, but not 주무다
    return known.has(honorific) ? honorific : LISTED_VERBS.get(predicate);
  }

  /** The base form, or '' if this is only a particle, ending or form of 이다. */
  function getLemma({ text, morphemes }: KoWord): string {
    if (FIXED_FORMS.has(text)) return text;
    const contracted = CONTRACTED_FORMS.get(text);
    if (contracted) return contracted;

    // A dictionary form, or a compound such as 큰길
    const isCompound = /V.*N/.test(morphemes.map(({ kind }) => kind).join(''));
    if (known.has(text) && (text.endsWith('다') || isCompound)) return text;

    let stem = '';
    for (const { text: part, kind } of morphemes) {
      if (kind === 'V' || kind === 'X') {
        // Only the noun of 검토하다 is listed
        return getPredicate(stem + part) ?? (known.has(stem) ? stem : `${stem}${part}다`);
      }
      // Nouns don't take endings, so this is a verb it doesn't know in this form: 주무세요
      if (stem && (kind === 'E' || kind === 'P')) return getPredicate(stem) ?? stem;
      if (!'NBSA'.includes(kind) || (stem && part === '들')) break;
      stem += part;
    }
    return stem === '거' ? '것' : stem;
  }

  /** The base form of a separate word that the analyzer takes for a particle or ending: 서 in 서 있는. */
  function getMistakenLemma({ text, morphemes }: KoWord): string {
    if (known.has(text)) return text;
    const first = morphemes[0]?.text;
    return getPredicate(text) ?? (known.has(first) ? first : text);
  }

  function markPhrases(run: { term: LemmatizedTerm; word: KoWord }[]): void {
    for (let i = 0; i < run.length; ) {
      const match = findPhrase(run.slice(i).map(({ word }) => word));
      if (match) {
        const phrase: Phrase = { text: match.text, spans: [] };
        run.slice(i, i + match.length).forEach(({ term }, index) => (term.phrase = { phrase, index }));
      }
      i += match?.length ?? 1;
    }
  }

  /** `tokens` is the analysis of `withWordStart(text, before)`. */
  return function parse(text: string, before: string, tokens: KoToken[]): LemmatizedTerm[] {
    const wordStart = getWordStart(text, before);
    const analyzed = wordStart + text;
    const words = [...analyzed.matchAll(/\S+/g)];
    const groups = groupByWord(analyzed, words.map((word) => word.index!), tokens);

    const terms: LemmatizedTerm[] = [];
    let run: { term: LemmatizedTerm; word: KoWord }[] = []; // Words with only spaces between them
    let end = wordStart.length;
    const addGap = (until: number) => {
      const gap = analyzed.slice(end, until);
      if (gap) terms.push({ text: gap, lemma: gap, isWord: false });
      if (gap.trim()) {
        markPhrases(run);
        run = [];
      }
    };

    words.forEach((word, i) => {
      // Letters from the text before are a part of their own
      const lengthBefore = Math.max(0, wordStart.length - word.index!);
      const parts = [word[0].slice(0, lengthBefore), word[0].slice(lengthBefore)].flatMap((piece, i) =>
        [...piece.matchAll(/\p{L}+/gu)].map((part) => ({ text: part[0], start: part.index! + i * lengthBefore }))
      );
      const morphemes = splitByPart(word[0], parts, groups[i]);
      parts.forEach((part, j) => {
        const start = word.index! + part.start;
        if (start < wordStart.length) return; // In the text before
        addGap(start);
        end = start + part.text.length;
        const koWord = { text: part.text, morphemes: morphemes[j] };
        const isHeard = HEARD_RE.test(words[i - 1]?.[0] ?? '') && HEAR_OR_LIFT_RE.test(part.text);
        // Such as 는 in '학교'는
        const followsText = LETTER_OR_DIGIT_RE.test(word[0].slice(0, part.start));
        const isWord = !followsText || !CONTINUING_KINDS.includes(morphemes[j][0]?.kind ?? 'O');
        // Without a sentence around it, a listed word is most likely just that word
        const isAlone = analyzed.trim() === part.text && known.has(part.text);
        const getWordLemma = () => (isAlone ? part.text : getLemma(koWord) || getMistakenLemma(koWord));
        const lemma = isHeard ? '듣다' : isWord ? getWordLemma() : '';
        const term = { text: part.text, lemma, isWord };
        terms.push(term);
        if (isWord) run.push({ term, word: koWord });
      });
    });
    addGap(analyzed.length);
    markPhrases(run);
    return terms;
  };
}
