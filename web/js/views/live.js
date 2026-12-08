import { getLive, getLiveScan, NotConfigured } from "../api.js";
import { esc, pct, cents, signed, fmtTime, ago, lightBadge, sportOf, emptyState, STATUS_TXT, selectionTitle, avatar, wireImageFallbacks } from "../util.js";
import { L } from "../i18n.js";
import { dedupePlays } from "./analysis.js";
import { mountRadar } from "../radar.js";

export async function renderLive(el, _a, alive) {
  const head = `<div class="page-head"><div><div class="eyebrow">${L("Independientes del parlay", "Separate from the parlay")}</div><h1 class="page-title">${L("Oportunidades en vivo", "Live opportunities")}</h1></div></div>`;
  const info = `<div class="notice info">${L("Cada oportunidad en vivo es una recomendación individual, no forma parte del parlay oficial. Solo aparece si el modelo encuentra valor real después de comisiones con datos actuales. El servidor vuelve a escanear todos los partidos en juego cada ~5 min y esta pantalla se actualiza sola cada 30 s; no es tiempo real segundo a segundo.", "Each live opportunity is an individual recommendation, not part of the official parlay. It only appears if the model finds real value after fees with current data. The server rescans every in-play game every ~5 min and this screen updates itself every 30 s; it is not second-by-second real time.")}</div>`;
  let rows, scan = null;
  try { [rows, scan] = await Promise.all([getLive(), getLiveScan().catch(() => null)]); }
  catch (e) {
    if (!alive()) return;
    if (e instanceof NotConfigured) { el.innerHTML = head + info + emptyState(L("Backend no conectado", "Backend not connected"), L("Las oportunidades en vivo aparecerán cuando el servidor esté configurado.", "Live opportunities will appear once the server is configured.")); return; }
    throw e;
  }
  if (!alive()) return;
  // Radar deportivo (señales reales de los marcadores) + estado del escáner de valor del servidor
  const sc = `<div class="radar-slot"></div>` + scanner(scan);
  // Sin jugadas repetidas: una sola por partido + sujeto + tipo de mercado + lado (la de más valor)
  const activeAll = (rows || []).filter((r) => r.current_status === "active" && r.light !== "red");
  const active = dedupePlays(activeAll).map((x) => x.row);
  const shownKeys = new Set(active.map((r) => [r.event_ticker || r.event_name, r.subject_name, r.market_type, r.side].join("|")));
  const stale = dedupePlays((rows || []).filter((r) => !activeAll.includes(r)))
    .map((x) => x.row).filter((r) => !shownKeys.has([r.event_ticker || r.event_name, r.subject_name, r.market_type, r.side].join("|")));
  if (!active.length) {
    el.innerHTML = head + sc + info + emptyState(L("Sin oportunidades en vivo ahora mismo", "No live opportunities right now"), L("Ningún mercado en juego cumple los criterios de valor. La IA sigue vigilando los partidos.", "No in-play market meets the value criteria. The AI keeps watching the games.")) + list(stale, true);
    mountRadar(el.querySelector(".radar-slot"));
    wireImageFallbacks(el);
    return;
  }
  el.innerHTML = head + sc + info + list(active, false) + list(stale, true);
  mountRadar(el.querySelector(".radar-slot"));
  wireImageFallbacks(el);
}

// Radar del escáner: cuándo revisó el servidor por última vez, qué revisó y cuándo toca el siguiente
const SCAN_EVERY_MS = 5 * 60e3;
function scanner(scan) {
  if (!scan?.last_success) {
    return `<div class="scanner off"><div class="scan-txt"><b>${L("Escáner en vivo", "Live scanner")}</b><span>${L("Todavía no hay un escaneo registrado por el servidor.", "No scan recorded by the server yet.")}</span></div></div>`;
  }
  const lastMs = Date.parse(scan.last_success);
  const age = Date.now() - lastMs;
  const late = age > 20 * 60e3;   // el ciclo se ha retrasado: se dice tal cual
  const next = lastMs + SCAN_EVERY_MS;
  return `<div class="scanner${late ? " late" : ""}">
    <div class="scan-txt"><b>${late ? L("Escáner en vivo · retrasado", "Live scanner · delayed") : L("Escáner en vivo · buscando valor", "Live scanner · searching for value")}</b>
      <span>${L("Último escaneo", "Last scan")} ${esc(fmtTime(scan.last_success))} (${esc(ago(scan.last_success))})${!late ? ` · ${L("próximo", "next")} ${next > Date.now() ? `~${esc(fmtTime(new Date(next).toISOString()))}` : L("en curso", "in progress")}` : ""}</span>
      ${scan.message ? `<span class="faint">${esc(scan.message)}</span>` : ""}</div></div>`;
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
