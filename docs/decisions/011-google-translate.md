# ADR-011: Translate With Google by Default, Using the User's Own Key

## Status

`accepted` — 2027-01-02

## Context

Chrome's built-in translator ([ADR-006](006-built-in-translator.md)) is free and private, but we want to try a stronger one. Translation quality wasn't measured for this decision.

## Options Considered

| Option | Free per month | Then, per million characters |
|---|---|---|
| Google Cloud Translation | 500,000 characters | $20 |
| Azure Translator | 2 million characters | $10 |
| Chrome's `Translator` API | Everything | — |

## Decision

Use Google Cloud Translation (Basic, v2) by default. Chrome's translator stays available in the popup.

Each user enters their own API key. A key shipped with the extension could be read by anyone, and its owner would pay for everyone.

Translations are kept in IndexedDB, unlike Chrome's, because Google charges for a repeated text again.

## Consequences

- The words and sentences to translate are sent to Google. Nothing is sent until a key is entered, and there is no silent switch between the two translators
- Until a key is entered, people who had translation on see none; the popup asks for a key
- The key is stored unencrypted in `chrome.storage.local`. Websites can't read it, but someone with access to the computer's files can. It isn't part of backups
- Google doesn't stop at the free amount. Only a quota set in Google Cloud does
- Stored translations are never deleted, so the database grows slowly
- Words are still translated without their sentence, so a wrong meaning remains possible
- No host permission is needed, because Google allows requests from any origin
