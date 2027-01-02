// Service worker do Fitness Pro: cache apenas do shell, nunca de /api/*.
const CACHE = 'fitness-pro-v22';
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

self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : '' }; }
  const title = data.title || 'Fitness Pro';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || 'Hora de cuidar do seu treino.',
    icon: '/icon-192.png', badge: '/icon-192.png',
    tag: data.tag || 'fitness-pro', data: { tab: data.tab || 'home' },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const tab = event.notification.data && event.notification.data.tab ? event.notification.data.tab : 'home';
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      if ('focus' in client) {
        client.postMessage({ type: 'fitness-open-tab', tab });
        return client.focus();
      }
    }
    return self.clients.openWindow('/?tab=' + encodeURIComponent(tab));
  })());
});
