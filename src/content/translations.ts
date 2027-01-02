// ============================================================
// Translations above unknown and learning words
// ============================================================

import { translateWords } from '../worker-client';
import { currentLanguage, pageLearningLemmas, pageUnfamiliarLemmas } from './state';
import { FIRST_ROW_ATTR, findTextBlock, hasNestedText, isRunningText } from './text-blocks';

// Drawn by content/translations.css, so the page's own text stays unchanged
const TRANSLATION_ATTR = 'data-vocab-translation';
// On the later parts of a word that runs across elements, which shows its translation once
export const CONTINUED_ATTR = 'data-vocab-continued';
const ROWS_ATTR = 'data-vocab-rows';

const BATCH_SIZE = 50; // Words per request, so the first ones show early
const MIN_LINE_HEIGHT = 2.1; // Keep equal to line-height in content/translations.css
const FIRST_ROW_ROOM = 0.5; // In em; keep equal to padding-top in content/translations.css

let targetLanguage: string | null = null; // null while translations are off
const translations = new Map<string, string>();
const waitingLemmas = new Set<string>();
let isFlushing = false;
let lastError: string | null = null;

function translationKey(lemma: string): string {
  return `${currentLanguage}:${targetLanguage}:${lemma}`;
}

function canShowTranslations(block: HTMLElement): boolean {
  return isRunningText(block) && (!needsTallerRows(block) || !hasNestedText(block));
}

function needsTallerRows(block: HTMLElement): boolean {
  const { lineHeight, fontSize } = getComputedStyle(block);
  // 'normal' parses to NaN and is always too small
  return !(parseFloat(lineHeight) >= MIN_LINE_HEIGHT * parseFloat(fontSize));
}

/** Whether an element that hides its overflow would cut off translations above the first row. */
function isFirstRowClipped(block: HTMLElement): boolean {
  const { fontSize, paddingTop } = getComputedStyle(block);
  const room = FIRST_ROW_ROOM * parseFloat(fontSize);
  if (parseFloat(paddingTop) >= room) return false;
  const textTop = block.getBoundingClientRect().top + block.clientTop + parseFloat(paddingTop);
  // Overflow on the body applies to the whole window, so it cuts nothing off
  for (let el: HTMLElement | null = block; el && el !== document.body; el = el.parentElement) {
    if (getComputedStyle(el).overflowY === 'visible') continue;
    const clipTop = el.getBoundingClientRect().top + el.clientTop - el.scrollTop;
    if (textTop - clipTop < room) return true;
  }
  return false;
}

function showTranslations(lemmas: string[]): void {
  const words: [HTMLElement, string][] = [];
  const blocks = new Map<HTMLElement, boolean>(); // whether each can show translations
  for (const lemma of lemmas) {
    const text = translations.get(translationKey(lemma));
    if (!text) continue;
    for (const map of [pageUnfamiliarLemmas, pageLearningLemmas]) {
      for (const span of map.get(lemma) ?? []) {
        if (!span.isConnected || span.hasAttribute(TRANSLATION_ATTR) || span.hasAttribute(CONTINUED_ATTR)) continue;
        const block = findTextBlock(span.parentElement);
        if (!block) continue;
        if (!blocks.has(block)) blocks.set(block, canShowTranslations(block));
        if (blocks.get(block)) words.push([span, text]);
      }
    }
  }
  // Read every style before writing, so the browser recalculates them only once
  const usedBlocks = [...blocks.keys()].filter((block) => blocks.get(block));
  const tightBlocks = usedBlocks.filter(needsTallerRows);
  const clippedBlocks = usedBlocks.filter(isFirstRowClipped);
  tightBlocks.forEach((block) => block.setAttribute(ROWS_ATTR, ''));
  clippedBlocks.forEach((block) => block.setAttribute(FIRST_ROW_ATTR, ''));
  words.forEach(([span, text]) => span.setAttribute(TRANSLATION_ATTR, text));
}

async function fetchMissing(lemmas: string[]): Promise<void> {
  const missing = lemmas.filter((lemma) => !translations.has(translationKey(lemma)));
  if (missing.length === 0 || !targetLanguage) return;
  // The languages may change while waiting, so work out the keys first
  const keys = missing.map(translationKey);
  const result = await translateWords(currentLanguage, targetLanguage, missing);
  missing.forEach((lemma, i) => translations.set(keys[i], result[lemma]));
}

/** Translate and show one batch. A failure is kept for the popup, so other batches still run. */
async function translateBatch(lemmas: string[]): Promise<void> {
  const pair = translationKey('');
  try {
    // Try twice, since Chrome may stop the service worker during a request
    await fetchMissing(lemmas).catch(() => fetchMissing(lemmas));
  } catch (error) {
    // After a language change these words are queued again for the new pair
    if (pair === translationKey('')) lastError = (error as Error).message;
  }
  showTranslations(lemmas);
}

async function flushWaiting(): Promise<void> {
  if (isFlushing) return;
  isFlushing = true;
  try {
    while (waitingLemmas.size > 0) {
      const batch = [...waitingLemmas].slice(0, BATCH_SIZE);
      batch.forEach((lemma) => waitingLemmas.delete(lemma));
      await translateBatch(batch);
    }
  } finally {
    isFlushing = false;
  }
}

/** Why some words on this page have no translation, or null if none failed. */
export function getTranslationError(): string | null {
  return lastError;
}

/** Show the translation above every unknown or learning span of a lemma. */
export function queueTranslation(lemma: string): void {
  if (!targetLanguage) return;
  waitingLemmas.add(lemma);
  // Spans are created before they are put in the page, so wait for the caller to finish
  queueMicrotask(flushWaiting);
}

/** Remove all translations and give rows their original height. */
export function removeTranslations(): void {
  waitingLemmas.clear();
  lastError = null;
  for (const attr of [TRANSLATION_ATTR, ROWS_ATTR, FIRST_ROW_ATTR]) {
    document.querySelectorAll(`[${attr}]`).forEach((el) => el.removeAttribute(attr));
  }
}

/** Set the language to translate into, or null to turn translations off. */
export function setTargetLanguage(language: string | null): void {
  if (language === targetLanguage) return;
  removeTranslations();
  if (!language) translations.clear(); // The next ones may come from another translator
  targetLanguage = language;
  [...pageUnfamiliarLemmas.keys(), ...pageLearningLemmas.keys()].forEach(queueTranslation);
}
