import { enableFixtureMode, isConfigured, isFixtureMode, getSourcesStatus } from "./api.js";
import { esc, ago } from "./util.js";
import { renderParlay } from "./views/parlay.js";
import { setArenaMode } from "./waiting.js";
import { mountNova } from "./nova.js";
import { renderDetail } from "./views/detail.js";
import { renderLive } from "./views/live.js";
import { renderAnalysis } from "./views/analysis.js";
import { renderHistory } from "./views/history.js";
import { renderStats } from "./views/stats.js";
import { renderSettings } from "./views/settings.js";
import { ensureUnlocked, relock, askSettingsPin, settingsUnlocked, relockSettings } from "./lock.js";
import * as music from "./music.js";
import { tap } from "./tap.js";
import { L, applyStaticTexts } from "./i18n.js";
import { isStandalone } from "./push.js";

// iOS 26, app instalada: el iPhone deja un hueco bajo la pantalla útil (fallo de WebKit) que ya hace de margen inferior.
// Si existe, quitamos el margen de seguridad de abajo para que la barra de pestañas baje lo máximo posible.
const fixIosGap = () => document.documentElement.classList.toggle("ios-gap",
  isStandalone() && innerHeight > innerWidth && screen.height - innerHeight > 20);
fixIosGap(); addEventListener("resize", fixIosGap);

const view = document.getElementById("view");
// El contenido se desplaza dentro de #scroller: la página no se mueve, así la barra de abajo queda quieta
const scroller = document.getElementById("scroller") || document.scrollingElement;
window.__scroller = scroller;

// Tema (oscuro por defecto)
// v43: el diseño blanco (cristal estilo Apple) pasa a ser el normal; se aplica una vez aunque antes se hubiera elegido oscuro
// Modo oscuro activado por defecto (una vez para todos); luego cada persona lo cambia en Configuración
if (!localStorage.getItem("dark61")) { localStorage.setItem("theme", "dark"); localStorage.setItem("dark61", "1"); }
const theme = localStorage.getItem("theme") || "dark";
document.documentElement.dataset.theme = theme;

const ROUTES = {
  parlay: renderParlay,
  live: renderLive,
  analysis: renderAnalysis,
  history: renderHistory,
  wins: (el, _a, alive) => renderHistory(el, "wins", alive),
  losses: (el, _a, alive) => renderHistory(el, "losses", alive),
  stats: renderStats,
  settings: renderSettings,
  pred: renderDetail,
  demo: renderParlay,   // demostración del núcleo 3D (misma pantalla del parlay con el anillo v2)
};

let renderToken = 0;
let lastRoute = "#/parlay";
async function route(silent = false) {
  const [, name = "parlay", arg] = (location.hash || "#/parlay").split("/");
  const fn = ROUTES[name] || renderParlay;
  setArenaMode(name === "demo" ? "demo" : "v2");
  // NOVA (búsqueda y análisis) siempre a mano en la pantalla principal: en el anillo o flotando sobre la barra (CSS)
  document.body.dataset.route = name;
  mountNova(document.body, true);
  // Configuración protegida con su propio PIN (engranaje). Si se cancela, se vuelve a donde estaba.
  if (name === "settings" && !settingsUnlocked()) {
    const token = ++renderToken;
    const ok = await askSettingsPin();
    if (token !== renderToken) return;
    if (!ok) {
      const back = lastRoute.startsWith("#/settings") ? "#/parlay" : lastRoute;
      history.replaceState(null, "", back);
      return route();
    }
  }
  // Al salir de Configuración se vuelve a cerrar: el PIN se pide cada vez que se toca el engranaje.
  if (name !== "settings") { lastRoute = location.hash || "#/parlay"; relockSettings(); }
  const nav = name === "wins" || name === "losses" ? "history" : name === "pred" ? "" : name;
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("active", a.dataset.nav === nav));
  const token = ++renderToken;
  const keepY = scroller.scrollTop;
  view.classList.toggle("quiet", silent);  // la recarga de cada minuto no repite las animaciones de entrada
  if (!silent) view.innerHTML = `<div class="skeleton"></div><div class="skeleton"></div>`;
  try {
    await fn(view, arg, () => token === renderToken);
  } catch (e) {
    if (token !== renderToken) return;
    console.error(e);
    view.innerHTML = `<div class="notice err">${L("No se pudo cargar esta sección", "Could not load this section")}: ${esc(e.message)}</div>`;
  }
  if (token !== renderToken) return;
  if (silent) scroller.scrollTop = keepY;
  else { view.focus({ preventScroll: true }); scroller.scrollTop = 0; }
}

/** Línea de estado en la cabecera: resume si las fuentes están al día. */
async function refreshStatus() {
  const el = document.getElementById("data-status");
  if (!isConfigured() && !isFixtureMode()) {
    el.innerHTML = `<span class="dot" style="background:var(--text-3)"></span> ${L("Backend no conectado", "Backend not connected")}`;
    return;
  }
  try {
    const rows = await getSourcesStatus();
    if (!rows?.length) { el.innerHTML = `<span class="dot" style="background:var(--yellow)"></span> ${L("Sin datos de fuentes todavía", "No source data yet")}`; return; }
    const down = rows.filter((r) => !r.ok);
    const latest = rows.map((r) => r.last_success).filter(Boolean).sort().pop();
    el.innerHTML = down.length
      ? `<span class="dot" style="background:var(--yellow)"></span> ${L(`${down.length} fuente(s) con problemas`, `${down.length} source(s) with problems`)}`
      : `<span class="dot" style="background:var(--green)"></span> ${L("Fuentes OK", "Sources OK")} · ${esc(ago(latest))}`;
  } catch (e) {
    el.innerHTML = `<span class="dot" style="background:var(--red)"></span> ${esc(e.message)}`;
  }
}

// Música de fondo (la pista del usuario, en bucle). Empieza al abrirse las puertas; botón 🔊 para silenciarla.
const SPEAKER_ON = `<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path fill="currentColor" d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.6 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="1.9" fill="none" stroke-linecap="round"/></svg>`;
const SPEAKER_OFF = `<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path fill="currentColor" d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 9.5l5 5m0-5-5 5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`;
function setupMusic() {
  const btn = document.getElementById("music-btn");
  const paint = () => {
    const on = music.isEnabled();
    btn.innerHTML = on ? SPEAKER_ON : SPEAKER_OFF;
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", String(on));
    btn.setAttribute("aria-label", on ? L("Silenciar la música de fondo", "Mute background music") : L("Activar la música de fondo", "Turn on background music"));
  };
  paint();
  btn.addEventListener("click", () => { music.setEnabled(!music.isEnabled()); paint(); });
  // iOS solo permite audio tras un toque: cada toque «despierta» el audio (sin sonar todavía)
  for (const ev of ["touchend", "click", "keydown"]) document.addEventListener(ev, music.prime, { capture: true, passive: true });
  window.addEventListener("app-unlocked", () => music.start());
}

// Sin zoom con los dedos en el teléfono: iOS ignora «user-scalable=no», así que se cortan sus gestos.
function blockZoom() {
  for (const ev of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  document.addEventListener("touchmove", (e) => { if (e.touches.length > 1 || (e.scale && e.scale !== 1)) e.preventDefault(); }, { passive: false });
  // El doble toque ya no hace zoom: lo impide «touch-action: pan-x pan-y» (app.css), sin frenar los toques rápidos del PIN.
}

async function boot() {
  // Contraseña cada vez que se entra; la app se carga detrás de las puertas.
  applyStaticTexts();
  ensureUnlocked();
  setupMusic();
  document.addEventListener("pointerdown", tap, { capture: true, passive: true });
  const params = new URLSearchParams(location.search);
  if (params.get("fixture") === "1") {
    await enableFixtureMode();
    document.getElementById("test-banner").hidden = false;
  }
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch((e) => console.warn("SW:", e));
  }
  window.addEventListener("hashchange", () => route());
  // Tocar la pestaña en la que ya estás la recarga (antes no hacía nada y parecía congelada).
  document.querySelectorAll(".tabbar a").forEach((a) => a.addEventListener("click", () => {
    if (a.getAttribute("href") === (location.hash || "#/parlay")) route();
  }));
  blockZoom();
  await route();
  refreshStatus();
  setInterval(refreshStatus, 60000);
  // Mantenerse al tanto de los juegos: cada minuto, con la app a la vista, se recargan en silencio
  // (sin parpadeo ni mover el scroll) En vivo, Análisis, Historial y Estadísticas.
  // «Parlay» tiene su propio vigilante (no reinicia la escena del regalo); el detalle y Ajustes no se tocan.
  // «En vivo» cada 30 s (para ver enseguida lo que encuentra el escáner); las demás cada minuto.
  let tick = 0;
  setInterval(() => {
    tick++;
    const name = (location.hash || "#/parlay").split("/")[1] || "parlay";
    const views = tick % 2 === 0 ? ["live", "analysis", "history", "wins", "losses", "stats"] : ["live"];
    if (document.visibilityState === "visible" && !document.getElementById("lock") && !document.querySelector(".sheet")
        && views.includes(name)) route(true);
  }, 30000);
  // Al salir de la app se cierran las puertas; al volver se pide la contraseña y se refresca la vista.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { relock(); relockSettings(); music.pause(); return; }
    refreshStatus();
    if (!location.hash.startsWith("#/pred")) route();
  });
}
boot();
