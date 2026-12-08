import { getSettled, NotConfigured } from "../api.js";
import { esc, pct, cents, signed, fmtDate, sportOf, emptyState, marketTypeName, selectionTitle, avatar, wireImageFallbacks } from "../util.js";

export async function renderHistory(el, tab = "wins", alive = () => true) {
  if (typeof tab !== "string" || !["wins", "losses"].includes(tab)) tab = "wins";
  const head = `<div class="page-head"><div><div class="eyebrow">Predicciones liquidadas</div><h1 class="page-title">Historial</h1></div></div>
    <div class="seg"><button data-t="wins" class="${tab === "wins" ? "on" : ""}">Aciertos</button><button data-t="losses" class="${tab === "losses" ? "on" : ""}">Pérdidas</button></div>
    <div class="seg" id="kind"><button data-k="parlay_leg" class="on">Parley diario</button><button data-k="live">En vivo</button></div>`;
  let rows;
  try { rows = await getSettled({ kinds: ["parlay_leg", "live"] }); }
  catch (e) {
    if (!alive()) return;
    if (e instanceof NotConfigured) { el.innerHTML = head + emptyState("Backend no conectado", "El historial se llenará automáticamente cuando los mercados se liquiden."); wire(el); return; }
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
          <div class="r-sub">${esc(sportOf(p.sport).name)} · ${esc(marketTypeName(p.market_type))} · ${esc(fmtDate(p.event_start || p.settled_at))}${p.result_value != null ? ` · real: ${esc(p.result_value)}` : ""}</div>
        </div>
        <div class="r-right">${cents(p.price_ask)} · IA ${pct(p.model_prob, 0)}<div class="${p.profit_per_contract >= 0 ? "pos" : "neg"}">${signed(p.profit_per_contract, 0, 100, "¢")}/contrato</div></div>
      </a>`).join("")}</div>`
      : emptyState(tab === "wins" ? "Sin aciertos registrados" : "Sin pérdidas registradas", "Solo aparecen predicciones publicadas y ya liquidadas con su resultado oficial.");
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
