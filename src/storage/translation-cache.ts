// ============================================================
// Translations from a paid service in IndexedDB, so no text is paid for twice
// Only for extension contexts: in a content script, indexedDB is the website's own.
// ============================================================

// Apart from the history, so that deleting this database loses nothing of value
const DB_NAME = 'translation-cache';
const DB_VERSION = 1;
const TRANSLATIONS = 'translations';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(TRANSLATIONS);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Get stored translations in the order of the keys, undefined for those that are missing. */
export async function getCachedTranslations(keys: string[]): Promise<(string | undefined)[]> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(TRANSLATIONS);
      const requests = keys.map((key) => tx.objectStore(TRANSLATIONS).get(key));
      tx.oncomplete = () => resolve(requests.map((request) => request.result));
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Store translations by key. */
export async function cacheTranslations(entries: [key: string, translation: string][]): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(TRANSLATIONS, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      entries.forEach(([key, translation]) => tx.objectStore(TRANSLATIONS).put(translation, key));
    });
  } finally {
    db.close();
  }
}
