// ============================================================
// Requests from the page and popup to the background service worker
// ============================================================

import type {
  ChangeSource,
  ImportSummary,
  JaToken,
  KoToken,
  Language,
  TrackedStatus,
  WorkerReply,
  WorkerRequest,
  WorkerResult,
} from './types';

async function send(request: WorkerRequest): Promise<WorkerResult | undefined> {
  const reply: WorkerReply = await chrome.runtime.sendMessage(request);
  if (!reply.ok) throw new Error(reply.error);
  return reply.result;
}

/** Move a word to a list, or out of both lists with 'unknown'. */
export async function changeWord(
  lang: Language,
  word: string,
  to: TrackedStatus,
  source: ChangeSource
): Promise<void> {
  await send({ type: 'changeWord', lang, word, to, source });
}

/** Save all words and history to a file in the downloads folder. */
export async function exportBackup(): Promise<void> {
  await send({ type: 'exportBackup' });
}

/** Merge the text of a backup file into the stored words and history. */
export async function importBackup(text: string): Promise<ImportSummary> {
  return (await send({ type: 'importBackup', text })) as ImportSummary;
}

/** Translate words, returned by word. An empty translation means there is nothing to show. */
export async function translateWords(
  lang: Language,
  target: string,
  words: string[]
): Promise<Record<string, string>> {
  return (await send({ type: 'translateWords', lang, target, words })) as Record<string, string>;
}

/** Translate sentences, in the same order. An empty translation means there is nothing to show. */
export async function translateSentences(
  lang: Language,
  target: string,
  sentences: string[]
): Promise<string[]> {
  return (await send({ type: 'translateSentences', lang, target, sentences })) as string[];
}

/** Split Korean texts into stems, particles and endings. */
export async function analyzeKorean(texts: string[]): Promise<KoToken[][]> {
  return (await send({ type: 'analyzeKorean', texts })) as KoToken[][];
}

/** Split Japanese texts into words, particles and endings. */
export async function analyzeJapanese(texts: string[]): Promise<JaToken[][]> {
  return (await send({ type: 'analyzeJapanese', texts })) as JaToken[][];
}
