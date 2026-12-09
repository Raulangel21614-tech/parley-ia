import { getSettled, getModelMetrics, NotConfigured } from "../api.js";
import { esc, pct, dec, signed, fmtDate, sportOf, emptyState, marketTypeName } from "../util.js";
import { summarize, brier, calibration, withinDays, groupBy, parlayRecord, MIN_BRIER_N } from "../stats-math.js";
import { L } from "../i18n.js";

// Opción elegida (Parlay diario / En vivo / Todo): fuera de la vista para que la recarga automática
// de cada minuto no la devuelva sola a «Parlay diario».
const state = { kind: "parlay_leg" };

export async function renderStats(el, _a, alive) {
  const head = `<div class="page-head"><div><div class="eyebrow">${L("Rendimiento verificable", "Verifiable performance")}</div><h1 class="page-title">${L("Estadísticas", "Stats")}</h1></div></div>`;
  let preds, metrics;
  try { [preds, metrics] = await Promise.all([getSettled({ kinds: ["parlay_leg", "live"] }), getModelMetrics()]); }
  catch (e) {
    if (!alive()) return;
    if (e instanceof NotConfigured) { el.innerHTML = head + emptyState(L("Backend no conectado", "Backend not connected"), L("Las estadísticas se calculan solo con predicciones reales ya liquidadas.", "Stats are calculated only from real, already settled predictions.")); return; }
    throw e;
  }
  if (!alive()) return;
  el.innerHTML = head + `<div class="seg" id="kind">${[["parlay_leg", L("Parlay diario", "Daily parlay")], ["live", L("En vivo", "Live")], ["all", L("Todo", "All")]].map(([k, t]) => `<button data-k="${k}"${state.kind === k ? ' class="on"' : ""}>${t}</button>`).join("")}</div><div id="body"></div>`;
  const draw = (kind) => {
    const set = kind === "all" ? preds : preds.filter((p) => p.kind === kind);
    el.querySelector("#body").innerHTML = body(set, kind, metrics || []);
  };
  el.querySelectorAll("#kind button").forEach((b) => b.addEventListener("click", () => {
    state.kind = b.dataset.k;
    el.querySelectorAll("#kind button").forEach((x) => x.classList.toggle("on", x === b)); draw(state.kind);
  }));
  draw(state.kind);
}

const kpi = (k, v, s = "") => `<div class="kpi"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
const hr = (s) => (s.n ? pct(s.hitRate, 0) : "—");

function body(set, kind, metrics) {
  const all = summarize(set);
  if (!all.n) return emptyState(L("Aún no hay predicciones liquidadas", "No settled predictions yet"), L("Las métricas aparecerán cuando haya resultados reales. No se muestran cifras sin datos.", "Metrics will appear once there are real results. No figures are shown without data.")) + modelPanel(metrics);
  const w = summarize(withinDays(set, 7)), m = summarize(withinDays(set, 30)), y = summarize(withinDays(set, 365));
  const b = brier(set);
  const rec = kind === "parlay_leg" ? parlayRecord(set) : null;
  const cal = calibration(set);
  return `
    <div class="kpis">
      ${kpi(L("Acierto 7 días", "Hit rate 7 days"), hr(w), w.n ? `${w.wins}/${w.n}` : L("sin datos", "no data"))}
      ${kpi(L("Acierto 30 días", "Hit rate 30 days"), hr(m), m.n ? `${m.wins}/${m.n}` : L("sin datos", "no data"))}
      ${kpi(L("Acierto 365 días", "Hit rate 365 days"), hr(y), y.n ? `${y.wins}/${y.n}` : L("sin datos", "no data"))}
      ${kpi(L("Selecciones", "Picks"), all.n, L(`${all.wins} aciertos · ${all.losses} fallos`, `${all.wins} wins · ${all.losses} losses`))}
      ${kpi("ROI", signed(all.roi), L("1 contrato por selección", "1 contract per pick"))}
      ${kpi("Yield", signed(all.yield), L("misma cantidad por selección", "same amount per pick"))}
      ${kpi(L("Cuota promedio", "Average odds"), dec(all.avgOdds), `${L("prob. media IA", "avg. AI prob.")} ${pct(all.avgProb, 0)}`)}
      ${rec ? kpi("Parlays", rec.n ? `${rec.won}/${rec.n}` : "—", L("ambas patas acertadas", "both legs hit")) : kpi(L("Beneficio", "Profit"), signed(all.profitContracts, 2, 1, L(" u.", " u.")), L("en unidades de 1 contrato", "in units of 1 contract"))}
    </div>

    <div class="section-title">${L("Calidad de las probabilidades", "Probability quality")}</div>
    <div class="panel">
      ${b && b.n >= MIN_BRIER_N ? `<dl class="kv">
          <dt>${L("Brier del modelo", "Model Brier")}</dt><dd>${dec(b.model, 3)}</dd>
          <dt>${L("Brier del precio de Kalshi (referencia)", "Kalshi price Brier (reference)")}</dt><dd>${dec(b.market, 3)}</dd>
          <dt>${L("Diferencia", "Difference")}</dt><dd class="${b.model < b.market ? "pos" : "neg"}">${b.model < b.market ? L("El modelo es mejor", "The model is better") : L("El mercado es mejor", "The market is better")}</dd>
        </dl><p class="faint" style="font-size:12px">${L("Menor es mejor.", "Lower is better.")} n = ${b.n}.</p>`
        : `<p class="faint" style="margin:0">${L(`Brier Score disponible a partir de ${MIN_BRIER_N} selecciones liquidadas (ahora: ${b?.n ?? 0}).`, `Brier Score available from ${MIN_BRIER_N} settled picks (now: ${b?.n ?? 0}).`)}</p>`}
      ${calChart(cal)}
    </div>

    <div class="section-title">${L("Por deporte", "By sport")}</div>
    ${table(groupBy(set, "sport"), (k) => sportOf(k).name)}
    <div class="section-title">${L("Por tipo de mercado", "By market type")}</div>
    ${table(groupBy(set, "market_type"), marketTypeName)}
    ${modelPanel(metrics)}`;
}

function table(rows, label) {
  return `<div class="panel scroll-x"><table class="tbl"><thead><tr><th></th><th>n</th><th>${L("Acierto", "Hit rate")}</th><th>${L("Prob. IA", "AI prob.")}</th><th>ROI</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${esc(label(r.key))}</td><td>${r.n}</td><td>${pct(r.hitRate, 0)}</td><td>${pct(r.avgProb, 0)}</td><td class="${r.roi >= 0 ? "pos" : "neg"}">${signed(r.roi)}</td></tr>`).join("")}
  </tbody></table></div>`;
}

function calChart(bins) {
  const used = bins.filter((b) => b.n);
  if (used.length < 2) return `<p class="faint" style="font-size:12px">${L("La curva de calibración necesita más resultados.", "The calibration curve needs more results.")}</p>`;
  const W = 300, H = 200, P = 28;
  const x = (v) => P + v * (W - P - 8), yv = (v) => H - P - v * (H - P - 8);
  return `<div style="margin-top:12px"><div class="faint" style="font-size:12px;font-weight:700">${L("CALIBRACIÓN: probabilidad estimada vs frecuencia real", "CALIBRATION: estimated probability vs actual frequency")}</div>
  <svg class="calib" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L("Curva de calibración", "Calibration curve")}">
    <line x1="${x(0)}" y1="${yv(0)}" x2="${x(1)}" y2="${yv(1)}" stroke="currentColor" stroke-opacity=".25" stroke-dasharray="4 4"/>
    <line x1="${x(0)}" y1="${yv(0)}" x2="${x(1)}" y2="${yv(0)}" stroke="currentColor" stroke-opacity=".2"/>
    <line x1="${x(0)}" y1="${yv(0)}" x2="${x(0)}" y2="${yv(1)}" stroke="currentColor" stroke-opacity=".2"/>
    <polyline class="cal-line" pathLength="1" fill="none" stroke="var(--accent)" stroke-width="2.5" points="${used.map((b) => `${x(b.meanP)},${yv(b.freq)}`).join(" ")}"/>
    ${used.map((b, i) => `<circle class="cal-dot" style="--i:${i}" cx="${x(b.meanP)}" cy="${yv(b.freq)}" r="${3 + Math.min(6, Math.sqrt(b.n))}" fill="var(--accent)" fill-opacity=".85"><title>${pct(b.meanP, 0)} ${L("estimado", "estimated")} → ${pct(b.freq, 0)} ${L("real", "actual")} (n=${b.n})</title></circle>`).join("")}
    <text x="${x(0)}" y="${H - 8}" font-size="10" fill="currentColor" opacity=".6">0%</text><text x="${x(1) - 22}" y="${H - 8}" font-size="10" fill="currentColor" opacity=".6">100%</text>
  </svg><div class="faint" style="font-size:11px">${L("Línea discontinua = calibración perfecta. Tamaño del punto = nº de casos.", "Dashed line = perfect calibration. Dot size = number of cases.")}</div></div>`;
}

function modelPanel(metrics) {
  if (!metrics.length) return `<div class="section-title">${L("Validación de modelos", "Model validation")}</div><div class="panel"><p class="faint" style="margin:0">${L("Todavía no hay backtests registrados. Mientras un modelo no esté validado, sus selecciones no pueden ser VERDES.", "No backtests recorded yet. While a model is not validated, its picks cannot be GREEN.")}</p></div>`;
  const latest = new Map();
  metrics.forEach((r) => { const k = `${r.model_name}|${r.sport}|${r.market_type}`; if (!latest.has(k)) latest.set(k, r); });
  return `<div class="section-title">${L("Validación de modelos", "Model validation")}</div><div class="panel scroll-x"><table class="tbl"><thead><tr><th>${L("Modelo", "Model")}</th><th>n</th><th>Brier</th><th>${L("Mercado", "Market")}</th><th>${L("Validado", "Validated")}</th></tr></thead><tbody>
    ${[...latest.values()].map((r) => `<tr><td>${esc(sportOf(r.sport).name)} · ${esc(marketTypeName(r.market_type))}<div class="faint" style="font-size:11px">${esc(r.model_name)} ${esc(r.model_version)} · ${esc(fmtDate(r.evaluated_at))}</div></td><td>${r.n}</td><td>${dec(r.brier, 3)}</td><td>${dec(r.brier_market, 3)}</td><td>${r.validated ? `<span class="pos">${L("Sí", "Yes")}</span>` : '<span class="neg">No</span>'}</td></tr>`).join("")}
  </tbody></table></div>`;
}
