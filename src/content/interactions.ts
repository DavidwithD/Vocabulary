// ============================================================
// Click interactions and word state transitions
// ============================================================

import type { CefrLevel, Language, WordEntry, WordStatus } from '../types';
import * as store from '../storage/store';
import { changeWord } from '../worker-client';
import {
  FAMILIAR_CLASS,
  UNKNOWN_CLASS,
  LEARNING_CLASS,
  DEFAULT_CEFR_LEVEL,
  DEFAULT_LANGUAGE,
  currentLanguage,
  familiarWordSet,
  learningWordSet,
  highlightEnabled,
  pageUnfamiliarLemmas,
  pageLearningLemmas,
  pageFamiliarLemmas,
  pageCommonLemmas,
  setCurrentLanguage,
  setFamiliarWordSet,
  setLearningWordSet,
  setHighlightEnabled,
  getWordsKey,
  buildCommonWordsSet,
  thresholdToCefrLevel,
  buildWordSets,
} from './state';
import {
  highlightWords,
  removeHighlights,
  refreshHighlighting,
  createWordSpan,
} from './highlighter';
import { getSentenceError, queueSentencesWith, setSentenceLanguage } from './sentence-translations';
import { getTranslationError, queueTranslation, setTargetLanguage } from './translations';

// Changes shown on this page that the service worker hasn't confirmed yet
let pendingChanges = 0;

function isSameSet(a: Set<string>, b: Set<string>): boolean {
  return a.size === b.size && [...a].every((item) => b.has(item));
}

/**
 * Bring the page in line with the stored word list, re-highlighting only if they differ.
 * Waits for pending clicks, since storage doesn't include them yet.
 */
async function syncWithStorage(): Promise<void> {
  const key = getWordsKey();
  const { familiar, learning } = buildWordSets(await store.get(key));
  if (pendingChanges > 0 || key !== getWordsKey()) return;
  if (isSameSet(familiar, familiarWordSet) && isSameSet(learning, learningWordSet)) return;

  setFamiliarWordSet(familiar);
  setLearningWordSet(learning);
  if (highlightEnabled) refreshHighlighting();
}

/**
 * Update the in-memory word set right away, then have the service worker persist the change.
 * If saving fails, the page falls back to what is stored.
 */
export async function saveWord(
  lemma: string,
  status: WordStatus,
  targetSet: Set<string>
): Promise<void> {
  targetSet.add(lemma);
  pendingChanges++;
  try {
    await changeWord(currentLanguage, lemma, status, 'page');
  } finally {
    pendingChanges--;
    await syncWithStorage();
  }
}

/**
 * Move all spans for a lemma from one map to another, applying new styles.
 */
function moveSpans(
  lemma: string,
  from: Map<string, Set<HTMLSpanElement>>,
  to: Map<string, Set<HTMLSpanElement>>,
  className: string,
  styles: { bg: string; color: string; cursor: string }
): void {
  const spans = from.get(lemma);
  if (!spans) return;

  let targetSet = to.get(lemma);
  if (!targetSet) {
    targetSet = new Set();
    to.set(lemma, targetSet);
  }

  for (const span of spans) {
    span.className = className;
    span.style.backgroundColor = styles.bg;
    span.style.color = styles.color;
    span.style.cursor = styles.cursor;
    targetSet.add(span);
  }
  from.delete(lemma);
}

/**
 * Add an unknown word to the learning list.
 * Uses the lemma map for instant DOM updates.
 */
function addWordAsLearning(lemma: string): void {
  saveWord(lemma, 'learning', learningWordSet);
  moveSpans(lemma, pageUnfamiliarLemmas, pageLearningLemmas,
    LEARNING_CLASS, { bg: '#fff3e0', color: '#e65100', cursor: 'pointer' });
}

/**
 * Promote a learning word to familiar.
 * Uses the lemma map for instant DOM updates.
 */
function promoteToFamiliar(lemma: string): void {
  learningWordSet.delete(lemma);
  saveWord(lemma, 'familiar', familiarWordSet);
  moveSpans(lemma, pageLearningLemmas, pageFamiliarLemmas,
    FAMILIAR_CLASS, { bg: '', color: '', cursor: '' });
  queueSentencesWith(lemma);
}

/**
 * Demote a familiar word back to learning.
 * Uses the lemma map for instant DOM updates.
 */
function demoteToLearning(lemma: string): void {
  familiarWordSet.delete(lemma);
  saveWord(lemma, 'learning', learningWordSet);
  moveSpans(lemma, pageFamiliarLemmas, pageLearningLemmas,
    LEARNING_CLASS, { bg: '#fff3e0', color: '#e65100', cursor: 'pointer' });
  queueTranslation(lemma);
  queueSentencesWith(lemma);
}

/**
 * Find the text node drawn at a point, among the direct children of `parent`.
 * Doesn't use the selection, which is empty on pages that set `user-select: none`.
 */
function findTextNodeAt(parent: Element, x: number, y: number): Text | undefined {
  const range = document.createRange();
  return [...parent.childNodes].find((node): node is Text => {
    if (node.nodeType !== Node.TEXT_NODE) return false;
    range.selectNodeContents(node);
    return [...range.getClientRects()].some(
      ({ left, right, top, bottom }) => x >= left && x < right && y >= top && y < bottom
    );
  });
}

/**
 * Handle double-click on a common word (plain text).
 * Finds the word under the mouse, then replaces all matching text nodes with learning spans.
 */
function addCommonWordAsLearning(e: MouseEvent): void {
  const textNode = findTextNodeAt(e.target as Element, e.clientX, e.clientY);
  if (!textNode || !/^\p{L}+$/u.test(textNode.data)) return;

  // Untracked text is not a word to learn: e.g. inside an editor, or the "l" of "l'homme"
  const lemma = (textNode as any).lemma;
  const textNodes = pageCommonLemmas.get(lemma);
  if (!textNodes?.has(textNode)) return;

  window.getSelection()?.removeAllRanges();
  saveWord(lemma, 'learning', learningWordSet);

  let learningSet = pageLearningLemmas.get(lemma);
  if (!learningSet) {
    learningSet = new Set();
    pageLearningLemmas.set(lemma, learningSet);
  }

  for (const node of textNodes) {
    if (!node.parentNode) continue;
    const span = createWordSpan(node.textContent || '', lemma, 'learning');
    node.parentNode.replaceChild(span, node);
    learningSet.add(span);
  }
  pageCommonLemmas.delete(lemma);
  queueTranslation(lemma);
  queueSentencesWith(lemma);
}

// ============================================================
// Click and double-click event handlers
// ============================================================

/**
 * Handle single clicks:
 * - Unknown word → add to learning
 * - Learning word → promote to familiar
 * Clicks inside a link are left to the link and never change a word.
 */
document.addEventListener('click', (e: MouseEvent) => {
  if (!highlightEnabled) return;
  const target = e.target as HTMLElement;

  if (target.closest('a[href]')) return;

  if (target.classList.contains(UNKNOWN_CLASS)) {
    const lemma = target.dataset.lemma;
    if (lemma) addWordAsLearning(lemma);
  } else if (target.classList.contains(LEARNING_CLASS)) {
    const lemma = target.dataset.lemma;
    if (lemma) promoteToFamiliar(lemma);
  }
});

/**
 * Handle double clicks:
 * - Familiar word → demote to learning
 * - Common word (plain text) → add to learning
 */
document.addEventListener('dblclick', (e: MouseEvent) => {
  if (!highlightEnabled) return;
  const target = e.target as HTMLElement;

  if (target.classList.contains(FAMILIAR_CLASS)) {
    const lemma = target.dataset.lemma;
    if (lemma) demoteToLearning(lemma);
  } else if (
    target.classList.contains(UNKNOWN_CLASS) ||
    target.classList.contains(LEARNING_CLASS)
  ) {
    // Do nothing
  } 
  else {
    addCommonWordAsLearning(e);
  }
});

// ============================================================
// Initialization and storage listeners
// ============================================================

async function applyTranslationSettings(): Promise<void> {
  const { translationEnabled, translationLanguage, translationMode } = await store.getMany([
    'translationEnabled',
    'translationLanguage',
    'translationMode',
  ]);
  const language = translationEnabled ? translationLanguage : null;
  setTargetLanguage(translationMode === 'words' ? language : null);
  setSentenceLanguage(translationMode === 'sentences' ? language : null);
}

// Highlight dynamically added content (SPAs, infinite scroll, etc.)
const observer = new MutationObserver((mutations) => {
  if (!highlightEnabled) return;
  mutations.forEach((mutation) => {
    mutation.addedNodes.forEach((node) => {
      if (node.nodeType === Node.ELEMENT_NODE) {
        highlightWords(node as Element);
      }
    });
  });
});

// Define the storage data interface for type safety
interface InitStorageData {
  words: WordEntry[] | null;
  words_en: WordEntry[] | null;
  words_fr: WordEntry[];
  words_es: WordEntry[];
  words_ko: WordEntry[];
  words_ja: WordEntry[];
  language: Language;
  cefrLevel: CefrLevel | null;
  commonWordThreshold: number | null;
  highlightEnabled: boolean;
}

// Load words from storage and start highlighting
chrome.storage.local.get(
  {
    words: null,
    words_en: null,
    words_fr: [],
    words_es: [],
    words_ko: [],
    words_ja: [],
    language: DEFAULT_LANGUAGE,
    cefrLevel: null,
    commonWordThreshold: null,
    highlightEnabled: true,
  },
  (data) => {
    const storageData = data as InitStorageData;

    // Migration: move old `words` key to `words_en`
    if (storageData.words !== null && storageData.words_en === null) {
      store.set('words_en', storageData.words!);
      store.remove('words');
      storageData.words_en = storageData.words;
    }

    // Migration: convert old numeric threshold to CEFR level
    let level = storageData.cefrLevel;
    if (!level && storageData.commonWordThreshold) {
      level = thresholdToCefrLevel(storageData.commonWordThreshold);
      store.set('cefrLevel', level);
      store.remove('commonWordThreshold');
    }

    setCurrentLanguage(storageData.language || DEFAULT_LANGUAGE);
    buildCommonWordsSet(level || DEFAULT_CEFR_LEVEL);

    const wordsKey = getWordsKey();
    type WordsKey = keyof Pick<
      InitStorageData,
      'words_en' | 'words_fr' | 'words_es' | 'words_ko' | 'words_ja'
    >;
    const wordList = storageData[wordsKey as WordsKey] || [];
    const { familiar, learning } = buildWordSets(wordList);
    setFamiliarWordSet(familiar);
    setLearningWordSet(learning);
    setHighlightEnabled(storageData.highlightEnabled ?? true);

    applyTranslationSettings();

    if (highlightEnabled) {
      highlightWords(document.body);
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }
);

// Re-highlight when word list or settings change
store.subscribe((changes) => {
  try {
    // Highlight toggle changed from popup
    if (changes.highlightEnabled) {
      setHighlightEnabled(changes.highlightEnabled.newValue ?? true);
      if (highlightEnabled) {
        highlightWords(document.body);
        observer.observe(document.body, { childList: true, subtree: true });
      } else {
        removeHighlights(document.body);
        observer.disconnect();
      }
      return;
    }

    // Language changed from popup — switch everything and re-highlight
    if (changes.language) {
      setCurrentLanguage(changes.language.newValue ?? DEFAULT_LANGUAGE);
      store.get('cefrLevel')
        .then((cefrLevel) => {
          buildCommonWordsSet(cefrLevel);
          return store.get(getWordsKey());
        })
        .then((wordList) => {
          const { familiar, learning } = buildWordSets(wordList);
          setFamiliarWordSet(familiar);
          setLearningWordSet(learning);
          if (highlightEnabled) refreshHighlighting();
        })
        .catch(() => { /* Extension context invalidated */ });
      return;
    }

    // CEFR level changed from popup — rebuild common words Set and refresh
    if (changes.cefrLevel) {
      buildCommonWordsSet(changes.cefrLevel.newValue ?? DEFAULT_CEFR_LEVEL);
      if (highlightEnabled) refreshHighlighting();
      return;
    }

    // Another translator, or a new key that may work where the old one failed: translate again
    if (changes.translationProvider || changes.googleApiKey) {
      setTargetLanguage(null);
      setSentenceLanguage(null);
      applyTranslationSettings();
      return;
    }

    // Translations turned on or off, or shown in another language or way, from popup
    if (changes.translationEnabled || changes.translationLanguage || changes.translationMode) {
      applyTranslationSettings();
      return;
    }

    // Word list changed for the current language
    const wordsKey = getWordsKey();
    if (changes[wordsKey]) {
      syncWithStorage();
    }
  } catch {
    // Extension context invalidated
  }
});

// Respond to popup requests for page statistics and unknown word list
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  try {
    if (msg.type === 'getPageStats') {
      sendResponse({
        unfamiliar: pageUnfamiliarLemmas.size,
        learning: pageLearningLemmas.size,
        familiar: pageFamiliarLemmas.size,
        translationError: getTranslationError() ?? getSentenceError(),
      });
    } else if (msg.type === 'getUnknownWords') {
      sendResponse({
        words: Array.from(pageUnfamiliarLemmas.keys()).sort(),
      });
    }
  } catch {
    // Extension context invalidated
  }
});

