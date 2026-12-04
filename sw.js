const CACHE_NAME = 'ristruttura-v5';

// Pre-cache solo le risorse statiche principali alla root corretta
const ASSETS = [
  '/',
  '/index.html',
  '/app.css',
  '/mobile.css',
  '/js/app.js',
  '/icons/icon-192.png',
  '/manifest.json'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  // Non intercettare richieste API o cross-origin
  const url = new URL(e.request.url);
  if (url.pathname.startsWith('/api/') || url.origin !== self.location.origin) {
    return;
  }
  // La cache offline contiene solo asset statici, mai pagine o risposte applicative.
  const isStaticAsset = url.pathname === '/manifest.json' ||
    /^\/(?:app|mobile)\.css$/i.test(url.pathname) ||
    /^\/(?:js|css|assets|fonts|icons)\/.+\.(?:css|js|png|jpg|jpeg|svg|webp|ico|woff2?)$/i.test(url.pathname) ||
    /^\/(?:logo|icon)\.(?:png|jpg|jpeg|svg|webp|ico)$/i.test(url.pathname);
  if (e.request.method !== 'GET' || !isStaticAsset) {
    return;
  }
  e.respondWith(
    fetch(e.request)
      .then(response => {
        // Aggiorna cache con risposta fresca
        if (response && response.status === 200 && e.request.method === 'GET') {
          const cloned = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(e.request, cloned));
        }
        return response;
      })
      .catch(() => caches.match(e.request))
  );
});
