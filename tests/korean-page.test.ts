// @vitest-environment happy-dom
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { analyzeKorean } from '../src/worker-client';
import { highlightWords, removeHighlights } from '../src/content/highlighter';
import { pageUnfamiliarLemmas, setCommonWords, setCurrentLanguage, waitingTextNodes } from '../src/content/state';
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

describe('Korean words right after an element', () => {
  it.each([
    ['a link', '<a>검색</a>결과를 봤다', ['검색', '결과', '보다']],
    ['part of a name', '<b>서울</b>대학교에서', ['서울', '대학교']],
    ['a button', '<button>제목</button>학교에 갔다', ['제목', '학교', '가다']],
    ['a heading', '<h4>공지</h4>이 나무가 크다', ['공지', '이', '나무', '크다']],
    ['but not a verb suffix', '<b>검토</b>했다', ['검토']],
  ])('are highlighted after %s', async (_name, html, lemmas) => {
    const text = showPage(html);
    await vi.waitFor(() => expect([...pageUnfamiliarLemmas.keys()]).toEqual(lemmas));
    expect(document.body.textContent).toBe(text);
  });
});

describe('Korean highlighting', () => {
  it('gives every form of a word the same base form', async () => {
    showPage('<p>볼 수 있다</p><p>볼 수 없다</p><p>보고 싶다</p><p>보지 않다</p>');
    await vi.waitFor(() => expect(pageUnfamiliarLemmas.get('보다')?.size).toBe(4));
  });

  it('keeps the base forms when the page moves an element', async () => {
    setCommonWords(new Set(['바다', '보다', '수', '있다']));
    showPage("<p>바다를 볼 수 있다. '학교'는</p><p>집</p>");
    await vi.waitFor(() => expect([...pageUnfamiliarLemmas.keys()]).toEqual(['학교', '집']));
    const moved = document.querySelector('p')!;
    document.body.append(moved);
    highlightWords(moved);
    await new Promise((resolve) => setTimeout(resolve));
    expect([...pageUnfamiliarLemmas.keys()]).toEqual(['학교', '집']);
  });

  it('highlights again after highlights were removed', async () => {
    showPage('<p>바다를 볼 수 있다</p>');
    await vi.waitFor(() => expect(getSpans()).toHaveLength(4));
    removeHighlights(document.body);
    highlightWords(document.body);
    await vi.waitFor(() => expect(getSpans()).toHaveLength(4));
  });

  it('keeps text waiting when an older analysis arrives after highlighting started again', async () => {
    const finish: (() => void)[] = [];
    request.mockImplementation(async (texts) => {
      await new Promise<void>((resolve) => finish.push(resolve));
      return analyze(texts);
    });
    showPage('<p>학교</p>');
    const text = document.querySelector('p')!.firstChild!;
    removeHighlights(document.body);
    highlightWords(document.body);
    finish[0]();
    await new Promise((resolve) => setTimeout(resolve));
    expect(waitingTextNodes.has(text)).toBe(true);
    finish[1]();
    await vi.waitFor(() => expect(getSpans()).toHaveLength(1));
  });

  it('asks once more if the service worker stopped', async () => {
    request.mockRejectedValueOnce(new Error('worker stopped'));
    showPage('<p>학교</p>');
    await vi.waitFor(() => expect(getSpans()).toHaveLength(1));
  });

  it('goes on with the rest of the page if an analysis fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    request.mockRejectedValueOnce(new Error('failed')).mockRejectedValueOnce(new Error('failed'));
    showPage('<p>학교</p>'.repeat(60));
    await vi.waitFor(() => expect(getSpans()).toHaveLength(10)); // All but the first 50
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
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
