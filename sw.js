const CACHE_NAME = 'pocketlore-v7';
const TILE_CACHE = 'pocketlore-tiles-v1';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.png',
  './shinjuku-1.mp3',
  './shinjuku-2.mp3',
  './shinjuku-3.mp3',
  './shinjuku-4.mp3',
  './shinjuku-5.mp3',
  './banners/1798327053886.jpg',
  './banners/1798327012387.jpg',
  './banners/1798327015541.jpg',
  './banners/1798327018308.jpg',
  './banners/1798327021086.jpg',
  './banners/1798327023522.jpg',
  './banners/1798327026227.jpg',
  './banners/1798327028871.jpg',
  './banners/1798327032454.jpg',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        CORE_ASSETS.map((url) => cache.add(url).catch(() => {}))
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && key !== TILE_CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // OpenStreetMap tiles: cache-first with background refresh
  if (url.hostname.includes('tile.openstreetmap.org')) {
    event.respondWith(
      caches.open(TILE_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const networkFetch = fetch(req).then((res) => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        }).catch(() => cached);
        return cached || networkFetch;
      })
    );
    return;
  }

  // Navigation / HTML: network-first so new updates appear immediately when online
  if (req.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/pocketlore/')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((c) => c || caches.match('./index.html')))
    );
    return;
  }

  // Other static assets (MP3s, banners, icons, Leaflet): cache-first, falling back to network
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok && (url.origin === self.location.origin || url.hostname.includes('unpkg.com'))) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});
