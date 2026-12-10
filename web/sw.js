// Service worker: caché del "app shell" + notificaciones push.
// Los datos de Supabase NO se cachean: la app nunca muestra datos viejos como si fueran actuales.
const VERSION = "v52";
const SHELL = [
  "./", "index.html", "config.js", "manifest.webmanifest", "css/app.css",
  "js/app.js", "js/api.js", "js/util.js", "js/confetti.js", "js/whistle.js", "js/waiting.js", "js/lock.js", "js/music.js", "js/tap.js", "js/i18n.js", "js/ring.js", "js/core.js", "js/title.js", "js/nova.js", "js/nova-data.js", "js/nova-chart.js", "js/nova-sfx.js", "js/nova-engine.js", "js/radar.js", "audio/musica.m4a", "js/push.js", "js/stats-math.js",
  "js/views/parlay.js", "js/views/detail.js", "js/views/live.js", "js/views/analysis.js",
  "js/views/history.js", "js/views/stats.js", "js/views/settings.js",
  "img/deportistas.webp", "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return; // API e imágenes externas: red directa
  // Red primero (para recibir actualizaciones), caché si no hay conexión.
  e.respondWith(
    // cache: "no-cache" → revalida siempre con el servidor (GitHub Pages manda max-age=600 y si no
    // el iPhone podría seguir 10 min con la versión anterior).
    fetch(e.request, { cache: "no-cache" }).then((res) => {
      const copy = res.clone();
      if (res.ok) caches.open(VERSION).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match("index.html")))
  );
});

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  const title = d.title || "Parlay IA";
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || "Tu parlay de hoy está listo.",
    icon: "icons/icon-192.png",
    badge: "icons/icon-192.png",
    tag: d.tag || "parlay",
    renotify: true, // con la misma etiqueta, avisar de nuevo en vez de sustituir en silencio
    data: { url: d.url || "./#/parlay" },
    vibrate: [120, 60, 120], // ignorado en iOS
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = new URL(e.notification.data?.url || "./#/parlay", self.registration.scope).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) { if ("focus" in c) { await c.navigate(target).catch(() => {}); return c.focus(); } }
    return self.clients.openWindow(target);
  })());
});
