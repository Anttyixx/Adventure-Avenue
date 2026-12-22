/* global self, caches, fetch, URL, __FILES__ */
/**
 * Service worker: keeps the game's files on the device. GitHub Pages lets browsers trust a file for
 * only ten minutes, so every later visit asked about each one again. Everything in `assets/` has a
 * hash of its contents in its name, so a kept copy can never be out of date: it is used without
 * asking. The page itself and `version.json` are never kept, so new builds show up as before.
 *
 * The build fills in FILES (`vite.config.ts`), so each build has its own service worker and files
 * from older builds are thrown away when it takes over. Each preview folder keeps its own cache.
 */
const FILES = new Set(__FILES__);
const HOME = new URL('assets/', self.registration.scope).href;
const CACHE = `adventure-avenue ${self.registration.scope}`;

const isOurs = (url) => url.startsWith(HOME) && FILES.has(url.slice(HOME.length));

async function fromCache(request) {
  let cache = null;
  try {
    cache = await caches.open(CACHE);
    const hit = await cache.match(request, { ignoreVary: true });
    if (hit) return hit;
  } catch {
    /* storage is blocked or full: just download */
  }
  const res = await fetch(request);
  if (cache && res.status === 200) cache.put(request, res.clone()).catch(() => undefined);
  return res;
}

/** Files the page downloaded before this service worker was there (from the browser's own cache). */
async function keep(urls) {
  const cache = await caches.open(CACHE);
  for (const url of urls)
    if (isOurs(url) && !(await cache.match(url, { ignoreVary: true })))
      await cache.add(url).catch(() => undefined);
}

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (e) => {
  const tidy = async () => {
    const cache = await caches.open(CACHE);
    for (const old of await cache.keys()) if (!isOurs(old.url)) await cache.delete(old);
  };
  e.waitUntil(
    tidy()
      .catch(() => undefined)
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method === 'GET' && isOurs(e.request.url)) e.respondWith(fromCache(e.request));
});

self.addEventListener('message', (e) => {
  if (Array.isArray(e.data?.keep)) e.waitUntil(keep(e.data.keep).catch(() => undefined));
});
