// ============================================================
// Type definitions for Vocabulary Builder extension
// ============================================================

/** Supported CEFR levels */
export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

/** Supported languages */
export type Language = 'en' | 'fr' | 'es' | 'ko' | 'ja';

/** What translations are shown above */
export type TranslationMode = 'words' | 'sentences';

/** Which service makes the translations */
export type TranslationProvider = 'google' | 'chrome';

/** Word learning status */
export type WordStatus = 'familiar' | 'learning';

/** A word entry stored in Chrome storage */
export interface WordEntry {
  word: string;
  status?: WordStatus;
}

/** Where a word stands, including words that are in no list */
export type TrackedStatus = WordStatus | 'unknown';

/** Where a word change came from */
export type ChangeSource = 'page' | 'popup' | 'import';

/** One status change, as stored in the history database */
export interface WordEvent {
  id: string;
  /** Milliseconds since the epoch */
  time: number;
  lang: Language;
  word: string;
  from: TrackedStatus;
  to: TrackedStatus;
  source: ChangeSource;
}

/** Contents of an exported backup file */
export interface Backup {
  format: 'vocabulary-builder-backup';
  version: 1;
  exportedAt: string;
  words: Record<Language, WordEntry[]>;
  events: WordEvent[];
}

export interface ImportSummary {
  wordsAdded: number;
  eventsInFile: number;
}

/** CEFR word data organized by level */
export type CefrWordData = Record<CefrLevel, string[]>;

/** Storage data shape for Chrome local storage */
export interface StorageData {
  words_en?: WordEntry[];
  words_fr?: WordEntry[];
  words_es?: WordEntry[];
  words_ko?: WordEntry[];
  words_ja?: WordEntry[];
  language?: Language;
  cefrLevel?: CefrLevel;
  highlightEnabled?: boolean;
  /** @deprecated Legacy key, migrated to cefrLevel */
  commonWordThreshold?: number;
  /** @deprecated Legacy key, migrated to words_en */
  words?: WordEntry[];
}

/** Storage key for words per language */
export type WordsStorageKey = `words_${Language}`;

/** Message types for communication between popup and content scripts */
export interface PageStatsRequest {
  type: 'getPageStats';
}

export interface PageStatsResponse {
  unfamiliar: number;
  learning: number;
  familiar: number;
  /** Why some words have no translation, null if none failed */
  translationError: string | null;
}

export interface UnknownWordsRequest {
  type: 'getUnknownWords';
}

export interface UnknownWordsResponse {
  words: string[];
}

export interface ChangeWordRequest {
  type: 'changeWord';
  lang: Language;
  word: string;
  to: TrackedStatus;
  source: ChangeSource;
}

export interface ExportBackupRequest {
  type: 'exportBackup';
}

export interface ImportBackupRequest {
  type: 'importBackup';
  /** Raw text of a backup file */
  text: string;
}

export interface TranslateWordsRequest {
  type: 'translateWords';
  lang: Language;
  target: string;
  words: string[];
}

export interface TranslateSentencesRequest {
  type: 'translateSentences';
  lang: Language;
  target: string;
  sentences: string[];
}

export interface AnalyzeKoreanRequest {
  type: 'analyzeKorean';
  texts: string[];
}

export interface AnalyzeJapaneseRequest {
  type: 'analyzeJapanese';
  texts: string[];
}

/** Messages handled by the background service worker */
export type WorkerRequest =
  | ChangeWordRequest
  | ExportBackupRequest
  | ImportBackupRequest
  | TranslateWordsRequest
  | TranslateSentencesRequest
  | AnalyzeKoreanRequest
  | AnalyzeJapaneseRequest;

/** What a request can return: an import summary, translations by word or in order, or analyzed texts */
export type WorkerResult = ImportSummary | Record<string, string> | string[] | KoToken[][] | JaToken[][];

/** Errors don't survive message passing, so the worker replies with an envelope */
export type WorkerReply =
  | { ok: true; result?: WorkerResult }
  | { ok: false; error: string };

/** Build result of splitting words into familiar/learning Sets */
export interface WordSetsResult {
  familiar: Set<string>;
  learning: Set<string>;
}

/** Coarse POS categories for cache keys (reduces fragmentation) */
export type CoarsePOS = 'Noun' | 'Verb' | 'Adjective' | 'Adverb' | 'Other';

/** Lemma cache entry with POS-aware lemmatization */
export interface LemmaCacheData {
  /** Map of "word:POS" -> lemma */
  entries: Record<string, string>;
}

/** Extended storage data with lemma cache */
export interface StorageDataWithCache extends StorageData {
  lemmaCache_en?: LemmaCacheData;
}

/** A Korean stem, particle or ending, as the analyzer in the service worker returns it */
export interface KoToken {
  text: string;
  /** Tag of the Sejong tag set, such as NNG for a noun */
  pos: string;
  /** Where the space-separated word it belongs to starts, in Unicode characters */
  start: number;
}

/** A Japanese word, particle or ending, as the analyzer in the service worker returns it */
export interface JaToken {
  text: string;
  base: string;
  /** Tags of the IPA dictionary from general to specific, such as 名詞,接尾,助数詞 for a counter */
  pos: string;
}

/** Result of sentence-level lemmatization (French/Spanish/Korean/Japanese word-by-word) */
export interface LemmatizedTerm {
  /** Original text */
  text: string;
  /** Lemmatized form */
  lemma: string;
  /** Whether this is a word token (vs punctuation/whitespace) */
  isWord: boolean;
  /** Whether the word started in an earlier text node (Japanese) */
  isContinued?: boolean;
}

/** Result of English sentence-level lemmatization (compromise.js) */
export interface LemmaMatrixTerm {
  /** Original word text */
  text: string;
  /** Lemmatized form */
  lemma: string;
  /** Whitespace/punctuation before the word */
  pre: string;
  /** Whitespace/punctuation after the word */
  post: string;
}
