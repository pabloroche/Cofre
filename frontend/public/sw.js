// Cofre — service worker mínimo (PWA instalable).
// - La shell (/, logo, iconos, manifest) se guarda en caché al instalar.
// - Las navegaciones y /api van siempre a la red primero: nunca se sirve
//   una versión vieja de la app ni datos viejos.
// - Los archivos compilados con hash (/assets/) son inmutables: caché
//   primero, sin tocar la red. Al desplegar una versión nueva los hashes
//   cambian y el navegador pide los nuevos.
// - Cualquier otro archivo propio se sirve de caché si está y se
//   actualiza en segundo plano. Sin conexión, la app abre con lo guardado.
const CACHE = 'cofre-shell-v1';
const PRECACHE = [
  '/',
 '/index.html',
  '/cofre-logo.png',
  '/manifest.webmanifest',
  '/apple-touch-icon.png',
  '/icon-192.png',
  '/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // La API nunca se cachea: los datos siempre son los de ahora.
  if (url.pathname.startsWith('/api/')) return;

  // Navegaciones: red primero; sin red, la página guardada.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put('/index.html', copy));
          return res;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Archivos compilados con hash: caché primero (son inmutables).
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((hit) => {
        if (hit) return hit;
        return fetch(request).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return res;
        });
      })
    );
    return;
  }

  // Resto de archivos propios: caché si está, y se actualiza en segundo plano.
  event.respondWith(
    caches.match(request).then((hit) => {
      const network = fetch(request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return res;
      }).catch(() => hit);
      return hit || network;
    })
  );
});
