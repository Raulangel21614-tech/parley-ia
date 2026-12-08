import { getLive, NotConfigured } from "../api.js";
import { esc, pct, cents, signed, fmtTime, ago, lightBadge, sportOf, emptyState, STATUS_TXT, selectionTitle, avatar, wireImageFallbacks } from "../util.js";
import { L } from "../i18n.js";
import { dedupePlays } from "./analysis.js";

export async function renderLive(el, _a, alive) {
  const head = `<div class="page-head"><div><div class="eyebrow">${L("Independientes del parlay", "Separate from the parlay")}</div><h1 class="page-title">${L("Oportunidades en vivo", "Live opportunities")}</h1></div></div>
    <div class="notice info">${L("Cada oportunidad en vivo es una recomendación individual. No forma parte del parlay oficial. El servidor las recalcula cada ~5 min y la app se refresca sola cada minuto; no es tiempo real segundo a segundo.", "Each live opportunity is an individual recommendation. It is not part of the official parlay. The server recalculates them every ~5 min and the app refreshes itself every minute; it is not second-by-second real time.")}</div>`;
  let rows;
  try { rows = await getLive(); }
  catch (e) {
    if (!alive()) return;
    if (e instanceof NotConfigured) { el.innerHTML = head + emptyState(L("Backend no conectado", "Backend not connected"), L("Las oportunidades en vivo aparecerán cuando el servidor esté configurado.", "Live opportunities will appear once the server is configured.")); return; }
    throw e;
  }
  if (!alive()) return;
  // Sin jugadas repetidas: una sola por partido + sujeto + tipo de mercado + lado (la de más valor)
  const activeAll = (rows || []).filter((r) => r.current_status === "active" && r.light !== "red");
  const active = dedupePlays(activeAll).map((x) => x.row);
  const shownKeys = new Set(active.map((r) => [r.event_ticker || r.event_name, r.subject_name, r.market_type, r.side].join("|")));
  const stale = dedupePlays((rows || []).filter((r) => !activeAll.includes(r)))
    .map((x) => x.row).filter((r) => !shownKeys.has([r.event_ticker || r.event_name, r.subject_name, r.market_type, r.side].join("|")));
  if (!active.length) {
    el.innerHTML = head + emptyState(L("Sin oportunidades en vivo ahora mismo", "No live opportunities right now"), L("Ningún mercado en juego cumple los criterios de valor. La IA sigue vigilando los partidos.", "No in-play market meets the value criteria. The AI keeps watching the games.")) + list(stale, true);
    wireImageFallbacks(el);
    return;
  }
  el.innerHTML = head + list(active, false) + list(stale, true);
  wireImageFallbacks(el);
}

function list(rows, isStale) {
  if (!rows.length) return "";
  return `${isStale ? `<div class="section-title">${L("Ya no válidas", "No longer valid")}</div>` : ""}<div class="rows">${rows.map((p) => `
    <a class="row" href="#/pred/${esc(p.id)}" style="${isStale ? "opacity:.55" : ""}">
      ${avatar(p, "sm")}
      <div class="r-main">
        <div class="r-title">${esc(selectionTitle(p))}</div>
        <div class="r-sub">${esc(sportOf(p.sport).name)} · ${esc(p.event_name)} · ${L("detectada", "spotted")} ${esc(fmtTime(p.created_at))} (${esc(ago(p.created_at))})</div>
        ${isStale && STATUS_TXT[p.current_status] ? `<div class="r-sub">${esc(STATUS_TXT[p.current_status])}</div>` : ""}
      </div>
      <div class="r-right">${lightBadge(p.light)}<div style="margin-top:4px">${cents(p.price_ask)} · ${L("IA", "AI")} ${pct(p.model_prob, 0)}</div><div class="${p.ev_per_contract >= 0 ? "pos" : "neg"}">${signed(p.ev_per_contract, 1, 100, "¢")}</div></div>
    </a>`).join("")}</div>`;
}
