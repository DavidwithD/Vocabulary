// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import type { PageStatsResponse } from '../src/types';

const POPUP_BODY = readFileSync('popup/popup.html', 'utf8')
  .replace(/[\s\S]*<body>|<\/body>[\s\S]*/g, '')
  .replace(/<script.*<\/script>/, '');

const PAGE_STATS: PageStatsResponse = {
  unfamiliar: 0,
  learning: 0,
  familiar: 0,
  translationError: null,
};

let stored: Record<string, unknown>;
let finishDownload: () => void;
/** While true, writes wait in `heldWrites` instead of finishing. */
let holdWrites: boolean;
let heldWrites: (() => void)[];

function stubChrome(pageStats: PageStatsResponse): void {
  const local = {
    get: (defaults: object, callback: (data: object) => void) =>
      queueMicrotask(() => callback({ ...defaults, ...stored })),
    set: (items: object, callback?: () => void) => {
      const write = () => {
        Object.assign(stored, items);
        callback?.();
      };
      if (holdWrites) heldWrites.push(write);
      else queueMicrotask(write);
    },
    remove: () => {},
  };
  vi.stubGlobal('chrome', {
    storage: { local },
    runtime: {},
    tabs: {
      query: (_query: object, callback: (tabs: object[]) => void) => callback([{ id: 1 }]),
      sendMessage: (_id: number, { type }: { type: string }, callback: (reply: object) => void) =>
        callback(type === 'getPageStats' ? pageStats : { words: [] }),
    },
  });
}

async function openPopup(pageStats = PAGE_STATS): Promise<void> {
  stubChrome(pageStats);
  document.body.innerHTML = POPUP_BODY;
  vi.resetModules();
  await import('../src/popup/popup');
  await settle();
}

/** Let everything that isn't waiting for a download or a held write finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

function enterKey(key: string): void {
  const input = document.getElementById('googleApiKey') as HTMLInputElement;
  input.value = key;
  input.dispatchEvent(new Event('input'));
}

function chooseProvider(provider: string): void {
  const select = document.getElementById('translationProvider') as HTMLSelectElement;
  select.value = provider;
  select.dispatchEvent(new Event('change'));
}

const isKeyRowHidden = () => (document.getElementById('googleKeyRow') as HTMLElement).hidden;
const statusText = () => document.getElementById('translationStatus')!.textContent;

function chooseTarget(language: string): void {
  const select = document.getElementById('translationLanguage') as HTMLSelectElement;
  select.value = language;
  select.dispatchEvent(new Event('change'));
}

function switchTranslation(on: boolean): void {
  const toggle = document.getElementById('translationToggle') as HTMLInputElement;
  toggle.checked = on;
  toggle.dispatchEvent(new Event('change'));
}

beforeEach(() => {
  stored = { translationProvider: 'chrome' };
  holdWrites = false;
  heldWrites = [];
  // happy-dom has no Option constructor
  vi.stubGlobal('Option', function (text: string, value: string) {
    return Object.assign(document.createElement('option'), { text, value });
  });
  vi.stubGlobal('Translator', {
    availability: async () => 'downloadable',
    create: () =>
      new Promise((resolve) => {
        finishDownload = () => resolve({ destroy: () => {} });
      }),
  });
});

describe('translation settings in the popup', () => {
  it('saves a language chosen while translation is off', async () => {
    await openPopup();
    chooseTarget('it');
    await settle();
    expect(stored.translationLanguage).toBe('it');
    expect(stored.translationEnabled).toBeUndefined();
  });

  it('saves the language before the download ends, and turns translation on after it', async () => {
    await openPopup();
    chooseTarget('de');
    switchTranslation(true);
    await settle();
    expect(stored).toMatchObject({ translationLanguage: 'de', translationEnabled: false });
    finishDownload();
    await settle();
    expect(stored.translationEnabled).toBe(true);
    expect(statusText()).toBe('');
  });

  it('stays off when turned off while the last settings are being saved', async () => {
    await openPopup();
    chooseTarget('de');
    switchTranslation(true);
    await settle();
    holdWrites = true;
    finishDownload();
    await settle();
    switchTranslation(false);
    holdWrites = false;
    heldWrites.forEach((write) => write());
    await settle();
    expect(stored.translationEnabled).toBe(false);
  });

  it('saves whether translations go above words or sentences', async () => {
    await openPopup();
    const select = document.getElementById('translationMode') as HTMLSelectElement;
    expect(select.value).toBe('words');
    select.value = 'sentences';
    select.dispatchEvent(new Event('change'));
    await settle();
    expect(stored.translationMode).toBe('sentences');
  });

  it('shows why words on the page have no translation', async () => {
    await openPopup({ ...PAGE_STATS, translationError: 'bad word' });
    expect(statusText()).toContain('bad word');
  });
});

describe('translating with Google, the default', () => {
  beforeEach(() => {
    stored = {};
  });

  it('turns on without a language pack once there is a key', async () => {
    await openPopup();
    expect(isKeyRowHidden()).toBe(false);
    chooseTarget('de');
    enterKey(' my-key ');
    switchTranslation(true);
    await settle();
    expect(stored).toMatchObject({ googleApiKey: 'my-key', translationEnabled: true });
  });

  it('stays off and asks for a key when there is none', async () => {
    await openPopup();
    chooseTarget('de');
    switchTranslation(true);
    await settle();
    expect(stored.translationEnabled).toBe(false);
    expect(statusText()).toContain('API key');
  });

  it('asks for a key if translation was on before Google was the default', async () => {
    Object.assign(stored, { translationEnabled: true, translationLanguage: 'de' });
    await openPopup();
    expect(statusText()).toContain('API key');
    enterKey('my-key');
    expect(statusText()).toBe('');
  });

  it('downloads the language pack when changed to Chrome while on', async () => {
    Object.assign(stored, { translationEnabled: true, translationLanguage: 'de', googleApiKey: 'my-key' });
    await openPopup();
    chooseProvider('chrome');
    await settle();
    expect(isKeyRowHidden()).toBe(true);
    expect(stored).toMatchObject({ translationProvider: 'chrome', translationEnabled: false });
    finishDownload();
    await settle();
    expect(stored.translationEnabled).toBe(true);
  });
});
