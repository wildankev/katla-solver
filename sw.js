/**
 * Service Worker for offline PWA support.
 * Uses network-first with cache fallback for same-origin GET assets,
 * and leaves cross-origin requests (e.g., GitHub wordlist sync) untouched.
 */

const CACHE_NAME = 'wordle-katla-solver-v3';
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './styles/main.css',
  './src/app.js',
  './src/state.js',
  './src/dictSync.js',
  './src/solver/engine.js',
  './src/solver/worker.js',
  './src/ui/board.js',
  './src/ui/keyboard.js',
  './src/ui/suggestions.js',
  './data/wordle.json',
  './data/katla.json',
  './manifest.webmanifest',
  './icon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const cleanUrl = `${url.origin}${url.pathname}`;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, clone);
            if (url.search) {
              cache.put(cleanUrl, response.clone());
            }
          });
        }
        return response;
      })
      .catch(async () => {
        const cachedExact = await caches.match(request);
        if (cachedExact) return cachedExact;
        const cachedClean = await caches.match(cleanUrl);
        if (cachedClean) return cachedClean;
        return caches.match('./index.html');
      })
  );
});
