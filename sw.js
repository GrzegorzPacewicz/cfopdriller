const CACHE_NAME = 'cfopdriller-v10';
const ASSETS = [
    '/',
    '/index.html',
    '/css/style.css?v=5',
    '/js/cube.js?v=4',
    '/js/db.js?v=3',
    '/js/stats.js?v=1',
    '/js/import.js?v=4',
    '/js/game.js?v=1',
    '/js/app.js?v=5',
    '/manifest.json?v=2'
];

self.addEventListener('install', (e) => {
    e.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS)));
    self.skipWaiting();
});

self.addEventListener('activate', (e) => {
    e.waitUntil(
        caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
    );
    self.clients.claim();
});

// Network-first; biblioteka xlsx z CDN też trafia do cache, żeby import działał offline po pierwszym użyciu
self.addEventListener('fetch', (e) => {
    if (e.request.method !== 'GET') return;
    e.respondWith(
        fetch(e.request, { cache: 'no-store' })
            .then(response => {
                const clone = response.clone();
                caches.open(CACHE_NAME).then(cache => cache.put(e.request, clone));
                return response;
            })
            .catch(() => caches.match(e.request))
    );
});
