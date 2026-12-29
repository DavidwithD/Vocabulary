# ADR-005: IndexedDB history written by a service worker

## Status

`accepted` — 2026-12-29

## Context

We want a history of word changes. Pages and the popup also each read, edited and rewrote the whole word list, so changes made at the same time could overwrite each other.

## Options Considered

| Option | Pros | Cons |
|---|---|---|
| `chrome.storage.local` | Already used | Every new event rewrites the whole history |
| IndexedDB | Built into Chrome; adds single rows | Content scripts can't open the extension's database |
| Local server + SQLite | SQL; usable outside Chrome | Must be running, installed and secured |

## Decision

Store events in IndexedDB. A background service worker is the only writer of both word lists and history, and handles changes one at a time. Word lists stay in `chrome.storage.local`, which highlighting depends on.

## Consequences

- Concurrent clicks no longer lose words
- Pages update immediately, then return to the stored list if saving fails
- The list and the event are two separate writes: if the second fails, the word is saved but its event is missing
- New permissions: `alarms`, `downloads`, and `unlimitedStorage` (protects the history from eviction)
- Events have unique IDs, so they could be sent to a server later
