// Fitiko service worker: uygulama kabuğunu önbelleğe alır (hızlı açılış, ana ekrana eklenebilir PWA).
// Google Apps Script API istekleri farklı kaynakta olduğu için önbelleğe alınmaz; veriler her zaman canlıdır.
const CACHE = "fitiko-v4"; // sürüm değişince eski ikon/dosyalar temizlenir
const CORE = ["./", "./index.html", "./manifest.webmanifest", "./icon.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;

  // Sayfa istekleri: önce ağ (güncel sürüm); ağ 2.5 sn içinde yanıt vermezse veya yoksa önbellekteki sayfa
  if (req.mode === "navigate") {
    const network = fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
      return res;
    });
    const fallback = () => caches.match(req).then((r) => r || caches.match("./index.html") || caches.match("./"));
    const timeout = new Promise((resolve) => setTimeout(() => fallback().then((r) => r && resolve(r)), 2500));
    e.respondWith(Promise.race([network.catch(() => fallback()), timeout]).then((r) => r || network));
    return;
  }

  // Statik dosyalar (JS/CSS/ikon): önce önbellek, yoksa ağdan al ve sakla
  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
    )
  );
});
