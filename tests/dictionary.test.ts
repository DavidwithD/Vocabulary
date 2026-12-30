import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { translateWords } from '../src/background/translate';
import { downloadDictionary, isDictionaryMissing, readDictionary } from '../src/storage/dictionary';

let stored: Map<string, Response>;

function stubDownload(body: string, status = 200) {
  const fetchFile = vi.fn(async (_url: string) => new Response(body, { status }));
  vi.stubGlobal('fetch', fetchFile);
  return fetchFile;
}

beforeEach(() => {
  stored = new Map();
  const cache = {
    match: async (url: string) => stored.get(url)?.clone(),
    put: async (url: string, response: Response) => void stored.set(url, response),
  };
  vi.stubGlobal('caches', { open: async () => cache });
});

afterEach(() => vi.unstubAllGlobals());

describe('downloadDictionary', () => {
  it('stores the dictionary, and downloads it only once', async () => {
    const fetchFile = stubDownload('{"여사":"女士"}');
    expect(await isDictionaryMissing('ko', 'zh')).toBe(true);
    await downloadDictionary('ko', 'zh');
    await downloadDictionary('ko', 'zh');
    expect(fetchFile).toHaveBeenCalledTimes(1);
    expect(await isDictionaryMissing('ko', 'zh')).toBe(false);
    expect(await readDictionary('ko', 'zh')).toEqual({ 여사: '女士' });
  });

  it('downloads nothing for a pair without a dictionary', async () => {
    const fetchFile = stubDownload('{}');
    await downloadDictionary('fr', 'zh');
    expect(fetchFile).not.toHaveBeenCalled();
    expect(await isDictionaryMissing('fr', 'zh')).toBe(false);
    expect(await readDictionary('fr', 'zh')).toBeUndefined();
  });

  it.each([
    ['an error page', 'Not found', 404],
    ['a login page', '<html>Sign in</html>', 200],
  ])('does not store %s', async (_name, body, status) => {
    stubDownload(body, status);
    await expect(downloadDictionary('ko', 'zh')).rejects.toThrow();
    expect(await isDictionaryMissing('ko', 'zh')).toBe(true);
  });
});

describe('translateWords with a dictionary', () => {
  it('prefers the dictionary once it is downloaded, and translates words it lacks', async () => {
    const translate = vi.fn(async (word: string) => `${word}!`);
    vi.stubGlobal('Translator', { create: async () => ({ translate }) });
    expect(await translateWords('ko', 'zh', ['여사'])).toEqual({ 여사: '여사!' });

    stubDownload('{"여사":"女士"}');
    await downloadDictionary('ko', 'zh');
    expect(await translateWords('ko', 'zh', ['여사', '작약'])).toEqual({
      여사: '女士',
      작약: '작약!',
    });
  });
});
