/* BOTIQUÍN · service worker.
   Estrategia: red primero para los archivos de la app (así un git push se ve en cuanto hay conexión)
   y copia en caché si no hay red. Las consultas a CIMA / openFDA no se tocan nunca. */
var V = 'botiquin-v2';
var SHELL = ['./', 'index.html', 'core.js', 'sources.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'vendor/zxing.min.js'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== V; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var u = new URL(req.url);
  if (u.origin === location.origin) {
    e.respondWith(fetch(req).then(function (r) {
      var copy = r.clone();
      if (r.ok) caches.open(V).then(function (c) { c.put(req, copy); });
      return r;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (m) { return m || caches.match('index.html'); });
    }));
  } else if (u.host === 'fonts.googleapis.com' || u.host === 'fonts.gstatic.com') {
    e.respondWith(caches.open(V).then(function (c) {
      return c.match(req).then(function (m) {
        var net = fetch(req).then(function (r) { c.put(req, r.clone()); return r; }).catch(function () { return m; });
        return m || net;
      });
    }));
  }
});
