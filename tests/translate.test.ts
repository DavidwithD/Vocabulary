import { afterEach, describe, it, expect, vi } from 'vitest';
import { cleanTranslation, translateSentences, translateWords } from '../src/background/translate';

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
