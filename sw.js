/* =================================================================
   Pocket Arena — Offline-Capable Service Worker (v23)
   - Precaches app shell, stylesheets, JS modules, icons, and all 47
     card/gear artworks using relative paths (works on root & GitHub Pages).
   - Network-first for HTML/JS/CSS when online so new updates appear
     immediately, falling back to cache offline.
   - Cache-first with background refresh for artwork & icon assets.
   ================================================================= */
const CACHE_NAME = 'pocket-arena-v25';
const ART_VER = 'v=15';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/audio.js',
  './js/engine.js',
  './js/cards.js',
  './js/art.js',
  './js/cardRenderer.js',
  './js/gacha.js',
  './js/battle.js',
  './js/main.js',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png',
];

const ART_ASSETS = [
  'angel.jpg',
  'archer.jpg',
  'assassin.jpg',
  'demigod.jpg',
  'demon.jpg',
  'dragon.jpg',
  'dragon_full.jpg',
  'druid.jpg',
  'eclipse.jpg',
  'fighter.jpg',
  'golem.jpg',
  'human.jpg',
  'item_chili.jpg',
  'item_crown.jpg',
  'item_dice.jpg',
  'item_fan.jpg',
  'item_katana.jpg',
  'item_mirror.jpg',
  'item_ramen.jpg',
  'item_scroll.jpg',
  'item_shield.jpg',
  'item_teacup.jpg',
  'item_thorns.jpg',
  'item_vial.jpg',
  'monk.jpg',
  'necromancer.jpg',
  'oni.jpg',
  'oni_full.jpg',
  'paladin.jpg',
  'phoenix.jpg',
  'phoenix_full.jpg',
  'poisoner.jpg',
  'samurai.jpg',
  'serpent.jpg',
  'serpent_full.jpg',
  'speedster.jpg',
  'tanker.jpg',
  'tengu.jpg',
  'titan.jpg',
  'titan_full.jpg',
  'trickster.jpg',
  'trickster_full.jpg',
  'valkyrie.jpg',
  'valkyrie_full.jpg',
  'witch.jpg',
  'wizard.jpg',
  'zombie.jpg',
].map((f) => `./assets/art/${f}?${ART_VER}`);

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(CORE_ASSETS);
      // Cache artwork in parallel without failing install if one asset is slow
      await Promise.allSettled(ART_ASSETS.map((url) => cache.add(url)));
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => (key !== CACHE_NAME ? caches.delete(key) : Promise.resolve()))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Runtime cache Google Fonts (stale-while-revalidate) so installed PWA retains full typography offline
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        const netPromise = fetch(req)
          .then((fresh) => {
            if (fresh && (fresh.ok || fresh.type === 'opaque')) {
              cache.put(req, fresh.clone());
            }
            return fresh;
          })
          .catch(() => cached || Response.error());
        return cached || netPromise;
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  const isStaticAsset = url.pathname.includes('/assets/');

  if (isStaticAsset) {
    // Exact cache-first (honoring ?v= bumps online), with ignoreSearch fallback only when offline
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const exact = await cache.match(req);
        if (exact) return exact;
        try {
          const fresh = await fetch(req);
          if (fresh && fresh.ok) cache.put(req, fresh.clone());
          return fresh;
        } catch {
          return (await cache.match(req, { ignoreSearch: true })) || Response.error();
        }
      })
    );
    return;
  }

  // Network-first for HTML/JS/CSS/manifest so code pushes update immediately when online,
  // with full offline cache fallback (ignoring ?v= query string when matching precached shell).
  event.respondWith(
    fetch(req)
      .then((fresh) => {
        if (fresh && fresh.ok) {
          const copy = fresh.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return fresh;
      })
      .catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return (
          (await cache.match(req)) ||
          (await cache.match(req, { ignoreSearch: true })) ||
          (req.mode === 'navigate' ? await cache.match('./index.html', { ignoreSearch: true }) : Response.error())
        );
      })
  );
});
