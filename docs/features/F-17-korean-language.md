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

`src/content/lemmatizer-ko.ts` finds the dictionary form of a word: 학교에서는 → 학교, 추워요 → 춥다. See [ADR-007](../decisions/007-korean-lemmatizer.md). The whole word is highlighted, including its particle or ending.

### Backups

Backups made before Korean was added have no Korean list and can still be imported.

### Limitations

- Some forms fit two words (들어요 is 듣다 or 들다). Without context, one is always chosen.
- Words outside the list are guessed from their ending, so some keep a particle or lose a last syllable.
- Compound nouns written without spaces count as one word.

## Dependencies

- [F-11: CEFR Vocabulary Levels](F-11-cefr-vocabulary-levels.md) — the level selector applies to Korean too
- [F-13: Word Filtering](F-13-word-filtering.md) — only Hangul words are highlighted
