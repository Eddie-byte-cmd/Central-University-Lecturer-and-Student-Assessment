const CACHE_NAME = "central-evaluation-v35";
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css?v=56",
  "./app.js?v=21",
  "./api.js",
  "./data.js",
  "./storage.js",
  "./manifest.webmanifest",
  "./icons/icon.svg",
  "./Images/PROJECT-LOGO.png"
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
  // API responses are per-session (see the role in /api/auth/me), so they are
  // never cached — a cached reply replayed after sign-in reported the previous
  // role and bounced the faculty portal back to the student portal.
  if (url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then(response => {
      const copy = response.clone();
      caches.open(CACHE_NAME).then(cache => cache.put("./index.html", copy));
      return response;
    }).catch(() => caches.match("./index.html")));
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
