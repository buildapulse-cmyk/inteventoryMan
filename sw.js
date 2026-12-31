/* Opens the site from the copy on the device, so it starts at once, also without internet.
   VERSION changes with every release (node release.js). The browser then fetches the whole new set in the
   background, and the page switches to it when nobody is in the middle of something. */
const VERSION = '672e7e1397';
const CACHE = 'inventory-man-files-' + VERSION;
// Google's Firebase code. The version is in the address, so a saved copy never goes stale.
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/', SDK_CACHE = 'inventory-man-sdk-13.5.1';
const FILES = ['./', 'style.css', 'logic.js', 'xlsx.js', 'cloud.js', 'welcome.js', 'app.js', 'manifest.webmanifest', 'icons/logo.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(FILES.map(async (f) => {
      const res = await fetch(`${f}?v=${VERSION}`, { cache: 'reload' });
      if (!res.ok) throw new Error(f);
      await cache.put(new URL(f, self.location).href, res);
    }));
  })());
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
  const key = url.origin + url.pathname.replace(/index\.html$/, '');
  e.respondWith(caches.open(CACHE).then((c) => c.match(key)).then((saved) => saved || fetch(e.request)));
});
