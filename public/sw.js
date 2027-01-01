// Service worker do Fitness Pro: cache apenas do shell, nunca de /api/*.
const CACHE = 'fitness-pro-v12';
const SHELL = [
  '/',
  '/online.js',
  '/fitness-core.js',
  '/supabase.js',
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => Promise.allSettled(SHELL.map(u => cache.add(u)))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin ||
      url.pathname.startsWith('/api/') || url.pathname === '/health') {
    return; // rede direta, sem cache
  }
  event.respondWith(
    fetch(event.request)
      .then(response => {
        if (response.ok && SHELL.includes(url.pathname)) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(url.pathname, copy)).catch(() => {});
        }
        return response;
      })
      .catch(async () => (await caches.match(url.pathname)) || (event.request.mode === 'navigate' ? caches.match('/') : Response.error()))
  );
});
