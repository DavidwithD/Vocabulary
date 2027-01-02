import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { cleanTranslation, translateSentences, translateWords } from '../src/background/translate';

const cache = vi.hoisted(() => new Map<string, string>());
vi.mock('../src/storage/translation-cache', () => ({
  getCachedTranslations: async (keys: string[]) => keys.map((key) => cache.get(key)),
  cacheTranslations: async (entries: [string, string][]) => entries.forEach(([key, text]) => cache.set(key, text)),
}));

function stubSettings(settings: object): void {
  const get = (defaults: object, callback: (data: object) => void) => callback({ ...defaults, ...settings });
  vi.stubGlobal('chrome', { storage: { local: { get } } });
}

/** Reply to each request with the given function, and record the requests. */
function stubGoogle(reply: (texts: string[]) => Response) {
  const request = vi.fn(async (_url: string, init: RequestInit) => reply(JSON.parse(init.body as string).q));
  vi.stubGlobal('fetch', request);
  return request;
}

const replyInCapitals = (texts: string[]) =>
  Response.json({ data: { translations: texts.map((text) => ({ translatedText: text.toUpperCase() + '!' })) } });

beforeEach(() => stubSettings({ translationProvider: 'chrome' }));
afterEach(() => vi.unstubAllGlobals());

describe('cleanTranslation', () => {
  it('removes spaces and a final period', () => {
    expect(cleanTranslation('bank', ' 银行。')).toBe('银行');
    expect(cleanTranslation('bank', 'Banque.')).toBe('Banque');
  });

  it('is empty when the word was not translated', () => {
    expect(cleanTranslation('london', 'London')).toBe('');
  });
});

describe('translateWords', () => {
  it('translates each word only once per language pair', async () => {
    const translate = vi.fn(async (word: string) => `${word}!`);
    vi.stubGlobal('Translator', { create: vi.fn(async () => ({ translate })) });
    await translateWords('en', 'ja', ['one', 'two']);
    expect(await translateWords('en', 'ja', ['two', 'three'])).toEqual({
      two: 'two!',
      three: 'three!',
    });
    expect(translate).toHaveBeenCalledTimes(3);
    await translateWords('en', 'ko', ['one']);
    expect(translate).toHaveBeenCalledTimes(4);
  });

  it('works again after the language pack was missing', async () => {
    const create = vi
      .fn()
      .mockRejectedValueOnce(new Error('missing'))
      .mockResolvedValueOnce({ translate: async () => 'chat' });
    vi.stubGlobal('Translator', { create });
    await expect(translateWords('en', 'fr', ['cat'])).rejects.toThrow('missing');
    expect(await translateWords('en', 'fr', ['cat'])).toEqual({ cat: 'chat' });
  });

  it('makes a new translator after one fails', async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce({ translate: vi.fn().mockRejectedValue(new Error('broken')) })
      .mockResolvedValueOnce({ translate: async () => 'perro' });
    vi.stubGlobal('Translator', { create });
    await expect(translateWords('en', 'es', ['dog'])).rejects.toThrow('broken');
    expect(await translateWords('en', 'es', ['dog'])).toEqual({ dog: 'perro' });
  });

  it('fails clearly in a browser without the translator', async () => {
    await expect(translateWords('en', 'de', ['cat'])).rejects.toThrow('newer Chrome');
  });
});

describe('translateSentences', () => {
  it('keeps the order and final periods, and is empty for a sentence that stayed the same', async () => {
    const translate = async (text: string) => (text === 'Hi.' ? 'Hallo. ' : text);
    vi.stubGlobal('Translator', { create: async () => ({ translate }) });
    expect(await translateSentences('en', 'nl', ['OK.', 'Hi.'])).toEqual(['', 'Hallo.']);
  });
});

describe('translating with Google', () => {
  beforeEach(() => {
    cache.clear();
    stubSettings({ googleApiKey: 'my-key' }); // Google is the default
  });

  it('sends the key in a header and only asks for texts it has not translated before', async () => {
    const request = stubGoogle(replyInCapitals);
    await translateWords('en', 'zh-Hant', ['one', 'two']);
    expect(await translateWords('en', 'zh-Hant', ['three', 'two'])).toEqual({ three: 'THREE!', two: 'TWO!' });
    await translateWords('en', 'zh-Hant', ['one']);
    expect(request).toHaveBeenCalledTimes(2);
    const [url, init] = request.mock.calls[1];
    expect(url).not.toContain('my-key');
    expect(init.headers).toMatchObject({ 'X-goog-api-key': 'my-key' });
    expect(JSON.parse(init.body as string)).toEqual({ q: ['three'], source: 'en', target: 'zh-TW', format: 'text' });
  });

  it('keeps the order of sentences', async () => {
    stubGoogle(replyInCapitals);
    expect(await translateSentences('en', 'de', ['a b.', 'c d.'])).toEqual(['A B.!', 'C D.!']);
  });

  it('asks nothing of Google without a key', async () => {
    stubSettings({});
    const request = stubGoogle(replyInCapitals);
    await expect(translateWords('en', 'de', ['cat'])).rejects.toThrow('API key');
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    ['an error', () => Response.json({ error: { message: 'Daily limit exceeded' } }, { status: 403 }), 'Daily limit'],
    ['a login page', () => new Response('<html>Sign in</html>'), 'unexpected reply'],
    ['too few translations', () => Response.json({ data: { translations: [] } }), 'unexpected reply'],
  ])('fails without storing anything when Google replies with %s', async (_name, reply, message) => {
    stubGoogle(reply);
    await expect(translateWords('en', 'de', ['cat'])).rejects.toThrow(message);
    expect(cache.size).toBe(0);
  });
});
