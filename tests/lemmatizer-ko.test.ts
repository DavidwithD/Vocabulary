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

async function getPhrases(text: string): Promise<string[]> {
  return [...new Set((await parse(text)).flatMap((term) => term.phrase?.phrase.text ?? []))];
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

  describe('words that are not listed', () => {
    expectLemmas([
      ['알고리즘을', '알고리즘'], ['알고리즘입니다', '알고리즘'], ['자본주의', '자본주의'],
      ['속삭였다', '속삭이다'], ['서둘렀다', '서두르다'], ['긁었다', '긁다'],
    ]);
  });

  describe('words that depend on the sentence', () => {
    expectLemmas([
      ['바다를 볼 수 있다', '바다 보다 수 있다'],
      ['볼이 빨개졌다', '볼 빨갛다'],
      ['공짜로 산 셈이다', '공짜 사다 셈'],
      ['높은 산 뒤에', '높다 산 뒤'],
      ['비가 올 듯하다', '비 오다 듯하다'],
      ['저를 도와 주세요', '저 돕다 주다'],
      ['따뜻한 차 주세요', '따뜻하다 차 주다'],
      ['이 가방이 마음에 들어요', '이 가방 마음 들다'],
      ['음악을 들어요', '음악 듣다'],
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

describe('Korean phrases', () => {
  it.each([
    // With a bound noun
    ['바다를 볼 수 있다', '볼 수 있다'],
    ['볼 수가 없었습니다', '볼 수가 없다'],
    ['볼 수밖에 없다', '볼 수밖에 없다'],
    ['비가 올 것 같아요', '올 것 같다'],
    ['영화를 본 적이 있어요', '본 적이 있다'],
    ['운전할 줄 몰라요', '운전할 줄 모르다'],
    ['그럴 리가 없다', '그럴 리가 없다'],
    ['공짜로 산 셈이다', '산 셈이다'],
    ['비가 올 듯하다', '올 듯하다'],
    ['갈 뿐이다', '갈 뿐이다'],
    ['내일 올 거예요', '올 것이다'],
    ['비가 온 모양이다', '온 모양이다'],
    ['자는 척했다', '자는 척하다'],
    ['옷을 입은 채 잤다', '입은 채'],
    ['밥을 먹은 후에 산책했다', '먹은 후에'],
    ['비가 오기 때문에 집에 있었다', '오기 때문에'],
    // Two verbs
    ['한국 음식을 먹고 싶어요', '먹고 싶다'],
    ['빵을 다 먹고 말았다', '먹고 말다'],
    ['가끔 가곤 했다', '가곤 하다'],
    ['지금 가야 합니다', '가야 한다'],
    ['거기 가지 마세요', '가지 마'],
    ['진실을 밝히고자 한다', '밝히고자 하다'],
    ['저를 도와 주세요', '도와 주다'],
    ['의자에 앉아 있어요', '앉아 있다'],
    ['이 약을 먹으면 안 됩니다', '먹으면 안 되다'],
    // A particle and a verb
    ['역사에 대해 이야기했다', '역사에 대해'],
    ['프랑스에 비해 작다', '프랑스에 비해'],
    ['건강을 위해 운동한다', '건강을 위해'],
    ['얼굴뿐만 아니라 마음도', '얼굴뿐만 아니라'],
    // One word
    ['한국어를 배우고자 왔다', '배우고자'],
    ['물 쓰듯 쓴다', '쓰듯'],
    ['먹느라고 늦었다', '먹느라고'],
    ['집에 가자마자 잤다', '가자마자'],
    ['가기는커녕 못 봤다', '가기는커녕'],
    // One phrase that runs into the next
    ['가고 싶지 않아요', '가고 싶지 않다'],
    ['먹어 보고 싶어요', '먹어 보고 싶다'],
    ['하지 않을 수 없다', '하지 않을 수 없다'],
  ])('%s has %s', async (text, phrase) => expect(await getPhrases(text)).toEqual([phrase]));

  it.each([
    '볼, 수 있다', '글씨를 크게 보다', '바다 보러 가자', '따뜻한 차 주세요', '다른 것 주세요',
    '책이 있다', '높은 산 뒤에', '의사인 이상복 씨', '방학 때', '여러 가지 음식',
  ])('%s has none', async (text) => expect(await getPhrases(text)).toEqual([]));
});
