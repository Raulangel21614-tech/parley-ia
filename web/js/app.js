import { enableFixtureMode, isConfigured, isFixtureMode, getSourcesStatus } from "./api.js";
import { esc, ago } from "./util.js";
import { renderParlay } from "./views/parlay.js";
import { renderDetail } from "./views/detail.js";
import { renderLive } from "./views/live.js";
import { renderAnalysis } from "./views/analysis.js";
import { renderHistory } from "./views/history.js";
import { renderStats } from "./views/stats.js";
import { renderSettings } from "./views/settings.js";
import { ensureUnlocked, relock } from "./lock.js";

const view = document.getElementById("view");

// Tema (oscuro por defecto)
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
};

let renderToken = 0;
async function route(silent = false) {
  const [, name = "parlay", arg] = (location.hash || "#/parlay").split("/");
  const fn = ROUTES[name] || renderParlay;
  const nav = name === "wins" || name === "losses" ? "history" : name === "pred" ? "" : name;
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("active", a.dataset.nav === nav));
  const token = ++renderToken;
  const keepY = window.scrollY;
  if (!silent) view.innerHTML = `<div class="skeleton"></div><div class="skeleton"></div>`;
  try {
    await fn(view, arg, () => token === renderToken);
  } catch (e) {
    if (token !== renderToken) return;
    console.error(e);
    view.innerHTML = `<div class="notice err">No se pudo cargar esta sección: ${esc(e.message)}</div>`;
  }
  if (token !== renderToken) return;
  if (silent) window.scrollTo(0, keepY);
  else { view.focus({ preventScroll: true }); window.scrollTo(0, 0); }
}

/** Línea de estado en la cabecera: resume si las fuentes están al día. */
async function refreshStatus() {
  const el = document.getElementById("data-status");
  if (!isConfigured() && !isFixtureMode()) {
    el.innerHTML = `<span class="dot" style="background:var(--text-3)"></span> Backend no conectado`;
    return;
  }
  try {
    const rows = await getSourcesStatus();
    if (!rows?.length) { el.innerHTML = `<span class="dot" style="background:var(--yellow)"></span> Sin datos de fuentes todavía`; return; }
    const down = rows.filter((r) => !r.ok);
    const latest = rows.map((r) => r.last_success).filter(Boolean).sort().pop();
    el.innerHTML = down.length
      ? `<span class="dot" style="background:var(--yellow)"></span> ${down.length} fuente(s) con problemas`
      : `<span class="dot" style="background:var(--green)"></span> Fuentes OK · ${esc(ago(latest))}`;
  } catch (e) {
    el.innerHTML = `<span class="dot" style="background:var(--red)"></span> ${esc(e.message)}`;
  }
}

async function boot() {
  // Contraseña cada vez que se entra; la app se carga detrás de las puertas.
  ensureUnlocked();
  const params = new URLSearchParams(location.search);
  if (params.get("fixture") === "1") {
    await enableFixtureMode();
    document.getElementById("test-banner").hidden = false;
  }
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch((e) => console.warn("SW:", e));
  }
  window.addEventListener("hashchange", () => route());
  await route();
  refreshStatus();
  setInterval(refreshStatus, 60000);
  // Mantenerse al tanto de los juegos: cada minuto, con la app a la vista, se recargan en silencio
  // (sin parpadeo ni mover el scroll) En vivo, Análisis, Historial y Estadísticas.
  // «Parlay» tiene su propio vigilante (no reinicia la escena del regalo); el detalle y Ajustes no se tocan.
  setInterval(() => {
    const name = (location.hash || "#/parlay").split("/")[1] || "parlay";
    if (document.visibilityState === "visible" && !document.getElementById("lock") && !document.querySelector(".sheet")
        && ["live", "analysis", "history", "wins", "losses", "stats"].includes(name)) route(true);
  }, 60000);
  // Al salir de la app se cierran las puertas; al volver se pide la contraseña y se refresca la vista.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { relock(); return; }
    refreshStatus();
    if (!location.hash.startsWith("#/pred")) route();
  });
}
boot();
