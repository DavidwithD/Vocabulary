import { describe, it, expect } from 'vitest';
import { divideTerms } from '../src/content/lemmatizer-ja';
import { analyze, parse } from './japanese-parser';

/** The words of a text with their base forms, as `text:base`, or only `text` if they are equal. */
async function getWords(text: string): Promise<string[]> {
  const words = (await parse(text)).filter(({ isWord }) => isWord);
  return words.map(({ text, lemma }) => (text === lemma ? text : `${text}:${lemma}`));
}

describe('Japanese base forms', () => {
  it.each([
    ['past', '本を読んだ', ['本', '読んだ:読む']],
    ['causative, passive and polite', '野菜を食べさせられました', ['野菜', '食べさせられました:食べる']],
    ['a verb that continues another', '雨が降っていたので', ['雨', '降っていた:降る']],
    ['obligation', '手紙を書かなければならない', ['手紙', '書かなければならない:書く']],
    ['contracted', '約束を忘れちゃった', ['約束', '忘れちゃった:忘れる']],
    ['potential', '旅行に行けません', ['旅行', '行けません:行く']],
    ['adjective', '料理は美味しかったです', ['料理', '美味しかったです:美味しい']],
    ['noun made from an adjective', '高さは', ['高さ:高い']],
    ['noun with する', '日本語を勉強している', ['日本語', '勉強している:勉強']],
    ['する on its own', '宿題をした', ['宿題', 'した:する']],
    ['verb listed with する', '愛している', ['愛している:愛する']],
    ['adjectival noun without its ending', '静かな海', ['静か', '海']],
    ['こと before に', '行くことにした', ['行く', 'こと', 'した:する']],
  ])('finds the base form: %s', async (_name, text, words) => {
    expect(await getWords(text)).toEqual(words);
  });

  it.each([
    ['a suffix', '誕生日に外国人と', ['誕生日', '外国人']],
    ['a prefix', 'お弁当とお皿', ['お弁当', 'お皿']],
    ['ご written as 御 in the list', '朝ご飯とご飯', ['朝ご飯', 'ご飯']],
    ['a particle', 'いつまでも待つ', ['いつまでも', '待つ']],
  ])('joins a listed word that the analyzer splits at %s', async (_name, text, words) => {
    expect(await getWords(text)).toEqual(words);
  });

  it.each([
    ['particles and punctuation', 'には、から。'],
    ['numbers and counters', '二週間'],
    ['the end of a larger number', '十一日に'],
    ['grammar', 'かもしれない'],
  ])('finds no words in %s', async (_name, text) => {
    expect(await getWords(text)).toEqual([]);
  });

  it.each(['雨が\n降る 😀学校　へ、行った。', 'Webサイトを「見た」！', '  ', '日本\ud83d…学校\0へ'])('keeps all of the text: %j', async (text) => {
    const terms = await parse(text);
    expect(terms.map((term) => term.text).join('')).toBe(text);
  });

  it('finds the words beside half of an emoji', async () => {
    expect(await getWords('学校\ud83d')).toEqual(['学校']);
  });

  it('finds the same words in a long text without 。, in a reasonable time', async () => {
    const sentence = '学校で友達と話した！';
    const words = await getWords(sentence);
    const start = performance.now();
    expect(await getWords(sentence.repeat(5000))).toEqual(Array(5000).fill(words).flat());
    expect(performance.now() - start).toBeLessThan(5000); // 15 s or more if analyzed as one piece
  });

  it('handles an empty analysis', async () => {
    expect(await analyze([''])).toEqual([[]]);
    expect(await parse('')).toEqual([]);
  });
});

describe('divideTerms', () => {
  it('gives each text its part of a word', () => {
    const word = { lemma: '食べる', isWord: true };
    expect(divideTerms([{ text: '食べます', ...word }], ['食', '', 'べます'])).toEqual([
      [{ text: '食', ...word }],
      [],
      [{ text: 'べます', ...word, isContinued: true }],
    ]);
  });
});
