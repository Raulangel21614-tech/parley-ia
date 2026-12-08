import { getLatestCandidates, NotConfigured } from "../api.js";
import { esc, pct, cents, signed, fmtDateTime, lightBadge, sportIcon, sportOf, emptyState, marketTypeName, selectionTitle } from "../util.js";
import { L } from "../i18n.js";

export async function renderAnalysis(el, _a, alive) {
  const head = (meta = "") => `<div class="page-head"><div><div class="eyebrow">${L("Mercados investigados", "Markets researched")}</div><h1 class="page-title">${L("Análisis", "Analysis")}</h1></div><div class="page-meta">${meta}</div></div>`;
  let data;
  try { data = await getLatestCandidates(); }
  catch (e) {
    if (!alive()) return;
    if (e instanceof NotConfigured) { el.innerHTML = head() + emptyState(L("Backend no conectado", "Backend not connected"), L("Aquí verás cada mercado de Kalshi evaluado por el modelo, con su precio, probabilidad y motivo de descarte.", "Here you will see every Kalshi market evaluated by the model, with its price, probability and reason for rejection.")); return; }
    throw e;
  }
  if (!alive()) return;
  const { run_at, rows } = data;
  if (!rows.length) { el.innerHTML = head() + emptyState(L("Todavía no hay análisis", "No analysis yet"), L("El primer análisis aparecerá tras la próxima ejecución del servidor.", "The first analysis will appear after the next server run.")); return; }

  const sports = [...new Set(rows.map((r) => r.sport))];
  let counts = data.counts, total = data.total;
  if (!counts) {
    counts = { green: 0, yellow: 0, red: 0 };
    rows.forEach((r) => { if (counts[r.light] != null) counts[r.light]++; });
    total = rows.length;
  }
  const titleOf = (r) => selectionTitle(r);
  let fSport = "all", fLight = "all", q = "";

  el.innerHTML = head(`${L("Ejecución", "Run")}: ${esc(fmtDateTime(run_at))}`) + `
    <div class="kpis" style="margin-bottom:14px">
      <div class="kpi"><div class="k">${L("Evaluados", "Evaluated")}</div><div class="v">${total}</div></div>
      <div class="kpi"><div class="k">${L("Verdes", "Green")}</div><div class="v" style="color:var(--green)">${counts.green}</div></div>
      <div class="kpi"><div class="k">${L("Amarillos", "Yellow")}</div><div class="v" style="color:var(--yellow)">${counts.yellow}</div></div>
      <div class="kpi"><div class="k">${L("Rojos", "Red")}</div><div class="v" style="color:var(--red)">${counts.red}</div></div>
    </div>
    <div class="seg" id="fs"><button data-v="all" class="on">${L("Todos", "All")}</button>${sports.map((s) => `<button data-v="${esc(s)}">${esc(sportOf(s).name)}</button>`).join("")}</div>
    <div class="seg" id="fl"><button data-v="all" class="on">${L("Todo", "All")}</button><button data-v="green">${L("Verde", "Green")}</button><button data-v="yellow">${L("Amarillo", "Yellow")}</button><button data-v="red">${L("Rojo", "Red")}</button></div>
    <label class="field"><input id="q" type="search" placeholder="${L("Buscar jugador, equipo o contrato", "Search player, team or contract")}" autocomplete="off"></label>
    <div id="list"></div>`;

  const draw = () => {
    const ql = q.toLowerCase();
    const shown = rows.filter((r) => (fSport === "all" || r.sport === fSport) && (fLight === "all" || r.light === fLight) &&
      (!ql || [r.subject_name, r.event_name, r.market_title, r.market_ticker].some((s) => String(s || "").toLowerCase().includes(ql))));
    el.querySelector("#list").innerHTML = shown.length ? `<div class="rows">${shown.slice(0, 200).map((r) => `
      <div class="row">
        <span class="sport-ic">${sportIcon(r.sport)}</span>
        <div class="r-main">
          <div class="r-title">${esc(titleOf(r))}</div>
          <div class="r-sub">${esc(r.competition || "")} · ${esc(marketTypeName(r.market_type))} · ${esc(fmtDateTime(r.event_start))}</div>
          ${r.reject_reason ? `<div class="r-sub" style="color:var(--text-2)">${esc(r.reject_reason)}</div>` : ""}
        </div>
        <div class="r-right">${lightBadge(r.light)}<div style="margin-top:4px">${cents(r.price_ask)} · ${L("IA", "AI")} ${pct(r.model_prob, 0)}</div><div class="${r.ev_per_contract >= 0 ? "pos" : "neg"}">${signed(r.ev_per_contract, 1, 100, "¢")}</div></div>
      </div>`).join("")}</div>${shown.length > 200 ? `<p class="faint">${L(`Mostrando 200 de ${shown.length}.`, `Showing 200 of ${shown.length}.`)}</p>` : ""}` : `<p class="faint">${L("Ningún mercado coincide con el filtro.", "No market matches the filter.")}</p>`;
  };
  const seg = (id, set) => el.querySelectorAll(`#${id} button`).forEach((b) => b.addEventListener("click", () => {
    set(b.dataset.v); el.querySelectorAll(`#${id} button`).forEach((x) => x.classList.toggle("on", x === b)); draw();
  }));
  seg("fs", (v) => (fSport = v));
  seg("fl", (v) => (fLight = v));
  el.querySelector("#q").addEventListener("input", (e) => { q = e.target.value; draw(); });
  draw();
}
