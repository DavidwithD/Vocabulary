// ============================================================
// Korean lemmatization — matches words against the forms of the words in the word list
// ============================================================

// Korean attaches particles to nouns and endings to verbs, often changing only part of a
// syllable (가다 → 간다). Verbs are therefore matched on decomposed (NFD) text, where the
// final consonant of a syllable is a character of its own. These are such final consonants.
const N = '\u11ab';
const L = '\u11af';
const M = '\u11b7';
const B = '\u11b8';
const SS = '\u11bb';

type Lemmatizer = (word: string) => string;

/** Which stem an ending attaches to: 먹(고), 먹으(면) or 먹어(서) */
type StemKind = 'plain' | 'eu' | 'a';
type StemMap = Map<string, string>;
type PredicateForms = Record<StemKind, StemMap>;

// ------------------------------------------------------------
// Verb and adjective endings
// ------------------------------------------------------------

const P = '(?:도|는|은|를|을|가|이|에|의|로|만|까지|부터|조차|요)*';
const DA = `다(?:고|는|며|면|면서|니|가|만|${N}|${L}|${B}니다)?${P}`;
const SIMPLE_PLAIN = [
  DA,
  `는${DA}`,
  `(?:고|지|게|기|네|는|는데|는지|는가|는군|거든|나|냐|냐고|도록|자|자고|군|던데|더라|더군|잖아)${P}`,
  `(?:기|지)(?:${N}|${L})`,
  '고서|고자|지만|죠|게끔|는구나|구나|던|던지|거나|니|니까|자마자|든|든지|든가|더라도|더니',
  '습니다|습니까|습니다만',
].join('|');
const EU = [
  `(?:면|면서|니까|려고|${L}게|${L}까|${L}지|${L}래|${N}데|${N}지|${N}가|${M})${P}`,
  `${N}${DA}`,
  `라(?:고|는|도|서|면|며)?${P}`,
  `며|니|려|려는|려면|러|므로|나|${N}|${L}|${L}수록|${L}지라도|${L}텐데|${L}걸`,
  `${B}니다|${B}니까|${B}니다만|${B}시다|세요|세|십시오|소서|오`,
  // Stems in ㄹ lose it before these (만들다 → 만드는)
  `는${P}|(?:는데|는지|는가|네)${P}`,
].join('|');
const A_TAIL = '(?:서|도|야|야만|야지|요|라|다가)?(?:요|는|도|만)*';
// After a past tense or 겠, which end in a consonant
const AFTER_TENSE = `(?:(?:었)?(?:${SIMPLE_PLAIN}|으(?:${EU})|어${A_TAIL}))`;
const PLAIN = `${SIMPLE_PLAIN}|겠${AFTER_TENSE}`;
const EU_FULL = `${EU}|시(?:${PLAIN}|${EU})|셔${A_TAIL}|셨${AFTER_TENSE}`;
const A_FULL = [
  A_TAIL,
  `야겠${AFTER_TENSE}`,
  `${SS}${AFTER_TENSE}`,
  // Helper verbs written without a space (도와주는, 좋아졌다)
  `(?:지|주|보|버리|가|오)(?:${PLAIN}|${EU_FULL})`,
  `(?:져|줘|봐|버려|가|와)(?:${A_TAIL}|${SS}${AFTER_TENSE})`,
].join('|');

function wholeMatch(pattern: string): RegExp {
  return new RegExp(`^(?:${pattern.normalize('NFD')})$`);
}

const ENDINGS: Record<StemKind, RegExp> = {
  plain: wholeMatch(PLAIN),
  eu: wholeMatch(EU_FULL),
  a: wholeMatch(A_FULL),
};

const COPULA_RE = wholeMatch(
  `이(?:${PLAIN}|${EU_FULL}|에요|었${AFTER_TENSE}|어${A_TAIL})|였${AFTER_TENSE}|예요|${DA}|라(?:고|는|면|서)`
);

// ------------------------------------------------------------
// Verb and adjective stems
// ------------------------------------------------------------

// The words with an irregular stem, or the regular ones where most are irregular
const IRREGULAR_D_RE = /(걷|듣|묻|싣|깨닫|긷|일컫|붇)$/;
const IRREGULAR_S_RE = /(짓|낫|붓|잇|긋|젓)$/;
const REGULAR_B_RE = /(입|잡|좁|접|씹|집|꼽|뽑|업|헤집|수줍)$/;
const REGULAR_H_RE = /(좋|놓|넣|낳|쌓|닿|땋|찧|빻|끊|않|많|잃|싫|옳|끓|뚫|꿇|앓|닳|곯|괜찮)$/;
const REGULAR_REU_RE = /(따|치|들|다다|우러)르$/;
const REO_RE = /(이|푸|누)르$/;
// Honorific verbs whose 시 contracts with 어요: 계시다 → 계세요
const HONORIFIC_RE = /(계|주무|잡수)시$/;

const VOWEL_RE = /[\u1161-\u1175]/g;
const FINAL_VOWEL_RE = /[\u1161-\u1175]$/;

/** Contracted vowels of the 아/어 stem: 보다 → 봐, 마시다 → 마셔 */
const CONTRACTIONS: Record<string, string> = {
  'ᅩ': 'ᅪ',
  'ᅮ': 'ᅯ',
  'ᅵ': 'ᅧ',
  'ᅬ': 'ᅫ',
};

function usesA(stem: string): boolean {
  return /[ᅡᅣᅩ]/.test(stem.match(VOWEL_RE)?.pop() ?? '');
}

function vowelStems(stem: string, d: string): Record<StemKind, string[]> {
  const before = d.slice(0, -1);
  const vowel = d.slice(-1);
  const a: string[] = [];
  if (stem.endsWith('하')) {
    a.push(`${before}ᅢ`, `${d}여`);
  } else if (stem.endsWith('르') && !REGULAR_REU_RE.test(stem)) {
    const root = d.slice(0, -2);
    a.push(`${root}${L}${usesA(root) ? '라' : '러'}`);
    if (REO_RE.test(stem)) a.push(`${d}러`);
  } else if (vowel === 'ᅳ') {
    a.push(before + (usesA(before) ? 'ᅡ' : 'ᅥ'));
  } else {
    if (vowel in CONTRACTIONS) a.push(before + CONTRACTIONS[vowel]);
    else if (!/[ᅱᅴ]/.test(vowel)) a.push(d);
    a.push(d + (vowel === 'ᅩ' ? '아' : '어'));
    if (HONORIFIC_RE.test(stem)) a.push(`${before}ᅦ`);
  }
  return { plain: [d], eu: [d], a };
}

function consonantStems(stem: string, d: string): Record<StemKind, string[]> {
  const before = d.slice(0, -1);
  const final = d.slice(-1);
  const ending = usesA(d) ? '아' : '어';
  let eu = [`${d}으`];
  let a = [d + ending];
  if (stem.endsWith('놓')) a.push(`${d.slice(0, -2)}ᅪ`); // 놓아 → 놔
  if (final === L) {
    eu = [d, before];
  } else if (IRREGULAR_D_RE.test(stem)) {
    // 묻다 is both regular (bury) and irregular (ask)
    if (stem !== '묻') [eu, a] = [[], []];
    eu.push(`${before}${L}으`);
    a.push(`${before}${L}${ending}`);
  } else if (IRREGULAR_S_RE.test(stem)) {
    eu = [`${before}으`];
    a = [before + ending];
  } else if (final === B && !REGULAR_B_RE.test(stem)) {
    eu = [`${before}우`];
    a = [`${before}워`, `${before}와`];
  } else if (final === '\u11c2' && !REGULAR_H_RE.test(stem)) {
    eu = [before];
    a = [before.slice(0, -1) + (before.endsWith('ᅣ') ? 'ᅤ' : 'ᅢ')];
  }
  return { plain: [d], eu, a };
}

/** List every stem of the given dictionary forms (가다), mapped back to that form. */
function buildForms(predicates: string[]): PredicateForms {
  const forms: PredicateForms = { plain: new Map(), eu: new Map(), a: new Map() };
  for (const lemma of predicates) {
    const stem = lemma.slice(0, -1);
    const d = stem.normalize('NFD');
    const stems = FINAL_VOWEL_RE.test(d) ? vowelStems(stem, d) : consonantStems(stem, d);
    for (const kind of Object.keys(forms) as StemKind[]) {
      for (const form of stems[kind]) {
        const key = form.normalize('NFD');
        if (!forms[kind].has(key)) forms[kind].set(key, lemma);
      }
    }
  }
  return forms;
}

/** Find the dictionary form with the longest stem that explains the whole word. */
function findLongestStem(word: string, forms: PredicateForms): string | undefined {
  const d = word.normalize('NFD');
  for (let end = d.length; end > 0; end--) {
    const stem = d.slice(0, end);
    for (const kind of Object.keys(forms) as StemKind[]) {
      const lemma = forms[kind].get(stem);
      if (lemma && ENDINGS[kind].test(d.slice(end))) return lemma;
    }
  }
  return undefined;
}

// 가다 shares forms with these much rarer verbs, which have the longer stem (가는, 갈게요)
const RARER_THAN_GO = new Set(['가늘다', '갈다']);
const GO_FORMS = buildForms(['가다']);

function findPredicate(word: string, forms: PredicateForms): string | undefined {
  const lemma = findLongestStem(word, forms);
  if (lemma && RARER_THAN_GO.has(lemma)) return findLongestStem(word, GO_FORMS) ?? lemma;
  return lemma;
}

// ------------------------------------------------------------
// Nouns
// ------------------------------------------------------------

const PARTICLES_ANY =
  '에서|에게서|에게|에|께서|께|한테서|한테|까지|부터|보다|처럼|만큼|대로|밖에|뿐|마다|조차|마저|만|도|의|하고|같이';
const PARTICLES_MORE = '(?:는|은|도|만|의|까지|부터|이나|나|이라도|라도|요|조차)*';
const RO = '로(?:서|써|부터)?';

function particles(own: string): RegExp {
  return new RegExp(`^(?:(?:${PARTICLES_ANY}|${own})${PARTICLES_MORE})$`);
}

// Several particles depend on whether the noun ends in a consonant; 로 treats ㄹ as a vowel
const AFTER_CONSONANT_RE = particles(`이|은|을|과|으${RO}|이나|이랑|이라도|이란|이든|이야`);
const AFTER_L_RE = particles(`이|은|을|과|${RO}|이나|이랑|이라도|이란|이든|이야`);
const AFTER_VOWEL_RE = particles(`가|는|를|와|${RO}|나|랑|라도|란|든|야`);

function finalConsonant(noun: string): number {
  return (noun.charCodeAt(noun.length - 1) - 0xac00) % 28; // 0 if there is none
}

function isParticle(noun: string, rest: string): boolean {
  const final = finalConsonant(noun);
  if (final === 0) return AFTER_VOWEL_RE.test(rest);
  return (final === 8 ? AFTER_L_RE : AFTER_CONSONANT_RE).test(rest);
}

// These shorten 에서 to 서: 여기서는
const PLACE_PRONOUN_RE = /(여기|거기|저기|어디)$/;

function isNounForm(noun: string, rest: string): boolean {
  if (isParticle(noun, rest)) return true;
  if (rest.startsWith('서') && PLACE_PRONOUN_RE.test(noun)) return isParticle(noun, `에${rest}`);
  if (!rest.startsWith('들')) return false;
  return rest === '들' || isParticle('들', rest.slice(1));
}

/** Whether this is only a particle or a form of 이다, as left over after a link or a quote. */
export function isNounSuffix(word: string): boolean {
  return (
    [AFTER_CONSONANT_RE, AFTER_L_RE, AFTER_VOWEL_RE].some((re) => re.test(word)) ||
    COPULA_RE.test(word.normalize('NFD')) ||
    (word.startsWith('들') && isNounForm('들', word.slice(1)))
  );
}

/** Split a word at each syllable, longest start first, and return the first start that fits. */
function findStart(
  word: string,
  minLength: number,
  fits: (start: string, rest: string) => boolean
): string | undefined {
  for (let end = word.length - 1; end >= minLength; end--) {
    if (fits(word.slice(0, end), word.slice(end))) return word.slice(0, end);
  }
  return undefined;
}

// ------------------------------------------------------------
// Words that aren't in the word list
// ------------------------------------------------------------

/** Verbs that turn a noun into a verb or adjective: 공부 → 공부하다 */
const SUFFIX_FORMS = buildForms([
  '하다', '되다', '시키다', '당하다', '거리다', '스럽다', '롭다',
]);

// Endings that are rarely the end of a noun, so they are safe without a known stem
const CLEAR_ENDINGS: Record<'plain' | 'eu', RegExp> = {
  plain: wholeMatch(
    `는${DA}|습니다|습니까|지만|거나|는데${P}|는지${P}|도록|자마자|던|고|겠${AFTER_TENSE}`
  ),
  eu: wholeMatch(`${N}다|${B}니다|${B}니까|면서|려고|려면|니까|세요`),
};
const PAST_ENDING_RE = wholeMatch(`${SS}${AFTER_TENSE}`);
const CLEAR_COPULA_RE = wholeMatch(
  `입니다|입니까|이다|이라(?:고|는|면|서)?|이며|이고|이지만|인데${P}|이에요|이었${AFTER_TENSE}`
);
const CLEAR_COPULA_AFTER_VOWEL_RE = wholeMatch(`입니다|입니까|라(?:고|는|면|서)|예요|였${AFTER_TENSE}`);

const EXPANSIONS = Object.fromEntries(
  Object.entries(CONTRACTIONS).map(([full, short]) => [short, full])
);

/** Undo the 아/어 of a past stem, where the spelling shows how: 속삭여(ㅆ다) → 속삭이 */
function guessPastStem(d: string): string {
  const doubledL = /^(.*)\u11af\u1105[\u1161\u1165]$/.exec(d); // 서둘러 → 서두르
  if (doubledL) return `${doubledL[1]}\u1105\u1173`;
  if (/\u110b[\u1161\u1165]$/.test(d)) return d.slice(0, -2); // 긁어 → 긁
  return d.slice(0, -1) + (EXPANSIONS[d.slice(-1)] ?? d.slice(-1));
}

function guessPredicate(word: string): string | undefined {
  const d = word.normalize('NFD');
  for (let end = d.length - 1; end > 0; end--) {
    const stem = d.slice(0, end);
    const rest = d.slice(end);
    const endsInVowel = FINAL_VOWEL_RE.test(stem);
    let guess: string | undefined;
    if (endsInVowel && PAST_ENDING_RE.test(rest)) guess = guessPastStem(stem);
    // After a consonant the particle is 은, so 는 can only be a verb ending
    else if (!endsInVowel && rest === '는'.normalize('NFD')) guess = stem;
    // One syllable before these is more likely part of a noun (창고)
    else if (
      stem.normalize('NFC').length > 1 &&
      (CLEAR_ENDINGS.plain.test(rest) || (endsInVowel && CLEAR_ENDINGS.eu.test(rest)))
    ) {
      guess = stem;
    }
    if (guess && /^[가-힣]+$/.test(guess.normalize('NFC'))) return `${guess.normalize('NFC')}다`;
  }
  return undefined;
}

function isClearCopula(noun: string, rest: string): boolean {
  const d = rest.normalize('NFD');
  return (finalConsonant(noun) === 0 ? CLEAR_COPULA_AFTER_VOWEL_RE : CLEAR_COPULA_RE).test(d);
}

/** Best guess for a word whose stem isn't in the word list. */
function guessLemma(word: string): string {
  const noun = findStart(word, 2, (_start, rest) => {
    // Without an ending these are too often part of a noun (자연재해)
    return !['해', '하여'].includes(rest) && !!findPredicate(rest, SUFFIX_FORMS);
  });
  if (noun) return noun + findPredicate(word.slice(noun.length), SUFFIX_FORMS);

  return (
    findStart(word, 2, isClearCopula) ??
    guessPredicate(word) ??
    // The shortest start, so that every particle is removed (에서는)
    findShortestNoun(word) ??
    word
  );
}

function findShortestNoun(word: string): string | undefined {
  for (let end = 2; end < word.length; end++) {
    const noun = word.slice(0, end);
    const rest = word.slice(end);
    // These are common noun endings: 자본주의, 바나나
    if (noun.endsWith('주') && rest.startsWith('의')) continue;
    if (rest !== '나' && isNounForm(noun, rest)) return noun;
  }
  return undefined;
}

// ------------------------------------------------------------
// Lemmatizer
// ------------------------------------------------------------

// Pronouns that change before a particle, other short forms, and forms that look like a noun
const IRREGULAR_FORMS = new Map([
  ['내가', '나'],
  ['제가', '저'],
  ['네가', '너'],
  ['누가', '누구'],
  ['누군가', '누구'],
  ['내게', '나'],
  ['제게', '저'],
  ['네게', '너'],
  ['게', '것'],
  ['건', '것'],
  ['걸', '것'],
  ['아니에요', '아니다'],
  ['아니예요', '아니다'],
  ['파란', '파랗다'],
]);
const PRONOUNS = new Set(['나', '저', '너']);

// Common nouns outside the word list that look like a listed noun with a particle or 이다
const UNLISTED_NOUNS = [
  ...['정의', '논의', '건의', '상의', '열의', '적의', '호의', '선의', '발의', '창의', '모의', '문의'],
  ...['주가', '단가', '저가', '시가', '각도', '한도', '성과', '전과', '미로', '바이오', '코로나'],
  ...['바이든', '이란', '대만', '여의도'],
  ...['한국인', '중국인', '일본인', '미국인', '영국인', '독일인', '프랑스인', '러시아인', '유럽인'],
  ...['조선인', '한인', '지인', '거인', '법인', '요인', '언론인', '경제인', '방송인'],
];

// One-syllable nouns that are more likely a verb or adjective before these: 적은, 해도
const VERB_BEFORE_EUN = new Set('곧입낮막숨남죽들썩젖담참안감식품박적');
const VERB_BEFORE_DO = new Set('해와사자');

/** Whether a one-syllable noun with this ending is more likely a verb or adjective. */
function isVerbLikely(noun: string, rest: string): boolean {
  // Pronouns instead never take 가 in this form (나가 is 나가다, not 나)
  if (PRONOUNS.has(noun)) return rest === '가';
  if (rest === '는' || rest.startsWith('야')) return true; // 주는, 해야
  if (rest === '은') return VERB_BEFORE_EUN.has(noun);
  return rest.startsWith('도') && VERB_BEFORE_DO.has(noun);
}

/** Create a lemmatizer that knows the given words. Verbs and adjectives are listed with 다. */
export function createKoLemmatizer(words: string[]): Lemmatizer {
  const known = new Set([...words, ...UNLISTED_NOUNS]);
  const forms = buildForms(words.filter((word) => word.length > 1 && word.endsWith('다')));
  const cache = new Map<string, string>();

  function findKnown(word: string): string | undefined {
    if (known.has(word)) return word;
    if (IRREGULAR_FORMS.has(word)) return IRREGULAR_FORMS.get(word);

    const noun = findStart(word, 1, (start, rest) => known.has(start) && isNounForm(start, rest));
    const predicate = findPredicate(word, forms);
    if (noun) {
      const rest = word.slice(noun.length);
      // 하고 is also a particle, but a listed verb is more likely (말하고)
      if (rest.startsWith('하고') && known.has(`${noun}하다`)) return `${noun}하다`;
      if (!(predicate && noun.length === 1 && isVerbLikely(noun, rest))) return noun;
    }
    if (predicate) return predicate;

    return findStart(word, 1, (start, rest) => {
      if (!known.has(start)) return false;
      return COPULA_RE.test(rest.normalize('NFD')) || !!findPredicate(rest, SUFFIX_FORMS);
    });
  }

  return (word) => {
    let lemma = cache.get(word);
    if (lemma === undefined) {
      lemma = findKnown(word) ?? guessLemma(word);
      cache.set(word, lemma);
    }
    return lemma;
  };
}
