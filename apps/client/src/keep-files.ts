/**
 * Starts the service worker (`sw.js`), which keeps the game's files on the device so later visits
 * open without downloading or re-checking them. Built games only: the dev server's files change.
 */
export async function keepFiles(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('sw.js');
    const { active } = await navigator.serviceWorker.ready;
    // This visit's files came before the service worker did: hand it the list.
    const keep = performance.getEntriesByType('resource').map((r) => r.name);
    active?.postMessage({ keep });
  } catch {
    /* private window or storage blocked: the game plays the same without it */
  }
}
