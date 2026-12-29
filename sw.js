// Service worker: permite instalar la app y abrirla aunque falle la conexión.
// Estrategia "red primero": siempre intenta bajar la última versión y, si no hay red, usa la copia guardada.
const CACHE = 'intercuadrillas-v19';
const FILES = [
  './',
  'index.html',
  'css/styles.css',
  'js/config.js',
  'js/demo-data.js',
  'js/logic.js',
  'js/store.js',
  'js/app.js',
  'manifest.webmanifest',
  'icons/icon-96.png',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/colab/cayo.png',
  'icons/colab/cue.png',
  'icons/colab/ayto.png',
  'icons/colab/moza.png',
  'icons/equipos/dvrs.png',
  'icons/equipos/chabola.png',
  'icons/equipos/piriz.png',
  'icons/equipos/aston.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // los datos de Google no se cachean aquí
  e.respondWith(
    // cache 'no-cache': pregunta siempre a GitHub si hay versión nueva (no se fía de la copia de 10 min del navegador)
    fetch(e.request, { cache: 'no-cache' })
      .then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
