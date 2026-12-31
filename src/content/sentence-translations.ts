// ============================================================
// Translations above sentences that have an unknown or learning word
// ============================================================

import { translateSentences } from '../worker-client';
import { splitSentences } from './sentences';
import {
  LEARNING_CLASS,
  UNKNOWN_CLASS,
  currentLanguage,
  pageFamiliarLemmas,
  pageLearningLemmas,
  pageUnfamiliarLemmas,
  waitingTextNodes,
} from './state';
import { EDITABLE_SELECTOR, findSentenceBlock, hasNestedText, isRunningText } from './text-blocks';

// An empty element before each sentence starts a new line. Its translation is drawn by
// content/translations.css, so it is not part of the page's text.
const LINE_ATTR = 'data-vocab-sentence';
const DONE_ATTR = 'data-vocab-sentence-done'; // Keeps the room, so text doesn't move while reading

const HIGHLIGHTED_SELECTOR = `.${UNKNOWN_CLASS}, .${LEARNING_CLASS}`;
// Footnote numbers after a sentence would end up in the next one
const SKIPPED_SELECTOR = 'script, style, noscript, sup:has(a)';
const AHEAD = '100% 0px'; // Translate one screen ahead, so lines rarely move while they are visible

interface Sentence {
  /** Without line breaks or spaces around it */
  text: string;
  /** Where its first character is */
  node: Text;
  offset: number;
  hasHighlight: boolean;
}

let targetLanguage: string | null = null; // null while sentence translations are off
const translations = new Map<string, string>();
const waitingParents = new Set<HTMLElement>();
const waitingBlocks = new Set<HTMLElement>();
let reachedBlocks = new WeakSet<Element>(); // Blocks that have been on or near the screen
let observer: IntersectionObserver | null = null;
let isFlushing = false;
let lastError: string | null = null;

function translationKey(sentence: string): string {
  return `${currentLanguage}:${targetLanguage}:${sentence}`;
}

/** The text nodes of a block, and its <br> elements. */
function getTextAndBreaks(block: HTMLElement): Node[] {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(node) {
      if (!(node instanceof Element) || node.tagName === 'BR') return NodeFilter.FILTER_ACCEPT;
      const isSkipped = node.matches(SKIPPED_SELECTOR) || getComputedStyle(node).display === 'none';
      return isSkipped ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
    },
  });
  const nodes: Node[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  return nodes;
}

function readSentences(block: HTMLElement): Sentence[] {
  // Elsewhere line breaks in the HTML are only spaces
  const showsLineBreaks = /^(pre|break-spaces)/.test(getComputedStyle(block).whiteSpace);
  const parts: { node: Text; start: number; end: number; isHighlighted: boolean }[] = [];
  let text = '';
  for (const node of getTextAndBreaks(block)) {
    if (!(node instanceof Text)) {
      text += '\n';
      continue;
    }
    const start = text.length;
    text += node.data.replace(/\s/g, (space) => (space === '\n' && showsLineBreaks ? space : ' '));
    const isHighlighted = !!node.parentElement?.matches(HIGHLIGHTED_SELECTOR);
    parts.push({ node, start, end: text.length, isHighlighted });
  }

  const sentences: Sentence[] = [];
  let end = 0;
  for (const segment of splitSentences(text, currentLanguage)) {
    const start = end + segment.length - segment.trimStart().length;
    end += segment.length;
    const first = parts.find((part) => part.end > start);
    if (!segment.trim() || !first) continue;
    sentences.push({
      text: segment.trim().replace(/\s+/g, ' '),
      node: first.node,
      offset: start - first.start,
      hasHighlight: parts.some((part) => part.isHighlighted && part.start < end && part.end > start),
    });
  }
  return sentences;
}

function isLine(node: Node | null): node is HTMLElement {
  return node instanceof HTMLElement && node.hasAttribute(LINE_ATTR);
}

/** Find or add the element that starts a sentence's line, outside links or styling that start with it. */
function getLine(block: HTMLElement, { node, offset }: Sentence): HTMLElement {
  let first: Node = offset > 0 ? node.splitText(offset) : node;
  const isFirstInParent = () => {
    let previous = first.previousSibling;
    while (previous && !isLine(previous) && !previous.textContent?.trim()) previous = previous.previousSibling;
    return !previous;
  };
  while (first.parentElement && first.parentElement !== block && isFirstInParent()) first = first.parentElement;

  if (isLine(first.previousSibling)) return first.previousSibling;
  const line = document.createElement('span');
  line.setAttribute(LINE_ATTR, '');
  first.parentNode!.insertBefore(line, first);
  return line;
}

/** Put each sentence of a block on its own line, with the translations that are ready. */
function showSentences(block: HTMLElement): void {
  const sentences = readSentences(block);
  const oldLines = new Set(block.querySelectorAll<HTMLElement>(`[${LINE_ATTR}]`));
  const hasTranslation = sentences.some(
    ({ text, hasHighlight }) => hasHighlight && translations.get(translationKey(text))
  );
  if (!hasTranslation && oldLines.size === 0) return;

  // From the end, since splitting a text node would move the sentences after it
  for (const sentence of sentences.reverse()) {
    const line = getLine(block, sentence);
    oldLines.delete(line);
    if (sentence.hasHighlight) {
      line.setAttribute(LINE_ATTR, translations.get(translationKey(sentence.text)) ?? '');
      line.lang = targetLanguage!;
    }
    line.toggleAttribute(DONE_ATTR, !sentence.hasHighlight);
  }
  oldLines.forEach((line) => line.remove()); // The page changed the sentences they were for
}

/** Whether the highlighter still has to replace some of the block's text, which must not be split before. */
function isWaitingForHighlights(block: HTMLElement): boolean {
  return getTextAndBreaks(block).some((node) => waitingTextNodes.has(node));
}

async function fetchMissing(sentences: string[]): Promise<void> {
  const missing = [...new Set(sentences)].filter((text) => !translations.has(translationKey(text)));
  if (missing.length === 0 || !targetLanguage) return;
  // The languages may change while waiting, so work out the keys first
  const keys = missing.map(translationKey);
  const result = await translateSentences(currentLanguage, targetLanguage, missing);
  keys.forEach((key, i) => translations.set(key, result[i]));
}

/** Translate and show one block. A failure is kept for the popup, so other blocks still run. */
async function translateBlock(block: HTMLElement): Promise<void> {
  // The highlighter queues the block again when it is done with it
  if (!block.isConnected || isWaitingForHighlights(block)) return;
  const pair = translationKey('');
  const sentences = readSentences(block)
    .filter(({ hasHighlight }) => hasHighlight)
    .map(({ text }) => text);
  try {
    // Try twice, since Chrome may stop the service worker during a request
    await fetchMissing(sentences).catch(() => fetchMissing(sentences));
  } catch (error) {
    if (pair === translationKey('')) lastError = (error as Error).message;
  }
  // The page or the settings may have changed while waiting
  if (pair !== translationKey('') || !block.isConnected || isWaitingForHighlights(block)) return;
  showSentences(block);
}

async function flushBlocks(): Promise<void> {
  if (isFlushing) return;
  isFlushing = true;
  try {
    for (const block of waitingBlocks) {
      waitingBlocks.delete(block);
      await translateBlock(block);
    }
  } finally {
    isFlushing = false;
  }
}

function onBlocksReached(entries: IntersectionObserverEntry[]): void {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) continue;
    observer?.unobserve(target);
    reachedBlocks.add(target);
    waitingBlocks.add(target as HTMLElement);
  }
  flushBlocks();
}

function canShowSentences(block: HTMLElement): boolean {
  if (!block.querySelector(`${HIGHLIGHTED_SELECTOR}, [${LINE_ATTR}]`)) return false;
  if (block.closest(EDITABLE_SELECTOR) || block.querySelector(EDITABLE_SELECTOR)) return false;
  return isRunningText(block) && !hasNestedText(block);
}

function flushParents(): void {
  const blocks = new Set([...waitingParents].filter((parent) => parent.isConnected).map(findSentenceBlock));
  waitingParents.clear();
  for (const block of blocks) {
    if (!block || !canShowSentences(block)) continue;
    if (reachedBlocks.has(block)) waitingBlocks.add(block);
    else observer?.observe(block);
  }
  flushBlocks();
}

/** Update the sentences of the text inside these elements, once they are on or near the screen. */
export function queueSentences(parents: Iterable<HTMLElement | null>): void {
  if (!targetLanguage) return;
  for (const parent of parents) if (parent) waitingParents.add(parent);
  // Words are often changed one by one, so wait for the caller to finish
  queueMicrotask(flushParents);
}

/** Update the sentences with a word whose status changed. */
export function queueSentencesWith(lemma: string): void {
  for (const map of [pageUnfamiliarLemmas, pageLearningLemmas, pageFamiliarLemmas]) {
    queueSentences([...(map.get(lemma) ?? [])].map((span) => span.parentElement));
  }
}

/** Why some sentences on this page have no translation, or null if none failed. */
export function getSentenceError(): string | null {
  return lastError;
}

/** Remove all sentence translations and the line breaks between sentences. */
export function removeSentences(): void {
  waitingParents.clear();
  waitingBlocks.clear();
  reachedBlocks = new WeakSet();
  observer?.disconnect();
  lastError = null;
  document.querySelectorAll(`[${LINE_ATTR}]`).forEach((line) => line.remove());
}

/** Set the language to translate sentences into, or null to turn them off. */
export function setSentenceLanguage(language: string | null): void {
  if (language === targetLanguage) return;
  removeSentences();
  targetLanguage = language;
  if (!language) return;
  observer ??= new IntersectionObserver(onBlocksReached, { rootMargin: AHEAD });
  for (const map of [pageUnfamiliarLemmas, pageLearningLemmas]) {
    for (const spans of map.values()) queueSentences([...spans].map((span) => span.parentElement));
  }
}
