# F-19: Japanese Language Support

## Problem

Users learning Japanese need the same highlighting and word tracking on Japanese web pages.

## Solution

Add Japanese (`ja`) as a fifth language in the popup, with its own word list, lemmatizer and saved words (`words_ja`).

## Details

### Word list

- Source: the vocabulary lists for the JLPT exam by [Jonathan Waller](http://www.tanos.co.uk/jlpt/) (CC BY), as edited in [yomitan-jlpt-vocab](https://github.com/stephenmk/yomitan-jlpt-vocab) (CC BY-SA 4.0). There is no official list
- `scripts/build-cefr-words-ja.js` reads `sources/jlpt/n1.csv` to `n5.csv` and writes `data/cefr-words-ja.js`, which is under CC BY-SA 4.0 too
- The levels are approximate: N5 → A1, N4 → A2, N3 → B1, N2 → B2, N1 → C1. C2 is empty, so it highlights the same words as C1
- Words are listed in kanji and in kana, since pages use both: 昨日 and きのう

### Lemmatizer

The service worker splits the text into words, particles and endings with `@patdx/kuromoji`; see [ADR-010](../decisions/010-kuromoji.md). `src/content/lemmatizer-ja.ts` turns these into words with a base form:

- A verb or adjective is highlighted with its endings: 食べさせられました → 食べる
- 勉強する counts as 勉強
- 行ける (can go) counts as 行く, unless it is listed itself
- Listed words that the analyzer splits are joined: 誕生 and 日 → 誕生日
- Particles, numbers, counters, and prefixes and suffixes outside listed words are not highlighted

### Dictionary download

The analyzer's dictionary (18 MB) isn't part of the extension. The popup downloads it when Japanese is chosen for the first time, and switches to Japanese once it is stored. The popup must stay open meanwhile. If the download fails, the previous language stays selected.

### Words across elements

Text is analyzed a line at a time rather than per text node, since a word can run from one element into the next. This is common with furigana, the readings above kanji: `<ruby>食<rt>た</rt></ruby>べます`. Each part is highlighted, and the translation is shown once. The readings themselves are skipped, also in sentence translations.

### Backups

Backups made before Japanese was added have no Japanese list and can still be imported.

### Limitations

- The kanji and kana spellings of a word are saved as separate words.
- Words with furigana get no translation above them, since the reading is already there. Sentence translations do work.
- Compounds that aren't listed are highlighted in parts: 経済 and 政策 in 経済政策.
- Kana that fit several words may be read as the wrong one.

## Dependencies

- [F-11: CEFR Vocabulary Levels](F-11-cefr-vocabulary-levels.md) — the level selector applies to Japanese too
- [F-13: Word Filtering](F-13-word-filtering.md) — only kana and kanji words are highlighted
