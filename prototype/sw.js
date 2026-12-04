const CACHE_NAME = "matapay-admin-shell-v1";
const APP_SHELL = "./";

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.add(new Request(APP_SHELL, { cache: "reload" })))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key.startsWith("matapay-admin-shell-") && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);

  // Le cache est réservé à la page de l'application; aucune API ni donnée métier n'est mise en cache.
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode !== "navigate") return;

  // Ne pas confondre la page d’acceptation d’invitation avec le shell du portail.
  const appUrl = new URL("./", self.registration.scope);
  if (url.pathname !== appUrl.pathname) return;

  event.respondWith(
    fetch(request, { cache: "no-store" })
      .then(async response => {
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(APP_SHELL, response.clone());
        }
        return response;
      })
      .catch(async () => (await caches.match(APP_SHELL)) || Response.error())
  );
});
