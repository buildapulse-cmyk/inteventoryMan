/* Keeps a copy of the site so the app opens without internet. The newest version wins when online. */
const CACHE = 'inventory-man-files-4';
// Google's Firebase code. The version is in the address, so a saved copy never goes stale.
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/', SDK_CACHE = 'inventory-man-sdk-13.5.1';
const FILES = ['./', 'index.html', 'style.css', 'logic.js', 'xlsx.js', 'cloud.js', 'welcome.js', 'app.js', 'manifest.webmanifest', 'icons/logo.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
  caches.open(SDK_CACHE).then((c) => c.addAll(['app', 'auth', 'firestore'].map((n) => `${SDK}firebase-${n}.js`))).catch(() => {});
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('inventory-man-') && k !== CACHE && k !== SDK_CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.href.startsWith(SDK)) return e.respondWith((async () => {
    const cache = await caches.open(SDK_CACHE), saved = await cache.match(url.href);
    if (saved) return saved;
    const res = await fetch(e.request);
    if (res.ok) await cache.put(url.href, res.clone());
    return res;
  })());
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(e.request, { cache: 'no-cache', signal: AbortSignal.timeout(5000) });
      if (res.ok) await cache.put(url.origin + url.pathname, res.clone());
      return res;
    } catch (err) {
      const saved = await cache.match(url.origin + url.pathname);
      if (saved) return saved;
      throw err;
    }
  })());
});
