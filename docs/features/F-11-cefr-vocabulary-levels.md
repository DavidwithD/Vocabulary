# F-11: CEFR Vocabulary Levels

## Problem

The previous common words filter used a raw frequency threshold (1,000–10,000 words). This was opaque to users — "3,000 most common words" doesn't map to anything meaningful in language learning. Users couldn't relate the number to their actual proficiency.

## Solution

Replace the numeric threshold with a **CEFR level selector** (A1–C2) in the popup. The extension builds the "known words" set from all words at or below the selected level. Words above that level — or not in the list at all — are highlighted as unfamiliar.

```
Your level: [B2 ▾]
→ A1 + A2 + B1 + B2 words → COMMON_WORDS Set → not highlighted
→ C1 + C2 words → highlighted as unfamiliar
```

CEFR (Common European Framework of Reference for Languages) is the international standard used by language schools, exams (IELTS, DELF, TOEFL), and textbooks worldwide.

## Details

### Data Sources

Each language has one generated file. English merges two datasets; the others use one:

**English (`data/cefr-words.js`):**

- [EFLLex](https://cental.uclouvain.be/cefrlex/efllex/) (UCLouvain, CC BY-NC-SA 4.0) — 15,280 lemmas, A1–C1, with normalized frequency per level per textbook/resource
- [Octanove Vocabulary Profile](https://github.com/openlanguageprofiles/olp-en-cefrj) (CC BY-SA 4.0) — ~1,000 entries at C1/C2, used to supplement C2 coverage

**French (`data/cefr-words-fr.js`):**

- FLELex (UCLouvain, same project) — French equivalent of EFLLex

**Spanish (`data/cefr-words-es.js`):**

- [ELELex](https://cental.uclouvain.be/cefrlex/elelex/) (UCLouvain, CC BY-NC-SA 4.0) — 14,290 lexical entries, A1–C1

**Korean (`data/cefr-words-ko.js`):** see [F-17](F-17-korean-language.md)

**Japanese (`data/cefr-words-ja.js`):** see [F-19](F-19-japanese-language.md)

English: **7,891 unique words** across all levels (10,637 before it was re-levelled).
French: **13,048 unique words** across all levels.
Spanish: **12,300 unique words** across all levels.
Korean: **5,541 unique words** across all levels.
Japanese: **14,076 spellings** across A1–C1; most words are listed in both kanji and kana.

### Level Assignment (EFLLex)

EFLLex gives normalized frequency per level (how often a word appears in A1 textbooks, A2 textbooks, etc.), not a single assigned level. The build script assigns each word to the **lowest/first level** where its aggregated frequency (summed across all POS entries) meets a minimum threshold of **5**. This means:

- A word that first reaches frequency ≥ 5 in A1 materials → A1
- A word that first reaches the threshold in B2 materials → B2
- A word that never reaches the threshold in any level → C2 (very rare words)

Words from the Octanove supplement that are not already covered by EFLLex are added at their annotated level (C1 or C2).

### Data File Format

```js
// data/cefr-words.js (generated, then re-levelled; see below)
const CEFR_WORDS = {
  A1: ['about', 'above', 'address', ...],         // 729 words
  A2: ['able', 'accident', 'across', ...],        // 956 words
  B1: ['ability', 'abroad', 'absent', ...],       // 1,455 words
  B2: ['abandon', 'abolish', 'absence', ...],     // 1,822 words
  C1: ['aboard', 'accelerate', 'acceptance', ...], // 1,361 words
  C2: ['abduct', 'abhor', 'aboriginal', ...],     // 1,568 words
};
const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
```

`CEFR_LEVELS` is shared across all language files. Each language defines its own object: `CEFR_WORDS` (English), `CEFR_WORDS_FR` (French), `CEFR_WORDS_ES` (Spanish), `CEFR_WORDS_KO` (Korean), `CEFR_WORDS_JA` (Japanese).

### Rebuilding the Data File

```bash
node scripts/build-cefr-words.js     # English
node scripts/build-cefr-words-fr.js  # French
node scripts/build-cefr-words-es.js  # Spanish
node scripts/build-cefr-words-ko.js  # Korean
node scripts/build-cefr-words-ja.js  # Japanese
```

**Do not commit a rebuilt `data/cefr-words.js` without reviewing it.** The committed English list was re-levelled after it was generated (March 2026), so the script no longer reproduces it and overwrites those levels. The French and Spanish lists rebuild unchanged.

Requires the source files in `sources/`:

- `sources/EFLLex.tsv` (English)
- `sources/octanove-vocabulary-profile-c1c2-1.0.csv` (English C2 supplement)
- `sources/FLELex.csv` (French)
- `sources/ELELex.tsv` (Spanish)
- `sources/한국어 학습용 어휘 목록.txt` (Korean)
- `sources/jlpt/n1.csv` to `n5.csv` (Japanese), from `original_data` in [yomitan-jlpt-vocab](https://github.com/stephenmk/yomitan-jlpt-vocab)

These are gitignored: the extension only uses `data/`. The EFLLex, FLELex and ELELex files the lists were built from are in git history, for example `git show 1245fd9:sources/FLELex.csv`. The Octanove, Korean and Japanese files were never committed.

### Storage

New key in `chrome.storage.local`:

```json
{ "cefrLevel": "B2" }
```

Default: `"B2"`. Replaces the old `commonWordThreshold` numeric key.

**Migration:** On first load after update, if `commonWordThreshold` exists but `cefrLevel` does not, the old value is converted automatically:

| Old threshold | →   | CEFR level |
| ------------- | --- | ---------- |
| ≤ 1,000       | →   | A2         |
| ≤ 2,000       | →   | B1         |
| ≤ 3,000       | →   | B2         |
| ≤ 5,000       | →   | C1         |
| > 5,000       | →   | C2         |

The old key is removed from storage after migration.

### Popup UI

```
Your level:  [B2 (Upper Intermediate) ▾]
```

Options: A1 (Beginner) / A2 (Elementary) / B1 (Intermediate) / B2 (Upper Intermediate) / C1 (Advanced) / C2 (Proficiency)

Changing the level saves to storage immediately. All open tabs rebuild their `COMMON_WORDS` Set and re-highlight via `storage.onChanged`.

### Files Changed

| File                             | Change                                                                                                      |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `data/cefr-words.js`             | New — CEFR-organized word data (replaces `common-words.js`)                                                 |
| `data/cefr-words-fr.js`          | New — French CEFR word data                                                                                 |
| `data/cefr-words-es.js`          | New — Spanish CEFR word data                                                                                |
| `scripts/build-cefr-words.js`    | New — build script for English data                                                                         |
| `scripts/build-cefr-words-fr.js` | New — build script for French data                                                                          |
| `scripts/build-cefr-words-es.js` | New — build script for Spanish data                                                                         |
| `src/content/state.ts`           | `DEFAULT_CEFR_LEVEL`, rewritten `buildCommonWordsSet(cefrLevel)`, `thresholdToCefrLevel()` migration helper |
| `src/content/highlighter.ts`     | Guard updated to check `CEFR_WORDS` / `CEFR_WORDS_FR` / `CEFR_WORDS_ES`                                     |
| `src/content/interactions.ts`    | Storage key `cefrLevel`, migration from `commonWordThreshold`                                               |
| `popup/popup.html`               | CEFR `<select>` dropdown replaces numeric threshold                                                         |
| `src/popup/popup.ts`             | Binds to `cefrLevel`, includes migration logic                                                              |
| `manifest.json`                  | Swapped `common-words.js` → `data/cefr-words.js` + `data/cefr-words-fr.js` + `data/cefr-words-es.js`        |

## Dependencies

- [F-06: Configurable Common Words Threshold](F-06-configurable-threshold.md) — superseded by this feature
- [F-10: French Language Support](F-10-french-language.md) — CEFR level selector applies to all languages
- [F-12: Spanish Language Support](F-12-spanish-language.md) — Spanish CEFR data from ELELex
- [ADR-003: CEFR Data Sources](../decisions/003-cefr-data-sources.md)
