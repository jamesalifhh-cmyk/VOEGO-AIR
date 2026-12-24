const CACHE_NAME = "voego-air-shell-v5";
const APP_FILES = [
  "./",
  "index.html",
  "destinos.html",
  "viagens.html",
  "ofertas.html",
  "digital.html",
  "guias.html",
  "sobre.html",
  "privacidade.html",
  "termos.html",
  "404.html",
  "manifest.webmanifest",
  "assets/voego-app-icon.svg",
  "assets/voego-visual.css"
];

const APP_URLS = APP_FILES.map(path => new URL(path, self.registration.scope).href);
const OFFLINE_FALLBACK = new URL("index.html", self.registration.scope).href;
const ADMIN_URLS = new Set([
  new URL("admin.html", self.registration.scope).pathname,
  new URL("admin", self.registration.scope).pathname
]);
const ASSET_PREFIX = new URL("assets/", self.registration.scope).pathname;
const MANIFEST_PATH = new URL("manifest.webmanifest", self.registration.scope).pathname;

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(key => key.startsWith("voego-air-shell-") && key !== CACHE_NAME)
        .map(key => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  const scopeUrl = new URL(self.registration.scope);

  if (
    request.method !== "GET" ||
    url.origin !== scopeUrl.origin ||
    !url.pathname.startsWith(scopeUrl.pathname)
  ) return;

  // The administration area must always be served by the network, never cached.
  if (ADMIN_URLS.has(url.pathname)) {
    event.respondWith(fetch(request));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        return await cache.match(request) ||
          await cache.match(url.href) ||
          await cache.match(OFFLINE_FALLBACK) ||
          Response.error();
      }
    })());
    return;
  }

  if (url.pathname.startsWith(ASSET_PREFIX) || url.pathname === MANIFEST_PATH) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;

      try {
        const response = await fetch(request);
        if (response && response.ok) {
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        return Response.error();
      }
    })());
  }
});
