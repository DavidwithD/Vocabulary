# F-17: Korean Language Support

## Problem

Users learning Korean need the same highlighting and word tracking on Korean web pages.

## Solution

Add Korean (`ko`) as a fourth language in the popup, with its own word list, lemmatizer and saved words (`words_ko`).

## Details

### Word list

- Source: 한국어 학습용 어휘 목록 (National Institute of Korean Language, 2003), 5,965 entries, [KOGL Type 1](https://www.korean.go.kr/front_eng/down/down_02V.do?etc_seq=70): free to use with attribution
- `scripts/build-cefr-words-ko.js` reads the text file from `sources/` and writes `data/cefr-words-ko.js`
- The source has three grades, not CEFR levels. Each grade is split in half by word frequency: A → A1/A2, B → B1/B2, C → C1/C2. The levels are therefore approximate.

### Lemmatizer

The service worker splits the text into stems, particles and endings with `garu-ko`; see [ADR-008](../decisions/008-garu-ko.md). `src/content/lemmatizer-ko.ts` turns these into the base form of each word: 학교에서는 → 학교, 추워요 → 춥다. The whole word is highlighted, including its particle or ending.

The sentence decides between words that look the same: 볼 is 볼 (cheek), but 보다 (see) in 볼 수 있다.

Every form of a word gets the translation of its base form: 볼 수 있다, 볼 수 없다 and 보고 싶다 all show the one for 보다. The translation is there to recognize the word; what the grammar around it means is left to the reader.

### Backups

Backups made before Korean was added have no Korean list and can still be imported.

### Limitations

- Some verbs share a form, and the analyzer often picks the same one: 물었다 is always 묻다 (ask), also for 물다 (bite). 들어요 is read as 듣다 (hear) only after nouns such as 음악.
- A listed noun without a particle may be taken for another word when it looks like one: 화가 (painter) is read as 화 (anger) with a particle in 유명한 화가, and 사고 (accident) as 사다 (buy) in 교통 사고.
- A noun right before a grammar word may be taken for a verb: 볼 in 볼 수술 (cheek surgery).
- Compound nouns written without spaces count as one word.

## Dependencies

- [F-11: CEFR Vocabulary Levels](F-11-cefr-vocabulary-levels.md) — the level selector applies to Korean too
- [F-13: Word Filtering](F-13-word-filtering.md) — only Hangul words are highlighted
