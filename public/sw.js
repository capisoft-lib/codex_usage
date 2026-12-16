const CACHE_PREFIX = "codex-usage-shell-";
const CACHE_NAME = `${CACHE_PREFIX}v48-recorded-subscription-usage`;
const SHELL_ASSETS = [
  "./annual-recap-data.js",
  "./annual-recap-ui.js",
  "./annual-recap.css",
  "./api-pricing.js",
  "./app.js",
  "./notification-ui.js",
  "./notification-text.js",
  "./notification-rules.js",
  "./notification-center.js",
  "./notification-center.css",
  "./conversation-title.js",
  "./credit-balance.js",
  "./page-data.js",
  "./storage-fetch.js",
  "./date-range.js",
  "./icon-180.png",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png",
  "./icon.svg",
  "./index.html",
  "./manifest.webmanifest",
  "./mini.html",
  "./mini.js",
  "./mini-data.js",
  "./mini.css",
  "./project-identity.js",
  "./project-allocation.js",
  "./subscription-cost.js",
  "./pricing-catalog.js",
  "./pricing-ui.js",
  "./quota-forecast.js",
  "./forecast-goals.js",
  "./html-to-image.js",
  "./html-to-image-LICENSE.txt",
  "./reset-deadlines.js",
  "./quota-display.js",
  "./quota-data.js",
  "./quota-periods.js",
  "./quota-plans.js",
  "./styles.css",
  "./themes.js",
  "./palettes.css",
  "./theme-sync.js",
  "./translations.js",
  "./usage-pricing.js",
  "./visualization.js",
  "./web-share-polyfill.js",
  "./web-share-polyfill-style.js",
  "./web-share-polyfill-LICENSE.txt",
].map((asset) => new URL(asset, self.location).toString());

const NAVIGATION_ASSETS = new Map([
  [new URL("./", self.location).pathname, new URL("./index.html", self.location).href],
  [new URL("./index", self.location).pathname, new URL("./index.html", self.location).href],
  [new URL("./mini", self.location).pathname, new URL("./mini.html", self.location).href],
]);

async function reportTest(id, shown) {
  for (const delay of [0, 500, 1500]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    const response = await fetch("/api/notifications", {
      method: "POST", credentials: "same-origin", redirect: "error", cache: "no-store",
      headers: { "X-Codex-Notifications": "1", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "pushReceipt", id, shown }),
    });
    if (response.status !== 409) return;
  }
}

async function receivePush(data) {
  const { title = "Codex Usage", body, silent, tag, testReceipt } = data.json();
  let shown = false;
  try {
    await self.registration.showNotification(title, { body, silent, tag, icon: "./icon-192.png" });
    shown = true;
  } finally {
    // Test only. The browser accepting the display request does not prove a human saw it.
    if (testReceipt && tag) await reportTest(tag, shown).catch(() => {});
  }
}
self.addEventListener("push", event => event.waitUntil(receivePush(event.data)));
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(new URL("./#quota", self.location).href));
});

self.addEventListener("install", (event) => {
  // A transient failure caching an optional asset must not block Web Push.
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS))
    .catch(error => {
      // On upgrade preserve the working offline shell until a complete install.
      if (self.registration?.active) throw error;
    }));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin || requestUrl.pathname.includes("/api/")) return;

  const shellUrl = SHELL_ASSETS.find((asset) => new URL(asset).pathname === requestUrl.pathname)
    || (request.mode === "navigate" ? NAVIGATION_ASSETS.get(requestUrl.pathname) : null);
  if (!shellUrl) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const cachedResponse = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(shellUrl, cachedResponse)));
        }
        return response;
      })
      .catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return await cache.match(shellUrl) || Response.error();
      }),
  );
});
