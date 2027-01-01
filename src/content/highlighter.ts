// ============================================================
// DOM highlighting — tree walking, node processing, chunked rendering
// ============================================================

import {
  FAMILIAR_CLASS,
  UNKNOWN_CLASS,
  LEARNING_CLASS,
  currentLanguage,
  COMMON_WORDS,
  familiarWordSet,
  learningWordSet,
  pageUnfamiliarLemmas,
  pageLearningLemmas,
  pageFamiliarLemmas,
  pageCommonLemmas,
  waitingTextNodes,
} from './state';
import { analyzeJapanese, analyzeKorean } from '../worker-client';
import { lemmatizeJa, lemmatizeKo, lemmatizeSentence } from './lemmatizer';
import { divideTerms, hasJapanese } from './lemmatizer-ja';
import { hasKorean, withWordStart } from './lemmatizer-ko';
import { queueSentences, removeSentences } from './sentence-translations';
import { CONTINUED_ATTR, queueTranslation, removeTranslations } from './translations';
import { EDITABLE_SELECTOR, isInlineControl } from './text-blocks';
import { LemmaMatrixTerm, LemmatizedTerm } from '../types';

const CHUNK_SIZE = 50; // Text nodes processed per animation frame

// Goes up when highlights are removed, so that highlighting still under way stops
let highlightRun = 0;

// Text that is already split into words, which would lose its sentence if the page moves it and it is read again
let splitTextNodes = new WeakSet<Node>();

// Elements that are on their own lines, or not shown at all
const SEPARATE_DISPLAY_RE = /^(block|flow-root|list-item|flex|grid|table|none)/;

// The reading above a Japanese word, and the brackets around it in browsers that can't show it above
const FURIGANA_SELECTOR = 'rt, rp';

// Unicode-aware word detection: matches letters including accented characters
const WORD_CHAR_RE = /\p{L}/u;

function isWordToken(token: string): boolean {
  return WORD_CHAR_RE.test(token);
}

// Skip numbers, ordinals, single-letter words, and non-applicable scripts per language
function shouldSkipWord(word: string): boolean {
  if (/^[\d.,]+$|^\d+(st|nd|rd|th|er|ère|ème|[ºª])$/i.test(word)) return true;
  // A single Korean syllable or Japanese character is often a whole word (집, 本)
  if (word.length <= 1 && currentLanguage !== 'ko' && currentLanguage !== 'ja') return true;
  if (currentLanguage === 'en' && !/^[a-zA-Z]+$/.test(word)) return true;
  if (
    (currentLanguage === 'fr' || currentLanguage === 'es') &&
    !/^[a-zA-ZÀ-ÖØ-öø-ÿ]+$/.test(word)
  )
    return true;
  if (currentLanguage === 'ko' && !/^[가-힣]+$/.test(word)) return true;
  if (currentLanguage === 'ja' && !/^[ぁ-ゖァ-ヺー一-龥々〆ヶ]+$/.test(word)) return true;
  return false;
}

/**
 * Remove all previously applied highlights, restoring original text nodes.
 */
export function removeHighlights(root: Element | Document): void {
  highlightRun++;
  splitTextNodes = new WeakSet();
  removeSentences(); // first, since they stand between text nodes that are merged below
  const vocab = root.querySelectorAll('.' + FAMILIAR_CLASS);
  const unknown = root.querySelectorAll('.' + UNKNOWN_CLASS);
  const learning = root.querySelectorAll('.' + LEARNING_CLASS);

  [...vocab, ...unknown, ...learning].forEach((span) => {
    const text = document.createTextNode(span.textContent || '');
    span.parentNode?.replaceChild(text, span);
  });

  if (root instanceof Element) {
    root.normalize(); // merge adjacent text nodes
  } else {
    root.body?.normalize();
  }

  removeTranslations();

  // Reset page stats and node maps for full re-highlight
  pageUnfamiliarLemmas.clear();
  pageLearningLemmas.clear();
  pageFamiliarLemmas.clear();
  pageCommonLemmas.clear();
}

// Block-level tags for finding immediate context
const BLOCK_TAGS = new Set([
  'P',
  'DIV',
  'LI',
  'TD',
  'TH',
  'ARTICLE',
  'SECTION',
  'BLOCKQUOTE',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
]);

/**
 * Find the nearest block-level ancestor (p, div, li, etc.) for immediate processing.
 */
function findBlockAncestor(node: Node): Element | null {
  let current = node.parentElement;
  while (current && current !== document.body) {
    if (BLOCK_TAGS.has(current.tagName)) {
      return current;
    }
    current = current.parentElement;
  }
  return null;
}

/**
 * Collect text nodes from `root` that need highlighting.
 */
function collectTextNodes(root: Element | Document): Text[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node: Node): number {
      if (splitTextNodes.has(node)) return NodeFilter.FILTER_REJECT;
      const parent = node.parentElement;
      if (
        parent &&
        (parent.classList.contains(FAMILIAR_CLASS) ||
          parent.classList.contains(UNKNOWN_CLASS) ||
          parent.classList.contains(LEARNING_CLASS))
      ) {
        return NodeFilter.FILTER_REJECT;
      }
      const tag = parent?.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') {
        return NodeFilter.FILTER_REJECT;
      }
      if (parent?.closest(EDITABLE_SELECTOR)) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const textNodes: Text[] = [];
  while (walker.nextNode()) {
    textNodes.push(walker.currentNode as Text);
  }
  return textNodes;
}

/**
 * Collect text nodes from root, excluding nodes inside a specific element.
 */
function collectTextNodesExcluding(
  root: Element | Document,
  exclude: Element | null
): Text[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node: Node): number {
      // Skip if inside excluded element
      if (exclude && exclude.contains(node)) {
        return NodeFilter.FILTER_REJECT;
      }
      const parent = node.parentElement;
      if (
        parent &&
        (parent.classList.contains(FAMILIAR_CLASS) ||
          parent.classList.contains(UNKNOWN_CLASS) ||
          parent.classList.contains(LEARNING_CLASS))
      ) {
        return NodeFilter.FILTER_REJECT;
      }
      const tag = parent?.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const textNodes: Text[] = [];
  while (walker.nextNode()) {
    textNodes.push(walker.currentNode as Text);
  }
  return textNodes;
}

// Word classification result
type WordClass = 'familiar' | 'learning' | 'unknown' | 'common';

/**
 * Classify a lemma based on word sets.
 */
function classifyLemma(lemma: string): WordClass {
  if (familiarWordSet.has(lemma)) return 'familiar';
  if (learningWordSet.has(lemma)) return 'learning';
  if (COMMON_WORDS.has(lemma)) return 'common';
  return 'unknown';
}

/**
 * Create a text node with an attached lemma property for tracking.
 */
function createTextNode(text: string, lemma: string = ''): Text {
  const plainText = document.createTextNode(text);
  (plainText as any).lemma = lemma;
  splitTextNodes.add(plainText);
  return plainText;
}

/**
 * Create a highlighted span for a word.
 */
export function createWordSpan(
  text: string,
  lemma: string,
  wordClass: Exclude<WordClass, 'common'>
): HTMLSpanElement {
  const span = document.createElement('span');
  span.textContent = text;
  span.dataset.lemma = lemma;

  switch (wordClass) {
    case 'familiar':
      span.className = FAMILIAR_CLASS;
      break;
    case 'learning':
      span.className = LEARNING_CLASS;
      span.style.backgroundColor = '#fff3e0';
      span.style.color = '#e65100';
      span.style.cursor = 'pointer';
      break;
    case 'unknown':
      span.className = UNKNOWN_CLASS;
      span.style.backgroundColor = '#f0e6ff';
      span.style.color = '#5e35b1';
      span.style.cursor = 'pointer';
      break;
  }

  return span;
}

/**
 * Register a node in a lemma map (get-or-create the inner Set).
 */
function addToLemmaMap<T>(map: Map<string, Set<T>>, lemma: string, node: T): void {
  let set = map.get(lemma);
  if (!set) {
    set = new Set();
    map.set(lemma, set);
  }
  set.add(node);
}

/**
 * Track a lemma and its DOM node in the page-level maps.
 */
function trackLemma(
  lemma: string,
  wordClass: WordClass,
  node: HTMLSpanElement | Text
): void {
  switch (wordClass) {
    case 'familiar':
      addToLemmaMap(pageFamiliarLemmas, lemma, node as HTMLSpanElement);
      break;
    case 'learning':
      addToLemmaMap(pageLearningLemmas, lemma, node as HTMLSpanElement);
      queueTranslation(lemma);
      break;
    case 'unknown':
      addToLemmaMap(pageUnfamiliarLemmas, lemma, node as HTMLSpanElement);
      queueTranslation(lemma);
      break;
    case 'common':
      addToLemmaMap(pageCommonLemmas, lemma, node as Text);
      break;
  }
}

/**
 *  Given a word and its lemma, determine if it should be highlighted and create the appropriate node.
 * @param text The original word text from the page
 * @param lemma The lemmatized form of the word used for classification
 * @returns The created HTMLSpanElement or Text node
 */
function createNodeByLemma(text: string, lemma: string): HTMLSpanElement | Text {
  const wordClass = classifyLemma(lemma);

  if (shouldSkipWord(text)) {
    return createTextNode(text, lemma); // no tracking — symbols/numbers/single-letters
  }

  const node = wordClass === 'common'
    ? createTextNode(text, lemma)
    : createWordSpan(text, lemma, wordClass);

  trackLemma(lemma, wordClass, node);
  return node;
}

/**
 * Helper to process lemmatized terms and build a fragment.
 * Handles both lemmaMatrix (with pre/post) and lemmatizeSentence (with isWord) results.
 */
function buildFragmentFromTerms(
  terms: LemmatizedTerm[] | LemmaMatrixTerm[]
): DocumentFragment {

  const fragment = document.createDocumentFragment();
  const isLemmaMatrix = 'pre' in (terms[0] || {});

  if (isLemmaMatrix) {
    // lemmaMatrix format: { text, lemma, pre, post }
    for (const term of terms as LemmaMatrixTerm[]) {
      if (term.pre) {
        fragment.appendChild(createTextNode(term.pre));
      }

      fragment.appendChild(createNodeByLemma(term.text, term.lemma));

      if (term.post) {
        fragment.appendChild(createTextNode(term.post));
      }
    }
  } else {
    // lemmatizeSentence format: { text, lemma, pos, isWord }
    for (const term of terms as LemmatizedTerm[]) {
      if (!term.isWord || shouldSkipWord(term.text)) {
        const plainText = createTextNode(term.text, term.lemma);
        fragment.appendChild(plainText);
        continue;
      }

      const node = createNodeByLemma(term.text, term.lemma);
      if (term.isContinued && node instanceof Element) node.setAttribute(CONTINUED_ATTR, '');
      fragment.appendChild(node);
    }
  }

  return fragment;
}

/** Replace a text node with its words, classified and wrapped in spans. */
function replaceTextNode(textNode: Text, terms: LemmatizedTerm[] | LemmaMatrixTerm[]): void {
  textNode.parentNode?.replaceChild(buildFragmentFromTerms(terms), textNode);
}

/** Process text nodes of a language that is lemmatized on the page. */
function processTextNodes(textNodes: Text[]): void {
  for (const textNode of textNodes) {
    // Node may have been detached by a previous chunk — skip if so
    if (!textNode.parentNode || !textNode.data.trim()) continue;
    replaceTextNode(textNode, lemmatizeSentence(textNode.data));
  }
}

/** The text right before a text node, unless that is drawn apart from it, as a heading is. */
function getTextBefore({ previousSibling }: Text): string {
  if (previousSibling instanceof Element && SEPARATE_DISPLAY_RE.test(getComputedStyle(previousSibling).display)) {
    return '';
  }
  return previousSibling?.textContent ?? '';
}

/** Process Korean text nodes, which the service worker analyzes first. */
async function processKoreanTextNodes(textNodes: Text[], run: number): Promise<void> {
  const items = textNodes
    .filter((node) => node.parentNode && hasKorean(node.data))
    .map((node) => ({ node, text: node.data, before: getTextBefore(node) }));
  if (items.length === 0) return;

  const texts = items.map(({ text, before }) => withWordStart(text, before));
  // Try twice, since Chrome may stop the service worker during a request
  const analyses = await analyzeKorean(texts).catch(() => analyzeKorean(texts));
  if (run !== highlightRun) return;
  items.forEach(({ node, text, before }, i) => {
    // The page may have changed the text in the meantime
    if (node.parentNode && node.data === text) replaceTextNode(node, lemmatizeKo(text, before, analyses[i]));
  });
}

/** Whether the text of an element is apart from the text around it, as in a block or a menu item. */
function isSeparate(el: Element): boolean {
  // The brackets around a reading are hidden, but don't divide the line
  if (el.matches(FURIGANA_SELECTOR)) return false;
  const { display } = getComputedStyle(el);
  if (display === 'inline-block') return el instanceof HTMLElement && isInlineControl(el);
  return SEPARATE_DISPLAY_RE.test(display);
}

/** The closest element around a text node that is apart from the text around it. */
function getLineBlock(node: Text): Element | null {
  let el = node.parentElement;
  while (el && !isSeparate(el)) el = el.parentElement;
  return el;
}

/** Whether a text node follows another without a line break, so that a word can run from one into the other. */
function isSameLine(node: Text, next: Text): boolean {
  if (getLineBlock(node) !== getLineBlock(next)) return false;
  const walker = document.createTreeWalker(node.getRootNode(), NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  walker.currentNode = node;
  while (walker.nextNode() && walker.currentNode !== next) {
    const el = walker.currentNode;
    if (el instanceof Element && (el.tagName === 'BR' || isSeparate(el))) return false;
  }
  return true;
}

/** Process Japanese text nodes, which the service worker analyzes first, a line at a time. */
async function processJapaneseTextNodes(textNodes: Text[], run: number): Promise<void> {
  const lines: { node: Text; text: string }[][] = [];
  let previous: Text | undefined;
  for (const node of textNodes) {
    if (!node.parentNode || node.parentElement?.closest(FURIGANA_SELECTOR)) continue;
    if (!previous || !isSameLine(previous, node)) lines.push([]);
    lines[lines.length - 1].push({ node, text: node.data });
    previous = node;
  }
  const joinTexts = (line: { text: string }[]) => line.map(({ text }) => text).join('');
  const japaneseLines = lines.filter((line) => hasJapanese(joinTexts(line)));
  if (japaneseLines.length === 0) return;

  const texts = japaneseLines.map(joinTexts);
  // Try twice, since Chrome may stop the service worker during a request
  const analyses = await analyzeJapanese(texts).catch(() => analyzeJapanese(texts));
  if (run !== highlightRun) return;
  japaneseLines.forEach((line, i) => {
    const terms = divideTerms(lemmatizeJa(analyses[i]), line.map(({ text }) => text));
    line.forEach(({ node, text }, j) => {
      // The page may have changed the text in the meantime
      if (node.parentNode && node.data === text) replaceTextNode(node, terms[j]);
    });
  });
}

/** The function for a language that the service worker analyzes, or undefined for the others. */
function getAnalyzedProcessor(): ((textNodes: Text[], run: number) => Promise<void>) | undefined {
  if (currentLanguage === 'ko') return processKoreanTextNodes;
  if (currentLanguage === 'ja') return processJapaneseTextNodes;
  return undefined;
}

/**
 * Walk all text nodes in `root` and highlight words.
 * Processes in chunks of CHUNK_SIZE nodes per animation frame to avoid blocking.
 */
export function highlightWords(root: Element | Document): void {
  const textNodes = collectTextNodes(root);
  if (textNodes.length === 0) return;
  textNodes.forEach((node) => waitingTextNodes.add(node));

  const run = highlightRun;
  let i = 0;
  async function processChunk(): Promise<void> {
    if (run !== highlightRun) return;
    let end = i + CHUNK_SIZE;
    // Japanese words can run on into the next text node, so keep lines whole
    while (currentLanguage === 'ja' && end < textNodes.length && isSameLine(textNodes[end - 1], textNodes[end])) end++;
    const chunk = textNodes.slice(i, end);
    i = end;
    const parents = new Set(chunk.map((node) => node.parentElement));
    const processAnalyzed = getAnalyzedProcessor();
    if (processAnalyzed) {
      // One failure must not keep the rest of the page from being highlighted
      await processAnalyzed(chunk, run).catch((error) => console.error('Text analysis failed:', error));
      // A newer run is waiting for the same text
      if (run !== highlightRun) return;
    } else {
      processTextNodes(chunk);
    }
    chunk.forEach((node) => waitingTextNodes.delete(node));
    queueSentences(parents);
    if (i < textNodes.length) {
      requestAnimationFrame(processChunk);
    }
  }
  requestAnimationFrame(processChunk);
}

/**
 * Remove old highlights, then re-apply with current word sets.
 */
export function refreshHighlighting(): void {
  removeHighlights(document.body);
  highlightWords(document.body);
}
