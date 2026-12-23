const BUILD = '4c00d7892296';
const PREFIX = 'filialverwaltung-';
const CACHE = PREFIX + BUILD;
const DATEIEN = [
  './', 'index.html', 'app.css', 'app.js', 'api.js', 'config.js', 'dateien.js', 'i18n.js', 'laden.js', 'modell.js', 'plan.js', 'raum.js', 'ui.js',
  'lib/three.module.min.js', 'lib/gltf.min.js', 'logo.png', 'icon.svg', 'manifest.webmanifest'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => Promise.all(DATEIEN.map((f) => c.add(f).catch(() => null))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.indexOf(PREFIX) === 0 && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function merken(anfrage, antwort) {
  if (antwort && antwort.status === 200) {
    const kopie = antwort.clone();
    caches.open(CACHE).then((c) => c.put(anfrage, kopie));
  }
  return antwort;
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (/\/version\.txt$/.test(url.pathname)) return;
  if (/\/lib\/[^/]+$/.test(url.pathname)) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => merken(e.request, r))));
    return;
  }
  e.respondWith(fetch(e.request)
    .then((r) => merken(e.request, r))
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html'))));
});
