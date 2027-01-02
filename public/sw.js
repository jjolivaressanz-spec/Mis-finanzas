// Service Worker mínimo para habilitar la instalación PWA (Chrome/Edge/Safari)
// sin cachear respuestas de API ni servir versiones obsoletas de la app.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {
  // Passthrough directo a red para garantizar datos siempre frescos
});
