/*
 * The dashboard's service worker. It does ONE thing: when a dashboard or sign-in page is
 * opened without a connection, it shows /offline.html instead of the browser's error page.
 *
 * It stores no pages, no API answers and no user data, on purpose: the numbers here must
 * always be live, and several people may share a device. Everything else (API calls,
 * uploads, videos, station kiosks, public links) goes to the network untouched.
 *
 * Changed offline.html? Raise the number in CACHE, or devices keep the old copy.
 */
const CACHE_PREFIX = "area14-offline-";
const CACHE = `${CACHE_PREFIX}v1`;
const OFFLINE_URL = "/offline.html";
const APP_PAGE = /^\/(?:[a-z]{2}\/)?(?:dashboard|auth)(?:\/|$)/;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: "reload" })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Only this worker's own old copies: the stations keep their media in caches of their own.
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE).map((name) => caches.delete(name)));
      // The browser asks for the page while the worker wakes up, so opening a page is not slower.
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })(),
  );
});

async function openPage(event) {
  try {
    return (await event.preloadResponse) || (await fetch(event.request));
  } catch {
    return (await caches.match(OFFLINE_URL)) || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.mode !== "navigate" || request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !APP_PAGE.test(url.pathname)) return;
  event.respondWith(openPage(event));
});
