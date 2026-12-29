# ADR-006: Translate with Chrome's built-in Translator in the service worker

## Status

`accepted` — 2026-12-29

## Context

F-16 needs translations of single words from English, French and Spanish into the user's language.

## Options Considered

| Option | Pros | Cons |
|---|---|---|
| Chrome's `Translator` API | Free, no key, on-device, many languages | Chrome 138+; language packs need a click to download |
| Online translation service | Good quality | Costs money or needs a key; sends what is read to a third party |
| Bundled dictionaries | Works offline in any version | Large; one per language pair |

## Decision

Use the `Translator` API. The popup downloads language packs, because Chrome requires a click. The service worker translates, because Chrome tracks downloads per site and the extension counts as one site.

Translations are cached in memory only. Measured on Chrome 159, a word takes about 2 ms and creating a translator about 0.1 s, so storing them isn't worth it.

## Consequences

- Page text isn't sent to a translation service
- Chrome's documentation says the API isn't available in web workers, but it works in an extension service worker (tested on Chrome 159). If that changes, move `src/background/translate.ts` to an offscreen document, which was tested too
