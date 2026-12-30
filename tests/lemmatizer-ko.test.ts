import { describe, it, expect } from 'vitest';
import { parse, words } from './korean-parser';

async function getLemmas(text: string): Promise<string[]> {
  return (await parse(text)).filter((term) => term.isWord).map((term) => term.lemma);
}

/** Each case is a text and the base forms of its words. */
function expectLemmas(cases: [string, string][]): void {
  it.each(cases)('%s -> %s', async (text, lemmas) => {
    expect((await getLemmas(text)).join(' ')).toBe(lemmas);
  });
}

describe('Korean base forms', () => {
  describe('nouns with particles', () => {
    expectLemmas([
      ['학교', '학교'], ['학교에서는', '학교'], ['학생이', '학생'], ['학생들에게', '학생'],
      ['사람들은', '사람'], ['집으로', '집'], ['서울로', '서울'], ['우리는', '우리'],
      ['나는', '나'], ['제가', '저'], ['내게', '나'], ['어디서', '어디'], ['여기서는', '여기'],
      ['최고', '최고'], ['학생입니다', '학생'], ['의사였다', '의사'], ['친구하고', '친구'],
      ['정의를', '정의'], ['코로나는', '코로나'], ['한국인은', '한국인'],
    ]);
  });

  describe('verbs and adjectives', () => {
    expectLemmas([
      ['먹고', '먹다'], ['먹었습니다', '먹다'], ['간다', '가다'], ['갔다', '가다'], ['갑니다', '가다'],
      ['왔어요', '오다'], ['봤다', '보다'], ['마셨다', '마시다'], ['좋은', '좋다'], ['느꼈다', '느끼다'],
      ['가시겠습니까', '가다'], ['오셨어요', '오다'], ['계세요', '계시다'], ['주무세요', '주무시다'],
      ['만드는', '만들다'], ['아는', '알다'], ['걸으면', '걷다'], ['지은', '짓다'], ['웃으면', '웃다'],
      ['도와주는', '도와주다'], ['추워요', '춥다'], ['아름다운', '아름답다'],
      ['몰라요', '모르다'], ['썼다', '쓰다'], ['예뻐요', '예쁘다'], ['커서', '크다'], ['놔요', '놓다'],
      ['합니다', '하다'], ['생각해요', '생각하다'], ['됐다', '되다'], ['아니에요', '아니다'],
    ]);
  });

  describe('listed verbs that the analyzer splits', () => {
    expectLemmas([
      ['날씨가 좋아졌다', '날씨 좋아지다'], ['봄이 가까워지고 있다', '봄 가까워지다 있다'],
      ['병이 심해졌다', '병 심해지다'], ['모두 기뻐했다', '모두 기뻐하다'],
      ['친구를 위로했다', '친구 위로하다'], ['하느님께 기도했다', '하느님 기도하다'],
      ['날씨가 좋지 않다', '날씨 좋다 않다'], ['학교에 가기도 했다', '학교 가다 하다'],
    ]);
  });

  describe('words that are not listed', () => {
    expectLemmas([
      ['알고리즘을', '알고리즘'], ['알고리즘입니다', '알고리즘'], ['자본주의', '자본주의'],
      ['속삭였다', '속삭이다'], ['서둘렀다', '서두르다'], ['긁었다', '긁다'],
    ]);
  });

  describe('words that depend on the sentence', () => {
    expectLemmas([
      ['바다를 볼 수 있다', '바다 보다 수 있다'],
      ['바다를 볼 수 없었다', '바다 보다 수 없다'],
      ['바다가 보고 싶지 않다', '바다 보다 싶다 않다'],
      ['볼이 빨개졌다', '볼 빨갛다'],
      ['공짜로 산 셈이다', '공짜 사다 셈'],
      ['높은 산 뒤에', '높다 산 뒤'],
      ['비가 올 듯하다', '비 오다 듯하다'],
      ['저를 도와 주세요', '저 돕다 주다'],
      ['따뜻한 차 주세요', '따뜻하다 차 주다'],
      ['이 가방이 마음에 들어요', '이 가방 마음 들다'],
      ['음악을 들어요', '음악 듣다'],
      ['이야기를 들은 뒤', '이야기 듣다 뒤'],
      ['수업을 들어갔다', '수업 들어가다'],
      ['친구를 도우면 좋다', '친구 돕다 좋다'],
      ['여기서 평생 살게요', '여기 평생 살다'],
      ['엄마가 보고 싶다', '엄마 보다 싶다'],
      ['다른 것 주세요', '다른 것 주다'],
      ['이를 위해', '이 위하다'],
    ]);
  });

  it('keeps every listed word that stands alone', async () => {
    const lemmas = await Promise.all(words.map(getLemmas));
    expect(lemmas.map((found) => found.join(' '))).toEqual(words);
  });

  describe('listed words that look like a noun with a particle', () => {
    expectLemmas([
      ['파도 소리가 들린다', '파도 소리 들리다'], ['편의 시설', '편의 시설'],
      ['할 수도 있다', '하다 수 있다'], ['화가 났다', '화 나다'],
    ]);
  });

  describe('separate words that look like a particle or ending', () => {
    expectLemmas([['서 있는 사람', '서다 있다 사람'], ['게를 먹었다', '게 먹다']]);
  });

  it('finds the same words in a long text, in a reasonable time', async () => {
    const start = performance.now();
    const lemmas = await getLemmas('👍 바다를 볼 수 있다. '.repeat(2000));
    expect(lemmas).toEqual(Array(2000).fill(['바다', '보다', '수', '있다']).flat());
    expect(performance.now() - start).toBeLessThan(10_000); // Over 30 s if analyzed as a whole
  }, 60_000);

  it.each(['바다를 보고 학교에 가서 ', '학교에서', '바다를 보고\n'])('splits "%s" anywhere if it never ends', async (part) => {
    const text = part.repeat(300);
    expect((await parse(text)).map((term) => term.text).join('')).toBe(text);
  });

  it.each(['  두  칸 ', '👍 볼 수 있다!', "'학교'는 (Seoul)에서 3일", 'ㅋㅋ 정말?', '한자(漢字)를'])(
    'keeps the text of "%s"',
    async (text) => expect((await parse(text)).map((term) => term.text).join('')).toBe(text)
  );

  it('finds words after an emoji', async () =>
    expect(await getLemmas('👍👍 바다를 볼 수 있다')).toEqual(['바다', '보다', '수', '있다']));
});
