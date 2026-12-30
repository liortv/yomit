/* Makes the app open without internet. Raise both numbers with every new version.
   The folder next/ holds a version that only the dev has. It keeps its own copy, so neither one touches the files of the other.
   The folder try/ is the second icon of the dev, for the test user, and has its own copy too.
   The folder old/ holds older versions for a day with a problem. They always come from the internet. */
const NEXT = self.registration.scope.endsWith('/next/'), TRY = self.registration.scope.endsWith('/try/'), CACHE = NEXT ? 'yomitnext-26' : TRY ? 'yomittry-26' : 'yomit-26';
const FILES = ['./', 'style.css', 'app.js', 'team.js', 'demo.js', 'pay.js', ...(NEXT ? [] : ['manifest.webmanifest']), 'start.json', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-android-192.png', 'icon-android-512.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  /* Other apps live on this address too, so only our own old copies are removed. */
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE.replace(/\d+$/, '')) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
/* A notice from the server. Every one has to be shown, or the phone stops letting them in. */
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data.json(); } catch { /* shown without details */ }
  e.waitUntil(self.registration.showNotification(d.title || 'יומית', { body: d.body || 'יש משהו חדש ביומית.', icon: 'icon-192.png', badge: 'icon-192.png', lang: 'he', dir: 'rtl', tag: d.id ? `yomit-${d.id}` : undefined }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => { const here = list.find((c) => c.url.startsWith(self.registration.scope)); return here ? here.focus() : self.clients.openWindow(self.registration.scope); }));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope) || /^(next|try|old)\//.test(e.request.url.slice(self.registration.scope.length))) return;
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })) || fetch(e.request)));
});
