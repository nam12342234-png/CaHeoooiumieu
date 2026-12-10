/* Couple Study Hub: versioned static asset cache. Firestore data is cached by its own IndexedDB layer. */
const CACHE_NAME = "couple-study-hub-static-v1";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./js/store.js",
  "./js/personal.js",
  "./js/shared.js",
  "./js/timegrid.js",
  "./js/arena.js",
  "./assets/app-logo.png",
  "./assets/cat-cloud.webp",
  "./assets/couple-portrait.webp",
  "./assets/couple-study-banner.webp",
  "./assets/shark-mascot.webp",
  "./assets/trophy-arena.webp"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(APP_SHELL.map(async path => {
      try { await cache.add(path); } catch (error) { console.warn("Cache skipped:", path, error); }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith("couple-study-hub-") && name !== CACHE_NAME).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request);
        const cache = await caches.open(CACHE_NAME);
        cache.put("./index.html", fresh.clone());
        return fresh;
      } catch {
        return (await caches.match(request)) || (await caches.match("./index.html"));
      }
    })());
    return;
  }
  if (/\.(?:js|css|png|webp|svg|json)$/i.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      const network = fetch(request).then(response => {
        if (response && response.ok) cache.put(request, response.clone());
        return response;
      }).catch(() => null);
      return cached || await network || Response.error();
    })());
  }
});
