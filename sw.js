const CACHE_NAME = "central-evaluation-v77";
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css?v=58",
  "./app.js?v=46",
  "./auth.js?v=43",
  "./api.js",
  "./data.js",
  "./storage.js",
  "./manifest.webmanifest",
  "./icons/icon.svg",
  "./Images/PROJECT-LOGO.png",
  "./Images/CU.png"
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // The API is never cached or intercepted. Its responses are per-session —
  // /api/auth/me carries the signed-in role — so a cached reply replayed after
  // sign-in reported the previous role and bounced the faculty portal back to
  // the student portal. Letting these requests reach the network also means an
  // authentication header change is never served a stale body.
  if (url.pathname.startsWith("/api/")) return;

  // Navigations and code (JS/CSS/HTML) are network-first so a redeploy is never
  // masked by a stale cache — a stale module would break the ES-module imports.
  // Everything still falls back to the cache when the network is unavailable.
  const isCode = /\.(?:js|mjs|css|html)$/i.test(url.pathname) || ["script", "style", "worker"].includes(request.destination);
  if (request.mode === "navigate" || isCode) {
    event.respondWith(fetch(request).then(response => {
      if (response && response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      }
      return response;
    }).catch(() => caches.match(request).then(cached => cached || (request.mode === "navigate" ? caches.match("./index.html") : Response.error()))));
    return;
  }

  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
    }
    return response;
  })));
});

self.addEventListener("sync", event => {
  if (event.tag === "sync-evaluations") {
    event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(clients => {
      for (const client of clients) client.postMessage({ type: "SYNC_EVALUATIONS" });
    }));
  }
});

self.addEventListener("message", event => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});
