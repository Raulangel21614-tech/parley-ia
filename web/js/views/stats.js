import { getSettled, getModelMetrics, NotConfigured } from "../api.js";
import { esc, pct, dec, signed, fmtDate, sportOf, emptyState, marketTypeName } from "../util.js";
import { summarize, brier, calibration, withinDays, groupBy, parlayRecord, MIN_BRIER_N } from "../stats-math.js";

export async function renderStats(el, _a, alive) {
  const head = `<div class="page-head"><div><div class="eyebrow">Rendimiento verificable</div><h1 class="page-title">Estadísticas</h1></div></div>`;
  let preds, metrics;
  try { [preds, metrics] = await Promise.all([getSettled({ kinds: ["parlay_leg", "live"] }), getModelMetrics()]); }
  catch (e) {
    if (!alive()) return;
    if (e instanceof NotConfigured) { el.innerHTML = head + emptyState("Backend no conectado", "Las estadísticas se calculan solo con predicciones reales ya liquidadas."); return; }
    throw e;
  }
  if (!alive()) return;
  el.innerHTML = head + `<div class="seg" id="kind"><button data-k="parlay_leg" class="on">Parley diario</button><button data-k="live">En vivo</button><button data-k="all">Todo</button></div><div id="body"></div>`;
  const draw = (kind) => {
    const set = kind === "all" ? preds : preds.filter((p) => p.kind === kind);
    el.querySelector("#body").innerHTML = body(set, kind, metrics || []);
  };
  el.querySelectorAll("#kind button").forEach((b) => b.addEventListener("click", () => {
    el.querySelectorAll("#kind button").forEach((x) => x.classList.toggle("on", x === b)); draw(b.dataset.k);
  }));
  draw("parlay_leg");
}

const kpi = (k, v, s = "") => `<div class="kpi"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
const hr = (s) => (s.n ? pct(s.hitRate, 0) : "—");

function body(set, kind, metrics) {
  const all = summarize(set);
  if (!all.n) return emptyState("Aún no hay predicciones liquidadas", "Las métricas aparecerán cuando haya resultados reales. No se muestran cifras sin datos.") + modelPanel(metrics);
  const w = summarize(withinDays(set, 7)), m = summarize(withinDays(set, 30)), y = summarize(withinDays(set, 365));
  const b = brier(set);
  const rec = kind === "parlay_leg" ? parlayRecord(set) : null;
  const cal = calibration(set);
  return `
    <div class="kpis">
      ${kpi("Acierto 7 días", hr(w), w.n ? `${w.wins}/${w.n}` : "sin datos")}
      ${kpi("Acierto 30 días", hr(m), m.n ? `${m.wins}/${m.n}` : "sin datos")}
      ${kpi("Acierto 365 días", hr(y), y.n ? `${y.wins}/${y.n}` : "sin datos")}
      ${kpi("Selecciones", all.n, `${all.wins} aciertos · ${all.losses} fallos`)}
      ${kpi("ROI", signed(all.roi), "1 contrato por selección")}
      ${kpi("Yield", signed(all.yield), "misma cantidad por selección")}
      ${kpi("Cuota promedio", dec(all.avgOdds), `prob. media IA ${pct(all.avgProb, 0)}`)}
      ${rec ? kpi("Parleys", rec.n ? `${rec.won}/${rec.n}` : "—", "ambas patas acertadas") : kpi("Beneficio", signed(all.profitContracts, 2, 1, " u."), "en unidades de 1 contrato")}
    </div>

    <div class="section-title">Calidad de las probabilidades</div>
    <div class="panel">
      ${b && b.n >= MIN_BRIER_N ? `<dl class="kv">
          <dt>Brier del modelo</dt><dd>${dec(b.model, 3)}</dd>
          <dt>Brier del precio de Kalshi (referencia)</dt><dd>${dec(b.market, 3)}</dd>
          <dt>Diferencia</dt><dd class="${b.model < b.market ? "pos" : "neg"}">${b.model < b.market ? "El modelo es mejor" : "El mercado es mejor"}</dd>
        </dl><p class="faint" style="font-size:12px">Menor es mejor. n = ${b.n}.</p>`
        : `<p class="faint" style="margin:0">Brier Score disponible a partir de ${MIN_BRIER_N} selecciones liquidadas (ahora: ${b?.n ?? 0}).</p>`}
      ${calChart(cal)}
    </div>

    <div class="section-title">Por deporte</div>
    ${table(groupBy(set, "sport"), (k) => sportOf(k).name)}
    <div class="section-title">Por tipo de mercado</div>
    ${table(groupBy(set, "market_type"), marketTypeName)}
    ${modelPanel(metrics)}`;
}

function table(rows, label) {
  return `<div class="panel scroll-x"><table class="tbl"><thead><tr><th></th><th>n</th><th>Acierto</th><th>Prob. IA</th><th>ROI</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${esc(label(r.key))}</td><td>${r.n}</td><td>${pct(r.hitRate, 0)}</td><td>${pct(r.avgProb, 0)}</td><td class="${r.roi >= 0 ? "pos" : "neg"}">${signed(r.roi)}</td></tr>`).join("")}
  </tbody></table></div>`;
}

function calChart(bins) {
  const used = bins.filter((b) => b.n);
  if (used.length < 2) return `<p class="faint" style="font-size:12px">La curva de calibración necesita más resultados.</p>`;
  const W = 300, H = 200, P = 28;
  const x = (v) => P + v * (W - P - 8), yv = (v) => H - P - v * (H - P - 8);
  return `<div style="margin-top:12px"><div class="faint" style="font-size:12px;font-weight:700">CALIBRACIÓN: probabilidad estimada vs frecuencia real</div>
  <svg class="calib" viewBox="0 0 ${W} ${H}" role="img" aria-label="Curva de calibración">
    <line x1="${x(0)}" y1="${yv(0)}" x2="${x(1)}" y2="${yv(1)}" stroke="currentColor" stroke-opacity=".25" stroke-dasharray="4 4"/>
    <line x1="${x(0)}" y1="${yv(0)}" x2="${x(1)}" y2="${yv(0)}" stroke="currentColor" stroke-opacity=".2"/>
    <line x1="${x(0)}" y1="${yv(0)}" x2="${x(0)}" y2="${yv(1)}" stroke="currentColor" stroke-opacity=".2"/>
    <polyline fill="none" stroke="var(--accent)" stroke-width="2.5" points="${used.map((b) => `${x(b.meanP)},${yv(b.freq)}`).join(" ")}"/>
    ${used.map((b) => `<circle cx="${x(b.meanP)}" cy="${yv(b.freq)}" r="${3 + Math.min(6, Math.sqrt(b.n))}" fill="var(--accent)" fill-opacity=".85"><title>${pct(b.meanP, 0)} estimado → ${pct(b.freq, 0)} real (n=${b.n})</title></circle>`).join("")}
    <text x="${x(0)}" y="${H - 8}" font-size="10" fill="currentColor" opacity=".6">0%</text><text x="${x(1) - 22}" y="${H - 8}" font-size="10" fill="currentColor" opacity=".6">100%</text>
  </svg><div class="faint" style="font-size:11px">Línea discontinua = calibración perfecta. Tamaño del punto = nº de casos.</div></div>`;
}

function modelPanel(metrics) {
  if (!metrics.length) return `<div class="section-title">Validación de modelos</div><div class="panel"><p class="faint" style="margin:0">Todavía no hay backtests registrados. Mientras un modelo no esté validado, sus selecciones no pueden ser VERDES.</p></div>`;
  const latest = new Map();
  metrics.forEach((r) => { const k = `${r.model_name}|${r.sport}|${r.market_type}`; if (!latest.has(k)) latest.set(k, r); });
  return `<div class="section-title">Validación de modelos</div><div class="panel scroll-x"><table class="tbl"><thead><tr><th>Modelo</th><th>n</th><th>Brier</th><th>Mercado</th><th>Validado</th></tr></thead><tbody>
    ${[...latest.values()].map((r) => `<tr><td>${esc(sportOf(r.sport).name)} · ${esc(marketTypeName(r.market_type))}<div class="faint" style="font-size:11px">${esc(r.model_name)} ${esc(r.model_version)} · ${esc(fmtDate(r.evaluated_at))}</div></td><td>${r.n}</td><td>${dec(r.brier, 3)}</td><td>${dec(r.brier_market, 3)}</td><td>${r.validated ? '<span class="pos">Sí</span>' : '<span class="neg">No</span>'}</td></tr>`).join("")}
  </tbody></table></div>`;
}
