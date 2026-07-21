const CACHE_NAME = 'banca-fair-panel-breakdown-20260721-1';
const APP_SHELL = [
  './', './index.html', './shell.html', './sync-step1.js', './sync-step1-v2.js', './manifest.webmanifest',
  './assets/personagem-modelo.png', './assets/selo-modelo.png',
  './assets/icon-180.png', './assets/icon-192.png', './assets/icon-512.png'
];

self.addEventListener('install', function(event) {
  event.waitUntil(caches.open(CACHE_NAME).then(function(cache){ return cache.addAll(APP_SHELL); }).then(function(){ return self.skipWaiting(); }));
});
self.addEventListener('activate', function(event) {
  event.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(key){ return key !== CACHE_NAME; }).map(function(key){ return caches.delete(key); }));
  }).then(function(){ return self.clients.claim(); }));
});
self.addEventListener('fetch', function(event) {
  if (event.request.method !== 'GET') return;
  var request = event.request;
  var isNavigation = request.mode === 'navigate';
  event.respondWith(
    fetch(request).then(function(response) {
      if (response && response.ok && new URL(request.url).origin === self.location.origin) {
        var copy = response.clone();
        caches.open(CACHE_NAME).then(function(cache){ cache.put(request, copy); });
      }
      return response;
    }).catch(function() {
      return caches.match(request).then(function(cached) {
        return cached || (isNavigation ? caches.match('./shell.html') : null);
      });
    })
  );
});
