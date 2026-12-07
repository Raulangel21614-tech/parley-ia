import { getLatestCandidates, NotConfigured } from "../api.js";
import { esc, pct, cents, signed, fmtDateTime, lightBadge, sportIcon, sportOf, emptyState, marketTypeName, selectionTitle } from "../util.js";

export async function renderAnalysis(el, _a, alive) {
  const head = (meta = "") => `<div class="page-head"><div><div class="eyebrow">Mercados investigados</div><h1 class="page-title">Análisis</h1></div><div class="page-meta">${meta}</div></div>`;
  let data;
  try { data = await getLatestCandidates(); }
  catch (e) {
    if (!alive()) return;
    if (e instanceof NotConfigured) { el.innerHTML = head() + emptyState("Backend no conectado", "Aquí verás cada mercado de Kalshi evaluado por el modelo, con su precio, probabilidad y motivo de descarte."); return; }
    throw e;
  }
  if (!alive()) return;
  const { run_at, rows } = data;
  if (!rows.length) { el.innerHTML = head() + emptyState("Todavía no hay análisis", "El primer análisis aparecerá tras la próxima ejecución del servidor."); return; }

  const sports = [...new Set(rows.map((r) => r.sport))];
  let counts = data.counts, total = data.total;
  if (!counts) {
    counts = { green: 0, yellow: 0, red: 0 };
    rows.forEach((r) => { if (counts[r.light] != null) counts[r.light]++; });
    total = rows.length;
  }
  const titleOf = (r) => selectionTitle(r);
  let fSport = "all", fLight = "all", q = "";

  el.innerHTML = head(`Ejecución: ${esc(fmtDateTime(run_at))}`) + `
    <div class="kpis" style="margin-bottom:14px">
      <div class="kpi"><div class="k">Evaluados</div><div class="v">${total}</div></div>
      <div class="kpi"><div class="k">Verdes</div><div class="v" style="color:var(--green)">${counts.green}</div></div>
      <div class="kpi"><div class="k">Amarillos</div><div class="v" style="color:var(--yellow)">${counts.yellow}</div></div>
      <div class="kpi"><div class="k">Rojos</div><div class="v" style="color:var(--red)">${counts.red}</div></div>
    </div>
    <div class="seg" id="fs"><button data-v="all" class="on">Todos</button>${sports.map((s) => `<button data-v="${esc(s)}">${esc(sportOf(s).name)}</button>`).join("")}</div>
    <div class="seg" id="fl"><button data-v="all" class="on">Todo</button><button data-v="green">Verde</button><button data-v="yellow">Amarillo</button><button data-v="red">Rojo</button></div>
    <label class="field"><input id="q" type="search" placeholder="Buscar jugador, equipo o contrato" autocomplete="off"></label>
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
        <div class="r-right">${lightBadge(r.light)}<div style="margin-top:4px">${cents(r.price_ask)} · IA ${pct(r.model_prob, 0)}</div><div class="${r.ev_per_contract >= 0 ? "pos" : "neg"}">${signed(r.ev_per_contract, 1, 100, "¢")}</div></div>
      </div>`).join("")}</div>${shown.length > 200 ? `<p class="faint">Mostrando 200 de ${shown.length}.</p>` : ""}` : `<p class="faint">Ningún mercado coincide con el filtro.</p>`;
  };
  const seg = (id, set) => el.querySelectorAll(`#${id} button`).forEach((b) => b.addEventListener("click", () => {
    set(b.dataset.v); el.querySelectorAll(`#${id} button`).forEach((x) => x.classList.toggle("on", x === b)); draw();
  }));
  seg("fs", (v) => (fSport = v));
  seg("fl", (v) => (fLight = v));
  el.querySelector("#q").addEventListener("input", (e) => { q = e.target.value; draw(); });
  draw();
}
