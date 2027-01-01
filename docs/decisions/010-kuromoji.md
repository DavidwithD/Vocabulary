# ADR-010: Analyze Japanese With kuromoji in the Service Worker

## Status

`accepted` — 2027-01-01

## Context

Japanese is written without spaces, so finding the words takes a dictionary, not only rules for endings.

## Options Considered

Base forms found in 50 sentences written for this comparison (189 words). This is a small sample, and compounds that `suzume` keeps whole count as misses:

| Option | Found | 16,000 characters | Size |
|---|---|---|---|
| `@patdx/kuromoji` | 184 | 46 ms | 18 MB |
| `@libraz/suzume` | 174 | 307 ms | 0.7 MB |

`suzume` also made real mistakes, such as 旅す for 旅した. Not tested: `sudachi` and `mecab-wasm`, which are 57 MB or more.

## Decision

Run `@patdx/kuromoji` in the service worker, as for Korean ([ADR-008](008-garu-ko.md)), so all tabs share one dictionary.

The dictionary isn't part of the extension, so only people who learn Japanese download it. The popup fetches it from jsDelivr, a public mirror of npm packages, and stores it with the Cache API. Publishing a copy ourselves isn't needed, since the address holds the exact version and its files never change.

## Consequences

- Choosing Japanese for the first time downloads 18 MB. Until that is done, the previous language stays active
- jsDelivr can see that the dictionary is downloaded, but not what is read
- When updating the package, update the version in `src/storage/japanese-dictionary.ts` if the dictionary changed, and remove the old files from the cache
- The dictionary takes about 100 MB of memory, until Chrome stops the service worker. It is only loaded for Japanese
- The first highlights took about 1 s in Chrome, including loading the page and the stored dictionary
- The build copies the analyzer's license to `dist/kuromoji-license`, which must be shipped with the extension. The dictionary has its own terms (mecab-ipadic, NAIST), which would also have to be included if it were shipped
