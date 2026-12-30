// ============================================================
// Translations above unknown and learning words
// ============================================================

import type { Phrase, PhraseWord } from '../types';
import { translateWords } from '../worker-client';
import {
  FAMILIAR_CLASS,
  LEARNING_CLASS,
  UNKNOWN_CLASS,
  currentLanguage,
  pageLearningLemmas,
  pageUnfamiliarLemmas,
} from './state';

// Drawn by content/translations.css, so the page's own text stays unchanged
const TRANSLATION_ATTR = 'data-vocab-translation';
const ROWS_ATTR = 'data-vocab-rows';
const FIRST_ROW_ATTR = 'data-vocab-first-row';
const PHRASE_ATTR = 'data-vocab-phrase';
const PHRASE_WIDTH_PROPERTY = '--vocab-phrase-width';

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
const HIGHLIGHT_SELECTOR = [FAMILIAR_CLASS, UNKNOWN_CLASS, LEARNING_CLASS].map((name) => `.${name}`).join();
const LETTER_OR_DIGIT_RE = /[\p{L}\p{N}]/u; // Separators such as "|" have neither
const TRANSLATED_SELECTOR = [UNKNOWN_CLASS, LEARNING_CLASS].map((name) => `.${name}`).join();
const INLINE_DISPLAY_RE = /^(inline|ruby|contents|none)/;

let targetLanguage: string | null = null; // null while translations are off
const translations = new Map<string, string>();
const waitingLemmas = new Set<string>();
let isFlushing = false;
const phraseWords = new WeakMap<Node, PhraseWord>();
let lastError: string | null = null;

function translationKey(text: string): string {
  return `${currentLanguage}:${targetLanguage}:${text}`;
}

/** The phrase that a word on the page is part of, and its place in it. */
export function getPhraseWord(node: Node): PhraseWord | undefined {
  return phraseWords.get(node);
}

/** Make a word on the page part of a phrase, so that the phrase is translated instead. */
export function setPhraseWord(node: HTMLSpanElement | Text, phraseWord: PhraseWord): void {
  const { phrase, index } = phraseWord;
  phraseWords.set(node, phraseWord);
  if (!(node instanceof HTMLSpanElement)) return;
  phrase.spans[index] = node;
  node.setAttribute(PHRASE_ATTR, '');
  // The translation may be as wide as the phrase from here on, given as a multiple of this word
  const rest = phrase.text.split(' ').slice(index).join(' ');
  const width = rest.length / node.textContent!.length;
  node.style.setProperty(PHRASE_WIDTH_PROPERTY, String(Math.max(1, width)));
}

/** The word that shows the phrase's translation: the first one that is unknown or learning. */
function findPhraseLabel(phrase: Phrase): HTMLSpanElement | undefined {
  const spans = phrase.spans.filter((span) => span.isConnected && span.matches(TRANSLATED_SELECTOR));
  return spans.find((span) => span.hasAttribute(TRANSLATION_ATTR)) ?? spans[0];
}

/** Every unknown or learning word on the page with this lemma, and what to translate for it. */
function getTranslatedSpans(lemma: string): [HTMLSpanElement, string][] {
  const result: [HTMLSpanElement, string][] = [];
  for (const map of [pageUnfamiliarLemmas, pageLearningLemmas]) {
    for (const span of map.get(lemma) ?? []) {
      const phrase = phraseWords.get(span)?.phrase;
      if (!phrase) result.push([span, lemma]);
      else if (findPhraseLabel(phrase) === span) result.push([span, phrase.text]);
    }
  }
  return result;
}

/** The text and elements directly inside an element that hold words, so no separators or comments. */
function getContentNodes(el: Element): Node[] {
  return [...el.childNodes].filter(
    (node) =>
      (node instanceof Element || node.nodeType === Node.TEXT_NODE) &&
      LETTER_OR_DIGIT_RE.test(node.textContent ?? '')
  );
}

/** Whether a node is running text. Highlighting has already wrapped most words in spans. */
function isPlainText(node: Node): boolean {
  return !(node instanceof Element) || node.matches(HIGHLIGHT_SELECTOR);
}

/** Whether a node is an inline-block, or inline elements around nothing but one. */
function isWrappedInlineBlock(node: Node): boolean {
  if (!(node instanceof Element)) return false;
  const { display } = getComputedStyle(node);
  if (display !== 'inline') return display === 'inline-block';
  const content = getContentNodes(node);
  return content.length === 1 && isWrappedInlineBlock(content[0]);
}

/** Whether an inline-block looks like a button, badge or menu item rather than running text. */
function isInlineControl(el: HTMLElement): boolean {
  // The first-row padding is ours, and only added to text
  if (!el.hasAttribute(FIRST_ROW_ATTR) && parseFloat(getComputedStyle(el).paddingTop) > 0) return true;
  let item: Element = el;
  let parent = el.parentElement;
  while (parent && getComputedStyle(parent).display === 'inline' && getContentNodes(parent).length === 1) {
    item = parent;
    parent = parent.parentElement;
  }
  if (!parent) return false;
  const siblings = getContentNodes(parent).filter((node) => node !== item);
  // Beside plain text it is part of a sentence, such as a marked keyword
  return !siblings.some(isPlainText) && siblings.some(isWrappedInlineBlock);
}

/** Find the block that lays out this word's row, or null if it is inside a tight element. */
function findTextBlock(span: HTMLElement): HTMLElement | null {
  if (span.closest(TIGHT_SELECTOR)) return null;
  let innerInlineBlock: HTMLElement | null = null;
  let block = span.parentElement;
  for (; block; block = block.parentElement) {
    const { display } = getComputedStyle(block);
    if (display === 'inline-block') {
      // Some sites wrap whole paragraphs in inline-blocks, and marked words in more of them
      if (isInlineControl(block)) return null;
      innerInlineBlock ??= block;
    } else if (display !== 'inline') break;
  }
  return innerInlineBlock ?? block;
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

/** Whether the block, or one that an inline-block sits in, is truncated or a flex or grid item. */
function isInTightRow(block: HTMLElement): boolean {
  for (let el: HTMLElement | null = block; el; el = el.parentElement) {
    const { display, textOverflow } = getComputedStyle(el);
    if (display === 'inline') continue;
    if (textOverflow === 'ellipsis') return true;
    if (display === 'inline-block') continue;
    const parent = el.parentElement;
    return !!parent && ITEM_CONTAINER_RE.test(getComputedStyle(parent).display) && !isStackedProse(el);
  }
  return false;
}

function canShowTranslations(block: HTMLElement): boolean {
  if (!TEXT_BLOCK_DISPLAYS.has(getComputedStyle(block).display)) return false;
  if (isInTightRow(block) || isLineClamped(block)) return false;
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
    for (const [span, source] of getTranslatedSpans(lemma)) {
      const text = translations.get(translationKey(source));
      if (!text || !span.isConnected || span.hasAttribute(TRANSLATION_ATTR)) continue;
      const block = findTextBlock(span);
      if (!block) continue;
      if (!blocks.has(block)) blocks.set(block, canShowTranslations(block));
      if (blocks.get(block)) words.push([span, text]);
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
  const sources = new Set(lemmas.flatMap((lemma) => getTranslatedSpans(lemma).map(([, source]) => source)));
  const missing = [...sources].filter((source) => !translations.has(translationKey(source)));
  if (missing.length === 0 || !targetLanguage) return;
  // The languages may change while waiting, so work out the keys first
  const keys = missing.map(translationKey);
  const result = await translateWords(currentLanguage, targetLanguage, missing);
  missing.forEach((source, i) => translations.set(keys[i], result[source]));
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

/** Move the translations of phrases from words that became familiar to the next word that needs one. */
export function movePhraseTranslations(familiarSpans: Iterable<HTMLSpanElement>): void {
  for (const span of familiarSpans) {
    const phrase = phraseWords.get(span)?.phrase;
    if (!phrase) continue;
    span.removeAttribute(TRANSLATION_ATTR);
    const lemma = findPhraseLabel(phrase)?.dataset.lemma;
    if (lemma) queueTranslation(lemma);
  }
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
