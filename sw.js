/* VEYRA service worker — app shell precache + runtime CDN caching */
const VERSION = 'veyra-v1.0.1';
const SHELL = [
  './', './index.html', './css/style.css', './manifest.webmanifest', './icons/icon.svg',
  './js/main.js', './js/config.js', './js/state.js', './js/audio.js', './js/spotify.js',
  './js/utils/math.js', './js/utils/noise.js', './js/utils/textures.js',
  './js/world/terrain.js', './js/world/water.js', './js/world/sky.js', './js/world/flora.js',
  './js/world/floating.js', './js/world/world.js',
  './js/entities/particles.js', './js/entities/dragon.js', './js/entities/rider.js',
  './js/entities/arrows.js', './js/entities/enemies.js',
  './js/game/controls.js', './js/game/gameplay.js',
  './js/ui/hud.js', './js/ui/menus.js',
  'https://cdn.jsdelivr.net/npm/three@0.164.1/build/three.module.js'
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

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Spotify & other cross-origin services: let the network handle it.
  if (url.origin !== self.location.origin &&
      !url.hostname.endsWith('jsdelivr.net') &&
      !url.hostname.endsWith('gstatic.com') &&
      !url.hostname.endsWith('googleapis.com')) return;

  // Navigations: network first, fall back to cached shell (offline).
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(VERSION);
        cache.put('./index.html', fresh.clone());
        return fresh;
      } catch {
        const cache = await caches.open(VERSION);
        return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
      }
    })());
    return;
  }

  // Everything else in scope: cache first, then network (and store).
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
});
