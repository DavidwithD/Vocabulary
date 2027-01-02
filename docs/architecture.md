# Architecture

## Components

```
┌─────────────────────────────────────────────────┐
│  Chrome Extension (Manifest V3)                 │
│                                                 │
│  ┌──────────┐   chrome.storage   ┌───────────┐  │
│  │ Popup UI │ ◄════════════════► │  Storage   │  │
│  │          │                    │  (local)   │  │
│  └─────┬────┘                    └─────┬──────┘  │
│        │                               │         │
│        │  sendMessage /    onChanged    │         │
│        │  getPageStats                  │         │
│        │                               ▼         │
│        │                         ┌───────────┐   │
│        └────────────────────────►│  Content   │   │
│                                  │  Script    │   │
│                                  └─────┬──────┘  │
│                                        │         │
│                                        ▼         │
│                                  ┌───────────┐   │
│                                  │  Web Page  │   │
│                                  │  (DOM)     │   │
│                                  └───────────┘   │
└─────────────────────────────────────────────────┘
```

| Component      | Files                                                                                                                                                                            | Role                                                                      |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Popup UI       | `popup/popup.html`, `src/popup/popup.ts`, `popup/styles.css`                                                                                                                     | View and manage words; configure language, level, toggle; show page stats |
| Content Script | `src/content/state.ts`, `src/content/lemmatizer.ts`, `src/content/lemmatizer-fr.ts`, `src/content/lemmatizer-es.ts`, `src/content/lemmatizer-ko.ts`, `src/content/highlighter.ts`, `src/content/interactions.ts` | Highlight matched words on web pages; track per-page word counts          |
| Word Lists     | `data/cefr-words.js` (English), `data/cefr-words-fr.js` (French), `data/cefr-words-es.js` (Spanish), `data/cefr-words-ko.js` (Korean), `data/cefr-words-ja.js` (Japanese)                                                                              | CEFR-graded vocabulary lists per language                                 |
| NLP            | `vendor/compromise.min.js` (English), `src/content/lemmatizer-fr.ts` (French), `src/content/lemmatizer-es.ts` (Spanish), `src/background/korean.ts`, `src/content/lemmatizer-ko.ts` (Korean), `src/background/japanese.ts`, `src/content/lemmatizer-ja.ts` (Japanese)                                                          | Lemmatization: map inflected forms to base forms                          |
| Translations   | `src/content/translations.ts`, `src/content/sentence-translations.ts`, `src/content/sentences.ts`, `src/content/text-blocks.ts`, `content/translations.css`, `src/background/translate.ts`, `src/background/google-translate.ts`, `src/storage/translation-cache.ts`, `src/popup/language-pack.ts`, `src/translation-languages.ts` | Show translations above words or sentences; see [F-16](features/F-16-word-translations.md) and [F-18](features/F-18-sentence-translations.md) |
| Storage        | Chrome Storage API (`chrome.storage.local`)                                                                                                                                      | Persist word lists (per language), settings                               |
| Service Worker | `src/background/*.ts`, `src/storage/history.ts`, `src/worker-client.ts` | Only writer of word lists and history; saves and imports backups |
| Manifest       | `manifest.json`                                                                                                                                                                  | Extension configuration (Manifest V3)                                     |
| Build Output   | `dist/content.bundle.js`, `dist/popup.bundle.js`, `dist/background.bundle.js`                                                                                                                                 | Bundled TypeScript output                                                 |

## Data Model

Words are stored per language in `chrome.storage.local`:

```json
{
  "language": "en",
  "cefrLevel": "B2",
  "highlightEnabled": true,
  "words_en": [
    { "word": "algorithm", "status": "learning" },
    { "word": "run", "status": "familiar" }
  ],
  "words_fr": [{ "word": "manger", "status": "learning" }],
  "words_es": [{ "word": "comer", "status": "learning" }]
}
```

| Key                | Type                       | Default | Description                            |
| ------------------ | -------------------------- | ------- | -------------------------------------- |
| `language`         | `'en'` \| `'fr'` \| `'es'` \| `'ko'` \| `'ja'` | `'en'`  | Active language                        |
| `cefrLevel`        | `'A1'`–`'C2'`              | `'B2'`  | CEFR level (shared across languages)   |
| `highlightEnabled` | boolean                    | `true`  | Highlighting on/off                    |
| `words_en`         | array                      | `[]`    | English word list (`{ word, status }`) |
| `words_fr`         | array                      | `[]`    | French word list (`{ word, status }`)  |
| `words_es`         | array                      | `[]`    | Spanish word list (`{ word, status }`) |
| `words_ko`         | array                      | `[]`    | Korean word list (`{ word, status }`)  |
| `words_ja`         | array                      | `[]`    | Japanese word list (`{ word, status }`) |
| `translationEnabled` | boolean | `false` | Translations on/off |
| `translationLanguage` | string | `''` | Language to translate into, `''` until chosen |
| `translationMode` | `'words'` \| `'sentences'` | `'words'` | What translations are shown above |
| `translationProvider` | `'google'` \| `'chrome'` | `'google'` | What makes the translations; see [ADR-011](decisions/011-google-translate.md) |
| `googleApiKey` | string | `''` | The user's key for Google Cloud Translation |
| `lastBackupAt` | number | `0` | When the last backup was saved (ms) |

Status changes are recorded in IndexedDB; see [F-15](features/F-15-history-and-backup.md). The page and popup send changes to the service worker instead of writing word lists themselves.

Words without a `status` field default to `"familiar"` (backward compatible). Legacy `words` key is auto-migrated to `words_en`.

### CEFR Word Lists

Each language has a CEFR-graded word list organized by level:

- **English**: `data/cefr-words.js` (`CEFR_WORDS`) — built from EFLLex + Octanove data
- **French**: `data/cefr-words-fr.js` (`CEFR_WORDS_FR`) — built from FLELex data
- **Spanish**: `data/cefr-words-es.js` (`CEFR_WORDS_ES`) — built from ELELex data
- **Korean**: `data/cefr-words-ko.js` (`CEFR_WORDS_KO`) — built from a National Institute of Korean Language list
- **Japanese**: `data/cefr-words-ja.js` (`CEFR_WORDS_JA`) — built from lists for the JLPT exam

`buildCommonWordsSet(cefrLevel)` selects the correct list based on `currentLanguage` and builds a Set of all words at or below the given level.

### In-Memory Sets

Three in-memory Sets provide O(1) lookup:

- `familiarWordSet` — familiar words (for current language)
- `learningWordSet` — learning words (for current language)
- `COMMON_WORDS` — CEFR common words (for current language and level)

Four Maps from lemma to its DOM nodes are filled during highlighting. Clicks use them to update every occurrence of a word, and page statistics use the size of the first three:

- `pageUnfamiliarLemmas`, `pageLearningLemmas`, `pageFamiliarLemmas`, `pageCommonLemmas`

## Highlighting Flow

```
Page Load
    │
    ▼
Load language + word list from storage
    │
    ▼
Build COMMON_WORDS Set (from CEFR_WORDS or CEFR_WORDS_FR / _ES / _KO / _JA)
Build familiar + learning Sets (from words_en / words_fr / words_es / words_ko / words_ja)
    │
    ▼
Walk all text nodes in DOM ──────────────────┐
    │                                        │
    ▼                                        │
For each word in text:                       │
  lemmatize (EN: compromise.js,              │
             FR/ES: rule-based,              │
             KO: garu-ko, JA: kuromoji,      │
             both in service worker)         │
    → check Sets                             │
    │                                        │
    ├─ in familiar Set → <span> (no style)   │
    ├─ in learning Set → <span> (amber bg)   │
    ├─ not in common words → <span> (lavender)│
    └─ common word → plain text              │
                                             │
  Unicode-aware word splitting (\p{L})       │
  Process in chunks (50 nodes/frame)         │
                                             │
MutationObserver ────────────────────────────┘
  (handles dynamically added content)

Storage onChanged
    │
    ├─ language changed → Switch CEFR list + word list → re-highlight
    ├─ words_xx changed → Rebuild word Sets → re-highlight if they differ from the page
    └─ cefrLevel changed → Rebuild COMMON_WORDS Set → re-highlight

Popup opens → sendMessage("getPageStats") → Content Script responds with Map sizes
```

## Performance

### Lemmatization Cache

A `Map<string, string>` caches `word → lemma` results per language (`lemmaCache` for English, `lemmaCacheFr` for French, `lemmaCacheEs` for Spanish; Korean and Japanese have none, since their base forms depend on the sentence). Most pages repeat words — each unique word only needs one NLP/rule call. Caches are never cleared (bounded by page vocabulary size, typically < 5000 entries).

### Chunked Processing

`highlightWords` processes text nodes in batches of 50 per animation frame using `requestAnimationFrame`. This prevents UI freezes on long pages while keeping total processing time similar.

### Targeted Updates

Click interactions use optimistic UI updates (swap CSS class/styles on existing spans) — no full-page re-highlight needed. Adding a common word as learning wraps just that word's text nodes, found through `pageCommonLemmas`.

### Page Statistics

Unique word counts per category are tracked by adding lemmas to Maps during `processTextNode` — almost no overhead, since adding is O(1) and piggybacks on the existing classification. The popup retrieves counts via message passing (`chrome.runtime.onMessage`) only when opened.

## Styling

Three visual states for words on the page:

| State      | CSS Class                | Background           | Text Color         | Cursor    |
| ---------- | ------------------------ | -------------------- | ------------------ | --------- |
| Unfamiliar | `vocab-builder-unknown`  | `#f0e6ff` (lavender) | `#5e35b1` (purple) | `pointer` |
| Learning   | `vocab-builder-learning` | `#fff3e0` (amber)    | `#e65100` (orange) | `pointer` |
| Familiar   | `vocab-builder-word`     | none                 | inherited          | default   |
