// @vitest-environment happy-dom
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { translateSentences } from '../src/worker-client';

vi.mock('../src/worker-client', () => ({ translateSentences: vi.fn() }));
const request = vi.mocked(translateSentences);

/** happy-dom leaves out some computed values, and gives none for clamping. */
function stubComputedStyle(): void {
  const original = window.getComputedStyle.bind(window);
  vi.stubGlobal('getComputedStyle', (el: HTMLElement) => {
    const { display, textOverflow, paddingTop, whiteSpace } = original(el);
    return { display: display || 'inline', textOverflow, paddingTop, whiteSpace, webkitLineClamp: 'none' };
  });
}

/** happy-dom has no layout, so tests say which blocks are near the screen. */
let reach: (block: Element) => void;
let observed: Set<Element>;
function stubObserver(isNear: boolean): void {
  observed = new Set();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: object[]) => void) {
        reach = (target) => callback([{ target, isIntersecting: true }]);
      }
      observe(block: Element) {
        observed.add(block);
        if (isNear) reach(block);
      }
      unobserve() {}
      disconnect() {}
    }
  );
}

/** Load the page HTML and track its <i> elements as unknown words, by their text. */
async function openPage(html: string) {
  vi.resetModules();
  const state = await import('../src/content/state');
  const sentences = await import('../src/content/sentence-translations');
  document.body.innerHTML = html;
  document.querySelectorAll<HTMLElement>('i').forEach((word) => {
    word.className = state.UNKNOWN_CLASS;
    const lemma = word.textContent!;
    const spans = state.pageUnfamiliarLemmas.get(lemma) ?? new Set();
    state.pageUnfamiliarLemmas.set(lemma, spans.add(word));
  });
  return { ...state, ...sentences };
}

/** The body's HTML with each added line shown as [translation], or [-translation] when hidden. */
function shownPage(): string {
  const copy = document.body.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[data-vocab-sentence]').forEach((line) => {
    const hidden = line.hasAttribute('data-vocab-sentence-done') && line.getAttribute('data-vocab-sentence');
    line.replaceWith(`[${hidden ? '-' : ''}${line.getAttribute('data-vocab-sentence')}]`);
  });
  return copy.innerHTML.replace(/ class="[^"]*"/g, '');
}

beforeEach(() => {
  vi.unstubAllGlobals();
  stubComputedStyle();
  stubObserver(true);
  request.mockReset().mockImplementation(async (_lang, target, texts) => texts.map((text) => `${target}: ${text}`));
});

describe('sentence translations', () => {
  it.each([
    [
      'only sentences with a highlighted word, each on its own line',
      '<p>A <i>cat</i> sat. We left. It <i>slept</i>.</p>',
      '<p>[de: A cat sat.]A <i>cat</i> sat. []We left. [de: It slept.]It <i>slept</i>.</p>',
    ],
    [
      'a sentence that starts with a link, outside the link',
      '<p>We left. <a><b>A <i>cat</i></b> sat</a>.</p>',
      '<p>[]We left. [de: A cat sat.]<a><b>A <i>cat</i></b> sat</a>.</p>',
    ],
    [
      'a sentence that starts inside an element',
      '<p><b>We left. A <i>cat</i> sat.</b></p>',
      '<p>[]<b>We left. [de: A cat sat.]A <i>cat</i> sat.</b></p>',
    ],
    [
      'a sentence after a footnote',
      '<p>We left.<sup><a>[1]</a></sup> A <i>cat</i> sat.</p>',
      '<p>[]We left.<sup><a>[1]</a></sup> [de: A cat sat.]A <i>cat</i> sat.</p>',
    ],
    [
      'text over several lines of HTML as one sentence',
      '<p>\n  A <i>cat</i>\n  sat.</p>',
      '<p>\n  [de: A cat sat.]A <i>cat</i>\n  sat.</p>',
    ],
    [
      'lines separated by a break',
      '<p>A title<br>a <i>cat</i></p>',
      '<p>[]A title<br>[de: a cat]a <i>cat</i></p>',
    ],
    [
      'the whole sentence around a word in an inline-block',
      '<p>A <span style="display:inline-block"><i>cat</i></span> sat.</p>',
      '<p>[de: A cat sat.]A <span style="display:inline-block"><i>cat</i></span> sat.</p>',
    ],
  ])('shows %s', async (_name, html, expected) => {
    const { setSentenceLanguage, removeSentences } = await openPage(html);
    const text = document.body.textContent;
    setSentenceLanguage('de');
    await vi.waitFor(() => expect(shownPage()).toBe(expected));
    expect(document.body.textContent).toBe(text);
    removeSentences();
    expect(shownPage()).toBe(html);
  });

  it.each([
    ['menus', '<nav><p>A <i>cat</i>.</p></nav>'],
    ['flex items', '<div style="display:flex"><div>A <i>cat</i>.</div></div>'],
    ['editors', '<div contenteditable="true"><p>A <i>cat</i>.</p></div>'],
    ['text next to nested blocks', '<div>A <i>cat</i>.<p>We left.</p></div>'],
    ['text without highlighted words', '<p>We left.</p>'],
  ])('leaves out %s', async (_name, html) => {
    // The last paragraph always gets a translation, so the test knows when to look
    const { setSentenceLanguage } = await openPage(`${html}<p><i>end</i></p>`);
    setSentenceLanguage('de');
    await vi.waitFor(() => expect(shownPage()).toBe(`${html}<p>[de: end]<i>end</i></p>`));
  });

  it('adds nothing when the translation is the same as the text', async () => {
    const { setSentenceLanguage } = await openPage('<p>We left. <i>London</i></p>');
    request.mockResolvedValue(['']);
    setSentenceLanguage('de');
    await vi.waitFor(() => expect(request).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve));
    expect(shownPage()).toBe('<p>We left. <i>London</i></p>');
  });

  it('translates a block only when it is near the screen', async () => {
    stubObserver(false);
    const { setSentenceLanguage } = await openPage('<p><i>one</i></p><p><i>two</i></p>');
    setSentenceLanguage('de');
    await vi.waitFor(() => expect(observed.size).toBe(2));
    expect(request).not.toHaveBeenCalled();
    reach(document.querySelectorAll('p')[1]);
    await vi.waitFor(() => expect(shownPage()).toBe('<p><i>one</i></p><p>[de: two]<i>two</i></p>'));
    expect(request).toHaveBeenCalledOnce();
  });

  it('hides a translation but keeps its room once every word is familiar', async () => {
    const page = await openPage('<p>A <i>cat</i>. We left.</p>');
    page.setSentenceLanguage('de');
    await vi.waitFor(() => expect(shownPage()).toContain('[de: A cat.]'));
    const word = document.querySelector('i')!;
    word.className = page.FAMILIAR_CLASS;
    page.queueSentencesWith('cat');
    await vi.waitFor(() => expect(shownPage()).toBe('<p>[-de: A cat.]A <i>cat</i>. []We left.</p>'));
    word.className = page.LEARNING_CLASS;
    page.queueSentencesWith('cat');
    await vi.waitFor(() => expect(shownPage()).toBe('<p>[de: A cat.]A <i>cat</i>. []We left.</p>'));
    expect(request).toHaveBeenCalledOnce();
  });

  it('waits until the highlighter is done with a block', async () => {
    const page = await openPage('<p><i>One</i>. Two. Three.</p>');
    const block = document.querySelector('p')!;
    const unprocessed = block.lastChild!;
    page.waitingTextNodes.add(unprocessed);
    page.setSentenceLanguage('de');
    await new Promise((resolve) => setTimeout(resolve));
    expect(block.lastChild).toBe(unprocessed);
    expect(request).not.toHaveBeenCalled();
    page.waitingTextNodes.delete(unprocessed);
    page.queueSentences([block]);
    await vi.waitFor(() => expect(shownPage()).toBe('<p>[de: One.]<i>One</i>. []Two. []Three.</p>'));
  });
});

describe('failed sentence requests', () => {
  it('tries once more', async () => {
    const { setSentenceLanguage, getSentenceError } = await openPage('<p><i>cat</i></p>');
    request.mockRejectedValueOnce(new Error('worker stopped'));
    setSentenceLanguage('de');
    await vi.waitFor(() => expect(shownPage()).toBe('<p>[de: cat]<i>cat</i></p>'));
    expect(getSentenceError()).toBeNull();
  });

  it('goes on with other blocks and keeps the error', async () => {
    const { setSentenceLanguage, getSentenceError } = await openPage('<p><i>cat</i></p><p><i>dog</i></p>');
    request.mockImplementation(async (_lang, target, texts) => {
      if (texts.includes('cat')) throw new Error('bad text');
      return texts.map((text) => `${target}: ${text}`);
    });
    setSentenceLanguage('de');
    await vi.waitFor(() => expect(shownPage()).toBe('<p><i>cat</i></p><p>[de: dog]<i>dog</i></p>'));
    expect(getSentenceError()).toBe('bad text');
  });

  it('shows only the language chosen last', async () => {
    const { setSentenceLanguage, getSentenceError } = await openPage('<p><i>cat</i></p>');
    let failOldRequest!: (error: Error) => void;
    request.mockReturnValueOnce(new Promise((_, reject) => (failOldRequest = reject)));
    setSentenceLanguage('de');
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    setSentenceLanguage('ja');
    failOldRequest(new Error('missing pack'));
    await vi.waitFor(() => expect(shownPage()).toBe('<p>[ja: cat]<i>cat</i></p>'));
    expect(getSentenceError()).toBeNull();
  });
});
