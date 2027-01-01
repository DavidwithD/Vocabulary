// ============================================================
// Background service worker: the only writer of words and history
// ============================================================

import type {
  Backup,
  ChangeWordRequest,
  ImportSummary,
  WorkerReply,
  WorkerRequest,
  WorkerResult,
} from '../types';
import * as store from '../storage/store';
import { getEvents, putEvents } from '../storage/history';
import { createBackup, isBackupDue, isEmpty, LANGUAGES, parseBackup } from './backup';
import { downloadJson, onDownloadSaved } from './download';
import { analyzeJapanese } from './japanese';
import { analyzeKorean } from './korean';
import { createQueue } from './queue';
import { translateSentences, translateWords } from './translate';
import { getStatus, mergeWords, missingFromHistory, withStatus } from './word-list';

const BACKUP_ALARM = 'backup-check';
const BACKUP_CHECK_MINUTES = 24 * 60;

// Each change reads, edits and rewrites a whole list, so they must not overlap
const enqueueWrite = createQueue();
const enqueueBackup = createQueue();

async function changeWord({ lang, word, to, source }: ChangeWordRequest): Promise<void> {
  const words = await store.getWords(lang);
  const from = getStatus(words, word);
  if (from === to) return;

  await store.setWords(lang, withStatus(words, word, to));
  await putEvents([
    { id: crypto.randomUUID(), time: Date.now(), lang, word, from, to, source },
  ]);
}

async function readBackup(): Promise<Backup> {
  const { words_en, words_fr, words_es, words_ko, words_ja } = await store.getMany([
    'words_en',
    'words_fr',
    'words_es',
    'words_ko',
    'words_ja',
  ]);
  const words = { en: words_en, fr: words_fr, es: words_es, ko: words_ko, ja: words_ja };
  return createBackup(words, await getEvents(), new Date());
}

function recordBackupTime(): Promise<void> {
  return store.set('lastBackupAt', Date.now());
}

async function saveBackup(backup: Backup): Promise<void> {
  const date = backup.exportedAt.slice(0, 10);
  await downloadJson(backup, `vocabulary-backups/vocabulary-${date}.json`);
  // onDownloadSaved records it too, but callers need it stored before they continue
  await recordBackupTime();
}

async function importBackup(text: string): Promise<ImportSummary> {
  const backup = parseBackup(text);
  await putEvents(backup.events);
  const history = await getEvents();

  let wordsAdded = 0;
  for (const lang of LANGUAGES) {
    const current = await store.getWords(lang);
    const merged = mergeWords(current, backup.words[lang]);
    const added = merged.slice(current.length);
    // History first: if saving the words fails, importing again completes both
    await putEvents(
      missingFromHistory(added, history, lang).map((entry) => ({
        id: crypto.randomUUID(),
        time: Date.now(),
        lang,
        word: entry.word.toLowerCase(),
        from: 'unknown',
        to: entry.status || 'familiar',
        source: 'import',
      }))
    );
    await store.setWords(lang, merged);
    wordsAdded += added.length;
  }
  return { wordsAdded, eventsInFile: backup.events.length };
}

async function exportBackup(): Promise<void> {
  await saveBackup(await enqueueWrite(readBackup));
}

async function backUpIfDue(): Promise<void> {
  if (!isBackupDue(await store.get('lastBackupAt'), Date.now())) return;
  const backup = await enqueueWrite(readBackup);
  if (!isEmpty(backup)) await saveBackup(backup);
}

function handleRequest(request: WorkerRequest): Promise<WorkerResult | void> {
  switch (request.type) {
    case 'changeWord':
      return enqueueWrite(() => changeWord(request));
    case 'exportBackup':
      return enqueueBackup(exportBackup);
    case 'importBackup':
      return enqueueWrite(() => importBackup(request.text));
    case 'translateWords':
      return translateWords(request.lang, request.target, request.words);
    case 'translateSentences':
      return translateSentences(request.lang, request.target, request.sentences);
    case 'analyzeKorean':
      return analyzeKorean(request.texts);
    case 'analyzeJapanese':
      return analyzeJapanese(request.texts);
  }
}

chrome.runtime.onMessage.addListener((request: WorkerRequest, _sender, sendResponse) => {
  const reply = (message: WorkerReply) => sendResponse(message);
  handleRequest(request).then(
    (result) => reply({ ok: true, result: result ?? undefined }),
    (error: Error) => reply({ ok: false, error: error.message })
  );
  return true; // keep the channel open for the async reply
});

onDownloadSaved(recordBackupTime);

// The alarm covers long-running browsers; startup covers weeks when Chrome was closed
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === BACKUP_ALARM) enqueueBackup(backUpIfDue);
});

function startBackupSchedule(): void {
  chrome.alarms.create(BACKUP_ALARM, { periodInMinutes: BACKUP_CHECK_MINUTES });
  enqueueBackup(backUpIfDue);
}

chrome.runtime.onInstalled.addListener(startBackupSchedule);
chrome.runtime.onStartup.addListener(startBackupSchedule);
