// @vitest-environment happy-dom
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { analyzeKorean } from '../src/worker-client';
import { highlightWords, removeHighlights } from '../src/content/highlighter';
import { pageUnfamiliarLemmas, setCommonWords, setCurrentLanguage } from '../src/content/state';
import { getPhrase } from '../src/content/translations';
import { analyze, wordData } from './korean-parser';

vi.mock('../src/worker-client', () => ({ analyzeKorean: vi.fn(), translateWords: vi.fn() }));
const request = vi.mocked(analyzeKorean);

beforeEach(() => {
  vi.stubGlobal('CEFR_WORDS_KO', wordData);
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => run());
  setCurrentLanguage('ko');
  setCommonWords(new Set());
  pageUnfamiliarLemmas.clear();
  request.mockReset().mockImplementation(analyze);
});

function showPage(html: string): string {
  document.body.innerHTML = html;
  highlightWords(document.body);
  return document.body.textContent!;
}

const getSpans = () => [...document.querySelectorAll('span')];

describe('Korean particles separated from their noun', () => {
  it.each([
    ['after a link', '<a>서울</a>을 <a>학교</a>에서는', ['서울', '학교']],
    ['after a quote', "'서울'의 “학교”는", ['서울', '학교']],
    ['after a bracket in another element', '<b>서울(Seoul)</b>은', ['서울']],
    ['with a form of 이다', "'학교'입니다", ['학교']],
    ['but not after a space', '<a>서울</a> 이 집', ['서울', '이', '집']],
    ['but not after an opening quote', '서울 "이 집"', ['서울', '이', '집']],
    ['but not a counter after a number', '3일', ['일']],
  ])('are not highlighted %s', async (_name, html, lemmas) => {
    const text = showPage(html);
    await vi.waitFor(() => expect([...pageUnfamiliarLemmas.keys()]).toEqual(lemmas));
    expect(document.body.textContent).toBe(text);
  });
});

describe('Korean highlighting', () => {
  it('gives the words of a phrase the same phrase', async () => {
    showPage('<p>볼 수 있다</p>');
    await vi.waitFor(() => expect(getSpans()).toHaveLength(3));
    expect(getSpans().map((span) => getPhrase(span)?.text)).toEqual(Array(3).fill('볼 수 있다'));
  });

  it('asks once more if the service worker stopped', async () => {
    request.mockRejectedValueOnce(new Error('worker stopped'));
    showPage('<p>학교</p>');
    await vi.waitFor(() => expect(getSpans()).toHaveLength(1));
  });

  it('leaves text without Korean alone', async () => {
    showPage('<p>Seoul 2026</p>');
    await Promise.resolve();
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    ['highlights were removed', () => removeHighlights(document.body), '학교'],
    ['the page changed the text', () => (document.querySelector('p')!.firstChild!.nodeValue = '집'), '집'],
  ])('ignores an analysis that arrives after %s', async (_name, change, text) => {
    let finish!: () => void;
    request.mockImplementation(async (texts) => {
      await new Promise<void>((resolve) => (finish = resolve));
      return analyze(texts);
    });
    showPage('<p>학교</p>');
    change();
    finish();
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.body.innerHTML).toBe(`<p>${text}</p>`);
  });
});
