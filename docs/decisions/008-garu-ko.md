# ADR-008: Analyze Korean With garu-ko in the Service Worker

## Status

`accepted` — 2026-12-30. Replaces [ADR-007](007-korean-lemmatizer.md).

## Context

The generated stems of ADR-007 looked at one word, later two. They mistook verbs for nouns (볼 수 있다 gave 볼, cheek), and every verb ending had to be added by hand.

## Options Considered

Share of words with the right base form, on the test sets of the UD Korean treebanks (about 33,000 words):

| Option | Kaist | GSD | Notes |
|---|---|---|---|
| Generated stems, with the next word | 92.9% | 94.0% | No dependency |
| `garu-ko`, with our rules on top | 95.7% | 96.8% | About 2 MB, WebAssembly |
| `oktjs` | 89.2% | 89.4% | Plain JavaScript; doesn't return endings, so phrases can't be found |
| `kiwi-nlp` | – | – | Not tested: the base model is a 98 MB download |

## Decision

Run `garu-ko` in the service worker, so all tabs share one model. The page turns its output into words (`src/content/lemmatizer-ko.ts`) and phrases (`src/content/phrases-ko.ts`).

## Consequences

- Highlighting Korean waits for the service worker. The first text took about 0.3 s in Chrome, including loading the model
- The manifest allows `wasm-unsafe-eval` for extension pages
- The engine is Apache-2.0, but some of its dictionary data is CC BY-SA 2.0 KR. The build copies the notices to `dist/garu-ko-licenses`, which must be shipped with the extension
- Some base forms changed, so a few words saved before may no longer match the page
- The package is young (0.15), so check the accuracy when updating it
