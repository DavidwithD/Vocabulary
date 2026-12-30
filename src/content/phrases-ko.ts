// ============================================================
// Korean grammar phrases, whose words mean something else together: 볼 수 있다 (can see)
// ============================================================

/**
 * N noun, B bound noun (수, 것), S suffix, A adverb or determiner, V verb or adjective,
 * X suffix that makes a verb (하다), C 이다, P tense or honorific, T modifier ending (ㄹ, 는),
 * E other ending, J particle, O anything else
 */
export type MorphemeKind = 'N' | 'B' | 'S' | 'A' | 'V' | 'X' | 'C' | 'P' | 'T' | 'E' | 'J' | 'O';

export interface Morpheme {
  text: string;
  kind: MorphemeKind;
}

export interface KoWord {
  text: string;
  morphemes: Morpheme[];
}

export interface PhraseMatch {
  /** How many words it takes up */
  length: number;
  /** The phrase to translate */
  text: string;
}

// Patterns match words written as "보/V ㄹ/T _ 수/B _ 있/V ..."
const VERB = String.raw`\S+/[VXC](?: \S+/P)*`;
const PARTICLES = String.raw`(?: \S+/J)*`;
const WILL = `${VERB} (?:ㄹ|을)/T`; // 볼
const DID = `${VERB} (?:ㄴ|은)/T`; // 본
const DOES = `${VERB} (?:ㄴ|은|는|던)/T`; // 보는, 본, 보던
const ANY = `${VERB} (?:ㄹ|을|ㄴ|은|는|던)/T`;
const A = '(?:아|어|여)/E'; // 봐, 먹어
const THING = '(?:것|거)/[BN]';

// 비하 is sometimes analyzed as the noun 비 with 하
const splitHa = (stem: string) => stem.replace(/^(.+)하$/, '$1/N 하');
const verb = (...stems: string[]) => `(?:${[...stems, ...stems.map(splitHa)].join('|')})/[VX]`;
// Not as the start of a longer noun, such as the name 이상복
const noun = (...nouns: string[]) => String.raw`(?:${nouns.join('|')})/[BNSJ](?! \S+/[NS])`;
const ending = (...endings: string[]) => `${VERB} (?:${endings.join('|')})/[ETNS]${PARTICLES}`;

/** Phrases that are translated with their last word in its base form: 볼 수 있었어요 → 볼 수 있다 */
const BASE_FORM_PATTERNS = [
  // A verb, a bound noun and a verb
  `${WILL} _ ${noun('수')}${PARTICLES} _ ${verb('있', '없')}`,
  `${ANY} _ ${noun('줄')}${PARTICLES} _ ${verb('알', '모르')}`,
  `${ANY} _ ${THING}${PARTICLES} _ ${verb('같')}`,
  `${DID} _ ${noun('적', '일')}${PARTICLES} _ ${verb('있', '없')}`,
  `${WILL} _ ${noun('리', '필요', '턱')}${PARTICLES} _ ${verb('있', '없')}`,
  `${ANY} _ ${noun('척', '체', '듯')}${PARTICLES} _ ${verb('하')}`,
  `${ANY} _ ${noun('셈')}${PARTICLES} _ ${verb('치')}`,
  // A verb and a bound noun with 이다 or 하다
  `${WILL} _ ${THING} \\S+/C`,
  `${ANY} _ ${noun('셈', '뿐', '법', '모양', '편', '참', '터', '노릇', '지경')} \\S+/C`,
  `${ANY} _ ${noun('듯', '척', '체', '만', '뻔', '법', '양')} 하/[VX]`,
  `${ANY} _ ${verb('듯하', '만하', '뻔하', '척하', '체하', '법하', '듯싶')}`,
  `${ending('기')} _ ${noun('마련', '십상', '나름')} \\S+/C`,
  // Two verbs
  `${ending('고')} _ ${verb('싶', '있', '말', '나', '계시')}`,
  `${ending('고자', '려고', '으려고', '려', '으려', '도록', '곤', 'ㄹ까', '을까')} _ ${verb('하')}`,
  `${ending('아야', '어야', '여야', '아야만', '어야만')} _ ${verb('하', '되')}`,
  `${ending('지')} _ ${verb('않', '못하', '말')}`,
  `${ending('게', 'ㄹ게', '게끔')} _ ${verb('되', '하', '만들')}`,
  `${ending('면', '으면')}(?: _ (?:안|좋)/A)? _ ${verb('되', '안되', '좋')}`,
  `${VERB} ${A} _ ${verb('보', '주', '드리', '버리', '있', '계시', '오', '가', '놓', '두', '내', '나가', '지', '죽', '달')}`,
  `${ending('다가', '다')} _ ${verb('보', '말')}`,
  `${ending('나', 'ㄴ가', '은가', '는가')} _ ${verb('보')}`,
  `${ending('기')} _ 시작/N 하/X`,
  `${ending('기로')} _ ${verb('하')}`,
  `${VERB} 기/[ETNS] 로/J _ ${verb('하')}`,
];

/** Phrases that connect to what follows, so they are translated as they are written. */
const AS_WRITTEN_PATTERNS = [
  `${WILL} _ ${noun('때', '정도', '겸', '테', '텐데', '테니', '테니까', '경우', '바')}`,
  `${WILL} _ 터/B 이/C`,
  `${DID} _ ${noun('후', '뒤', '다음', '지', '채', '이래')}`,
  `${DOES} _ ${noun('동안', '데', '바람', '김', '반면', '한', '대신', '경우', '이상', '덕분', '탓', '중', '가운데', '즉시', '순간', '듯', '듯이')}`,
  `${ANY} _ ${noun('만큼', '대로', '뿐')}`,
  `${ending('기')} _ ${noun('때문', '전', '위하')}`,
  `${ending('기')} _ ${verb('위하')}`,
  String.raw`\S+/[NS] _ ${noun('때문', '덕분', '탓')}`,
  String.raw`(?:뿐/[BNJ] 만|뿐만)/J _ 아니/V`,
  String.raw`에/J(?: 도/J)? _ ${verb('대하', '관하', '의하', '따르', '비하', '걸치', '반하', '불구하')}`,
  String.raw`에/J 도/J _ 불구/N`,
  String.raw`(?:을|를)/J _ ${verb('위하', '통하', '비롯하')}`,
  String.raw`(?:로|으로)/J _ ${verb('인하', '말미암')}`,
  String.raw`(?:와|과)/J _ ${verb('더불')}`,
  // One word, whose ending adds a meaning that the base form lacks
  `${VERB} (?:고자|느라|느라고|자마자|ㄹ수록|을수록|듯|듯이|다시피|더라도|ㄹ지라도|을지라도)/E`,
  String.raw`${VERB} 기/[ETNS] (?:는커녕|커녕|는/J 커녕)/J`,
];

// The head may start inside the first word: 공부/N 하/X ㄹ/T
const compile = (pattern: string) => new RegExp(`^(?:[^ _]+ )*?${pattern}(?= |$)`);
const PATTERNS = [
  ...BASE_FORM_PATTERNS.map((pattern) => ({ regex: compile(pattern), asWritten: false })),
  ...AS_WRITTEN_PATTERNS.map((pattern) => ({ regex: compile(pattern), asWritten: true })),
];
const MAX_WORDS = 3;

// The base forms of these sound unnatural at the end of a phrase: 가야 한다, 가지 마
function getBaseForm(word: KoWord, previous: KoWord | undefined): string {
  const end = word.morphemes.findIndex(({ kind }) => 'VXC'.includes(kind));
  const base = `${word.morphemes.slice(0, end + 1).map(({ text }) => text).join('')}다`;
  const before = previous?.morphemes.filter(({ kind }) => kind === 'E').pop()?.text ?? '';
  if (/야만?$/.test(before)) return base.replace(/^하다$/, '한다').replace(/^되다$/, '된다');
  if (before === '지' && base === '말다') return '마';
  return base.replace(/^거이다$/, '것이다');
}

/** Find the phrase that starts at the first of these words, which only spaces separate. */
export function findPhrase(words: KoWord[]): PhraseMatch | undefined {
  const described = words
    .slice(0, MAX_WORDS)
    .map(({ morphemes }) => morphemes.map(({ text, kind }) => `${text}/${kind}`).join(' '))
    .join(' _ ');
  for (const { regex, asWritten } of PATTERNS) {
    const match = regex.exec(described);
    if (!match) continue;
    const last = match[0].split(' _ ').length - 1;
    // The last word may start another phrase, which can reverse the meaning: 가고 싶지 않다
    const rest = last > 0 ? findPhrase(words.slice(last)) : undefined;
    const lastText = asWritten ? words[last].text : getBaseForm(words[last], words[last - 1]);
    return {
      length: last + (rest?.length ?? 1),
      text: [...words.slice(0, last).map(({ text }) => text), rest?.text ?? lastText].join(' '),
    };
  }
  return undefined;
}
