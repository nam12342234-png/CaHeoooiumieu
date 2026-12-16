/* Couple Study Hub · PWA shell cache + notification display hooks. */
const CACHE_NAME = "couple-study-hub-static-v9-arena-question-types-fullscreen-pairs";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./js/store.js",
  "./js/personal.js",
  "./js/shared.js",
  "./js/timegrid.js",
  "./js/arena.js",
  "./assets/app-logo.svg",
  "./assets/app-icon-192.png",
  "./assets/app-icon-512.png",
  "./assets/favicon-64.png",
  "./assets/apple-touch-icon.png",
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
        if (fresh && fresh.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put("./index.html", fresh.clone());
        }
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

// Generic Web Push payload support. A real sender/subscription is still required.
self.addEventListener("push", event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; }
  catch { payload = { body: event.data ? event.data.text() : "Bạn có cập nhật mới." }; }
  const title = payload.title || payload.notification?.title || "Couple Study Hub";
  const options = {
    body: payload.body || payload.notification?.body || "Bạn có cập nhật mới trong không gian học tập.",
    icon: "./assets/app-icon-192.png",
    badge: "./assets/app-icon-192.png",
    tag: payload.tag || "csh-web-push",
    data: { url: payload.url || payload.data?.url || "./index.html" }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const rawUrl = event.notification.data?.url || "./index.html";
  event.waitUntil((async () => {
    const targetUrl = new URL(rawUrl, self.registration.scope).href;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.registration.scope) && "focus" in client) {
        await client.focus();
        if ("navigate" in client && client.url !== targetUrl) await client.navigate(targetUrl);
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(targetUrl);
  })());
});
