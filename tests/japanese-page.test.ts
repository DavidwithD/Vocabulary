// @vitest-environment happy-dom
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { analyzeJapanese, translateWords } from '../src/worker-client';
import { highlightWords, removeHighlights } from '../src/content/highlighter';
import { pageUnfamiliarLemmas, setCommonWords, setCurrentLanguage } from '../src/content/state';
import { setTargetLanguage } from '../src/content/translations';
import { analyze, wordData } from './japanese-parser';

vi.mock('../src/worker-client', () => ({ analyzeJapanese: vi.fn(), translateWords: vi.fn() }));
const request = vi.mocked(analyzeJapanese);

beforeEach(() => {
  vi.stubGlobal('CEFR_WORDS_JA', wordData);
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => run());
  setCurrentLanguage('ja');
  setCommonWords(new Set());
  pageUnfamiliarLemmas.clear();
  request.mockReset().mockImplementation(analyze);
});

function showPage(html: string): string {
  document.body.innerHTML = html;
  highlightWords(document.body);
  return document.body.textContent!;
}

const getSpans = () => [...document.querySelectorAll<HTMLElement>('span[data-lemma]')];
const getWords = () => getSpans().map((span) => `${span.textContent}:${span.dataset.lemma}`);

const INLINE_BLOCK = 'style="display: inline-block"';
const FURIGANA = '<p><ruby>食<rp>(</rp><rt>た</rt><rp>)</rp></ruby>べます</p>';

describe('Japanese words across elements', () => {
  it.each([
    ['furigana', FURIGANA, ['食:食べる', 'べます:食べる']],
    ['a link before a particle', '<p><a>東京</a>では</p>', ['東京:東京']],
    ['a marked part', '<p><b>誕生</b>日に</p>', ['誕生:誕生日', '日:誕生日']],
    ['but not over a line break', '<p>誕生<br>日本</p>', ['誕生:誕生', '日本:日本']],
    ['but not over blocks', '<p>誕生</p><p>日本</p>', ['誕生:誕生', '日本:日本']],
    ['a marked inline-block', `<p><b ${INLINE_BLOCK}>誕生</b>日に</p>`, ['誕生:誕生日', '日:誕生日']],
    [
      'but not over menu items',
      `<ul><li ${INLINE_BLOCK}>日本</li><li ${INLINE_BLOCK}>人気</li></ul>`,
      ['日本:日本', '人気:人気'],
    ],
    ['but not from a nested block', '<div>誕生<p>日本</p></div>', ['誕生:誕生', '日本:日本']],
  ])('are found with %s', async (_name, html, words) => {
    const text = showPage(html);
    await vi.waitFor(() => expect(getWords()).toEqual(words));
    expect(document.body.textContent).toBe(text);
  });

  it('stay whole where the text is processed in chunks', async () => {
    showPage(`<p>${'<i>、</i>'.repeat(49)}<b>食</b>べます</p><p>学校</p>`);
    await vi.waitFor(() => expect(getWords()).toEqual(['食:食べる', 'べます:食べる', '学校:学校']));
  });

  it('stay whole where a chunk ends at the hidden brackets of furigana', async () => {
    const hidden = FURIGANA.replaceAll('<rp>', '<rp style="display: none">');
    showPage(hidden.replace('<p>', `<p>${'<i>、</i>'.repeat(49)}`));
    await vi.waitFor(() => expect(getWords()).toEqual(['食:食べる', 'べます:食べる']));
  });

  it('show their translation once', async () => {
    // happy-dom leaves out some computed values
    const original = window.getComputedStyle.bind(window);
    vi.stubGlobal('getComputedStyle', (el: HTMLElement) => {
      const { display, textOverflow, paddingTop } = original(el);
      const rows = { lineHeight: '42px', fontSize: '20px', overflowY: 'visible', webkitLineClamp: 'none' };
      return { display: display || 'inline', textOverflow, paddingTop, ...rows };
    });
    vi.mocked(translateWords).mockResolvedValue({ 誕生日: 'birthday' });
    setTargetLanguage('en');
    showPage('<p><b>誕生</b>日に</p>');
    await vi.waitFor(() => expect(document.querySelectorAll('[data-vocab-translation="birthday"]')).toHaveLength(1));
    setTargetLanguage(null);
    vi.unstubAllGlobals();
  });
});

describe('Japanese highlighting', () => {
  it('leaves known words and single kana alone', async () => {
    setCommonWords(new Set(['本']));
    showPage('<p>本を読む</p>');
    await vi.waitFor(() => expect(getWords()).toEqual(['読む:読む']));
  });

  it('restores the page when highlights are removed', async () => {
    showPage(FURIGANA);
    await vi.waitFor(() => expect(getSpans()).toHaveLength(2));
    removeHighlights(document.body);
    expect(document.body.innerHTML).toBe(FURIGANA);
  });

  it('keeps text that the page changed in the meantime', async () => {
    request.mockImplementation(async (texts) => {
      document.querySelector('b')!.firstChild!.textContent = '大学';
      return analyze(texts);
    });
    showPage('<p>本と<b>学校</b></p>');
    await vi.waitFor(() => expect(getWords()).toEqual(['本:本']));
    expect(document.body.textContent).toBe('本と大学');
  });

  it('asks once more if the service worker stopped', async () => {
    request.mockRejectedValueOnce(new Error('worker stopped'));
    showPage('<p>学校</p>');
    await vi.waitFor(() => expect(getSpans()).toHaveLength(1));
  });

  it('leaves text without Japanese alone', async () => {
    showPage('<p>Tokyo 2026</p>');
    await Promise.resolve();
    expect(request).not.toHaveBeenCalled();
  });
});
