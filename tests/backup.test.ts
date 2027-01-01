import { describe, it, expect } from 'vitest';
import {
  createBackup,
  isBackupDue,
  isEmpty,
  parseBackup,
} from '../src/background/backup';
import type { WordEvent } from '../src/types';

const DAY = 24 * 60 * 60 * 1000;
const noWords = { en: [], fr: [], es: [], ko: [], ja: [] };
const event: WordEvent = {
  id: 'a',
  time: 1,
  lang: 'en',
  word: 'run',
  from: 'unknown',
  to: 'learning',
  source: 'page',
};
const backup = createBackup(
  { ...noWords, en: [{ word: 'run', status: 'learning' }] },
  [event],
  new Date(0)
);

describe('parseBackup', () => {
  it('reads back an exported file', () =>
    expect(parseBackup(JSON.stringify(backup))).toEqual(backup));

  it('reads a file from before Korean and Japanese were added', () => {
    const { ko: _ko, ja: _ja, ...words } = backup.words;
    expect(parseBackup(JSON.stringify({ ...backup, words }))).toEqual(backup);
  });

  it.each([
    ['broken JSON', '{', /not valid JSON/],
    ['null', 'null', /not a Vocabulary Builder backup/],
    ['another JSON file', '{"a":1}', /not a Vocabulary Builder backup/],
    ['a newer version', JSON.stringify({ ...backup, version: 2 }), /newer version/],
    ['missing words', JSON.stringify({ ...backup, words: {} }), /damaged/],
    ['an entry with no word', JSON.stringify({ ...backup, words: { ...noWords, en: [{}] } }), /damaged/],
    ['a null event', JSON.stringify({ ...backup, events: [null] }), /damaged/],
  ])('rejects %s', (_name, text, message) =>
    expect(() => parseBackup(text)).toThrow(message)
  );
});

describe('isBackupDue', () => {
  it('is due when there was never a backup', () => expect(isBackupDue(0, 30 * DAY)).toBe(true));
  it('is not due within the week', () => expect(isBackupDue(DAY, 8 * DAY - 1)).toBe(false));
  it('is due after exactly a week', () => expect(isBackupDue(DAY, 8 * DAY)).toBe(true));
});

describe('isEmpty', () => {
  it('is true with no words or events', () =>
    expect(isEmpty(createBackup(noWords, [], new Date(0)))).toBe(true));
  it('is false with words', () => expect(isEmpty(backup)).toBe(false));
});
