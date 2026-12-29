// ============================================================
// Translations above unknown and learning words
// ============================================================

import { translateWords } from '../worker-client';
import { currentLanguage, pageLearningLemmas, pageUnfamiliarLemmas } from './state';

// Drawn by content/translations.css, so the page's own text stays unchanged
const TRANSLATION_ATTR = 'data-vocab-translation';
const ROWS_ATTR = 'data-vocab-rows';

const BATCH_SIZE = 50; // Words per request, so the first ones show early
const MIN_LINE_HEIGHT = 2.1; // Keep equal to line-height in content/translations.css

// Taller rows would break these
const TIGHT_SELECTOR =
  'nav, button, label, pre, code, [role="navigation"], [role="button"], [role="menu"], [role="menubar"], [role="tablist"], [role="toolbar"]';
const TEXT_BLOCK_DISPLAYS = new Set(['block', 'flow-root', 'list-item', 'table-cell']);

let targetLanguage: string | null = null; // null while translations are off
const translations = new Map<string, string>();
const waitingLemmas = new Set<string>();
let isFlushing = false;

function translationKey(lemma: string): string {
  return `${currentLanguage}:${targetLanguage}:${lemma}`;
}

/** Find the block that lays out this word's row, or null if it has no room for translations. */
function findTextBlock(span: HTMLElement): HTMLElement | null {
  if (span.closest(TIGHT_SELECTOR)) return null;
  let block = span.parentElement;
  while (block && getComputedStyle(block).display === 'inline') block = block.parentElement;
  if (!block) return null;
  const style = getComputedStyle(block);
  const isClamped = style.webkitLineClamp !== 'none' || style.textOverflow === 'ellipsis';
  return TEXT_BLOCK_DISPLAYS.has(style.display) && !isClamped ? block : null;
}

function needsTallerRows(block: HTMLElement): boolean {
  const { lineHeight, fontSize } = getComputedStyle(block);
  // 'normal' parses to NaN and is always too small
  return !(parseFloat(lineHeight) >= MIN_LINE_HEIGHT * parseFloat(fontSize));
}

function showTranslations(lemmas: string[]): void {
  const words: [HTMLElement, string][] = [];
  const blocks = new Set<HTMLElement>();
  for (const lemma of lemmas) {
    const text = translations.get(translationKey(lemma));
    if (!text) continue;
    for (const map of [pageUnfamiliarLemmas, pageLearningLemmas]) {
      for (const span of map.get(lemma) ?? []) {
        if (!span.isConnected || span.hasAttribute(TRANSLATION_ATTR)) continue;
        const block = findTextBlock(span);
        if (!block) continue;
        words.push([span, text]);
        blocks.add(block);
      }
    }
  }
  // Read every style before writing, so the browser recalculates them only once
  const tightBlocks = [...blocks].filter(needsTallerRows);
  tightBlocks.forEach((block) => block.setAttribute(ROWS_ATTR, ''));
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

async function flushWaiting(): Promise<void> {
  if (isFlushing) return;
  isFlushing = true;
  try {
    while (waitingLemmas.size > 0) {
      const batch = [...waitingLemmas].slice(0, BATCH_SIZE);
      batch.forEach((lemma) => waitingLemmas.delete(lemma));
      await fetchMissing(batch);
      showTranslations(batch);
    }
  } catch (error) {
    // The popup tells the user when the language pack is missing
    waitingLemmas.clear();
    console.warn('Vocabulary Builder: could not translate words.', error);
  } finally {
    isFlushing = false;
  }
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
  for (const attr of [TRANSLATION_ATTR, ROWS_ATTR]) {
    document.querySelectorAll(`[${attr}]`).forEach((el) => el.removeAttribute(attr));
  }
}

/** Set the language to translate into, or null to turn translations off. */
export function setTargetLanguage(language: string | null): void {
  if (language === targetLanguage) return;
  removeTranslations();
  targetLanguage = language;
  [...pageUnfamiliarLemmas.keys(), ...pageLearningLemmas.keys()].forEach(queueTranslation);
}
