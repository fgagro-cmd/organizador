/* Organizador · service worker: abre sin conexión. Sube VERSION en cada cambio. */
const VERSION = 'v0.7.2';
const CACHE = 'organizador-' + VERSION;
const FICHEROS = ['./', 'index.html', 'tokens.css', 'components.css', 'logic.js', 'seguimiento.js', 'sync.js', 'revisar.js', 'proyectos.js', 'notas.js', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
// «reload»: siempre del servidor; si no, el navegador puede colar un fichero de la versión anterior (0.7.0)
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHEROS.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('organizador-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // el script de Google va siempre por red
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
