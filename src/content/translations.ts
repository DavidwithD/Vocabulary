// ============================================================
// Translations above unknown and learning words
// ============================================================

import { translateWords } from '../worker-client';
import { currentLanguage, pageLearningLemmas, pageUnfamiliarLemmas } from './state';

// Drawn by content/translations.css, so the page's own text stays unchanged
const TRANSLATION_ATTR = 'data-vocab-translation';
const ROWS_ATTR = 'data-vocab-rows';
const FIRST_ROW_ATTR = 'data-vocab-first-row';

const BATCH_SIZE = 50; // Words per request, so the first ones show early
const MIN_LINE_HEIGHT = 2.1; // Keep equal to line-height in content/translations.css
const FIRST_ROW_ROOM = 0.5; // In em; keep equal to padding-top in content/translations.css

// Taller rows would break these
const TIGHT_SELECTOR =
  'nav, button, label, pre, code, [role="navigation"], [role="button"], [role="menu"], [role="menubar"], [role="tablist"], [role="toolbar"]';
const TEXT_BLOCK_DISPLAYS = new Set(['block', 'flow-root', 'list-item', 'table-cell', 'inline-block']);
const ITEM_CONTAINER_RE = /flex|grid/;
const PROSE_SELECTOR = 'p, h1, h2, h3, h4, h5, h6';
const OUT_OF_FLOW_POSITIONS = new Set(['absolute', 'fixed']); // These take no room from other items
const INLINE_DISPLAY_RE = /^(inline|ruby|contents|none)/;

let targetLanguage: string | null = null; // null while translations are off
const translations = new Map<string, string>();
const waitingLemmas = new Set<string>();
let isFlushing = false;
let lastError: string | null = null;

function translationKey(lemma: string): string {
  return `${currentLanguage}:${targetLanguage}:${lemma}`;
}

/** Whether an inline-block looks like a button, badge or menu item rather than running text. */
function isInlineControl(el: HTMLElement): boolean {
  if (parseFloat(getComputedStyle(el).paddingTop) > 0) return true;
  const siblings = [...(el.parentElement?.childNodes ?? [])].filter(
    (node) => node !== el && node.textContent?.trim()
  );
  // Beside plain text it is part of a sentence, such as a marked keyword
  if (siblings.some((node) => node.nodeType === Node.TEXT_NODE)) return false;
  return siblings.some(
    (node) => node instanceof Element && getComputedStyle(node).display === 'inline-block'
  );
}

/** Find the block that lays out this word's row, or null if it is inside a tight element. */
function findTextBlock(span: HTMLElement): HTMLElement | null {
  if (span.closest(TIGHT_SELECTOR)) return null;
  let outerInlineBlock: HTMLElement | null = null;
  let block = span.parentElement;
  for (; block; block = block.parentElement) {
    const { display } = getComputedStyle(block);
    if (display === 'inline-block') {
      if (isInlineControl(block)) return null;
      outerInlineBlock = block;
    } else if (display !== 'inline') break;
  }
  // Some sites wrap whole paragraphs in inline-blocks, and marked words in more of them
  return outerInlineBlock ?? block;
}

function isLineClamped(block: HTMLElement): boolean {
  for (let el: HTMLElement | null = block; el; el = el.parentElement) {
    if (getComputedStyle(el).webkitLineClamp !== 'none') return true;
  }
  return false;
}

/** Whether the block holds text that would inherit taller rows without being part of its rows. */
function hasNestedText(block: HTMLElement): boolean {
  return [...block.querySelectorAll('*')].some((el) => {
    const { display } = getComputedStyle(el);
    if (display === 'inline') return false;
    if (INLINE_DISPLAY_RE.test(display) && !el.matches(TIGHT_SELECTOR)) return false;
    return !!el.textContent?.trim();
  });
}

/** Whether this is article text with the other items above and below it, not beside it. */
function isStackedProse(block: HTMLElement): boolean {
  if (!block.matches(PROSE_SELECTOR)) return false;
  const { top, bottom } = block.getBoundingClientRect();
  let hasStackedItem = false;
  // An item beside this one can be anywhere in the container, not only next to it in the HTML
  for (const item of block.parentElement?.children ?? []) {
    const other = item.getBoundingClientRect();
    if (item === block || other.height === 0) continue;
    // Positions are fractional, so neighbours may overlap by less than a pixel
    if (other.bottom <= top + 1 || other.top >= bottom - 1) hasStackedItem = true;
    else if (!OUT_OF_FLOW_POSITIONS.has(getComputedStyle(item).position)) return false;
  }
  return hasStackedItem;
}

function canShowTranslations(block: HTMLElement): boolean {
  const { display, textOverflow } = getComputedStyle(block);
  if (!TEXT_BLOCK_DISPLAYS.has(display) || textOverflow === 'ellipsis') return false;
  const parent = block.parentElement;
  if (parent && ITEM_CONTAINER_RE.test(getComputedStyle(parent).display) && !isStackedProse(block)) {
    return false;
  }
  if (isLineClamped(block)) return false;
  return !needsTallerRows(block) || !hasNestedText(block);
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
        if (!span.isConnected || span.hasAttribute(TRANSLATION_ATTR)) continue;
        const block = findTextBlock(span);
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
  targetLanguage = language;
  [...pageUnfamiliarLemmas.keys(), ...pageLearningLemmas.keys()].forEach(queueTranslation);
}
