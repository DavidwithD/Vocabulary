// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { downloadDictionary, isDictionaryMissing } from '../src/storage/japanese-dictionary';

vi.mock('../src/storage/japanese-dictionary', () => ({ downloadDictionary: vi.fn(), isDictionaryMissing: vi.fn() }));

const POPUP_BODY = readFileSync('popup/popup.html', 'utf8')
  .replace(/[\s\S]*<body>|<\/body>[\s\S]*/g, '')
  .replace(/<script.*<\/script>/, '');

let stored: Record<string, unknown>;
let finish: () => void;
let fail: (error: Error) => void;

const settle = () => new Promise((resolve) => setTimeout(resolve));
const getSelect = () => document.getElementById('language') as HTMLSelectElement;
const getToggle = () => document.getElementById('translationToggle') as HTMLInputElement;
const getText = (id: string) => document.getElementById(id)!.textContent;

async function openPopup(): Promise<void> {
  document.body.innerHTML = POPUP_BODY;
  vi.resetModules();
  await import('../src/popup/popup');
  await settle();
}

async function chooseLanguage(language: string): Promise<void> {
  getSelect().value = language;
  getSelect().dispatchEvent(new Event('change'));
  await settle();
}

beforeEach(() => {
  stored = { language: 'fr' };
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: (defaults: object, callback: (data: object) => void) =>
          queueMicrotask(() => callback({ ...defaults, ...stored })),
        set: (items: object, callback?: () => void) => {
          Object.assign(stored, items);
          callback?.();
        },
      },
    },
    runtime: {},
    tabs: { query: () => {} },
  });
  vi.stubGlobal('Option', function (text: string, value: string) {
    return Object.assign(document.createElement('option'), { text, value });
  });
  vi.mocked(isDictionaryMissing).mockResolvedValue(false);
  vi.mocked(downloadDictionary).mockImplementation((onProgress) => {
    onProgress(0.5);
    return new Promise((resolve, reject) => {
      finish = resolve;
      fail = reject;
    });
  });
});

describe('choosing Japanese in the popup', () => {
  it('switches only once the dictionary is downloaded', async () => {
    await openPopup();
    await chooseLanguage('ja');
    expect(getText('languageStatus')).toContain('50%');
    expect(stored.language).toBe('fr');
    finish();
    await settle();
    expect(stored.language).toBe('ja');
    expect(getText('languageStatus')).toBe('');
  });

  it('goes back to the previous language if the download fails', async () => {
    await openPopup();
    await chooseLanguage('ja');
    fail(new Error('offline'));
    await settle();
    expect(getSelect().value).toBe('fr');
    expect(stored.language).toBe('fr');
    expect(getText('languageStatus')).toContain('offline');
  });

  it('keeps a language chosen during the download', async () => {
    await openPopup();
    await chooseLanguage('ja');
    await chooseLanguage('es');
    finish();
    await settle();
    expect(stored.language).toBe('es');
    expect(getText('languageStatus')).toBe('');
  });

  it('asks for a click if the language pack is missing too', async () => {
    Object.assign(stored, { translationEnabled: true, translationLanguage: 'en', translationProvider: 'chrome' });
    vi.stubGlobal('Translator', { availability: async () => 'downloadable' });
    vi.stubGlobal('navigator', { language: 'en', userActivation: { isActive: false } });
    await openPopup();
    await chooseLanguage('ja');
    finish();
    await settle();
    expect(stored).toMatchObject({ language: 'ja', translationEnabled: false });
    expect(getToggle().checked).toBe(false);
    expect(getText('translationStatus')).toContain('Turn translation on');
  });

  it('says so if the stored dictionary is gone', async () => {
    stored.language = 'ja';
    vi.mocked(isDictionaryMissing).mockResolvedValue(true);
    await openPopup();
    expect(getText('languageStatus')).toContain('missing');
  });
});
