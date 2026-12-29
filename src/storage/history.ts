// ============================================================
// Word change history in IndexedDB
// Only for extension contexts: in a content script, indexedDB is the website's own.
// ============================================================

import type { WordEvent } from '../types';

const DB_NAME = 'vocabulary-builder';
const DB_VERSION = 1;
const EVENTS = 'events';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(EVENTS, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Save events in one transaction. Events that are already stored stay as one copy. */
export async function putEvents(events: WordEvent[]): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(EVENTS, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      events.forEach((event) => tx.objectStore(EVENTS).put(event));
    });
  } finally {
    db.close();
  }
}

/** Get the full history, oldest first. */
export async function getEvents(): Promise<WordEvent[]> {
  const db = await openDatabase();
  try {
    const events = await new Promise<WordEvent[]>((resolve, reject) => {
      const request = db.transaction(EVENTS).objectStore(EVENTS).getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return events.sort((a, b) => a.time - b.time);
  } finally {
    db.close();
  }
}
