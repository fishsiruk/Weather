/* Weather Dashboard service worker (v1.4.6).
 *
 * IMPORTANT: on GitHub Pages these files must ALL sit BESIDE
 * each other in the repository root (not inside assets/):
 *   index.html  manifest.webmanifest  sw.js
 *   icon-192.png  icon-512.png  fuel-snapshot.json
 * plus .github/workflows/fuel-snapshot.yml, which refreshes
 * fuel-snapshot.json (UK / Quebec / Canada / Taiwan / Hong Kong prices) every
 * 3 hours; the petrol page reads it same-origin.
 * A service worker can only control pages at or below its own
 * folder, and Chrome refuses to install ("This app cannot be
 * installed") if the manifest, icons or service worker are
 * missing — upload all five to the root, not into assets/.
 *
 * Update behaviour: page navigations are network-first, so a newly
 * published index.html is picked up on the next online open and the
 * offline copy is refreshed at the same time. Static assets are
 * stale-while-revalidate. Old caches are deleted on activation.
 * Settings, shortcut places and birthdays live in localStorage,
 * which cache updates never touch, so updating keeps user data.
 *
 * Bump CACHE_VERSION whenever index.html is republished with a new
 * app version so the "new version ready" prompt fires.
 */
const CACHE_VERSION = "weather-v1.4.6";
const CORE = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(CORE))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_VERSION)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // Forecasts and place names always come live from Open-Meteo /
  // OpenStreetMap; only this site's own files are cached.
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    // Network-first: a republished index.html shows on the next
    // online open; offline, the last good copy opens instead.
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches
            .open(CACHE_VERSION)
            .then((cache) => cache.put("./index.html", copy));
          return response;
        })
        .catch(() =>
          caches
            .match("./index.html", { ignoreSearch: true })
            .then((cached) => cached || caches.match("./")),
        ),
    );
    return;
  }

  if (url.pathname.endsWith("/fuel-snapshot.json")) {
    // Petrol snapshot: network-first so the 3-hourly GitHub Actions
    // update shows promptly; offline, the last snapshot still opens.
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches
              .open(CACHE_VERSION)
              .then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request, { ignoreSearch: true })),
    );
    return;
  }

  // Same-origin assets (icons, manifest, rain-map runtime):
  // serve the cached copy immediately, refresh it in the background.
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches
              .open(CACHE_VERSION)
              .then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
