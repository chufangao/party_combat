/* =================================================================
   Pocket Arena — Lightweight PWA Service Worker (v31)
   - Clears legacy caches on activate without intercepting subresource
     fetches so Chromium sets FetchHandlerExistence = DOES_NOT_EXIST and
     loads all 168 card illustrations directly through native HTTP/2 &
     browser disk cache at full speed.
   ================================================================= */
const CACHE_NAME = 'pocket-arena-v31';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.map((k) => (k !== CACHE_NAME ? caches.delete(k) : Promise.resolve()))))
      .then(() => self.clients.claim())
  );
});
