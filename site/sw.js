// Opens the app with no connection. Own files: the network first (4 s), then the last copy. Font files: the copy first
const NAME = "today-1", SHELL = ["./", "manifest.webmanifest", "icon-180.png", "icon-192.png", "data.json"], FONT = "https://cdn.jsdelivr.net/npm/pretendard@";
self.addEventListener("install", e => e.waitUntil(caches.open(NAME).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const r = e.request, own = r.url.startsWith(self.registration.scope); if (r.method !== "GET" || !(own || r.url.startsWith(FONT))) return;
  const key = r.mode === "navigate" ? "./" : r;
  const load = async () => { const a = await fetch(r); if (a.ok) { const copy = a.clone(); e.waitUntil(caches.open(NAME).then(c => c.put(key, copy))); } return a; };
  e.respondWith((async () => {
    const old = await caches.match(key); if (!own) return old || load();
    const net = load(); if (!old) return net;
    return Promise.race([net.catch(() => old), new Promise(ok => setTimeout(() => ok(old), 4000))]);
  })());
});