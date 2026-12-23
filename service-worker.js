const CACHE_NAME = "ma-cave-selkine-v4";

const FILES_TO_CACHE = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./recherche-avancee.js",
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
        key !== CACHE_NAME &&
        (key === "ma-cave-v1" ||
         key.startsWith("ma-cave-selkine-"))
      );

      return Promise.all(
        oldMaCaveCaches.map(key => caches.delete(key))
      );
    })
  );

  self.clients.claim();
});

// Vérification manuelle des fichiers disponibles en ligne.
self.addEventListener("message", event => {
  if (event.data?.type !== "CHECK_FOR_UPDATES") return;

  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE_NAME);
      let updated = false;

      for (const file of FILES_TO_CACHE) {
        const url = new URL(file, self.registration.scope);
        const response = await fetch(url, { cache: "no-store" });

        if (!response.ok) {
          throw new Error("Téléchargement impossible : " + file);
        }

        const cached = await cache.match(url);

        const newContent = await response.clone().text();
        const oldContent = cached ? await cached.text() : null;

        if (newContent !== oldContent) {
          await cache.put(url, response.clone());
          updated = true;
        }
      }

      event.source?.postMessage({
        type: "UPDATE_RESULT",
        updated
      });
    } catch (error) {
      event.source?.postMessage({
        type: "UPDATE_ERROR"
      });
    }
  })());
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
