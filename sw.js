const CACHE_NAME = 'pocketlore-v69';
// Kept decoupled from CACHE_NAME so app shell updates do not wipe saved offline map tiles or cached MP3s
const TILE_CACHE = 'pocketlore-tiles-v55';
const AUDIO_CACHE = 'pocketlore-audio-v2';

const CORE_ASSETS = [
  './index.html',
  './privacy.html',
  './manifest.json',
  './icon.png',
  './banners/header-map.jpg',
  './banners/chisinau.jpg',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
];

async function safeCachePut(cache, key, res) {
  try {
    await cache.put(key, res);
  } catch (e) {
    // Gracefully ignore QuotaExceededError / opaque write failures without breaking live responses
  }
}

async function buildRangeResponse(fullResponse, rangeHeader) {
  const blob = await fullResponse.blob();
  const total = blob.size;
  const contentType = fullResponse.headers.get('Content-Type') || 'audio/mpeg';
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) {
    return new Response(blob, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(total)
      }
    });
  }

  if (match[1] === '' && match[2] === '') {
    return new Response('', {
      status: 416,
      statusText: 'Range Not Satisfiable',
      headers: { 'Content-Range': `bytes */${total}` }
    });
  }

  let start;
  let end;
  if (match[1] === '' && match[2] !== '') {
    const suffixLen = Number(match[2]);
    if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
      return new Response('', {
        status: 416,
        statusText: 'Range Not Satisfiable',
        headers: { 'Content-Range': `bytes */${total}` }
      });
    }
    start = Math.max(0, total - suffixLen);
    end = total - 1;
  } else {
    start = Number(match[1]);
    end = match[2] !== '' ? Math.min(total - 1, Number(match[2])) : total - 1;
  }

  if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start >= total || start > end) {
    return new Response('', {
      status: 416,
      statusText: 'Range Not Satisfiable',
      headers: { 'Content-Range': `bytes */${total}` }
    });
  }

  const slice = blob.slice(start, end + 1, contentType);
  return new Response(slice, {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': contentType,
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(slice.size)
    }
  });
}

async function handleAudioRequest(req) {
  const cache = await caches.open(AUDIO_CACHE);
  const rangeHeader = req.headers.get('range');
  let fullRes = await cache.match(req.url);

  if (!fullRes) {
    try {
      const netRes = await fetch(req.url);
      if (netRes && netRes.status === 200) {
        await safeCachePut(cache, req.url, netRes.clone());
        fullRes = netRes;
      } else {
        return netRes || new Response('', { status: 504, statusText: 'Offline' });
      }
    } catch (e) {
      return new Response('', { status: 504, statusText: 'Offline' });
    }
  }

  if (rangeHeader) {
    return buildRangeResponse(fullRes, rangeHeader);
  }
  return fullRes;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.allSettled(CORE_ASSETS.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && key !== TILE_CACHE && key !== AUDIO_CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Network-first for HTML navigations so updates apply immediately (never cache error responses)
  if (req.mode === 'navigate' || url.pathname.endsWith('index.html')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => safeCachePut(cache, req, clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
    );
    return;
  }

  // Cache-first for MP3 narration with full HTTP Range (206 Partial Content) support
  if (url.pathname.toLowerCase().endsWith('.mp3')) {
    event.respondWith(handleAudioRequest(req));
    return;
  }

  // Cache-first for map tiles (Carto / OpenStreetMap / Esri) with clean offline fallback
  if (
    url.hostname.includes('basemaps.cartocdn.com') ||
    url.hostname.includes('tile.openstreetmap.org') ||
    url.hostname.includes('arcgisonline.com')
  ) {
    event.respondWith(
      caches.open(TILE_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req)
            .then((res) => {
              if (res && (res.ok || res.type === 'opaque')) safeCachePut(cache, req, res.clone());
              return res;
            })
            .catch(() => new Response('', { status: 504, statusText: 'Offline' }));
        })
      )
    );
    return;
  }

  // Cache-first for Google Fonts stylesheets & font files so handwriting notes stay styled offline
  if (url.hostname.includes('fonts.googleapis.com') || url.hostname.includes('fonts.gstatic.com')) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req)
            .then((res) => {
              if (res && (res.ok || res.type === 'opaque')) safeCachePut(cache, req, res.clone());
              return res;
            })
            .catch(() => new Response('', { status: 504, statusText: 'Offline' }));
        })
      )
    );
    return;
  }

  // Stale-while-revalidate for static assets, banners, and Leaflet
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(req).then((cached) => {
        const fetchPromise = fetch(req)
          .then((res) => {
            if (res && res.status === 200) {
              safeCachePut(cache, req, res.clone());
            }
            return res;
          })
          .catch(() => cached || new Response('', { status: 504, statusText: 'Offline' }));
        return cached || fetchPromise;
      })
    )
  );
});
