import { getSettled, NotConfigured } from "../api.js";
import { esc, pct, cents, signed, fmtDate, sportOf, emptyState, marketTypeName, selectionTitle, avatar, wireImageFallbacks } from "../util.js";
import { L } from "../i18n.js";

export async function renderHistory(el, tab = "wins", alive = () => true) {
  if (typeof tab !== "string" || !["wins", "losses"].includes(tab)) tab = "wins";
  const head = `<div class="page-head"><div><div class="eyebrow">${L("Predicciones liquidadas", "Settled predictions")}</div><h1 class="page-title">${L("Historial", "History")}</h1></div></div>
    <div class="seg"><button data-t="wins" class="${tab === "wins" ? "on" : ""}">${L("Aciertos", "Wins")}</button><button data-t="losses" class="${tab === "losses" ? "on" : ""}">${L("Pérdidas", "Losses")}</button></div>
    <div class="seg" id="kind"><button data-k="parlay_leg" class="on">${L("Parlay diario", "Daily parlay")}</button><button data-k="live">${L("En vivo", "Live")}</button></div>`;
  let rows;
  try { rows = await getSettled({ kinds: ["parlay_leg", "live"] }); }
  catch (e) {
    if (!alive()) return;
    if (e instanceof NotConfigured) { el.innerHTML = head + emptyState(L("Backend no conectado", "Backend not connected"), L("El historial se llenará automáticamente cuando los mercados se liquiden.", "The history will fill up automatically as markets settle.")); wire(el); return; }
    throw e;
  }
  if (!alive()) return;
  el.innerHTML = head + `<div id="list"></div>`;
  let kind = "parlay_leg";
  const draw = () => {
    const want = tab === "wins" ? "won" : "lost";
    const shown = rows.filter((p) => p.kind === kind && p.result === want);
    el.querySelector("#list").innerHTML = shown.length ? `<div class="rows">${shown.map((p) => `
      <a class="row" href="#/pred/${esc(p.id)}">
        ${avatar(p, "sm")}
        <div class="r-main">
          <div class="r-title">${esc(selectionTitle(p))}</div>
          <div class="r-sub">${esc(sportOf(p.sport).name)} · ${esc(marketTypeName(p.market_type))} · ${esc(fmtDate(p.event_start || p.settled_at))}${p.result_value != null ? ` · ${L("real", "actual")}: ${esc(p.result_value)}` : ""}</div>
        </div>
        <div class="r-right">${cents(p.price_ask)} · ${L("IA", "AI")} ${pct(p.model_prob, 0)}<div class="${p.profit_per_contract >= 0 ? "pos" : "neg"}">${signed(p.profit_per_contract, 0, 100, "¢")}/${L("contrato", "contract")}</div></div>
      </a>`).join("")}</div>`
      : emptyState(tab === "wins" ? L("Sin aciertos registrados", "No wins recorded") : L("Sin pérdidas registradas", "No losses recorded"), L("Solo aparecen predicciones publicadas y ya liquidadas con su resultado oficial.", "Only published predictions already settled with their official result appear."));
    wireImageFallbacks(el);
  };
  el.querySelectorAll("#kind button").forEach((b) => b.addEventListener("click", () => {
    kind = b.dataset.k; el.querySelectorAll("#kind button").forEach((x) => x.classList.toggle("on", x === b)); draw();
  }));
  wire(el);
  draw();
}

function wire(el) {
  el.querySelectorAll("[data-t]").forEach((b) => b.addEventListener("click", () => { location.hash = `#/${b.dataset.t}`; }));
}
