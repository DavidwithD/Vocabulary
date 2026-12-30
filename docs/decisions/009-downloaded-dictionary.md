# ADR-009: Download a Dictionary for Korean to Chinese

## Status

`accepted` — 2026-12-30. Adds to [ADR-006](006-built-in-translator.md).

## Context

Chrome translates Korean into Chinese through English, one word at a time, so meanings get lost twice: 데우다 → "warm up" → 热身 (exercise) instead of 加热.

## Options Considered

| Option | Result |
|---|---|
| Chrome's `Translator`, word by word | 23 of 100 random B1–C2 words wrong or misleading |
| Chrome's `Translator`, on the sentence with the word marked | The marks often vanished or moved to other words, already in the English step |
| Chrome's built-in language model | Supports neither Korean nor Chinese, and needs 22 GB of disk space |
| Basic Korean Dictionary, first meaning | 7 of the same 100 words wrong or misleading; has 98.6–100% of our word list at each level |

Claude judged the words, with the two sources shuffled; no Korean speaker has checked them. This was before the corrections below.

## Decision

Look words up in the dictionary first and let Chrome translate the rest. A pair without a dictionary works as before.

The dictionary isn't part of the extension, so only people who use the pair download it. `scripts/build-dictionary-ko.js` reduces the institute's download (63 MB) to a small file, published on the `dictionaries` branch of this repository. `scripts/dictionary-ko-corrections.js` replaces the first meaning of common words where it is misleading, such as 文豪 (great writer) for 문장 (sentence). The popup stores it with the Cache API, which needs no database changes.

## Consequences

- GitHub can see that the dictionary is downloaded, but not which words are looked up
- The data is CC BY-SA 2.0 KR: credit the National Institute of Korean Language, and publish the file under the same license
- A stored dictionary is never updated. To replace one, publish it under a new name
- The source also has meanings in English, Japanese, French, Spanish and other languages. Check the quality of a pair before adding it to `TARGETS` in the script and `PAIRS` in `src/storage/dictionary.ts`
