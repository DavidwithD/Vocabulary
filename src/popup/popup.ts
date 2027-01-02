// ============================================================
// Popup script for Vocabulary Builder extension
// ============================================================

import type {
  Language,
  CefrLevel,
  WordEntry,
  WordStatus,
  TrackedStatus,
  TranslationMode,
  TranslationProvider,
  PageStatsResponse,
  UnknownWordsResponse,
} from '../types';
import { downloadDictionary, isDictionaryMissing } from '../storage/japanese-dictionary';
import * as store from '../storage/store';
import { matchLanguage, TRANSLATION_LANGUAGES } from '../translation-languages';
import { changeWord, exportBackup, importBackup } from '../worker-client';
import { checkLanguagePair, downloadLanguagePack, isLanguagePackReady } from './language-pack';

// Language selector
const languageSelect = document.getElementById('language') as HTMLSelectElement;
let currentLang: Language = 'en';

// Highlight toggle
const highlightToggle = document.getElementById(
  'highlightToggle'
) as HTMLInputElement;

store.get('highlightEnabled').then((enabled) => {
  highlightToggle.checked = enabled;
});

highlightToggle.addEventListener('change', () => {
  store.set('highlightEnabled', highlightToggle.checked);
});

const unknownList = document.getElementById('unknownList') as HTMLUListElement;
const learningList = document.getElementById(
  'learningList'
) as HTMLUListElement;
const familiarList = document.getElementById(
  'familiarList'
) as HTMLUListElement;
const unknownCount = document.getElementById('unknownCount') as HTMLSpanElement;
const learningCount = document.getElementById(
  'learningCount'
) as HTMLSpanElement;
const familiarCount = document.getElementById(
  'familiarCount'
) as HTMLSpanElement;
const wordCount = document.getElementById('wordCount') as HTMLSpanElement;
const wordError = document.getElementById('wordError') as HTMLDivElement;
const emptyState = document.getElementById('emptyState') as HTMLDivElement;
const tabs = document.querySelectorAll('.tab');
const cefrLevelSelect = document.getElementById(
  'cefrLevel'
) as HTMLSelectElement;
const listActions = document.getElementById('listActions') as HTMLDivElement;
const refreshBtn = document.getElementById('refreshBtn') as HTMLButtonElement;
const copyBtn = document.getElementById('copyBtn') as HTMLButtonElement;
const downloadBtn = document.getElementById('downloadBtn') as HTMLButtonElement;

let activeTab: WordStatus | 'unknown' = 'unknown';
let unknownWords: string[] = [];

// Tab switching
tabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    activeTab = (tab as HTMLElement).dataset.tab as WordStatus | 'unknown';
    tabs.forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    unknownList.style.display = activeTab === 'unknown' ? '' : 'none';
    learningList.style.display = activeTab === 'learning' ? '' : 'none';
    familiarList.style.display = activeTab === 'familiar' ? '' : 'none';
    if (activeTab === 'unknown') {
      loadUnknownWords();
    } else {
      loadWords();
    }
  });
});

// ============================================================
// Unknown words (temporary, per page load)
// ============================================================

function loadUnknownWords(): void {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (!tabs[0]?.id) {
      renderUnknownWords([]);
      return;
    }
    chrome.tabs.sendMessage(
      tabs[0].id,
      { type: 'getUnknownWords' },
      (response: UnknownWordsResponse | undefined) => {
        if (chrome.runtime.lastError || !response) {
          renderUnknownWords([]);
          return;
        }
        unknownWords = response.words;
        renderUnknownWords(unknownWords);
      }
    );
  });
}

function renderUnknownWords(words: string[]): void {
  unknownList.innerHTML = '';
  unknownCount.textContent = String(words.length);
  wordCount.textContent = `${words.length} word${words.length !== 1 ? 's' : ''} on this page`;
  emptyState.style.display = words.length === 0 ? 'block' : 'none';
  // Always show listActions when on unknown tab (for the refresh button),
  // but show copy/download only when there are words
  listActions.style.display = '';
  refreshBtn.style.display = '';
  copyBtn.style.display = words.length > 0 ? '' : 'none';
  downloadBtn.style.display = words.length > 0 ? '' : 'none';
  words.forEach((word) => {
    unknownList.appendChild(createUnknownWordLi(word));
  });
}

function createUnknownWordLi(word: string): HTMLLIElement {
  const li = document.createElement('li');
  li.innerHTML = `
    <div class="word-info">
      <strong>
        <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#5e35b1;margin-right:6px;"></span>${escapeHtml(word)}
      </strong>
    </div>
    <div class="word-actions">
      <button class="add-learning-btn" data-word="${escapeHtml(word)}" title="Add to learning">+</button>
    </div>
  `;
  return li;
}

unknownList.addEventListener('click', (e: MouseEvent) => {
  const btn = (e.target as HTMLElement).closest('button');
  if (!btn || !btn.classList.contains('add-learning-btn')) return;
  const word = btn.dataset.word?.toLowerCase();
  if (!word) return;

  store.getWords(currentLang).then(async (words) => {
    if (!words.some((e) => e.word.toLowerCase() === word)) {
      if (!(await saveChange(word, 'learning'))) return;
    }
    // Optimistic removal from unknown list
    unknownWords = unknownWords.filter((w) => w !== word);
    renderUnknownWords(unknownWords);
    // Update learning badge count
    loadWords();
  });
});

refreshBtn.addEventListener('click', () => {
  loadUnknownWords();
});

// ============================================================
// Persistent word lists (learning / familiar)
// ============================================================

function loadWords(): void {
  store.getWords(currentLang).then(renderWords);
}

function renderWords(words: WordEntry[]): void {
  learningList.innerHTML = '';
  familiarList.innerHTML = '';

  const learningWords: WordEntry[] = [];
  const familiarWords: WordEntry[] = [];

  words.forEach((entry) => {
    const status = entry.status || 'familiar';
    if (status === 'learning') {
      learningWords.push(entry);
    } else {
      familiarWords.push(entry);
    }
  });

  learningCount.textContent = String(learningWords.length);
  familiarCount.textContent = String(familiarWords.length);

  // Only update toolbar if not on the unknown tab
  if (activeTab !== 'unknown') {
    const activeCount =
      activeTab === 'learning' ? learningWords.length : familiarWords.length;
    wordCount.textContent = `${words.length} word${
      words.length !== 1 ? 's' : ''
    } total`;
    emptyState.style.display = words.length === 0 ? 'block' : 'none';
    listActions.style.display = activeCount > 0 ? '' : 'none';
    refreshBtn.style.display = 'none';
    copyBtn.style.display = '';
    downloadBtn.style.display = '';
  }

  learningWords.forEach((entry) => {
    learningList.appendChild(createWordLi(entry, 'learning'));
  });

  familiarWords.forEach((entry) => {
    familiarList.appendChild(createWordLi(entry, 'familiar'));
  });
}

function createWordLi(entry: WordEntry, status: WordStatus): HTMLLIElement {
  const li = document.createElement('li');
  const dotColor = status === 'learning' ? '#e65100' : '#4CAF50';
  const actionBtn =
    status === 'learning'
      ? `<button class="promote-btn" data-word="${escapeHtml(
          entry.word
        )}" title="Mark as familiar">&#x2713;</button>`
      : `<button class="demote-btn" data-word="${escapeHtml(
          entry.word
        )}" title="Move back to learning">&#x21A9;</button>`;

  li.innerHTML = `
    <div class="word-info">
      <strong>
        <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${dotColor};margin-right:6px;"></span>${escapeHtml(
    entry.word
  )}
      </strong>
    </div>
    <div class="word-actions">
      ${actionBtn}
      <button class="delete-btn" data-word="${escapeHtml(
        entry.word
      )}">&times;</button>
    </div>
  `;
  return li;
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

/**
 * Move a word to another list, or out of both with 'unknown', and show the stored result.
 * Reloads after a failure too: the word may be saved even if its history event isn't.
 */
async function saveChange(word: string, to: TrackedStatus): Promise<boolean> {
  wordError.textContent = '';
  try {
    await changeWord(currentLang, word, to, 'popup');
    return true;
  } catch (error) {
    wordError.textContent = `Problem saving "${word}": ${(error as Error).message}`;
    return false;
  } finally {
    loadWords();
  }
}

learningList.addEventListener('click', (e: MouseEvent) => {
  const btn = (e.target as HTMLElement).closest('button');
  if (!btn) return;
  const word = btn.dataset.word?.toLowerCase();
  if (!word) return;
  if (btn.classList.contains('promote-btn')) {
    saveChange(word, 'familiar');
  } else if (btn.classList.contains('delete-btn')) {
    saveChange(word, 'unknown');
  }
});

familiarList.addEventListener('click', (e: MouseEvent) => {
  const btn = (e.target as HTMLElement).closest('button');
  if (!btn) return;
  const word = btn.dataset.word?.toLowerCase();
  if (!word) return;
  if (btn.classList.contains('demote-btn')) {
    saveChange(word, 'learning');
  } else if (btn.classList.contains('delete-btn')) {
    saveChange(word, 'unknown');
  }
});

// Language setting — load and handle changes
chrome.storage.local.get(
  { language: 'en', words: null, words_en: null },
  (data: Record<string, unknown>) => {
    // Migration: move old `words` key to `words_en`
    if (data.words !== null && data.words_en === null) {
      store.set('words_en', data.words as WordEntry[]);
      store.remove('words');
    }

    currentLang = (data.language as Language) || 'en';
    languageSelect.value = currentLang;
    loadWords();
    loadUnknownWords();
    loadTranslationSettings();
    if (currentLang === 'ja') checkDictionary();
  }
);

const languageStatus = document.getElementById('languageStatus') as HTMLDivElement;
let languageRequest = 0;

async function checkDictionary(): Promise<void> {
  if (await isDictionaryMissing()) {
    languageStatus.textContent =
      'The Japanese dictionary is missing. Choose another language, then Japanese again to download it.';
  }
}

function setLanguage(language: Language): void {
  currentLang = language;
  store.set('language', currentLang);
  loadWords();
  if (activeTab === 'unknown') loadUnknownWords();
  if (translationToggle.checked) turnOnTranslation();
}

/** Whether translation is on but lacks its language pack, which Chrome only downloads right after a click. */
async function needsClickToTranslate(language: Language): Promise<boolean> {
  if (!translationToggle.checked || providerSelect.value !== 'chrome' || navigator.userActivation.isActive) return false;
  return !(await isLanguagePackReady(language, translationSelect.value));
}

/** Download the dictionary, then switch to Japanese. Until then, pages stay in the previous language. */
async function switchToJapanese(): Promise<void> {
  const request = languageRequest;
  const showProgress = (fraction: number) => {
    if (request !== languageRequest) return;
    languageStatus.textContent =
      `Downloading Japanese dictionary (18 MB): ${Math.round(fraction * 100)}%. Keep this window open.`;
  };
  try {
    await downloadDictionary(showProgress);
    const needsClick = await needsClickToTranslate('ja');
    if (request !== languageRequest) return;
    languageStatus.textContent = '';
    if (needsClick) {
      translationToggle.checked = false;
      turnOffTranslation();
      translationStatus.textContent = 'Turn translation on to download its language pack.';
    }
    setLanguage('ja');
  } catch (error) {
    if (request !== languageRequest) return;
    languageSelect.value = currentLang;
    languageStatus.textContent = `The Japanese dictionary couldn't be downloaded: ${(error as Error).message}`;
  }
}

languageSelect.addEventListener('change', () => {
  languageRequest++; // ignore a download that is still running
  languageStatus.textContent = '';
  const language = languageSelect.value as Language;
  if (language === 'ja') switchToJapanese();
  else setLanguage(language);
});

// CEFR level setting
chrome.storage.local.get(
  { cefrLevel: null, commonWordThreshold: null },
  (data: Record<string, unknown>) => {
    if (!data.cefrLevel && data.commonWordThreshold) {
      // Migrate old threshold to CEFR level
      const map: Record<number, CefrLevel> = {
        1000: 'A2',
        2000: 'B1',
        3000: 'B2',
        5000: 'C1',
        7000: 'C2',
        10000: 'C2',
      };
      const level = (map[data.commonWordThreshold as number] || 'B2') as CefrLevel;
      store.set('cefrLevel', level);
      store.remove('commonWordThreshold');
      cefrLevelSelect.value = level;
    } else {
      cefrLevelSelect.value = (data.cefrLevel as CefrLevel) || 'B2';
    }
  }
);

cefrLevelSelect.addEventListener('change', () => {
  store.set('cefrLevel', cefrLevelSelect.value as CefrLevel);
});

// ============================================================
// Translation settings
// ============================================================

const translationToggle = document.getElementById('translationToggle') as HTMLInputElement;
const translationModeSelect = document.getElementById('translationMode') as HTMLSelectElement;
const translationSelect = document.getElementById('translationLanguage') as HTMLSelectElement;
const providerSelect = document.getElementById('translationProvider') as HTMLSelectElement;
const googleKeyRow = document.getElementById('googleKeyRow') as HTMLDivElement;
const googleKeyInput = document.getElementById('googleApiKey') as HTMLInputElement;
const translationStatus = document.getElementById('translationStatus') as HTMLDivElement;
let translationRequest = 0;

Object.entries(TRANSLATION_LANGUAGES).forEach(([code, name]) => {
  translationSelect.add(new Option(name, code));
});

function showKeyRow(): void {
  googleKeyRow.hidden = providerSelect.value !== 'google';
}

/** What is missing before translations can be made, or null if nothing is. */
async function findMissingSetup(source: Language, target: string): Promise<string | null> {
  if (providerSelect.value === 'google') {
    return googleKeyInput.value.trim() ? null : 'Paste your Google API key, or translate with Chrome instead.';
  }
  if (await isLanguagePackReady(source, target)) return null;
  return 'The language pack is missing. Turn translation off and on to download it.';
}

async function loadTranslationSettings(): Promise<void> {
  const { translationEnabled, translationLanguage, translationMode, translationProvider, googleApiKey } =
    await store.getMany([
      'translationEnabled',
      'translationLanguage',
      'translationMode',
      'translationProvider',
      'googleApiKey',
    ]);
  providerSelect.value = translationProvider;
  googleKeyInput.value = googleApiKey;
  showKeyRow();
  translationModeSelect.value = translationMode;
  translationToggle.checked = translationEnabled;
  translationSelect.value = translationLanguage || matchLanguage(navigator.language);
  if (translationEnabled) {
    translationStatus.textContent = await findMissingSetup(currentLang, translationLanguage);
  }
}

/** Get ready to translate a pair, or throw a message meant for the user. */
async function prepareTranslator(target: string, onProgress: (fraction: number) => void): Promise<void> {
  checkLanguagePair(currentLang, target);
  if (providerSelect.value === 'chrome') return downloadLanguagePack(currentLang, target, onProgress);
  if (!googleKeyInput.value.trim()) throw new Error('Paste your Google API key, then turn translation on.');
}

/**
 * Get the translator ready, then turn translation on.
 * It is off meanwhile, so pages only ask for translations that can be made.
 */
async function turnOnTranslation(): Promise<void> {
  const request = ++translationRequest;
  const target = translationSelect.value;
  const showProgress = (fraction: number) => {
    if (request !== translationRequest) return;
    translationStatus.textContent =
      `Downloading language pack: ${Math.round(fraction * 100)}%. Keep this window open.`;
  };
  translationStatus.textContent = 'Preparing translation…';
  try {
    // Save the choice first, since the popup may close during the download
    await Promise.all([
      store.set('translationEnabled', false),
      store.set('translationLanguage', target),
    ]);
    await prepareTranslator(target, showProgress);
    if (request !== translationRequest) return;
    await store.set('translationEnabled', true);
    translationStatus.textContent = '';
  } catch (error) {
    if (request !== translationRequest) return;
    translationToggle.checked = false;
    translationStatus.textContent = (error as Error).message;
  }
}

function turnOffTranslation(): void {
  translationRequest++; // ignore a download that is still running
  translationStatus.textContent = '';
  store.set('translationEnabled', false);
}

translationToggle.addEventListener('change', () => {
  if (translationToggle.checked) turnOnTranslation();
  else turnOffTranslation();
});

translationModeSelect.addEventListener('change', () => {
  store.set('translationMode', translationModeSelect.value as TranslationMode);
});

providerSelect.addEventListener('change', async () => {
  showKeyRow();
  translationStatus.textContent = '';
  await store.set('translationProvider', providerSelect.value as TranslationProvider);
  if (translationToggle.checked) turnOnTranslation();
});

// Not 'change', which doesn't fire if the popup closes while the field is focused
googleKeyInput.addEventListener('input', () => {
  translationStatus.textContent = '';
  store.set('googleApiKey', googleKeyInput.value.trim());
});

translationSelect.addEventListener('change', () => {
  if (translationToggle.checked) turnOnTranslation();
  else store.set('translationLanguage', translationSelect.value);
});

// Copy and Download handlers
function getActiveWords(callback: (words: string[]) => void): void {
  if (activeTab === 'unknown') {
    callback([...unknownWords]);
    return;
  }
  store.getWords(currentLang).then((words) => {
    const filtered = words
      .filter((e) => (e.status || 'familiar') === activeTab)
      .map((e) => e.word);
    callback(filtered);
  });
}

copyBtn.addEventListener('click', () => {
  getActiveWords((words) => {
    if (words.length === 0) return;
    navigator.clipboard.writeText(words.join('\n')).then(() => {
      const original = copyBtn.innerHTML;
      copyBtn.textContent = '\u2713';
      setTimeout(() => {
        copyBtn.innerHTML = original;
      }, 1500);
    });
  });
});

downloadBtn.addEventListener('click', () => {
  getActiveWords((words) => {
    if (words.length === 0) return;
    const blob = new Blob([words.join('\n')], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeTab + '-words-' + currentLang + '.txt';
    a.click();
    URL.revokeObjectURL(url);
  });
});

// Load page stats from active tab's content script
const pageStatsEl = document.getElementById('pageStats') as HTMLDivElement;
chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  if (!tabs[0]?.id) return;
  chrome.tabs.sendMessage(
    tabs[0].id,
    { type: 'getPageStats' },
    (response: PageStatsResponse | undefined) => {
      if (chrome.runtime.lastError || !response) {
        pageStatsEl.style.display = 'none';
        return;
      }
      if (response.translationError && !translationStatus.textContent) {
        translationStatus.textContent = `Some text on this page wasn't translated: ${response.translationError}`;
      }
      pageStatsEl.innerHTML =
        '<span class="stat"><span class="dot" style="background:#5e35b1;"></span><strong style="color:#5e35b1;">' +
        response.unfamiliar +
        '</strong><span class="label">unfamiliar</span></span>' +
        '<span class="stat"><span class="dot" style="background:#e65100;"></span><strong style="color:#e65100;">' +
        response.learning +
        '</strong><span class="label">learning</span></span>' +
        '<span class="stat"><span class="dot" style="background:#4CAF50;"></span><strong style="color:#4CAF50;">' +
        response.familiar +
        '</strong><span class="label">familiar</span></span>';
    }
  );
});

// ============================================================
// Backup
// ============================================================

const backupStatus = document.getElementById('backupStatus') as HTMLSpanElement;
const exportBtn = document.getElementById('exportBtn') as HTMLButtonElement;
const importBtn = document.getElementById('importBtn') as HTMLButtonElement;
const importFile = document.getElementById('importFile') as HTMLInputElement;

async function showLastBackup(): Promise<void> {
  const time = await store.get('lastBackupAt');
  backupStatus.textContent = time
    ? `Last backup: ${new Date(time).toLocaleDateString()}`
    : 'No backup yet';
}

function showBackupError(error: Error): void {
  backupStatus.textContent = error.message;
}

exportBtn.addEventListener('click', () => {
  exportBackup().then(showLastBackup).catch(showBackupError);
});

importBtn.addEventListener('click', () => importFile.click());

importFile.addEventListener('change', async () => {
  const file = importFile.files?.[0];
  if (!file) return;
  try {
    const { wordsAdded, eventsInFile } = await importBackup(await file.text());
    backupStatus.textContent = `Added ${wordsAdded} words, read ${eventsInFile} history entries`;
    loadWords();
  } catch (error) {
    showBackupError(error as Error);
  } finally {
    importFile.value = ''; // let the same file be picked again
  }
});

showLastBackup();
