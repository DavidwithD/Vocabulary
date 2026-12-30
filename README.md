# Dictionaries

Data that the [Vocabulary Builder](https://github.com/DavidwithD/Vocabulary) extension downloads when translation is turned on. This branch only stores files; don't merge it into `master`.

| File | Contents |
|---|---|
| `ko-zh.json` | Korean base forms with their main meanings in Simplified Chinese |

## Source and license

`ko-zh.json` is adapted from the [Basic Korean Dictionary](https://krdict.korean.go.kr) (한국어기초사전) by the National Institute of Korean Language (국립국어원), December 2026 edition.

Changes: only the Chinese equivalents are kept, shortened to the main meaning of each word, and words with the same spelling are combined. Idioms, proverbs, particles, endings and affixes are left out. The meanings of 105 common words were chosen by Claude instead of taken from the source; they are listed in `scripts/dictionary-ko-corrections.js`. `scripts/build-dictionary-ko.js` on `master` makes the file.

Both the source and this file are licensed under [CC BY-SA 2.0 KR](https://creativecommons.org/licenses/by-sa/2.0/kr/).
