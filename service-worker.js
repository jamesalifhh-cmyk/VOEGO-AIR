const CACHE_NAME = "voego-air-shell-v3";
const APP_SHELL = [
  "/",
  "/index.html",
  "/destinos.html",
  "/viagens.html",
  "/ofertas.html",
  "/digital.html",
  "/guias.html",
  "/sobre.html",
  "/privacidade.html",
  "/termos.html",
  "/404.html",
  "/manifest.webmanifest",
  "/assets/voego-app-icon.svg",
  "/assets/voego-visual.css"
];
const OFFLINE_FALLBACK = "/index.html";

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith("voego-air-shell-") && key !== CACHE_NAME).map(key => caches.delete(key))
  )));
  self.clients.claim();
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  // The administration area must always be served by the network, never cached.
  if (url.pathname === "/admin" || url.pathname === "/admin.html") {
    event.respondWith(fetch(request));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response && response.ok) await cache.put(request, response.clone());
        return response;
      } catch {
        return await cache.match(request) || await cache.match(url.pathname) || await cache.match(OFFLINE_FALLBACK) || Response.error();
      }
    })());
    return;
  }

  if (url.pathname.startsWith("/assets/") || url.pathname === "/manifest.webmanifest") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok) await cache.put(request, response.clone());
        return response;
      } catch {
        return Response.error();
      }
    })());
  }
});
