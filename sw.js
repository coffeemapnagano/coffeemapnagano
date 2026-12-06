// COFFEEMAP NAGANO Service Worker（オフライン対応・自動キャッシュ更新）
const CACHE_NAME = 'coffeemap-a8498d6643';
const PRECACHE = ["./","shops/","offline.html","assets/css/site.css?v=2c826a4529","assets/js/theme.js?v=8eea630bfe","assets/js/site.js?v=ddb05e7f48","assets/js/shops.js?v=6137d425be","assets/js/water.js?v=140d2ec71d","assets/js/pourover.js?v=69bf5c54a5","assets/favicon.svg"];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('coffeemap-') && k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // HTML ナビゲーション: ネットワーク優先 → キャッシュ → offline.html
  if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('offline.html')))
    );
    return;
  }

  // 静的アセット: キャッシュ優先 → ネットワーク更新
  event.respondWith(
    caches.match(req).then((hit) => {
      const fetched = fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      });
      return hit || fetched;
    })
  );
});
