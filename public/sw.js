// Fitiko service worker: uygulama kabuğunu önbelleğe alır (hızlı açılış, ana ekrana eklenebilir PWA).
// Google Apps Script API istekleri farklı kaynakta olduğu için önbelleğe alınmaz; veriler her zaman canlıdır.
const CACHE = "fitiko-v5"; // sürüm değişince eski ikon/dosyalar temizlenir
const CORE = ["./", "./manifest.webmanifest", "./icon.svg"];

self.addEventListener("install", (e) => {
  // Tek tek eklenir: biri bulunamazsa (ör. 404) kurulum yine de tamamlanır
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(CORE.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;

  // Sayfa istekleri: her zaman ağdan (güncel sürüm). Önbellekteki sayfa yalnızca internet yokken kullanılır.
  // (Ağ yavaşsa eski sayfayı açmak, yeni yayından sonra sunucuda artık olmayan eski dosyaları isteyip çökmeye yol açar.)
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put("./", copy));
          }
          return res;
        })
        .catch(() => caches.match("./").then((r) => r || Response.error()))
    );
    return;
  }

  // Statik dosyalar: yalnızca içerik adlı (hash'li) Next dosyaları ve ikonlar önbelleğe alınır; önce önbellek
  const path = new URL(req.url).pathname;
  if (!path.startsWith("/_next/static/") && !/\.(png|svg|webmanifest)$/.test(path)) return;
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
