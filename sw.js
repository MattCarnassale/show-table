/* Keeps a full copy of the app on the phone, so it opens with no signal. A new version waits until the app asks for it. */
const NAME = 'show-427998433b', FILES = ["./","app.js","camera.js","data.js","icon.png","index.html","logic.js","match.js","prices.js","scan-worker.js","scan.js","style.css","prices.74c4e49608.bin","scan.01a752ed34.bin"];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('show-') && n !== NAME).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'use') self.skipWaiting(); });
/* Card pictures: kept once shown, so they also appear with no signal. The oldest go when there are over 4,000. */
const PICS = 'card-pictures', MOST = 4000;
async function picture(req) {
  const c = await caches.open(PICS), old = await c.match(req); if (old) return old;
  const r = await fetch(req);
  if (r.ok) { try { await c.put(req, r.clone()); if (Math.random() < .02) { const k = await c.keys(); for (const x of k.slice(0, Math.max(0, k.length - MOST))) await c.delete(x); } } catch { /* full: show it without keeping it */ } }
  return r;
}
self.addEventListener('fetch', e => {
  if (e.request.method === 'GET' && e.request.url.startsWith('https://assets.tcgdex.net/')) return e.respondWith(picture(e.request));
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(NAME).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
