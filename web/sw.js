// La app se retiró: este archivo quita del teléfono lo que dejó guardado la versión anterior.
// Las cachés se comparten con Stats IA (mismo dominio): solo se borran las de aquí, que se llamaban v1, v2…
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (/^v\d+$/.test(k)) await caches.delete(k);
  const open = await self.clients.matchAll({ type: "window" });
  await self.registration.unregister();
  for (const c of open) c.navigate("./").catch(() => {});
})()));
