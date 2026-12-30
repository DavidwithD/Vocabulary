# ADR-007: Match Korean Words Against Generated Stems

## Status

`superseded` by [ADR-008](008-garu-ko.md) — 2026-12-29

## Context

Korean attaches particles to nouns and endings to verbs, and endings often change the stem (듣다 → 들어요). Stripping suffixes alone, as for French and Spanish, can't tell which stem a form came from.

## Options Considered

| Option | Pros | Cons |
|---|---|---|
| `kiwi-nlp` (WebAssembly) | Accurate, uses context, Apache-2.0 | 6 MB package plus a separate model, loaded on every page |
| `garu-ko` (WebAssembly) | About 1.5 MB model, uses context | Custom license, new project |
| Generated stems | No dependency, small, can be tested | No context; words outside the list are guessed |

## Decision

Generate every stem of the listed verbs and adjectives, including irregular ones, then look for a stem followed by a valid ending. Nouns match when a listed noun is followed by valid particles. Only words that match nothing are guessed from their ending.

## Consequences

- Accuracy depends on the word list: listed words are matched reliably, others less so
- Ambiguous forms always resolve to the same word
- If this proves too inaccurate, an analyzer in the service worker could replace `createKoLemmatizer`
