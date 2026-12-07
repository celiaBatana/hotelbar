// Service worker minimal : l'appli s'ouvre même sans réseau (les données, elles, viennent du cache Firestore)
const C = "hb-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));
const put = (r, res) => { const cp = res.clone(); caches.open(C).then((c) => c.put(r, cp)); return res; };
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (r.mode === "navigate") {
    e.respondWith(fetch(r).then((res) => put("/", res)).catch(() => caches.match("/")));
    return;
  }
  const immutable = (u.origin === location.origin && u.pathname.startsWith("/static/")) || u.hostname === "fonts.googleapis.com" || u.hostname === "fonts.gstatic.com";
  if (immutable) e.respondWith(caches.match(r).then((h) => h || fetch(r).then((res) => put(r, res))));
});
