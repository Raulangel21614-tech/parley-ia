import { getLatestParlay, getAnalyzedSports, NotConfigured, isFixtureMode } from "../api.js";
import {
  esc, pct, cents, dec, money, signed, fmtDateTime, ago, avatar, wireImageFallbacks, lightBadge, sportOf, sportIcon,
  STATUS_TXT, openSheet, copyText, toast, emptyState, positionFor, kalshiMarketUrl, marketTypeName, isNum, selectionTitle,
} from "../util.js";
import { confetti } from "../confetti.js";
import { whistle } from "../whistle.js";
import { giftArena, startArena } from "../waiting.js";
import { L, locale } from "../i18n.js";

const NO_PARLAY_TITLE = L("LA IA SIGUE ANALIZANDO. TODAVÍA NO HAY DOS OPORTUNIDADES CON SUFICIENTE VALOR.", "THE AI IS STILL ANALYZING. THERE ARE NOT YET TWO OPPORTUNITIES WITH ENOUGH VALUE.");
const NO_VALID_TITLE = L("NO HAY DOS OPORTUNIDADES VÁLIDAS EN ESTE MOMENTO. LA IA SIGUE ANALIZANDO.", "THERE ARE NOT TWO VALID OPPORTUNITIES RIGHT NOW. THE AI IS STILL ANALYZING.");
const REVEAL_KEY = "revealed_parlay_id";
const H = 3600e3;
let closeTimer = null;

/** Hora a la que el regalo se vuelve a cerrar: 4 h después de que terminen todos sus partidos.
 *  Fin de cada partido = cuando Kalshi liquidó la selección (settled_at); si aún no consta,
 *  se supone terminado 4 h después del inicio, para que el regalo no se quede abierto para siempre. */
function giftCloseAt(legs) {
  let end = 0;
  for (const p of legs) {
    const fin = p.settled_at ? Date.parse(p.settled_at) : p.event_start ? Date.parse(p.event_start) + 4 * H : NaN;
    if (!Number.isFinite(fin)) return null;
    end = Math.max(end, fin);
  }
  return legs.length ? end + 4 * H : null;
}

// Con el parlay a la vista (regalo o tarjetas): cada 2 min se mira si ya toca cerrarlo o si hay uno nuevo.
function watchForClose(el, alive, key) {
  clearInterval(closeTimer);
  if (isFixtureMode()) return;
  closeTimer = setInterval(async () => {
    if (!alive()) { clearInterval(closeTimer); return; }
    if (document.visibilityState !== "visible") return;
    try {
      const { parlay, legs } = await getLatestParlay();
      if (!alive()) return;
      const closeAt = parlay && parlay.status === "published" ? giftCloseAt(legs) : null;
      if (!parlay || parlay.id + parlay.status !== key || (closeAt && Date.now() >= closeAt)) {
        clearInterval(closeTimer);
        await renderParlay(el, null, alive);
      }
    } catch { /* sin conexión: se reintenta */ }
  }, 120000);
}

const scanning = `<div class="scan"><i></i><i></i><i></i></div>`;
const radarIcon = `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="none" stroke="currentColor" stroke-opacity=".25" stroke-width="2"/><circle cx="32" cy="32" r="18" fill="none" stroke="currentColor" stroke-opacity=".25" stroke-width="2"/><circle cx="32" cy="32" r="4" fill="var(--accent)"/><path d="M32 32 54 18" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/></svg>`;

function header(parlay) {
  const date = parlay?.target_date ? new Date(parlay.target_date + "T12:00:00").toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" }) : new Date().toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
  return `<div class="page-head">
    <div><div class="eyebrow">${esc(date)}</div><h1 class="page-title">${L("Parlay de hoy", "Today's Parlay")}</h1></div>
    <div class="page-meta">${parlay ? `${L("Análisis", "Analysis")} ${esc(ago(parlay.analyzed_at))}` : ""}</div>
    <div class="top-date"><b>${esc(new Date((parlay?.target_date ? parlay.target_date + "T12:00:00" : Date.now())).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" }))}</b>${parlay ? `<span>${L("Análisis", "Analysis")} ${esc(ago(parlay.analyzed_at))}</span>` : ""}</div>
  </div>`;
}

export async function renderParlay(el, _arg, alive) {
  clearInterval(closeTimer);
  let data;
  try {
    data = await getLatestParlay();
  } catch (e) {
    if (!alive()) return;
    if (e instanceof NotConfigured) {
      el.innerHTML = header(null) + `
        <div class="notice info">${L("El backend todavía no está conectado (ETAPA 3). Mientras tanto no se muestra ninguna selección: la app nunca inventa datos.", "The backend is not connected yet (STAGE 3). Until then no pick is shown: the app never makes up data.")}</div>
        ${giftArena("locked")}`;
      startArena(el);
      return;
    }
    throw e;
  }
  if (!alive()) return;
  const { parlay, legs } = data;

  if (!parlay) {
    el.innerHTML = header(null) + giftArena("locked");
    startArena(el);
    fillAnalyzedSports(el, alive);
    watchForParlay(el, alive, "none");
    return;
  }
  if (parlay.status === "no_parlay") {
    // Sin cartel: solo el regalo con el candado rojo (el detalle del análisis está en la pestaña Análisis)
    el.innerHTML = header(parlay) + giftArena("locked");
    startArena(el);
    fillAnalyzedSports(el, alive);
    watchForParlay(el, alive, parlay.id + parlay.status);
    return;
  }
  // Integridad: un parlay publicado debe tener exactamente dos patas.
  if (legs.length !== 2) {
    el.innerHTML = header(parlay) + `<div class="notice err">${L(`El último parlay tiene ${legs.length} selección(es) registradas en lugar de 2. No se muestra hasta que el servidor lo corrija.`, `The latest parlay has ${legs.length} pick(s) recorded instead of 2. It is hidden until the server fixes it.`)}</div>` + emptyState(NO_VALID_TITLE, scanning, radarIcon);
    return;
  }

  // Terminados sus partidos, a las 4 h el regalo se vuelve a cerrar (candado) hasta el próximo parlay.
  // El resultado queda en Historial.
  const closeAt = parlay.status === "published" && !isFixtureMode() ? giftCloseAt(legs) : null;
  if (closeAt && Date.now() >= closeAt) {
    el.innerHTML = header(parlay) + giftArena("locked");
    startArena(el);
    fillAnalyzedSports(el, alive);
    watchForParlay(el, alive, parlay.id + parlay.status);
    return;
  }
  watchForClose(el, alive, parlay.id + parlay.status);

  // En modo prueba la caja se muestra siempre (y no se guarda), para poder repetir la demo.
  const revealed = !isFixtureMode() && localStorage.getItem(REVEAL_KEY) === parlay.id;
  if (!revealed && parlay.status === "published") {
    renderGift(el, parlay, legs);
  } else {
    renderCards(el, parlay, legs, false);
  }
}

// Sin parlay todavía: el anillo atrae los deportes que la IA está analizando ahora (nunca otros).
async function fillAnalyzedSports(el, alive) {
  try {
    const sports = await getAnalyzedSports();
    const arena = el.querySelector(".arena.locked");
    if (alive() && arena) arena.dataset.sports = sports.join(",");
  } catch { /* sin datos: el anillo gira sin objetos */ }
}

// Con la app abierta en espera: cada minuto mira si ya hay parlay y, si lo hay, pasa al regalo verde
// sin recargar. Se para solo al cambiar de pestaña o cuando deja de verse el candado.
function watchForParlay(el, alive, prevKey) {
  if (isFixtureMode()) return;
  const t = setInterval(async () => {
    if (!alive() || !el.querySelector(".arena.locked")) { clearInterval(t); return; }
    if (document.visibilityState !== "visible") return;
    try {
      const { parlay } = await getLatestParlay();
      if (!alive() || !el.querySelector(".arena.locked")) return;
      const key = parlay ? parlay.id + parlay.status : "none";
      if (key !== prevKey && parlay && parlay.status !== "no_parlay") {
        clearInterval(t);
        await renderParlay(el, null, alive);
      } else if (parlay) {
        const meta = el.querySelector(".page-meta");
        if (meta) meta.textContent = `${L("Análisis", "Analysis")} ${ago(parlay.analyzed_at)}`;
      }
    } catch { /* sin conexión: se reintenta en el siguiente minuto */ }
  }, 60000);
}

// ---------------- Caja de regalo ----------------
function renderGift(el, parlay, legs) {
  // Mismo escenario que la espera, pero con el candado verde abierto y destellos
  el.innerHTML = header(parlay) + `<button class="arena-btn" id="gift" aria-label="${L("Abrir el parlay de hoy", "Open today's parlay")}">${giftArena("ready", legs.map((p) => p.sport))}</button>`;
  startArena(el);
  const gift = el.querySelector("#gift");
  const arena = gift.querySelector(".arena");
  gift.addEventListener("click", () => {
    if (gift.dataset.busy) return;
    gift.dataset.busy = "1";
    whistle(); // dentro del toque: iOS solo permite sonido así
    if (!isFixtureMode()) localStorage.setItem(REVEAL_KEY, parlay.id);
    arena.classList.add("opening");
    setTimeout(() => {
      confetti();
      const hint = arena.querySelector(".arena-hint");
      if (hint) hint.style.opacity = "0";
      setTimeout(() => { if (gift.isConnected) renderCards(el, parlay, legs, true); }, 900);   // si ya cambió de pestaña, no tapar la otra
    }, 500);
  });
}

// ---------------- Tarjetas ----------------
function legCard(p, i, animate) {
  const sp = sportOf(p.sport);
  const flag = STATUS_TXT[p.current_status];
  const sideTxt = p.side === "no" ? "NO" : L("SÍ", "YES");
  return `
  <a class="leg ${animate ? "revealing" : ""}" href="#/pred/${esc(p.id)}" style="--leg-color:${sp.color}" data-i="${i}">
    <div class="leg-top">
      <div class="leg-sport">${sportIcon(p.sport)} ${esc(sp.name)} · ${esc(p.competition)}</div>
      ${lightBadge(p.light)}
    </div>
    <div class="leg-main">
      ${avatar(p)}
      <div class="leg-who">
        <div class="leg-name">${esc(p.subject_name)}</div>
        <div class="leg-team">${p.subject_team ? esc(p.subject_team) + " · " : ""}vs ${esc(p.opponent || "—")}</div>
        <div class="leg-when">${esc(fmtDateTime(p.event_start))}</div>
      </div>
    </div>
    <div class="leg-market">
      <div class="mk">${esc(p.market_title)}<small>${esc(marketTypeName(p.market_type))} · ${L("comprar", "buy")} <b>${sideTxt}</b> · ${esc(p.market_ticker)}</small></div>
    </div>
    <div class="leg-nums">
      <div><div class="k">${L("Precio Kalshi", "Kalshi price")}</div><div class="v">${cents(p.price_ask)}</div></div>
      <div><div class="k">${L("Prob. IA", "AI prob.")}</div><div class="v">${pct(p.model_prob, 0)}</div></div>
      <div><div class="k">${L("Valor esp.", "Exp. value")}</div><div class="v ${p.ev_per_contract >= 0 ? "pos" : "neg"}">${signed(p.ev_per_contract, 1, 100, "¢")}</div></div>
    </div>
    <div class="leg-why">${esc(p.summary)}</div>
    ${flag ? `<div class="notice leg-flag">${esc(flag)}</div>` : ""}
    ${!p.model_validated ? `<div class="faint" style="font-size:11.5px;margin-top:8px">⚠ ${L("Modelo no validado todavía para esta categoría.", "Model not validated yet for this category.")}</div>` : ""}
  </a>`;
}

function renderCards(el, parlay, legs, animate) {
  const invalid = parlay.status === "invalidated";
  const native = parlay.native_combo_ticker;
  el.innerHTML = header(parlay) + `
    ${parlay.status === "published" ? `<button type="button" class="btn btn-block back-gift" id="back-gift">🎁 ${L("Volver al regalo", "Back to the gift")}</button>` : ""}
    ${invalid ? `<div class="notice err">${L(`Este parlay fue invalidado después de publicarse (${esc(parlay.message || "nueva información")}). Se conserva tal como se publicó para evaluar resultados con honestidad.`, `This parlay was invalidated after it was published (${esc(parlay.message || "new information")}). It is kept as published to evaluate results honestly.`)}</div>` : ""}
    ${parlay.reasoning?.tier === "minimum" ? `<div class="notice warn">${L("PARLAY MÍNIMO DEL DÍA: hoy no había dos selecciones VERDES compatibles. Es la mejor combinación del análisis (patas verdes o amarillas, cada una con valor positivo tras comisiones), con más incertidumbre que un parlay verde.", "MINIMUM PARLAY OF THE DAY: there were no two compatible GREEN picks today. It is the best combination from the analysis (green or yellow legs, each with positive value after fees), with more uncertainty than a green parlay.")}</div>` : ""}
    <div class="odds-hero ${animate ? "reveal-odds" : ""}">
      <div>
        <div class="label">${L("Cuota decimal combinada estimada", "Estimated combined decimal odds")}</div>
        <div class="big num">${dec(parlay.combined_decimal)}</div>
        <div class="sub">${native ? L(`Combinada disponible en Kalshi: ${esc(native)} a ${cents(parlay.native_combo_ask)}`, `Combo available on Kalshi: ${esc(native)} at ${cents(parlay.native_combo_ask)}`) : L("Ilustrativa: en Kalshi son dos operaciones separadas", "Illustrative: on Kalshi these are two separate trades")}</div>
      </div>
      <div class="right">
        <div class="label">${L("Prob. conjunta IA", "AI joint prob.")}</div>
        <div class="prob num">${pct(parlay.joint_prob, 0)}</div>
        <div class="sub">${parlay.joint_prob_low != null ? `${L("IC", "CI")} ${pct(parlay.joint_prob_low, 0)}–${pct(parlay.joint_prob_high, 0)}` : ""}</div>
      </div>
    </div>
    <div class="legs">${legs.map((p, i) => legCard(p, i, animate)).join("")}</div>
    <button class="btn btn-primary btn-block" id="kalshi" style="margin-top:14px">${L("Armar en Kalshi", "Build on Kalshi")} ↗</button>
    <button class="btn btn-block" id="why" style="margin-top:10px">${L("¿Por qué estas selecciones?", "Why these picks?")}</button>
    <div class="btn-row">
      <button class="btn btn-primary" id="calc">${L("Calculadora", "Calculator")}</button>
      <button class="btn" id="copy">${L("Copiar parlay", "Copy parlay")}</button>
    </div>
    <div class="parlay-meta">
      <span>${L("Analizado", "Analyzed")}: ${esc(fmtDateTime(parlay.analyzed_at))}</span>
      <span>${L("Actualizado", "Updated")}: ${esc(fmtDateTime(parlay.updated_at))}</span>
      ${parlay.correlation_note ? `<span>${L("Correlación", "Correlation")}: ${esc(parlay.correlation_note)}</span>` : ""}
    </div>
    <p class="faint" style="font-size:11.5px;margin:14px 4px 0">${L("Las probabilidades son estimaciones de un modelo, no garantías. La app no ejecuta operaciones en Kalshi.", "Probabilities are model estimates, not guarantees. The app does not place trades on Kalshi.")}</p>`;
  wireImageFallbacks(el);
  if (animate) {
    el.querySelectorAll(".leg.revealing").forEach((c, i) => setTimeout(() => { c.classList.remove("revealing"); c.classList.add("revealed"); }, 150 + i * 260));
  }
  el.querySelector("#kalshi")?.addEventListener("click", () => openKalshiSteps(legs));
  el.querySelector("#why").addEventListener("click", () => openWhy(parlay, legs));
  // Volver a cerrar la caja: se queda cerrada hasta que se vuelva a tocar
  el.querySelector("#back-gift")?.addEventListener("click", () => {
    if (!isFixtureMode()) localStorage.removeItem(REVEAL_KEY);
    renderGift(el, parlay, legs);
    window.__scroller?.scrollTo(0, 0);
  });
  el.querySelector("#calc").addEventListener("click", () => openCalculator(parlay, legs));
  el.querySelector("#copy").addEventListener("click", async () => {
    const ok = await copyText(parlayText(parlay, legs));
    toast(ok ? L("Parlay copiado", "Parlay copied") : L("No se pudo copiar", "Could not copy"));
  });
}

// ---------------- Armar en Kalshi ----------------
// Kalshi no ofrece un enlace público con la combinada ya armada (crearla exige la sesión del
// usuario en su API), así que abrimos cada mercado exacto e indicamos qué lado tocar.
// La app nunca coloca órdenes: el usuario elige el monto y confirma dentro de Kalshi.
function openKalshiSteps(legs) {
  const steps = legs.map((p, i) => {
    const url = kalshiMarketUrl(p);
    const side = p.side === "no" ? "NO" : L("SÍ", "YES");
    return `<div class="panel" style="margin-bottom:10px">
      <div class="faint" style="font-size:12px">${L("Selección", "Pick")} ${i + 1} · ${esc(sportOf(p.sport).name)}</div>
      <div style="font-weight:700;margin:4px 0 2px">${esc(p.event_name || p.subject_name)}</div>
      <div style="font-size:14px">${L(`Toca <b>${side}</b> en «${esc(p.market_title)}» · precio registrado ${cents(p.price_ask)}`, `Tap <b>${side}</b> on “${esc(p.market_title)}” · recorded price ${cents(p.price_ask)}`)}</div>
      ${url ? `<a class="btn btn-primary btn-block kstep" style="margin-top:10px" href="${esc(url)}" target="_blank" rel="noopener" data-i="${i}">${L(`Abrir selección ${i + 1} en Kalshi`, `Open pick ${i + 1} on Kalshi`)} ↗</a>` : `<p class="faint" style="font-size:12px;margin:8px 0 0">${L(`Sin enlace directo: busca ${esc(p.market_ticker)} en Kalshi.`, `No direct link: search ${esc(p.market_ticker)} on Kalshi.`)}</p>`}
    </div>`;
  }).join("");
  openSheet(L("Armar en Kalshi", "Build on Kalshi"), `
    <p style="font-size:14px;margin-top:0">${L("Abre cada selección, toca el lado indicado y añádelas a la misma combinada en Kalshi. Después solo pones el monto y confirmas tú.", "Open each pick, tap the indicated side and add them to the same combo on Kalshi. Then you just enter the amount and confirm yourself.")}</p>
    ${steps}
    <p class="faint" style="font-size:11.5px;margin-bottom:0">${L("Kalshi no permite enviar una combinada ya armada por enlace sin iniciar sesión con tu cuenta, y esta app no guarda tus credenciales ni opera por ti. El precio puede haber cambiado desde que se publicó.", "Kalshi does not allow sending a ready-made combo by link without signing in to your account, and this app does not store your credentials or trade for you. The price may have changed since it was published.")}</p>`,
    (body) => body.querySelectorAll(".kstep").forEach((a) => a.addEventListener("click", () => {
      a.textContent = L(`✓ Selección ${Number(a.dataset.i) + 1} abierta`, `✓ Pick ${Number(a.dataset.i) + 1} opened`);
      a.classList.remove("btn-primary");
    })));
}

// ---------------- Texto para copiar ----------------
export function parlayText(parlay, legs) {
  const lines = [`PARLAY IA — ${parlay.target_date}${isFixtureMode() ? L(" [DATOS DE PRUEBA, NO REALES]", " [TEST DATA, NOT REAL]") : ""}`, ""];
  legs.forEach((p, i) => {
    lines.push(
      `${i + 1}) ${sportOf(p.sport).name} · ${p.competition}`,
      `   ${L("Partido", "Game")}: ${p.event_name}`,
      `   ${p.subject_type === "player" ? L("Jugador", "Player") : L("Equipo", "Team")}: ${p.subject_name}${p.subject_team ? ` (${p.subject_team})` : ""}`,
      `   ${L("Mercado", "Market")}: ${p.market_title}`,
      `   ${L("Línea", "Line")}: ${p.line ?? "—"} · ${L("Lado", "Side")}: ${p.side === "no" ? "NO" : L("SÍ", "YES")}`,
      `   ${L("Precio al publicar", "Price at publication")}: ${cents(p.price_ask)} (${L("prob. IA", "AI prob.")} ${pct(p.model_prob, 0)})`,
      `   ${L("Fecha", "Date")}: ${fmtDateTime(p.event_start)}`,
      `   ${L("Contrato", "Contract")}: ${p.market_ticker}`,
      ...(kalshiMarketUrl(p) ? [`   ${kalshiMarketUrl(p)}`] : []),
      ""
    );
  });
  lines.push(`${L("Cuota combinada ilustrativa", "Illustrative combined odds")}: ${dec(parlay.combined_decimal)} · ${L("Prob. conjunta IA", "AI joint prob.")}: ${pct(parlay.joint_prob, 0)}`);
  lines.push(parlay.native_combo_ticker ? `${L("Combinada Kalshi", "Kalshi combo")}: ${parlay.native_combo_ticker}` : L("En Kalshi: dos operaciones separadas.", "On Kalshi: two separate trades."));
  lines.push(L("Estimaciones estadísticas, no garantías. Comprueba el precio actual antes de operar.", "Statistical estimates, not guarantees. Check the current price before trading."));
  return lines.join("\n");
}

// ---------------- ¿Por qué? ----------------
function openWhy(parlay, legs) {
  const r = parlay.reasoning || {};
  const listOr = (arr, cls) => (arr?.length ? `<ul class="list ${cls}">${arr.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="faint">${L("Sin datos registrados.", "No data recorded.")}</p>`);
  const html = `
    ${r.why_combination ? `<div class="panel"><h3>${L("Por qué esta combinación", "Why this combination")}</h3><p class="muted" style="margin:0">${esc(r.why_combination)}</p></div>` : ""}
    ${legs.map((p, i) => {
      const x = p.explanation || {};
      return `<div class="panel">
        <h3>${i + 1}. ${esc(selectionTitle(p, " — "))}</h3>
        <p class="muted" style="margin-top:0">${esc(p.summary)}</p>
        <dl class="kv"><dt>${L("Prob. modelo", "Model prob.")}</dt><dd>${pct(p.model_prob)}</dd><dt>${L("Precio (prob. implícita)", "Price (implied prob.)")}</dt><dd>${cents(p.price_ask)}</dd><dt>${L("Valor esperado / contrato", "Expected value / contract")}</dt><dd>${signed(p.ev_per_contract, 1, 100, "¢")}</dd></dl>
        <div class="section-title" style="margin:14px 0 6px">${L("A favor", "For")}</div>${listOr(x.factors_for, "pro")}
        <div class="section-title" style="margin:14px 0 6px">${L("Riesgos", "Risks")}</div>${listOr(x.factors_against, "con")}
        ${x.uncertainty ? `<p class="faint" style="font-size:12.5px">${L("Incertidumbre", "Uncertainty")}: ${esc(x.uncertainty)}</p>` : ""}
      </div>`;
    }).join("")}
    <div class="panel"><h3>${L("Probabilidad conjunta y correlación", "Joint probability and correlation")}</h3>
      <p class="muted" style="margin-top:0">${esc(r.joint_explanation || parlay.correlation_note || L("Sin explicación registrada.", "No explanation recorded."))}</p>
      <dl class="kv"><dt>${L("Método", "Method")}</dt><dd>${esc(parlay.joint_method || "—")}</dd><dt>${L("Correlación estimada", "Estimated correlation")}</dt><dd>${parlay.correlation != null ? dec(parlay.correlation, 2) : L("no estimable", "not estimable")}</dd><dt>${L("Prob. conjunta", "Joint prob.")}</dt><dd>${pct(parlay.joint_prob)}</dd></dl>
      ${r.uncertainty ? `<p class="faint" style="font-size:12.5px">${esc(r.uncertainty)}</p>` : ""}
    </div>
    <div class="panel"><h3>${L("Alternativas descartadas", "Discarded alternatives")}</h3>
      ${r.excluded_summary ? `<p class="muted" style="margin-top:0">${r.excluded_summary.evaluated ?? "—"} ${L("mercados evaluados", "markets evaluated")} · ${r.excluded_summary.green ?? 0} ${L("verdes", "green")} · ${r.excluded_summary.yellow ?? 0} ${L("amarillos", "yellow")} · ${r.excluded_summary.red ?? 0} ${L("rojos", "red")}</p>` : ""}
      ${r.alternatives?.length ? `<div class="rows">${r.alternatives.map((a) => `<div class="row"><div class="r-main"><div class="r-title">${esc(a.label)}</div><div class="r-sub">${esc(a.reason_rejected)}</div></div></div>`).join("")}</div>` : `<p class="faint">${L("Sin alternativas registradas.", "No alternatives recorded.")}</p>`}
    </div>`;
  openSheet(L("¿Por qué estas selecciones?", "Why these picks?"), html);
}

// ---------------- Calculadora ----------------
function openCalculator(parlay, legs) {
  const [a, b] = legs;
  const html = `
    <label class="field"><span>${L("Cantidad total a invertir (USD)", "Total amount to invest (USD)")}</span><input id="amt" type="number" inputmode="decimal" min="1" step="1" value="20"></label>
    <div class="seg" id="mode"><button data-m="split" class="on">${L("Dividir 50/50", "Split 50/50")}</button><button data-m="each">${L("Misma cantidad en cada una", "Same amount on each")}</button></div>
    <div id="out"></div>
    <p class="faint" style="font-size:11.5px">${L("Cálculo con el precio registrado al publicar y la comisión estimada de Kalshi (taker). El precio real puede haber cambiado y la profundidad del libro puede ser menor que tu orden. No incluye impuestos.", "Calculated with the price recorded at publication and the estimated Kalshi (taker) fee. The real price may have changed and the order book depth may be smaller than your order. Taxes not included.")}</p>`;
  openSheet(L("Calculadora de ganancias", "Profit calculator"), html, (body) => {
    let mode = "split";
    const amt = body.querySelector("#amt");
    const out = body.querySelector("#out");
    const legBox = (p, pos) => `
      <div class="panel">
        <h3>${esc(selectionTitle(p, " — "))}</h3>
        <dl class="kv">
          <dt>${L("Precio por contrato", "Price per contract")}</dt><dd>${cents(p.price_ask)} (${L("cuota", "odds")} ${dec(1 / p.price_ask)})</dd>
          <dt>${L("Contratos", "Contracts")}</dt><dd>${pos.contracts}</dd>
          <dt>${L("Costo", "Cost")}</dt><dd>${money(pos.cost)}</dd>
          <dt>${L("Comisión estimada", "Estimated fee")}</dt><dd>${money(pos.fee)}</dd>
          <dt>${L("Retorno bruto si gana", "Gross return if it wins")}</dt><dd>${money(pos.grossIfWin)}</dd>
          <dt>${L("Ganancia neta si gana", "Net profit if it wins")}</dt><dd class="pos">${money(pos.netIfWin)}</dd>
          <dt>${L("Pérdida si pierde", "Loss if it loses")}</dt><dd class="neg">${money(pos.lossIfLose)}</dd>
          ${isNum(p.depth_at_ask) && pos.contracts > p.depth_at_ask ? `<dt class="neg">${L("Liquidez insuficiente", "Insufficient liquidity")}</dt><dd class="neg">${L(`solo ${Math.floor(p.depth_at_ask)} contratos a este precio`, `only ${Math.floor(p.depth_at_ask)} contracts at this price`)}</dd>` : ""}
        </dl>
      </div>`;
    const draw = () => {
      const total = Math.max(0, Number(amt.value) || 0);
      const each = mode === "split" ? total / 2 : total;
      const pa = positionFor(each, Number(a.price_ask));
      const pb = positionFor(each, Number(b.price_ask));
      const outlay = pa.outlay + pb.outlay;
      const both = pa.grossIfWin + pb.grossIfWin - outlay;
      const onlyA = pa.grossIfWin - outlay;
      const onlyB = pb.grossIfWin - outlay;
      const illus = total * Number(parlay.combined_decimal || 0);
      let nativeBox = "";
      if (parlay.native_combo_ticker && isNum(parlay.native_combo_ask)) {
        const pn = positionFor(total, Number(parlay.native_combo_ask));
        nativeBox = `<div class="panel"><h3>${L("Combinada nativa de Kalshi", "Native Kalshi combo")} (${esc(parlay.native_combo_ticker)})</h3>
          <dl class="kv"><dt>${L("Contratos a", "Contracts at")} ${cents(parlay.native_combo_ask)}</dt><dd>${pn.contracts}</dd><dt>${L("Comisión estimada", "Estimated fee")}</dt><dd>${money(pn.fee)}</dd>
          <dt>${L("Ganancia neta si aciertan ambas", "Net profit if both hit")}</dt><dd class="pos">${money(pn.netIfWin)}</dd><dt>${L("Pérdida si falla alguna", "Loss if either misses")}</dt><dd class="neg">${money(pn.lossIfLose)}</dd></dl></div>`;
      }
      out.innerHTML = legBox(a, pa) + legBox(b, pb) + `
        <div class="panel"><h3>${L("Resultado conjunto de las dos operaciones", "Combined result of the two trades")}</h3>
          <dl class="kv">
            <dt>${L("Inversión total (con comisiones)", "Total investment (with fees)")}</dt><dd>${money(outlay)}</dd>
            <dt>${L("Aciertan ambas", "Both hit")}</dt><dd class="${both >= 0 ? "pos" : "neg"}">${money(both)}</dd>
            <dt>${L("Solo acierta la 1", "Only #1 hits")}</dt><dd class="${onlyA >= 0 ? "pos" : "neg"}">${money(onlyA)}</dd>
            <dt>${L("Solo acierta la 2", "Only #2 hits")}</dt><dd class="${onlyB >= 0 ? "pos" : "neg"}">${money(onlyB)}</dd>
            <dt>${L("Fallan ambas", "Both miss")}</dt><dd class="neg">${money(-outlay)}</dd>
            <dt>${L("Prob. IA de acertar ambas", "AI prob. both hit")}</dt><dd>${pct(parlay.joint_prob)}</dd>
          </dl>
        </div>
        ${nativeBox}
        <div class="panel"><h3>${L("Referencia ilustrativa", "Illustrative reference")} (${L("cuota", "odds")} ${dec(parlay.combined_decimal)})</h3>
          <p class="muted" style="margin:0 0 8px;font-size:13px">${L(`Si existiera una apuesta combinada a esa cuota y se arriesgara ${money(total)} entero:`, `If a combo bet existed at those odds and the full ${money(total)} were risked:`)}</p>
          <dl class="kv"><dt>${L("Retorno bruto", "Gross return")}</dt><dd>${money(illus)}</dd><dt>${L("Ganancia neta", "Net profit")}</dt><dd>${money(illus - total)}</dd><dt>${L("Pérdida", "Loss")}</dt><dd class="neg">${money(-total)}</dd></dl>
          <p class="faint" style="font-size:11.5px;margin-bottom:0">${parlay.native_combo_ticker ? L("Usa la combinada nativa de arriba para el precio real.", "Use the native combo above for the real price.") : L("No es una operación ejecutable en Kalshi para estos contratos.", "It is not an executable trade on Kalshi for these contracts.")}</p>
        </div>`;
    };
    amt.addEventListener("input", draw);
    body.querySelectorAll("#mode button").forEach((btn) => btn.addEventListener("click", () => {
      mode = btn.dataset.m;
      body.querySelectorAll("#mode button").forEach((x) => x.classList.toggle("on", x === btn));
      draw();
    }));
    draw();
  });
}
