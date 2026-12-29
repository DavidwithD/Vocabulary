import { describe, it, expect } from 'vitest';
import { getStatus, mergeWords, missingFromHistory, withStatus } from '../src/background/word-list';
import type { TrackedStatus, WordEntry, WordEvent } from '../src/types';

const words: WordEntry[] = [
  { word: 'Run', status: 'learning' },
  { word: 'legacy' },
];

describe('getStatus', () => {
  it('ignores case', () => expect(getStatus(words, 'run')).toBe('learning'));
  it('treats a missing status as familiar', () =>
    expect(getStatus(words, 'legacy')).toBe('familiar'));
  it('reports unlisted words as unknown', () =>
    expect(getStatus(words, 'walk')).toBe('unknown'));
});

describe('withStatus', () => {
  it('puts a new word first', () =>
    expect(withStatus(words, 'walk', 'learning')).toEqual([
      { word: 'walk', status: 'learning' },
      ...words,
    ]));
  it('updates an existing word in place', () =>
    expect(withStatus(words, 'run', 'familiar')).toEqual([
      { word: 'Run', status: 'familiar' },
      { word: 'legacy' },
    ]));
  it('removes a word set to unknown', () =>
    expect(withStatus(words, 'run', 'unknown')).toEqual([{ word: 'legacy' }]));
});

describe('mergeWords', () => {
  it('adds missing words and keeps the current status of shared ones', () =>
    expect(
      mergeWords(words, [
        { word: 'run', status: 'familiar' },
        { word: 'walk', status: 'learning' },
      ])
    ).toEqual([...words, { word: 'walk', status: 'learning' }]));
});

describe('missingFromHistory', () => {
  const event = (to: TrackedStatus, time: number): WordEvent => ({
    id: String(time), time, lang: 'en', word: 'run', from: 'unknown', to, source: 'page',
  });
  const run: WordEntry = { word: 'Run', status: 'learning' };

  it('skips a word whose latest event matches', () =>
    expect(missingFromHistory([run], [event('learning', 1)], 'en')).toEqual([]));
  it('finds a word that was deleted after the backup', () =>
    expect(
      missingFromHistory([run], [event('learning', 1), event('unknown', 2)], 'en')
    ).toEqual([run]));
  it('finds a word with no events in its language', () =>
    expect(missingFromHistory([run], [event('learning', 1)], 'fr')).toEqual([run]));
  it('treats a missing status as familiar', () =>
    expect(missingFromHistory([{ word: 'run' }], [event('familiar', 1)], 'en')).toEqual([]));
});
