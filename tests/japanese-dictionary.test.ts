import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { downloadDictionary, isDictionaryMissing, readDictionaryFile } from '../src/storage/japanese-dictionary';

let stored: Map<string, Response>;

const makeFile = (url: string) => new Response(gzipSync(`data of ${url.split('/').pop()}`));

function stubDownload(getResponse: (url: string) => Response) {
  const fetchFile = vi.fn(async (url: string) => getResponse(url));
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

describe('the Japanese dictionary', () => {
  it('is stored, and downloaded only once', async () => {
    const fetchFile = stubDownload(makeFile);
    expect(await isDictionaryMissing()).toBe(true);
    const onProgress = vi.fn();
    await downloadDictionary(onProgress);
    await downloadDictionary(onProgress);
    expect(fetchFile).toHaveBeenCalledTimes(12);
    expect(onProgress).toHaveBeenNthCalledWith(1, 0);
    expect(await isDictionaryMissing()).toBe(false);
    expect(new TextDecoder().decode(await readDictionaryFile('tid.dat.gz'))).toBe('data of tid.dat.gz');
  });

  it.each([
    ['an error page', () => new Response('Not found', { status: 404 })],
    ['a login page', () => new Response('<html>Sign in</html>')],
  ])('is not stored in part when one file is %s', async (_name, getBadFile) => {
    stubDownload((url) => (url.endsWith('/cc.dat.gz') ? getBadFile() : makeFile(url)));
    await expect(downloadDictionary(() => {})).rejects.toThrow();
    expect(stored.size).toBe(0);
    await expect(readDictionaryFile('tid.dat.gz')).rejects.toThrow('missing');
  });

  it('reports no progress after a file failed', async () => {
    let slowFile!: ReadableStreamDefaultController<Uint8Array>;
    stubDownload((url) => {
      if (url.endsWith('/tid.dat.gz')) return new Response('Busy', { status: 503 });
      if (url.endsWith('/cc.dat.gz')) return new Response(new ReadableStream({ start: (c) => void (slowFile = c) }));
      return makeFile(url);
    });
    const onProgress = vi.fn();
    await expect(downloadDictionary(onProgress)).rejects.toThrow('503');
    onProgress.mockClear();
    slowFile.enqueue(new Uint8Array(10));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(onProgress).not.toHaveBeenCalled();
  });
});
