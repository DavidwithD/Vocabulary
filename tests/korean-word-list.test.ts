// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, it, expect, vi } from 'vitest';
import { highlightWords } from '../src/content/highlighter';
import { createKoLemmatizer } from '../src/content/lemmatizer-ko';
import { pageUnfamiliarLemmas, setCommonWords, setCurrentLanguage } from '../src/content/state';
import type { CefrWordData } from '../src/types';

const source = readFileSync('data/cefr-words-ko.js', 'utf8');
const wordData: CefrWordData = new Function(`${source}; return CEFR_WORDS_KO;`)();
const words = Object.values(wordData).flat();

describe('createKoLemmatizer with the full word list', () => {
  const lemmatize = createKoLemmatizer(words);

  it('keeps every listed word as it is', () =>
    expect(words.filter((word) => lemmatize(word) !== word)).toEqual([]));

  it('finds the verb in every 하고 form', () => {
    const verbs = words.filter((word) => word.endsWith('하다') && word.length > 2);
    const isWrong = (verb: string) => lemmatize(`${verb.slice(0, -1)}고`) !== verb;
    expect(verbs.filter(isWrong)).toEqual([]);
  });

  it.each([
    // 하고 as a particle
    ['친구하고', '친구'],
    // Verbs and adjectives that look like another word
    ['가는', '가다'], ['가는데', '가다'], ['가는지', '가다'], ['갈게요', '가다'], ['갈지', '가다'],
    ['갈아요', '갈다'], ['가늘고', '가늘다'], ['가지고', '가지다'],
    ['해야', '하다'], ['해야만', '하다'], ['해도', '하다'], ['와야', '오다'], ['와도', '오다'], ['자야', '자다'],
    ['적은', '적다'], ['입은', '입다'], ['남은', '남다'], ['파란', '파랗다'],
    ['아니에요', '아니다'], ['아니예요', '아니다'],
    // Contractions
    ['계세요', '계시다'], ['주무세요', '주무시다'], ['마세요', '말다'],
    ['놔', '놓다'], ['놔요', '놓다'], ['놨다', '놓다'], ['놓아', '놓다'],
    ['여기서', '여기'], ['여기서는', '여기'], ['거기서', '거기'], ['저기서', '저기'], ['어디서', '어디'],
    ['내게', '나'], ['제게', '저'], ['네게', '너'],
    // One-syllable nouns
    ['집은', '집'], ['몸도', '몸'], ['물의', '물'], ['나야', '나'], ['나도', '나'], ['책이다', '책'],
    // Nouns outside the list that start with a listed noun
    ['정의', '정의'], ['정의를', '정의'], ['논의', '논의'], ['주가', '주가'], ['코로나', '코로나'],
    ['코로나는', '코로나'], ['바이든', '바이든'], ['한국인', '한국인'], ['한국인은', '한국인'],
    ['학생인', '학생'],
  ])('%s -> %s', (word, lemma) => expect(lemmatize(word)).toBe(lemma));
});

describe('Korean particles separated from their noun', () => {
  beforeAll(() => {
    vi.stubGlobal('CEFR_WORDS_KO', wordData);
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => run());
    setCurrentLanguage('ko');
    setCommonWords(new Set());
  });
  beforeEach(() => pageUnfamiliarLemmas.clear());

  it.each([
    ['after a link', '<a>서울</a>을 <a>학교</a>에서는', ['서울', '학교']],
    ['after a quote', "'서울'의 “학교”는", ['서울', '학교']],
    ['after a bracket in another element', '<b>서울(Seoul)</b>은', ['서울']],
    ['with a form of 이다', "'학교'입니다", ['학교']],
    ['but not after a space', '<a>서울</a> 이 집', ['서울', '이', '집']],
    ['but not after an opening quote', '서울 "이 집"', ['서울', '이', '집']],
    ['but not a counter after a number', '3일', ['일']],
  ])('are not highlighted %s', (_name, html, lemmas) => {
    document.body.innerHTML = html;
    const text = document.body.textContent;
    highlightWords(document.body);
    expect([...pageUnfamiliarLemmas.keys()]).toEqual(lemmas);
    expect(document.body.textContent).toBe(text);
  });
});
