// Offline support.
// The app's own files are always fetched fresh first, so a new deploy never mixes with old cached code.
// The saved copy is used only when the network is unavailable. API answers are never cached.
const VERSION = "arcasa-v50";
const SHELL = [
  "/", "/index.html", "/css/app.css",
  "/js/app.js", "/js/api.js", "/js/homes.js", "/js/i18n.js", "/js/catalog.js", "/js/geometry.js", "/js/sample.js", "/js/scanner.js", "/js/models.js", "/js/sounds.js", "/js/finish.js", "/js/finishdlg.js", "/js/preview.js", "/js/roomplan.js", "/js/nativescan.js", "/js/look.js", "/js/ideas.js", "/js/measure.js", "/js/measuretools.js", "/js/delivery.js", "/js/xrtool.js", "/js/measurexr.js", "/js/walk.js", "/js/room3d.js", "/js/roomwalk.js", "/js/xrsession.js", "/js/walkxr.js", "/js/meshpack.js", "/js/autoscan.js", "/js/brand.js", "/js/route.js", "/js/fitwhy.js", "/js/theme.js",
  "/vendor/three.min.js", "/js/three-load.js", "/img/welcome-room.webp",
  "/fonts/alexandria-latin.woff2", "/fonts/alexandria-latin-ext.woff2", "/fonts/alexandria-arabic.woff2",
  "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const save = (req, res) => {
  if (res && (res.ok || res.type === "opaque")) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
  return res;
};

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === location.origin;
  if (sameOrigin && url.pathname.startsWith("/api/")) return;

  // Pages and the app's own code (the 3D library included): network first, saved copy when offline.
  // Arcasa loads nothing from other sites, so anything else goes straight to the network.
  if (req.mode === "navigate" || sameOrigin) {
    e.respondWith(
      fetch(req, { cache: "no-cache" })
        .then((res) => save(req, res))
        .catch(() => caches.match(req).then((hit) => hit || (req.mode === "navigate" ? caches.match("/index.html") : Response.error())))
    );
  }
});
