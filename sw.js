/* Keeps a full copy of the app on the phone, so it opens with no signal. A new version waits until the app asks for it. */
const NAME = 'show-72382484a0', FILES = ["./","app.js","camera.js","data.js","icon.png","index.html","logic.js","match.js","prices.js","scan-worker.js","scan.js","style.css","prices.581415debe.bin","scan.01a752ed34.bin"];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('show-') && n !== NAME).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'use') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(NAME).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
