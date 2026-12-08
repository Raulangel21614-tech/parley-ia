import { getSettled, NotConfigured } from "../api.js";
import { esc, pct, cents, signed, fmtDateTime, sportOf, emptyState, marketTypeName, selectionTitle, avatar, wireImageFallbacks } from "../util.js";
import { L } from "../i18n.js";

// El historial muestra solo lo liquidado en las ÚLTIMAS 24 HORAS, con un contador arriba.
const WINDOW_MS = 24 * 3600 * 1000;
// Tipo elegido (Parlay diario / En vivo): fuera de la vista para que la recarga automática no lo cambie solo.
const state = { kind: "parlay_leg" };

const when = (p) => new Date(p.settled_at || p.event_start || 0).getTime();

export async function renderHistory(el, tab = "wins", alive = () => true) {
  if (typeof tab !== "string" || !["wins", "losses"].includes(tab)) tab = "wins";
  const on = (c) => (c ? "on" : "");
  const head = `<div class="page-head"><div><div class="eyebrow">${L("Predicciones liquidadas · últimas 24 h", "Settled predictions · last 24 h")}</div><h1 class="page-title">${L("Historial", "History")}</h1></div></div>
    <div class="kpis hist-count" id="count"></div>
    <div class="seg"><button data-t="wins" class="${on(tab === "wins")}">${L("Ganadas", "Won")}</button><button data-t="losses" class="${on(tab === "losses")}">${L("Perdidas", "Lost")}</button></div>
    <div class="seg" id="kind"><button data-k="parlay_leg" class="${on(state.kind === "parlay_leg")}">${L("Parlay diario", "Daily parlay")}</button><button data-k="live" class="${on(state.kind === "live")}">${L("En vivo", "Live")}</button></div>`;
  let rows;
  try { rows = await getSettled({ kinds: ["parlay_leg", "live"] }); }
  catch (e) {
    if (!alive()) return;
    if (e instanceof NotConfigured) { el.innerHTML = head + emptyState(L("Backend no conectado", "Backend not connected"), L("El historial se llenará automáticamente cuando los mercados se liquiden.", "The history will fill up automatically as markets settle.")); wire(el); return; }
    throw e;
  }
  if (!alive()) return;
  el.innerHTML = head + `<div id="list"></div>`;
  const draw = () => {
    const since = Date.now() - WINDOW_MS;
    const recent = (rows || []).filter((p) => p.kind === state.kind && when(p) >= since);
    const won = recent.filter((p) => p.result === "won").length;
    const lost = recent.filter((p) => p.result === "lost").length;
    el.querySelector("#count").innerHTML = `
      <div class="kpi"><div class="k">${L("Ganadas (24 h)", "Won (24 h)")}</div><div class="v pos">${won}</div></div>
      <div class="kpi"><div class="k">${L("Perdidas (24 h)", "Lost (24 h)")}</div><div class="v neg">${lost}</div></div>`;
    const want = tab === "wins" ? "won" : "lost";
    const shown = recent.filter((p) => p.result === want);
    el.querySelector("#list").innerHTML = shown.length ? `<div class="rows">${shown.map((p) => `
      <a class="row" href="#/pred/${esc(p.id)}">
        ${avatar(p, "sm")}
        <div class="r-main">
          <div class="r-title">${esc(selectionTitle(p))}</div>
          <div class="r-sub">${esc(sportOf(p.sport).name)} · ${esc(marketTypeName(p.market_type))} · ${esc(fmtDateTime(p.settled_at || p.event_start))}${p.result_value != null ? ` · ${L("real", "actual")}: ${esc(p.result_value)}` : ""}</div>
        </div>
        <div class="r-right">${cents(p.price_ask)} · ${L("IA", "AI")} ${pct(p.model_prob, 0)}<div class="${p.profit_per_contract >= 0 ? "pos" : "neg"}">${signed(p.profit_per_contract, 0, 100, "¢")}/${L("contrato", "contract")}</div></div>
      </a>`).join("")}</div>`
      : emptyState(tab === "wins" ? L("Sin ganadas en las últimas 24 horas", "No wins in the last 24 hours") : L("Sin perdidas en las últimas 24 horas", "No losses in the last 24 hours"),
        L("Solo aparecen predicciones publicadas y liquidadas en las últimas 24 horas con su resultado oficial.", "Only published predictions settled in the last 24 hours with their official result appear."));
    wireImageFallbacks(el);
  };
  el.querySelectorAll("#kind button").forEach((b) => b.addEventListener("click", () => {
    state.kind = b.dataset.k;
    el.querySelectorAll("#kind button").forEach((x) => x.classList.toggle("on", x === b));
    draw();
  }));
  wire(el);
  draw();
}

function wire(el) {
  el.querySelectorAll("[data-t]").forEach((b) => b.addEventListener("click", () => { location.hash = `#/${b.dataset.t}`; }));
}
