# F-15: Word History & Backup

## Problem

Only the current status of each word was stored, so there was no record of when a word was learned or forgotten. All data was also lost if the extension was removed.

## Solution

Record every status change in IndexedDB, and save words and history to a JSON file on demand and once a week. A backup file can be imported again.

## Details

### History

Each change adds one row to the `events` store of the `vocabulary-builder` database:

```json
{ "id": "uuid", "time": 1798502400000, "lang": "en", "word": "algorithm",
  "from": "unknown", "to": "learning", "source": "page" }
```

- `from` / `to`: `unknown` (in no list), `learning` or `familiar`. Deleting a word is a change to `unknown`.
- `source`: `page`, `popup` or `import`.
- Page addresses and sentences are not recorded.
- History starts when this feature is installed; words saved earlier have no events until they change.

### Backup file

Saved as `vocabulary-backups/vocabulary-YYYY-MM-DD.json` (UTC date) in the downloads folder. If the name is taken, Chrome adds a number instead of overwriting. Settings (language, level, highlight toggle) are not included.

### Weekly backup

The service worker checks when Chrome starts, when the extension is installed or updated, and every 24 hours. It saves a file if the last backup is at least 7 days old and there is something to save. A failed or canceled download doesn't count, so the next check tries again. The popup shows the date of the last backup.

If Chrome's "Ask where to save each file before downloading" setting is on, Chrome may show a save dialog for the weekly backup too.

### Import

Import merges and never deletes: missing words are added, words already in a list keep their current status, and events are matched by `id`, so importing a file twice is harmless. An added word gets an `import` event unless its latest event already leads to its status.

## Dependencies

- [F-04: Learning State](F-04-learning-state.md) — defines the statuses
- [F-09: Copy & Download](F-09-copy-download.md) — plain-text lists, still separate
- [ADR-005](../decisions/005-indexeddb-history.md) — why IndexedDB and a service worker
