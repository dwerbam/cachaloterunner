const CACHE = 'cachaloterunner-v11';
const SHELL = ['./', './index.html', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png'];

self.addEventListener('install', e => {
  // add() por recurso: si falta uno, el service worker se instala igualmente
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(
    ks.filter(k => k !== CACHE).map(k => caches.delete(k))
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  // CDN (fuentes, GSAP) y todo lo que no sea del propio origen: directo a la red
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;

  // Navegación: red primero, para no quedarse con una versión vieja; caché si no hay red
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(r => {
        const copy = r.clone();
        caches.open(CACHE).then(c => c.put(req, copy));
        return r;
      }).catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
    );
    return;
  }

  // Resto del shell: caché primero
  e.respondWith(caches.match(req).then(r => r || fetch(req)));
});
