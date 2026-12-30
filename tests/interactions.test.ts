// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, it, expect, vi } from 'vitest';
import { changeWord } from '../src/worker-client';
import { learningWordSet, pageCommonLemmas, pageLearningLemmas } from '../src/content/state';
import { getPhraseWord, setPhraseWord } from '../src/content/translations';

// Saving never finishes, so the page isn't re-synced with the empty stored list
vi.mock('../src/worker-client', () => ({ changeWord: vi.fn(() => new Promise(() => {})) }));
vi.mock('../src/storage/store', () => ({ get: vi.fn(async () => []), subscribe: vi.fn() }));
vi.mock('../src/content/translations', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/content/translations')>()),
  queueTranslation: vi.fn(),
}));

const WORD_WIDTH = 10;

/** happy-dom has no layout, so each text node is drawn 10px wide, side by side. */
function stubLayout(): void {
  vi.spyOn(Range.prototype, 'getClientRects').mockImplementation(function (this: Range) {
    const node = this.startContainer;
    const index = [...node.parentNode!.childNodes].indexOf(node as ChildNode);
    return [new DOMRect(index * WORD_WIDTH, 0, WORD_WIDTH, 20)] as unknown as DOMRectList;
  });
}

/** Show a paragraph whose words were already split into common words. */
function openPage(words: string[]): HTMLElement {
  const paragraph = document.createElement('p');
  for (const word of words) {
    const node = document.createTextNode(word);
    (node as any).lemma = word;
    paragraph.append(node);
    pageCommonLemmas.set(word, (pageCommonLemmas.get(word) ?? new Set()).add(node));
  }
  document.body.replaceChildren(paragraph);
  return paragraph;
}

function doubleClick(target: Element, x: number, y = 5): void {
  target.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: x, clientY: y }));
}

describe('double-clicking a common word', () => {
  beforeAll(async () => {
    vi.stubGlobal('chrome', {
      storage: { local: { get: vi.fn() } },
      runtime: { onMessage: { addListener: vi.fn() } },
    });
    await import('../src/content/interactions');
  });

  beforeEach(() => {
    vi.mocked(changeWord).mockClear();
    learningWordSet.clear();
    pageCommonLemmas.clear();
    pageLearningLemmas.clear();
    stubLayout();
  });

  it('adds the word under the mouse, everywhere on the page, with nothing selected', () => {
    const paragraph = openPage(['나무', ' ', '공원', ' ', '나무']);
    expect(window.getSelection()?.toString()).toBe('');

    doubleClick(paragraph, 5);

    expect(changeWord).toHaveBeenCalledExactlyOnceWith(expect.anything(), '나무', 'learning', 'page');
    expect([...paragraph.querySelectorAll('span')].map((span) => span.textContent)).toEqual(['나무', '나무']);
    expect(paragraph.textContent).toBe('나무 공원 나무');
  });

  it('keeps the word in its phrase', () => {
    const paragraph = openPage(['볼', ' ', '수', ' ', '있다']);
    const phraseWord = { phrase: { text: '볼 수 있다', spans: [] }, index: 0 };
    setPhraseWord(paragraph.firstChild as Text, phraseWord);

    doubleClick(paragraph, 5);

    const span = paragraph.querySelector('span')!;
    expect(getPhraseWord(span)).toBe(phraseWord);
    expect(phraseWord.phrase.spans).toEqual([span]);
  });

  it.each([
    ['a space', 15, 5],
    ['a number', 25, 5],
    ['the empty area beside the text', 500, 5],
    ['the empty area below the text', 5, 50],
  ])('ignores %s', (_name, x, y) => {
    const paragraph = openPage(['공원', ' ', '2026']);

    doubleClick(paragraph, x, y);

    expect(changeWord).not.toHaveBeenCalled();
    expect(paragraph.querySelector('span')).toBeNull();
  });

  it("ignores text the highlighter skipped, such as the l of l'homme", () => {
    const paragraph = openPage(['l', "'", 'homme']);
    pageCommonLemmas.delete('l');

    doubleClick(paragraph, 5);

    expect(changeWord).not.toHaveBeenCalled();
    expect(learningWordSet.size).toBe(0);
  });
});
