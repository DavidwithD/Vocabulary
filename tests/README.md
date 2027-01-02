# Tests

This folder contains unit tests for the Vocabulary extension, powered by [Vitest](https://vitest.dev/).

## Running Tests

```bash
npm test            # run all tests once
npm run test:watch  # watch mode (re-runs on file save)
```

## Test Structure

- **lemmatizer.test.ts** — Unit tests for `lemmatizeEn`
  - Verb lemmatization (walks -> walk, running -> run)
  - Noun lemmatization (cats -> cat, boxes -> box)
  - Passive and multi-verb constructions (was seen leaving -> be, see, leave)
  - Return structure and punctuation handling
  - Edge cases
- **lemmatizer-whitespace.test.ts** — Whitespace and punctuation preservation
  - Verifies `pre + text + post` reconstructs the original input
  - Covers punctuation, spacing variations, quotes, contractions
- **lemmatizer-ko.test.ts** — Korean base forms, with the real analyzer and word list
- **korean-page.test.ts** — Highlighting Korean pages: particles left over after links and quotes, and slow or failed analysis
- **korean-parser.ts** — Not a test: loads the analyzer and word list for the two above
- **lemmatizer-ja.test.ts** — Japanese base forms, with the real analyzer and word list
- **japanese-page.test.ts** — Highlighting Japanese pages: words that run across elements, such as with furigana, and failed analysis
- **japanese-parser.ts** — Not a test: loads the analyzer and word list for the two above
- **japanese-dictionary.test.ts** — Downloading and storing the Japanese dictionary
- **popup-japanese.test.ts** — Switching to Japanese once its dictionary is downloaded
- **word-list.test.ts** — Word status changes and merging
- **backup.test.ts** — Backup file validation and weekly schedule
- **queue.test.ts** — Running tasks one at a time
- **translate.test.ts** — Cleaning, caching and retrying translations, and requests to Google
- **interactions.test.ts** — Double-clicking a common word, without a text selection
- **translations.test.ts** — Failed requests, and which blocks get translations
- **sentences.test.ts** — Splitting text into sentences
- **sentence-translations.test.ts** — Sentences on their own lines, and failed requests
- **popup-translation.test.ts** — Saving the translation settings in the popup
- **translation-languages.test.ts** — Matching the browser's language

## Adding New Tests

1. Create a new `.test.ts` file in this folder
2. Import directly from `../src/...` (no build step needed)
3. Use `describe`, `it`, `expect` from `vitest`
4. If the test needs a page, start the file with `// @vitest-environment happy-dom`

happy-dom doesn't calculate layout; check positions and heights in Chrome.
