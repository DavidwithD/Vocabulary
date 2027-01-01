// ============================================================
// Backup file format and schedule (pure logic)
// ============================================================

import type { Backup, Language, WordEntry, WordEvent } from '../types';

export const LANGUAGES: Language[] = ['en', 'fr', 'es', 'ko', 'ja'];
const FORMAT = 'vocabulary-builder-backup';
const BACKUP_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

export function createBackup(
  words: Backup['words'],
  events: WordEvent[],
  now: Date
): Backup {
  return { format: FORMAT, version: 1, exportedAt: now.toISOString(), words, events };
}

export function isEmpty({ words, events }: Backup): boolean {
  return events.length === 0 && LANGUAGES.every((lang) => words[lang].length === 0);
}

export function isBackupDue(lastBackupAt: number, now: number): boolean {
  return now - lastBackupAt >= BACKUP_INTERVAL_MS;
}

function isListOf<T>(value: unknown, isItem: (item: T) => boolean): value is T[] {
  return Array.isArray(value) && value.every((item) => item && isItem(item));
}

function isWordEntry({ word, status }: WordEntry): boolean {
  return (
    typeof word === 'string' &&
    (status === undefined || status === 'learning' || status === 'familiar')
  );
}

function isWordEvent({ id, time, word }: WordEvent): boolean {
  return (
    typeof id === 'string' && typeof time === 'number' && typeof word === 'string'
  );
}

/** Read a backup file, throwing a message meant for the user if it isn't usable. */
export function parseBackup(text: string): Backup {
  let data: Partial<Backup> | null;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON');
  }
  if (data?.format !== FORMAT) {
    throw new Error('This is not a Vocabulary Builder backup');
  }
  if (data.version !== 1) {
    throw new Error('This backup is from a newer version of the extension');
  }
  // Backups from before Korean or Japanese was added have no list for it
  const words = { ko: [], ja: [], ...data.words };
  if (
    !LANGUAGES.every((lang) => isListOf(words[lang], isWordEntry)) ||
    !isListOf(data.events, isWordEvent)
  ) {
    throw new Error('This backup file is damaged');
  }
  return { ...data, words } as Backup;
}
