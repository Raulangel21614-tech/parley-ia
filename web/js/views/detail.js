import { getPrediction } from "../api.js";
import {
  esc, pct, cents, dec, signed, fmtDateTime, avatar, wireImageFallbacks, lightBadge, sportOf, sportIcon, STATUS_TXT,
  safeUrl, marketTypeName, kalshiMarketUrl, isNum,
} from "../util.js";
import { L, locale } from "../i18n.js";

const CERT = { confirmed: L("Confirmado", "Confirmed"), probable: L("Probable", "Probable"), unknown: L("Desconocido", "Unknown") };
const none = `<p class="faint" style="margin:0">${L("Sin datos disponibles.", "No data available.")}</p>`;

function spark(form) {
  const vals = form?.last5?.values;
  const line = Number(form?.line);
  if (!vals?.length || !isNum(line)) return "";
  const max = Math.max(...vals, line) * 1.15 || 1;
  return `<div class="spark">
    <div class="line" style="bottom:${(line / max) * 100}%"><span>${L("Línea", "Line")} ${esc(line)}</span></div>
    ${vals.map((v, i) => `<div class="bar ${v > line ? "hit" : "miss"}" style="height:${(v / max) * 100}%;--i:${i}"><b>${esc(v)}</b></div>`).join("")}
  </div><div class="faint" style="font-size:11px">${L(`Últimos ${vals.length} partidos (más antiguo → más reciente)`, `Last ${vals.length} games (oldest → newest)`)}</div>`;
}

const hitCell = (label, s) =>
  `<div><div class="k">${label}</div><div class="v">${s && isNum(s.n) && s.n > 0 ? `${s.hits}/${s.n}` : "—"}</div><div class="s">${s && isNum(s.avg) ? `${L("prom.", "avg.")} ${dec(s.avg, 1)}` : ""}</div></div>`;

export async function renderDetail(el, id, alive) {
  const p = await getPrediction(id);
  if (!alive()) return;
  const x = p.explanation || {};
  const f = x.form || {};
  const sp = sportOf(p.sport);
  const flag = STATUS_TXT[p.current_status];
  const lo = Number(p.model_prob_low), hi = Number(p.model_prob_high);

  el.innerHTML = `
    <a class="back" href="#/parlay" id="back">‹ ${L("Volver", "Back")}</a>
    <div class="detail-hero" style="--leg-color:${sp.color}">
      ${avatar(p, "lg")}
      <div>
        <div class="leg-sport">${sportIcon(p.sport)} ${esc(sp.name)} · ${esc(p.competition)}</div>
        <h1 style="font-size:24px;margin-top:4px">${esc(p.subject_name)}</h1>
        <div class="muted" style="font-size:13px">${p.subject_team ? esc(p.subject_team) + " · " : ""}vs ${esc(p.opponent || "—")} · ${esc(fmtDateTime(p.event_start))}</div>
      </div>
    </div>
    ${flag ? `<div class="notice">${esc(flag)}</div>` : ""}
    ${!p.model_validated ? `<div class="notice">${L(`El modelo (${esc(p.model_name)} ${esc(p.model_version)}) aún no está validado para esta categoría: trátalo con más cautela.`, `The model (${esc(p.model_name)} ${esc(p.model_version)}) is not validated yet for this category: treat it with extra caution.`)}</div>` : ""}

    <div class="panel">
      <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start">
        <div><div style="font-weight:800;font-size:16px">${esc(p.market_title)}</div>
        <div class="faint" style="font-size:12px">${esc(marketTypeName(p.market_type))} · ${L("comprar", "buy")} ${p.side === "no" ? "NO" : L("SÍ", "YES")} · <span class="mono">${esc(p.market_ticker)}</span></div></div>
        ${lightBadge(p.light)}
      </div>
      <div style="margin-top:14px">
        <div style="display:flex;justify-content:space-between;font-size:12.5px"><span>${L("Prob. IA", "AI prob.")} <b>${pct(p.model_prob)}</b></span><span class="muted">${L("Precio Kalshi", "Kalshi price")} <b>${cents(p.price_ask)}</b></span></div>
        <div class="prob-bar">
          ${isNum(p.model_prob_low) ? `<div class="ci" style="left:${lo * 100}%;width:${(hi - lo) * 100}%"></div>` : ""}
          <div class="fill" style="width:${Number(p.model_prob) * 100}%;opacity:.85"></div>
          <div class="mkt" style="left:${Number(p.price_ask) * 100}%" title="${L("Precio Kalshi", "Kalshi price")}"></div>
        </div>
        <div class="faint" style="font-size:11px">${isNum(p.model_prob_low) ? `${L("Intervalo", "Interval")}: ${pct(lo, 0)}–${pct(hi, 0)} · ` : ""}${L("la marca blanca es el precio de compra", "the white mark is the buy price")}</div>
      </div>
      <dl class="kv" style="margin-top:14px">
        <dt>${L("Precio de compra (ask)", "Buy price (ask)")}</dt><dd>${cents(p.price_ask)}</dd>
        <dt>${L("Precio de venta (bid)", "Sell price (bid)")}</dt><dd>${cents(p.price_bid)}</dd>
        <dt>Spread</dt><dd>${isNum(p.price_bid) ? cents(p.price_ask - p.price_bid) : "—"}</dd>
        <dt>${L("Contratos disponibles a ese precio", "Contracts available at that price")}</dt><dd>${isNum(p.depth_at_ask) ? Math.floor(p.depth_at_ask) : "—"}</dd>
        <dt>${L("Comisión estimada / contrato", "Estimated fee / contract")}</dt><dd>${cents(p.fee_per_contract)}</dd>
        <dt>${L("Valor esperado / contrato", "Expected value / contract")}</dt><dd class="${p.ev_per_contract >= 0 ? "pos" : "neg"}">${signed(p.ev_per_contract, 1, 100, "¢")}</dd>
        <dt>${L("Cuota decimal equivalente", "Equivalent decimal odds")}</dt><dd>${isNum(p.price_ask) ? dec(1 / p.price_ask) : "—"}</dd>
      </dl>
      ${kalshiMarketUrl(p) ? `<a class="btn btn-block" style="margin-top:14px" href="${esc(kalshiMarketUrl(p))}" target="_blank" rel="noopener">${L("Abrir en Kalshi", "Open on Kalshi")} ↗</a>` : ""}
    </div>

    <div class="section-title">${L("Rendimiento reciente", "Recent performance")}${f.stat_label ? ` · ${esc(f.stat_label)}` : ""}</div>
    <div class="panel">
      ${spark(f) || ""}
      <div class="hitgrid" style="margin-top:12px">${hitCell(L("Últ. 5", "Last 5"), f.last5)}${hitCell(L("Últ. 10", "Last 10"), f.last10)}${hitCell(L("Últ. 15", "Last 15"), f.last15)}</div>
      ${f.season || isNum(f.std_dev) || isNum(f.minutes_avg_last10) ? `<dl class="kv" style="margin-top:12px">
        ${f.season ? `<dt>${L("Temporada", "Season")}</dt><dd>${dec(f.season.avg, 1)} · ${L("supera", "over")} ${f.season.hits}/${f.season.n}</dd>` : ""}
        ${isNum(f.std_dev) ? `<dt>${L("Desviación típica", "Standard deviation")}</dt><dd>${dec(f.std_dev, 1)}</dd>` : ""}
        ${isNum(f.minutes_avg_last10) ? `<dt>${L("Minutos (últ. 10)", "Minutes (last 10)")}</dt><dd>${dec(f.minutes_avg_last10, 1)} ± ${dec(f.minutes_std_last10, 1)}</dd>` : ""}
      </dl>` : ""}
      ${!f.last5 && !f.last10 ? none : ""}
    </div>

    <div class="section-title">${L("Contexto", "Context")}</div>
    <div class="panel">
      ${x.splits ? `<div class="hitgrid">${hitCell(L("Local", "Home"), x.splits.home)}${hitCell(L("Visitante", "Away"), x.splits.away)}${hitCell(L("vs rival", "vs opponent"), x.splits.vs_opponent)}</div>` : none}
      ${x.team_context?.length ? `<dl class="kv" style="margin-top:12px">${x.team_context.map((t) => `<dt>${esc(t.label)}</dt><dd>${esc(t.value)}${t.rank ? ` (${esc(t.rank)})` : ""}</dd>`).join("")}</dl>` : ""}
    </div>

    <div class="section-title">${L("Lesiones y alineaciones", "Injuries and lineups")}</div>
    <div class="panel">
      ${x.lineup ? `<p style="margin-top:0"><span class="chip">${esc(CERT[x.lineup.status] || x.lineup.status)}</span> ${esc(x.lineup.note || "")}</p>` : ""}
      ${x.injuries?.length ? `<div class="rows">${x.injuries.map((i) => `<div class="row"><div class="r-main"><div class="r-title">${esc(i.player)} · ${esc(i.team || "")}</div><div class="r-sub">${esc(i.source || "")} · ${esc(fmtDateTime(i.as_of))}</div></div><div class="r-right">${esc(i.status)}<br><span class="faint" style="font-weight:500">${esc(CERT[i.certainty] || CERT.unknown)}</span></div></div>`).join("")}</div>` : (x.lineup ? "" : none)}
    </div>

    ${x.line_ladder?.length ? `<div class="section-title">${L("Comparación de líneas", "Line comparison")}</div>
    <div class="panel scroll-x"><table class="tbl"><thead><tr><th>${L("Línea", "Line")}</th><th>${L("Precio", "Price")}</th><th>${L("Prob. IA", "AI prob.")}</th><th>${L("Valor", "Value")}</th></tr></thead><tbody>
      ${x.line_ladder.map((l) => `<tr ${Number(l.line) === Number(p.line) ? 'style="color:var(--accent);font-weight:800"' : ""}><td>${esc(l.line)}</td><td>${cents(l.ask)}</td><td>${pct(l.model_prob, 0)}</td><td class="${l.ev >= 0 ? "pos" : "neg"}">${signed(l.ev, 1, 100, "¢")}</td></tr>`).join("")}
    </tbody></table></div>` : ""}

    <div class="section-title">${L("Por qué fue seleccionada", "Why it was picked")}</div>
    <div class="panel">
      <p style="margin-top:0">${esc(p.summary)}</p>
      ${x.factors_for?.length ? `<div class="faint" style="font-size:12px;font-weight:700;margin-top:10px">${L("A FAVOR", "FOR")}</div><ul class="list pro">${x.factors_for.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}
      ${x.factors_against?.length ? `<div class="faint" style="font-size:12px;font-weight:700;margin-top:10px">${L("RIESGOS", "RISKS")}</div><ul class="list con">${x.factors_against.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}
      ${x.confirmed?.length ? `<div class="faint" style="font-size:12px;font-weight:700;margin-top:10px">${L("DATOS CONFIRMADOS", "CONFIRMED DATA")}</div><ul class="list">${x.confirmed.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}
      ${x.pending?.length ? `<div class="faint" style="font-size:12px;font-weight:700;margin-top:10px">${L("DATOS PENDIENTES", "PENDING DATA")}</div><ul class="list">${x.pending.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}
      ${x.uncertainty ? `<p class="faint" style="font-size:12.5px">${L("Incertidumbre", "Uncertainty")}: ${esc(x.uncertainty)}</p>` : ""}
      ${x.confidence?.level ? `<p class="faint" style="font-size:12.5px">${L("Confianza en la estimación", "Confidence in the estimate")}: <b>${esc({ alta: L("alta", "high"), media: L("media", "medium"), baja: L("baja", "low"), insuficiente: L("información insuficiente", "insufficient information") }[x.confidence.level] || x.confidence.level)}</b>${x.confidence.reasons?.length ? ` — ${esc(x.confidence.reasons.join("; "))}` : ""}</p>` : ""}
    </div>

    <div class="section-title">${L("Modelo", "Model")}</div>
    <div class="panel"><dl class="kv">
      <dt>${L("Modelo", "Model")}</dt><dd>${esc(p.model_name)} ${esc(p.model_version)}</dd>
      <dt>${L("Validado", "Validated")}</dt><dd>${p.model_validated ? L("Sí", "Yes") : "No"}</dd>
      ${x.model?.simulations ? `<dt>${L("Simulaciones", "Simulations")}</dt><dd>${Number(x.model.simulations).toLocaleString(locale)}</dd>` : ""}
      ${isNum(x.model?.brier_backtest) ? `<dt>${L("Brier backtest (modelo / mercado)", "Brier backtest (model / market)")}</dt><dd>${dec(x.model.brier_backtest, 3)} / ${dec(x.model.brier_market_backtest, 3)}</dd>` : ""}
      ${isNum(x.model?.n_backtest) ? `<dt>${L("Casos en backtest", "Backtest cases")}</dt><dd>${x.model.n_backtest}</dd>` : ""}
    </dl>${x.model?.description ? `<p class="faint" style="font-size:12.5px;margin-bottom:0">${esc(x.model.description)}</p>` : ""}</div>

    ${p.rules_text ? `<div class="section-title">${L("Reglas del contrato (Kalshi)", "Contract rules (Kalshi)")}</div><div class="panel"><p class="muted" style="margin:0;font-size:13px">${esc(p.rules_text)}</p><p class="faint" style="font-size:12px;margin-bottom:0">${L("Cierre", "Close")}: ${esc(fmtDateTime(p.close_time))}</p></div>` : ""}

    <div class="section-title">${L("Fuentes", "Sources")}</div>
    <div class="panel src">
      ${p.sources?.length ? p.sources.map((s) => `<div class="src-row"><div>${safeUrl(s.url) ? `<a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${esc(s.name)}</a>` : esc(s.name)}</div><div class="faint">${esc(fmtDateTime(s.fetched_at))}</div></div>`).join("") : none}
      <p class="faint" style="font-size:12px;margin-bottom:0">${L("Analizado", "Analyzed")}: ${esc(fmtDateTime(p.analyzed_at))} · ${L("Actualizado", "Updated")}: ${esc(fmtDateTime(p.updated_at))}</p>
    </div>

    ${p.updates?.length ? `<div class="section-title">${L("Cambios posteriores", "Later changes")}</div><div class="panel"><div class="rows">${p.updates.map((u) => `<div class="row"><div class="r-main"><div class="r-title">${esc(u.field)}: ${esc(u.old_value)} → ${esc(u.new_value)}</div><div class="r-sub">${esc(u.reason || "")} · ${esc(fmtDateTime(u.created_at))}</div></div></div>`).join("")}</div></div>` : ""}

    ${p.result ? `<div class="section-title">${L("Resultado", "Result")}</div><div class="panel"><dl class="kv"><dt>${L("Resultado", "Result")}</dt><dd class="${p.result === "won" ? "pos" : p.result === "lost" ? "neg" : ""}">${{ won: L("Acierto", "Win"), lost: L("Fallo", "Loss"), void: L("Anulada", "Void") }[p.result]}</dd>${isNum(p.result_value) ? `<dt>${L("Valor real", "Actual value")}</dt><dd>${esc(p.result_value)}</dd>` : ""}<dt>${L("Ganancia teórica / contrato", "Theoretical profit / contract")}</dt><dd>${signed(p.profit_per_contract, 0, 100, "¢")}</dd><dt>${L("Liquidada", "Settled")}</dt><dd>${esc(fmtDateTime(p.settled_at))}</dd></dl></div>` : ""}
  `;
  wireImageFallbacks(el);
  el.querySelector("#back").addEventListener("click", (e) => {
    if (history.length > 1) { e.preventDefault(); history.back(); }
  });
}
