import { describe, it, expect } from 'vitest';
import { getStatus, mergeWords, withStatus } from '../src/background/word-list';
import type { WordEntry } from '../src/types';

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
