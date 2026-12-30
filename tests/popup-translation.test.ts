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
  stored = {};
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

  it('turns translation on even if the dictionary fails to download', async () => {
    vi.stubGlobal('caches', { open: async () => ({ match: async () => undefined }) });
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    stored.language = 'ko';
    await openPopup();
    chooseTarget('zh');
    switchTranslation(true);
    await settle();
    finishDownload();
    await settle();
    expect(stored.translationEnabled).toBe(true);
    expect(statusText()).toContain("dictionary couldn't be downloaded");
  });

  it('shows why words on the page have no translation', async () => {
    await openPopup({ ...PAGE_STATS, translationError: 'bad word' });
    expect(statusText()).toContain('bad word');
  });
});
