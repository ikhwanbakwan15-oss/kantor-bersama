// Service worker minimal: halaman utama bisa dibuka lebih cepat; data selalu dari server.
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('fetch', e => {
  if (e.request.url.includes('/api/')) return; // data kantor tidak di-cache
  e.respondWith(fetch(e.request).catch(() => caches.match('/')));
});
