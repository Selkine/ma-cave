
const CACHE_NAME = "ma-cave-selkine-v2";

const FILES_TO_CACHE = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js"
];

// Installation : enregistrer les fichiers essentiels.
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(FILES_TO_CACHE);
    })
  );

  self.skipWaiting();
});

// Activation : supprimer uniquement les anciens caches de Ma Cave.
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys => {
      const oldMaCaveCaches = keys.filter(key =>
        key === "ma-cave-v1" ||
        key.startsWith("ma-cave-selkine-")
      );

      return Promise.all(
        oldMaCaveCaches.map(key => caches.delete(key))
      );
    })
  );

  self.clients.claim();
});

// Utilisation : servir les fichiers enregistrés si nécessaire.
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);

  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request).then(cachedResponse => {
      if (cachedResponse) return cachedResponse;

      return fetch(event.request).then(response => {
        if (response.ok) {
          const copy = response.clone();

          caches.open(CACHE_NAME).then(cache => {
            cache.put(event.request, copy);
          });
        }

        return response;
      });
    })
  );
});
