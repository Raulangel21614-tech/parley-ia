import { getLive, NotConfigured } from "../api.js";
import { esc, pct, cents, signed, fmtTime, ago, lightBadge, sportOf, emptyState, STATUS_TXT, selectionTitle, avatar, wireImageFallbacks } from "../util.js";

export async function renderLive(el, _a, alive) {
  const head = `<div class="page-head"><div><div class="eyebrow">Independientes del parlay</div><h1 class="page-title">Oportunidades en vivo</h1></div></div>
    <div class="notice info">Cada oportunidad en vivo es una recomendación individual. No forma parte del parlay oficial. El servidor las recalcula cada ~5 min y la app se refresca sola cada minuto; no es tiempo real segundo a segundo.</div>`;
  let rows;
  try { rows = await getLive(); }
  catch (e) {
    if (!alive()) return;
    if (e instanceof NotConfigured) { el.innerHTML = head + emptyState("Backend no conectado", "Las oportunidades en vivo aparecerán cuando el servidor esté configurado."); return; }
    throw e;
  }
  if (!alive()) return;
  const active = (rows || []).filter((r) => r.current_status === "active" && r.light !== "red");
  const stale = (rows || []).filter((r) => !active.includes(r));
  if (!active.length) {
    el.innerHTML = head + emptyState("Sin oportunidades en vivo ahora mismo", "Ningún mercado en juego cumple los criterios de valor. La IA sigue vigilando los partidos.") + list(stale, true);
    wireImageFallbacks(el);
    return;
  }
  el.innerHTML = head + list(active, false) + list(stale, true);
  wireImageFallbacks(el);
}

function list(rows, isStale) {
  if (!rows.length) return "";
  return `${isStale ? `<div class="section-title">Ya no válidas</div>` : ""}<div class="rows">${rows.map((p) => `
    <a class="row" href="#/pred/${esc(p.id)}" style="${isStale ? "opacity:.55" : ""}">
      ${avatar(p, "sm")}
      <div class="r-main">
        <div class="r-title">${esc(selectionTitle(p))}</div>
        <div class="r-sub">${esc(sportOf(p.sport).name)} · ${esc(p.event_name)} · detectada ${esc(fmtTime(p.created_at))} (${esc(ago(p.created_at))})</div>
        ${isStale && STATUS_TXT[p.current_status] ? `<div class="r-sub">${esc(STATUS_TXT[p.current_status])}</div>` : ""}
      </div>
      <div class="r-right">${lightBadge(p.light)}<div style="margin-top:4px">${cents(p.price_ask)} · IA ${pct(p.model_prob, 0)}</div><div class="${p.ev_per_contract >= 0 ? "pos" : "neg"}">${signed(p.ev_per_contract, 1, 100, "¢")}</div></div>
    </a>`).join("")}</div>`;
}
