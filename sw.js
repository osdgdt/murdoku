// The old site (osdgdt.github.io/murdoku) has moved to osdgdt.github.io/sleuthary. A browser that installed the old service worker
// asks for this file at the same address: this version empties the old caches, removes itself and reloads the open pages, which
// then land on the redirect.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) await caches.delete(key);
      await self.registration.unregister();
      for (const client of await self.clients.matchAll({ type: "window" })) client.navigate(client.url);
    })()
  );
});
