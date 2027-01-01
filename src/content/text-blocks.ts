// ============================================================
// Finding blocks of text that have room for translations
// ============================================================

import { FAMILIAR_CLASS, LEARNING_CLASS, UNKNOWN_CLASS } from './state';

export const FIRST_ROW_ATTR = 'data-vocab-first-row';

// Matched with closest() rather than isContentEditable, which is false for
// locked chips (e.g. @mentions) that are still part of the edited content
export const EDITABLE_SELECTOR =
  'textarea, [contenteditable]:not([contenteditable="false" i])';

// Translations would break these
const TIGHT_SELECTOR =
  'nav, button, label, pre, code, [role="navigation"], [role="button"], [role="menu"], [role="menubar"], [role="tablist"], [role="toolbar"]';
const TEXT_BLOCK_DISPLAYS = new Set(['block', 'flow-root', 'list-item', 'table-cell', 'inline-block']);
const ITEM_CONTAINER_RE = /flex|grid/;
const PROSE_SELECTOR = 'p, h1, h2, h3, h4, h5, h6';
const OUT_OF_FLOW_POSITIONS = new Set(['absolute', 'fixed']); // These take no room from other items
const HIGHLIGHT_SELECTOR = [FAMILIAR_CLASS, UNKNOWN_CLASS, LEARNING_CLASS].map((name) => `.${name}`).join();
const LETTER_OR_DIGIT_RE = /[\p{L}\p{N}]/u; // Separators such as "|" have neither
const INLINE_DISPLAY_RE = /^(inline|ruby|contents|none)/;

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

/** What holds words beside an element, looking past inline elements around nothing but it. */
function getSiblingContent(el: Element): Node[] {
  let item = el;
  let parent = el.parentElement;
  while (parent && getComputedStyle(parent).display === 'inline' && getContentNodes(parent).length === 1) {
    item = parent;
    parent = parent.parentElement;
  }
  return parent ? getContentNodes(parent).filter((node) => node !== item) : [];
}

/** Whether an inline-block looks like a button, badge or menu item rather than running text. */
export function isInlineControl(el: HTMLElement): boolean {
  // The first-row padding is ours, and only added to text
  if (!el.hasAttribute(FIRST_ROW_ATTR) && parseFloat(getComputedStyle(el).paddingTop) > 0) return true;
  const siblings = getSiblingContent(el);
  // Beside plain text it is part of a sentence, such as a marked keyword
  return !siblings.some(isPlainText) && siblings.some(isWrappedInlineBlock);
}

/** Find the block that lays out the rows of a word in `parent`, or null if it is inside a tight element. */
export function findTextBlock(parent: HTMLElement | null): HTMLElement | null {
  if (parent?.closest(TIGHT_SELECTOR)) return null;
  let innerInlineBlock: HTMLElement | null = null;
  let block = parent;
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

/** Find the block that holds the whole sentence of a word in `parent`, or null as for findTextBlock. */
export function findSentenceBlock(parent: HTMLElement | null): HTMLElement | null {
  // Words with a reading above them (furigana) have no room for a translation, but their sentence does
  let start = parent;
  for (let ruby = start?.closest('ruby'); ruby; ruby = start?.closest('ruby')) start = ruby.parentElement;
  let block = findTextBlock(start);
  let el = block;
  while (el && getComputedStyle(el).display === 'inline-block') {
    const outer = findTextBlock(el.parentElement);
    // An inline-block beside plain text is only a part of the sentence, such as a marked keyword
    if (getSiblingContent(el).some(isPlainText)) block = outer;
    el = outer;
  }
  return block;
}

function isLineClamped(block: HTMLElement): boolean {
  for (let el: HTMLElement | null = block; el; el = el.parentElement) {
    if (getComputedStyle(el).webkitLineClamp !== 'none') return true;
  }
  return false;
}

/** Whether the block holds text that would inherit taller rows without being part of its rows. */
export function hasNestedText(block: HTMLElement): boolean {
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

/** Whether the block is text that may grow, rather than a truncated line or an item in a row. */
export function isRunningText(block: HTMLElement): boolean {
  if (!TEXT_BLOCK_DISPLAYS.has(getComputedStyle(block).display)) return false;
  return !isInTightRow(block) && !isLineClamped(block);
}
