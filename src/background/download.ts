// ============================================================
// Saving a file through chrome.downloads
// ============================================================

/** Resolve once the download is on disk, reject if it failed or was canceled. */
function waitForDownload(id: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const settle = (state?: string, error?: string) => {
      if (state !== 'complete' && state !== 'interrupted') return;
      chrome.downloads.onChanged.removeListener(onChanged);
      if (state === 'complete') resolve();
      else reject(new Error(`Backup was not saved (${error})`));
    };
    const onChanged = (delta: chrome.downloads.DownloadDelta) => {
      if (delta.id === id) settle(delta.state?.current, delta.error?.current);
    };
    chrome.downloads.onChanged.addListener(onChanged);
    // It may have finished before the listener was added
    chrome.downloads.search({ id }).then(([item]) => settle(item?.state, item?.error), reject);
  });
}

/**
 * Call `onSaved` whenever a download started by this extension reaches the disk.
 * Register at worker startup: Chrome may stop the worker while a save dialog is open,
 * which loses the promise from downloadJson, but restarts it for this event.
 */
export function onDownloadSaved(onSaved: () => void): void {
  chrome.downloads.onChanged.addListener(async ({ id, state }) => {
    if (state?.current !== 'complete') return;
    const [item] = await chrome.downloads.search({ id });
    if (item?.byExtensionId === chrome.runtime.id) onSaved();
  });
}

/** Save JSON under the downloads folder. Chrome renames it if the name is taken. */
export async function downloadJson(data: unknown, filename: string): Promise<void> {
  // Service workers have no URL.createObjectURL
  const url = 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(data));
  await waitForDownload(await chrome.downloads.download({ url, filename, saveAs: false }));
}
