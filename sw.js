const CACHE_NAME = 'pocketlore-v2026-12-28m';
const TILE_CACHE = 'pocketlore-tiles-v1';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon.png',
  './banners/1798327053886.jpg',
  './banners/1798327012387.jpg',
  './banners/1798327015541.jpg',
  './banners/1798327018308.jpg',
  './banners/1798327021086.jpg',
  './banners/1798327023522.jpg',
  './banners/1798327026227.jpg',
  './banners/1798327028871.jpg',
  './banners/1798327032454.jpg',
  './shinjuku-1.mp3',
  './shinjuku-2.mp3',
  './shinjuku-3.mp3',
  './shinjuku-4.mp3',
  './shinjuku-5.mp3'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(APP_SHELL.map((url) => cache.add(url)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== TILE_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  if (req.url.includes('basemaps.cartocdn.com')) {
    event.respondWith(
      caches.open(TILE_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            if (res && res.status === 200) cache.put(req, res.clone());
            return res;
          });
        })
      )
    );
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.status === 200 && res.type !== 'opaque') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});
