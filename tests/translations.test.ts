// @vitest-environment happy-dom
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { translateWords } from '../src/worker-client';

vi.mock('../src/worker-client', () => ({ translateWords: vi.fn() }));
const request = vi.mocked(translateWords);

const translateAll = async (_lang: string, target: string, words: string[]) =>
  Object.fromEntries(words.map((word) => [word, `${target}-${word}`]));

/** happy-dom leaves out the computed values that every browser gives for these. */
function stubComputedStyle(): void {
  const original = window.getComputedStyle.bind(window);
  vi.stubGlobal('getComputedStyle', (el: HTMLElement) => {
    const { display, textOverflow, lineHeight, fontSize, paddingTop, position, overflowY } = original(el);
    return {
      display: display || 'inline',
      textOverflow,
      lineHeight,
      fontSize,
      paddingTop: paddingTop || '0px',
      position,
      overflowY: overflowY || 'visible',
      webkitLineClamp: el.getAttribute('style')?.match(/-webkit-line-clamp:(\d+)/)?.[1] ?? 'none',
    };
  });
}

/** happy-dom has no layout, so tests give positions as data-box="top bottom". */
function stubLayout(): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const [top, bottom] = (this.getAttribute('data-box') ?? '0 0').split(' ').map(Number);
    return new DOMRect(0, top, 100, bottom - top);
  });
}

/** Load the page HTML and track its <i> elements as unknown words, by their text. */
async function openPage(html: string) {
  vi.resetModules();
  const { pageUnfamiliarLemmas } = await import('../src/content/state');
  const translations = await import('../src/content/translations');
  document.body.innerHTML = html;
  document.querySelectorAll<HTMLElement>('i').forEach((word) => {
    const lemma = word.textContent!;
    const spans = pageUnfamiliarLemmas.get(lemma) ?? new Set();
    pageUnfamiliarLemmas.set(lemma, spans.add(word));
  });
  return translations;
}

function shownTranslations(): string[] {
  return [...document.querySelectorAll('[data-vocab-translation]')].map(
    (el) => el.getAttribute('data-vocab-translation')!
  );
}

/** A paragraph with enough words for `batches` requests of 50 words. */
function longText(batches: number): string {
  const words = Array.from({ length: batches * 50 }, (_, i) => `<i>word${i}</i>`);
  return `<p>${words.join(' ')}</p>`;
}

beforeEach(() => {
  vi.unstubAllGlobals();
  stubComputedStyle();
  stubLayout();
  request.mockReset().mockImplementation(translateAll);
});

describe('failed requests', () => {
  it('tries a failed batch once more', async () => {
    const { setTargetLanguage, getTranslationError } = await openPage('<p><i>cat</i></p>');
    request.mockRejectedValueOnce(new Error('worker stopped'));
    setTargetLanguage('de');
    await vi.waitFor(() => expect(shownTranslations()).toEqual(['de-cat']));
    expect(request).toHaveBeenCalledTimes(2);
    expect(getTranslationError()).toBeNull();
  });

  it('goes on with later batches and keeps the error', async () => {
    const { setTargetLanguage, getTranslationError } = await openPage(longText(3));
    request.mockImplementation(async (lang, target, words) => {
      if (words.includes('word0')) throw new Error('bad word');
      return translateAll(lang, target, words);
    });
    setTargetLanguage('de');
    await vi.waitFor(() => expect(shownTranslations()).toHaveLength(100));
    expect(request).toHaveBeenCalledTimes(4);
    expect(getTranslationError()).toBe('bad word');
  });

  it('translates into a language chosen while an older request fails', async () => {
    const { setTargetLanguage, getTranslationError } = await openPage('<p><i>cat</i></p>');
    let failOldRequest!: (error: Error) => void;
    request.mockReturnValueOnce(new Promise((_, reject) => (failOldRequest = reject)));
    setTargetLanguage('de');
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    setTargetLanguage('ja');
    failOldRequest(new Error('missing pack'));
    await vi.waitFor(() => expect(shownTranslations()).toEqual(['ja-cat']));
    expect(getTranslationError()).toBeNull();
  });

  it('forgets the error when translations are turned off', async () => {
    const { setTargetLanguage, getTranslationError } = await openPage('<p><i>cat</i></p>');
    request.mockRejectedValue(new Error('missing pack'));
    setTargetLanguage('de');
    await vi.waitFor(() => expect(getTranslationError()).toBe('missing pack'));
    setTargetLanguage(null);
    expect(getTranslationError()).toBeNull();
  });
});

describe('blocks without room for translations', () => {
  // The last paragraph always gets a translation, so the test knows when to look
  async function translatePage(html: string): Promise<string[]> {
    const { setTargetLanguage } = await openPage(`${html}<p><i>end</i></p>`);
    setTargetLanguage('de');
    await vi.waitFor(() => expect(shownTranslations()).toContain('de-end'));
    return shownTranslations().filter((text) => text !== 'de-end');
  }

  it.each([
    ['text next to a nested block', '<div><i>cat</i><pre>code</pre></div>'],
    ['a list item with a sublist', '<ul><li><i>cat</i><ul><li>dog</li></ul></li></ul>'],
    ['text around a button', '<p><i>cat</i><button style="display:inline-block">OK</button></p>'],
    ['a flex item', '<div style="display:flex"><div><i>cat</i></div></div>'],
    ['a grid item', '<div style="display:grid"><p><i>cat</i></p></div>'],
    [
      'a paragraph beside another grid item',
      '<div style="display:grid"><p data-box="0 20"><i>cat</i></p><p data-box="0 20">dog</p></div>',
    ],
    [
      'a paragraph beside an image that comes before its heading',
      '<div style="display:grid"><img data-box="0 40"><h2 data-box="0 20">dog</h2><p data-box="20 40"><i>cat</i></p></div>',
    ],
    [
      'a paragraph beside one in another column',
      '<div style="display:grid"><p data-box="0 20"><i>cat</i></p><p data-box="20 40">dog</p><p data-box="0 20">cow</p></div>',
    ],
    [
      'stacked grid items that are not paragraphs or headings',
      '<div style="display:grid"><div data-box="0 20"><i>cat</i></div><div data-box="20 40">dog</div></div>',
    ],
    ['a clamped block', '<p style="-webkit-line-clamp:2"><i>cat</i></p>'],
    ['a paragraph in a clamped block', '<div style="-webkit-line-clamp:2"><p><i>cat</i></p></div>'],
    [
      'a padded inline-block, such as a link styled as a button',
      '<div><a style="display:inline-block;padding-top:8px"><i>cat</i></a></div>',
    ],
    [
      'inline-blocks in a row, such as tabs',
      '<div><a style="display:inline-block"><i>cat</i></a> <a style="display:inline-block">dog</a></div>',
    ],
    [
      'inline-blocks with separators between them',
      '<div><a style="display:inline-block"><i>cat</i></a> | <a style="display:inline-block">dog</a></div>',
    ],
    [
      'inline-blocks in a row that each have an inline wrapper',
      '<div><span><a style="display:inline-block"><i>cat</i></a></span><span><a style="display:inline-block">dog</a></span></div>',
    ],
    [
      'an inline-block in a flex item',
      '<ul style="display:flex"><li><a style="display:inline-block"><i>cat</i></a></li></ul>',
    ],
    [
      'an inline-block in a truncated block',
      '<div style="text-overflow:ellipsis"><span style="display:inline-block"><i>cat</i></span></div>',
    ],
    [
      'a truncated inline-block in another',
      '<div><span style="display:inline-block"><span style="display:inline-block;text-overflow:ellipsis"><i>cat</i></span></span></div>',
    ],
    ['a menu', '<nav><p><i>cat</i></p></nav>'],
  ])('skips %s', async (_name, html) => {
    expect(await translatePage(html)).toEqual([]);
    expect(document.querySelectorAll('[data-vocab-rows]')).toHaveLength(1);
  });

  it.each([
    ['text with inline elements', '<p><b><i>cat</i></b> <code>code</code></p>'],
    ['a paragraph inside a flex item', '<div style="display:flex"><div><p><i>cat</i></p></div></div>'],
    [
      'a paragraph stacked in a grid',
      '<div style="display:grid"><h2 data-box="0 20">dog</h2><p data-box="20 40"><i>cat</i></p></div>',
    ],
    [
      'a heading stacked in a flex column after a hidden item',
      '<div style="display:flex"><p data-box="0 20.4">dog</p><p>hidden</p><h2 data-box="20 40"><i>cat</i></h2></div>',
    ],
    [
      'a stacked paragraph under an overlay',
      '<div style="display:grid"><h2 data-box="0 20">dog</h2><p data-box="20 40"><i>cat</i></p><div style="position:absolute" data-box="0 40"></div></div>',
    ],
    ['a paragraph in an inline-block', '<div><span style="display:inline-block"><i>cat</i> dog</span></div>'],
    [
      'an inline-block below a nested block',
      '<div><div>dog</div><span style="display:inline-block"><i>cat</i></span></div>',
    ],
    [
      'a heading in nested inline-blocks',
      '<div><b><span style="display:inline-block"><span style="display:inline-block"><i>cat</i></span></span></b></div>',
    ],
    [
      'marked words in a sentence',
      '<p><span style="display:inline-block"><i>cat</i></span> and <span style="display:inline-block">dog</span></p>',
    ],
    [
      'marked words in a sentence of highlighted words',
      '<p><span style="display:inline-block"><i>cat</i></span> <span class="vocab-builder-word">and</span> <span style="display:inline-block">dog</span></p>',
    ],
    ['text next to an empty block', '<p><i>cat</i><span style="display:block"></span></p>'],
    [
      'text next to a nested block when rows are already tall',
      '<div style="font-size:10px;line-height:30px"><i>cat</i><p>dog</p></div>',
    ],
  ])('translates %s', async (_name, html) => {
    expect(await translatePage(html)).toEqual(['de-cat']);
  });

  it('makes the rows of the innermost inline-block taller', async () => {
    await translatePage(
      '<div><span style="display:inline-block"><span id="inner" style="display:inline-block;line-height:10px"><i>cat</i></span></span></div>'
    );
    expect(document.getElementById('inner')!.hasAttribute('data-vocab-rows')).toBe(true);
  });

  it('translates later batches after adding room above the first row', async () => {
    const style = '<style>[data-vocab-first-row] { padding-top: 8px }</style>';
    const text = longText(2).replace('<p>', '<p style="display:inline-block;overflow-y:hidden;font-size:16px">');
    const { setTargetLanguage } = await openPage(`${style}<div>${text}</div>`);
    setTargetLanguage('de');
    await vi.waitFor(() => expect(shownTranslations()).toHaveLength(100));
    expect(document.querySelectorAll('[data-vocab-first-row]')).toHaveLength(1);
  });
});

describe('phrases', () => {
  async function openPhrase() {
    const translations = await openPage('<p><i>볼</i> <i>수</i> <i>있다</i> <i>집</i></p>');
    const { LEARNING_CLASS, FAMILIAR_CLASS } = await import('../src/content/state');
    const words = [...document.querySelectorAll<HTMLElement>('i')].map((word) => {
      const span = document.createElement('span');
      span.textContent = word.textContent;
      span.className = LEARNING_CLASS;
      span.dataset.lemma = word.textContent!;
      word.replaceWith(span);
      return span;
    });
    const { pageUnfamiliarLemmas } = await import('../src/content/state');
    words.forEach((span) => pageUnfamiliarLemmas.set(span.textContent!, new Set([span])));
    const phrase = { text: '볼 수 있다', spans: [] };
    words.slice(0, 3).forEach((span, index) => translations.setPhraseWord(span, { phrase, index }));
    return { ...translations, words, FAMILIAR_CLASS };
  }

  it('shows one translation for the whole phrase', async () => {
    const { setTargetLanguage, words } = await openPhrase();
    setTargetLanguage('de');
    await vi.waitFor(() => expect(shownTranslations()).toEqual(['de-볼 수 있다', 'de-집']));
    expect(request.mock.calls[0][2]).toEqual(['볼 수 있다', '집']);
    expect(words[0].style.getPropertyValue('--vocab-phrase-width')).toBe('6');
    expect(words[1].style.getPropertyValue('--vocab-phrase-width')).toBe('4');
    expect(words[2].style.getPropertyValue('--vocab-phrase-width')).toBe('1');
  });

  it('moves it to the next word when the first one becomes familiar', async () => {
    const { setTargetLanguage, movePhraseTranslations, words, FAMILIAR_CLASS } = await openPhrase();
    setTargetLanguage('de');
    await vi.waitFor(() => expect(shownTranslations()).toHaveLength(2));
    words[0].className = FAMILIAR_CLASS;
    movePhraseTranslations([words[0]]);
    await vi.waitFor(() => expect(words[1].getAttribute('data-vocab-translation')).toBe('de-볼 수 있다'));
    expect(shownTranslations()).toHaveLength(2);
  });

  it('shows it above the first word that is not familiar', async () => {
    const { setTargetLanguage, words, FAMILIAR_CLASS } = await openPhrase();
    words[0].className = FAMILIAR_CLASS;
    setTargetLanguage('de');
    await vi.waitFor(() => expect(shownTranslations()).toHaveLength(2));
    expect(words[1].getAttribute('data-vocab-translation')).toBe('de-볼 수 있다');
  });
});
