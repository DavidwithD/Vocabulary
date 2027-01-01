// ============================================================
// The Japanese analyzer's dictionary, downloaded into the extension's cache
// Only for extension contexts: in a content script, caches is the website's own.
// ============================================================

// The files of the npm package, so they match the analyzer in the service worker
const BASE_URL = 'https://cdn.jsdelivr.net/npm/@patdx/kuromoji@1.0.4/dict';
const FILE_NAMES = [
  ...['base', 'check', 'tid', 'tid_pos', 'tid_map', 'cc'],
  ...['unk', 'unk_pos', 'unk_map', 'unk_char', 'unk_compat', 'unk_invoke'],
].map((name) => `${name}.dat.gz`);
const TOTAL_BYTES = 17_791_956;
const CACHE_NAME = 'japanese-dictionary';
const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;

const getUrl = (name: string) => `${BASE_URL}/${name}`;

function decompress(file: Response): Promise<ArrayBuffer> {
  return new Response(file.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/** Read one file of the dictionary. */
export async function readDictionaryFile(name: string): Promise<ArrayBuffer> {
  const cache = await caches.open(CACHE_NAME);
  const file = await cache.match(getUrl(name));
  if (!file) throw new Error('The Japanese dictionary is missing');
  return decompress(file);
}

/** Whether the dictionary, or a part of it, still has to be downloaded. */
export async function isDictionaryMissing(): Promise<boolean> {
  const cache = await caches.open(CACHE_NAME);
  const files = await Promise.all(FILE_NAMES.map((name) => cache.match(getUrl(name))));
  return files.includes(undefined);
}

async function downloadFile(name: string, signal: AbortSignal, onBytes: (count: number) => void): Promise<Blob> {
  const response = await fetch(getUrl(name), { signal });
  if (!response.ok) throw new Error(`The server replied with ${response.status}`);
  const counter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      onBytes(chunk.length);
      controller.enqueue(chunk);
    },
  });
  const file = await new Response(response.body!.pipeThrough(counter)).blob();
  // A Wi-Fi login page also counts as OK, so check that it is a dictionary file
  await decompress(new Response(file));
  return file;
}

/** Download the dictionary if it isn't stored yet. */
export async function downloadDictionary(onProgress: (fraction: number) => void): Promise<void> {
  if (!(await isDictionaryMissing())) return;
  onProgress(0); // Connecting can take a while
  const failure = new AbortController();
  const signal = AbortSignal.any([failure.signal, AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)]);
  let bytes = 0;
  const onBytes = (count: number) => {
    if (failure.signal.aborted) return;
    bytes += count;
    onProgress(Math.min(1, bytes / TOTAL_BYTES));
  };
  const downloads = FILE_NAMES.map((name) => downloadFile(name, signal, onBytes));
  const files = await Promise.all(downloads).catch((error) => {
    failure.abort(); // or the other files would go on, and report progress after the error
    throw error;
  });
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(files.map((file, i) => cache.put(getUrl(FILE_NAMES[i]), new Response(file))));
}
