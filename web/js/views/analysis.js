import { getLatestCandidates, getLatestParlay, NotConfigured } from "../api.js";
import { esc, pct, cents, signed, fmtDateTime, lightBadge, sportIcon, sportOf, emptyState, marketTypeName, selectionTitle } from "../util.js";
import { L } from "../i18n.js";

// Filtros elegidos: se guardan fuera de la vista para que la recarga automática de cada minuto
// no los devuelva a «Todos/Todo» (antes el filtro elegido se cambiaba solo).
const state = { sport: "all", light: "all", q: "" };

/** Una sola fila por jugada: mismo partido + mismo sujeto + mismo tipo de mercado + mismo lado
 *  (p. ej. «gana por más de 6.5» y «por más de 7.5») → se queda la de mayor valor esperado. */
export function dedupePlays(rows) {
  const best = new Map();
  for (const r of rows) {
    const k = [r.event_ticker || r.event_name, r.subject_name, r.market_type, r.side].join("|");
    const cur = best.get(k);
    if (!cur) best.set(k, { row: r, extra: 0 });
    else {
      cur.extra++;
      if ((r.ev_per_contract ?? -1) > (cur.row.ev_per_contract ?? -1)) cur.row = r;
    }
  }
  return [...best.values()];
}

export async function renderAnalysis(el, _a, alive) {
  const head = (meta = "") => `<div class="page-head"><div><div class="eyebrow">${L("Mercados investigados", "Markets researched")}</div><h1 class="page-title">${L("Análisis", "Analysis")}</h1></div><div class="page-meta">${meta}</div></div>`;
  let data;
  const parlayP = getLatestParlay().catch(() => null);   // informe del día cuando no hay parley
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
  if (state.sport !== "all" && !sports.includes(state.sport)) state.sport = "all";
  const on = (cond) => (cond ? ' class="on"' : "");

  el.innerHTML = head(`${L("Ejecución", "Run")}: ${esc(fmtDateTime(run_at))}`) + `
    <div class="kpis" style="margin-bottom:14px">
      <div class="kpi"><div class="k">${L("Evaluados", "Evaluated")}</div><div class="v">${total}</div></div>
      <div class="kpi"><div class="k">${L("Verdes", "Green")}</div><div class="v" style="color:var(--green)">${counts.green}</div></div>
      <div class="kpi"><div class="k">${L("Amarillos", "Yellow")}</div><div class="v" style="color:var(--yellow)">${counts.yellow}</div></div>
      <div class="kpi"><div class="k">${L("Rojos", "Red")}</div><div class="v" style="color:var(--red)">${counts.red}</div></div>
    </div>
    ${noPickPanel((await parlayP)?.parlay)}
    <div class="seg" id="fs"><button data-v="all"${on(state.sport === "all")}>${L("Todos", "All")}</button>${sports.map((s) => `<button data-v="${esc(s)}"${on(state.sport === s)}>${esc(sportOf(s).name)}</button>`).join("")}</div>
    <div class="seg" id="fl">${[["all", L("Todo", "All")], ["green", L("Verde", "Green")], ["yellow", L("Amarillo", "Yellow")], ["red", L("Rojo", "Red")]].map(([v, t]) => `<button data-v="${v}"${on(state.light === v)}>${t}</button>`).join("")}</div>
    <label class="field"><input id="q" type="search" placeholder="${L("Buscar jugador, equipo o contrato", "Search player, team or contract")}" autocomplete="off" value="${esc(state.q)}"></label>
    <div id="list"></div>`;

  const draw = () => {
    const ql = state.q.toLowerCase();
    const shown = dedupePlays(rows.filter((r) => (state.sport === "all" || r.sport === state.sport) && (state.light === "all" || r.light === state.light) &&
      (!ql || [r.subject_name, r.event_name, r.market_title, r.market_ticker].some((s) => String(s || "").toLowerCase().includes(ql)))));
    el.querySelector("#list").innerHTML = shown.length ? `<div class="rows">${shown.slice(0, 200).map(({ row: r, extra }) => `
      <div class="row">
        <span class="sport-ic">${sportIcon(r.sport)}</span>
        <div class="r-main">
          <div class="r-title">${esc(titleOf(r))}</div>
          <div class="r-sub">${esc(r.competition || "")} · ${esc(marketTypeName(r.market_type))} · ${esc(fmtDateTime(r.event_start))}${extra ? ` · ${L(`+${extra} línea(s) parecida(s) ocultas`, `+${extra} similar line(s) hidden`)}` : ""}</div>
          ${r.reject_reason ? `<div class="r-sub" style="color:var(--text-2)">${esc(r.reject_reason)}</div>` : ""}
        </div>
        <div class="r-right">${lightBadge(r.light)}<div style="margin-top:4px">${cents(r.price_ask)} · ${L("IA", "AI")} ${pct(r.model_prob, 0)}</div><div class="${r.ev_per_contract >= 0 ? "pos" : "neg"}">${signed(r.ev_per_contract, 1, 100, "¢")}</div></div>
      </div>`).join("")}</div>${shown.length > 200 ? `<p class="faint">${L(`Mostrando 200 de ${shown.length}.`, `Showing 200 of ${shown.length}.`)}</p>` : ""}` : `<p class="faint">${L("Ningún mercado coincide con el filtro.", "No market matches the filter.")}</p>`;
  };
  // Cada grupo de botones es independiente: el de deporte solo cambia el deporte y el de color solo el color.
  const seg = (id, key) => el.querySelectorAll(`#${id} button`).forEach((b) => b.addEventListener("click", () => {
    state[key] = b.dataset.v;
    el.querySelectorAll(`#${id} button`).forEach((x) => x.classList.toggle("on", x === b));
    draw();
  }));
  seg("fs", "sport");
  seg("fl", "light");
  el.querySelector("#q").addEventListener("input", (e) => { state.q = e.target.value; draw(); });
  draw();
}

const CONF = { alta: ["Alta", "High"], media: ["Media", "Medium"], baja: ["Baja", "Low"], insuficiente: ["Insuficiente", "Insufficient"] };

/** Informe del motor cuando hoy no hay parley: qué analizó, lo más cercano y qué lo impidió (datos del servidor). */
function noPickPanel(parlay) {
  const rep = parlay?.status === "no_parlay" ? parlay.reasoning?.no_pick_report : null;
  if (!rep) return "";
  const conf = (c) => (CONF[c] ? L(...CONF[c]) : esc(c || "—"));
  return `<div class="panel" style="margin-bottom:14px">
    <div class="section-title" style="margin-top:0">${L("Informe del día · sin parley", "Today's report · no parlay")}</div>
    <p style="margin:0 0 10px">${esc(parlay.message || "")}</p>
    ${rep.blocking_factors?.length ? `<p class="faint" style="margin:0 0 8px">${L("Motivos más frecuentes", "Most common reasons")}: ${rep.blocking_factors.map((b) => `${esc(b.factor)} (${b.markets})`).join(" · ")}</p>` : ""}
    ${rep.closest?.length ? `<div class="rows">${rep.closest.map((c) => `<div class="row"><div class="r-main">
        <div class="r-title">${esc(c.label)} · ${c.side === "yes" ? L("SÍ", "YES") : "NO"}</div>
        <div class="r-sub">${L("Confianza", "Confidence")}: ${conf(c.confidence)} · ${L("IA", "AI")} ${pct(c.prob, 0)} ${L("vs precio", "vs price")} ${cents(c.price)} · ${signed(c.ev, 1, 100, "¢")}</div>
        ${c.blocked_by?.length ? `<div class="r-sub" style="color:var(--text-2)">${esc(c.blocked_by.join("; "))}</div>` : ""}
      </div></div>`).join("")}</div>` : ""}
    <p class="faint" style="margin:8px 0 0">${esc(rep.next_evaluation || "")}</p>
  </div>`;
}
