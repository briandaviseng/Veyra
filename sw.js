/* VEYRA service worker v1.1.2
   - purges every older cache on activate so the corrected index.html is delivered
   - stale-while-revalidate for same-origin assets so new pushes land on the next load
   - network-first for navigations, cache-first for pinned CDN engine + fonts
   - boot CSS is now inline in index.html; css/boot.css is no longer requested */
const VERSION = 'veyra-v1.1.2';
const SHELL = [
  './', './index.html', './css/style.css',
  './manifest.webmanifest', './icons/icon.svg',
  './js/main.js', './js/app.js', './js/config.js', './js/state.js', './js/audio.js', './js/spotify.js',
  './js/utils/math.js', './js/utils/noise.js', './js/utils/textures.js',
  './js/world/terrain.js', './js/world/water.js', './js/world/sky.js', './js/world/flora.js',
  './js/world/floating.js', './js/world/world.js',
  './js/entities/particles.js', './js/entities/dragon.js', './js/entities/rider.js',
  './js/entities/arrows.js', './js/entities/enemies.js',
  './js/game/controls.js', './js/game/gameplay.js',
  './js/ui/hud.js', './js/ui/menus.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await Promise.allSettled(SHELL.map((u) => cache.add(u)));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'SKIP_WAITING') self.skipWaiting();
  if (d.type === 'CLEAR_CACHES') {
    e.waitUntil((async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    })());
  }
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const isEngine = url.hostname.endsWith('jsdelivr.net') || url.hostname.endsWith('unpkg.com');
  const isFont = url.hostname.endsWith('gstatic.com') || url.hostname.endsWith('googleapis.com');

  // Spotify and other services: never intercept.
  if (!sameOrigin && !isEngine && !isFont) return;

  // Navigations: network first, cached shell offline.
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(VERSION);
      try {
        const fresh = await fetch(req);
        cache.put('./index.html', fresh.clone());
        return fresh;
      } catch {
        return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
      }
    })());
    return;
  }

  // Pinned engine + fonts: cache first (immutable versions).
  if (isEngine || isFont) {
    e.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const hit = await cache.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
        return res;
      } catch {
        return Response.error();
      }
    })());
    return;
  }

  // Same-origin assets: stale-while-revalidate — instant load, self-healing on next visit.
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(req);
    const network = fetch(req).then((res) => {
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    }).catch(() => null);
    if (hit) { e.waitUntil(network); return hit; }
    const res = await network;
    return res || Response.error();
  })());
});
