/* Makes the app open without internet. Raise the number with every new version. */
const CACHE = 'yomit-12';
const FILES = ['./', 'style.css', 'app.js', 'team.js', 'demo.js', 'pay.js', 'manifest.webmanifest', 'start.json', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-android-192.png', 'icon-android-512.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  /* Other apps live on this address too, so only our own old copies are removed. */
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('yomit-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })) || fetch(e.request)));
});
