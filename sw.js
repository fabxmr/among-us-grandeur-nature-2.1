const CACHE = 'among-us-v168';
const PRECACHE = [
  './',
  './index.html',
  './theme-c.css',
  './print-c.css',
  './live.css',
  './app.js',
  './minigames.js',
  './live.js',
  './dev.js',
  './favicon.svg',
  './icon-512.svg',
  './icon-512.png',
  './manifest.json'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Stale-while-revalidate: sert le cache immédiatement, met à jour en arrière-plan.
// Permet l'usage hors ligne après une première visite.
// Les autres sites ne passent pas par le cache, sauf les polices Google :
// le salon du mode Téléphones (Firebase) doit toujours parler au réseau.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const host = new URL(e.request.url).hostname;
  if (host !== self.location.hostname && host !== 'fonts.googleapis.com' && host !== 'fonts.gstatic.com') return;
  e.respondWith(
    caches.match(e.request).then(cached => {
      const network = fetch(e.request).then(resp => {
        if (resp && resp.status === 200) {
          const copy = resp.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy));
        }
        return resp;
      }).catch(() => cached || caches.match('./index.html'));
      return cached || network;
    })
  );
});
