import { getLatestParlay, NotConfigured, isFixtureMode } from "../api.js";
import {
  esc, pct, cents, dec, money, signed, fmtDateTime, ago, avatar, wireImageFallbacks, lightBadge, sportOf, sportIcon,
  STATUS_TXT, openSheet, copyText, toast, emptyState, positionFor, kalshiMarketUrl, marketTypeName, isNum, selectionTitle,
} from "../util.js";
import { confetti } from "../confetti.js";
import { whistle } from "../whistle.js";
import { waitingRoom, startWaitingClock } from "../waiting.js";

const NO_PARLAY_TITLE = "LA IA SIGUE ANALIZANDO. TODAVÍA NO HAY DOS OPORTUNIDADES CON SUFICIENTE VALOR.";
const NO_VALID_TITLE = "NO HAY DOS OPORTUNIDADES VÁLIDAS EN ESTE MOMENTO. LA IA SIGUE ANALIZANDO.";
const REVEAL_KEY = "revealed_parlay_id";

const scanning = `<div class="scan"><i></i><i></i><i></i></div>`;
const radarIcon = `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="none" stroke="currentColor" stroke-opacity=".25" stroke-width="2"/><circle cx="32" cy="32" r="18" fill="none" stroke="currentColor" stroke-opacity=".25" stroke-width="2"/><circle cx="32" cy="32" r="4" fill="var(--accent)"/><path d="M32 32 54 18" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/></svg>`;

function header(parlay) {
  const date = parlay?.target_date ? new Date(parlay.target_date + "T12:00:00").toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" }) : new Date().toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" });
  return `<div class="page-head">
    <div><div class="eyebrow">${esc(date)}</div><h1 class="page-title">Parley de hoy</h1></div>
    <div class="page-meta">${parlay ? `Análisis ${esc(ago(parlay.analyzed_at))}` : ""}</div>
  </div>`;
}

export async function renderParlay(el, _arg, alive) {
  let data;
  try {
    data = await getLatestParlay();
  } catch (e) {
    if (!alive()) return;
    if (e instanceof NotConfigured) {
      el.innerHTML = header(null) + `
        <div class="notice info">El backend todavía no está conectado (ETAPA 3). Mientras tanto no se muestra ninguna selección: la app nunca inventa datos.</div>
        ${waitingRoom()}${emptyState(NO_PARLAY_TITLE, `Cuando el servidor esté configurado, el análisis se ejecutará automáticamente y aquí aparecerá el parley.${scanning}`)}`;
      startWaitingClock(el);
      return;
    }
    throw e;
  }
  if (!alive()) return;
  const { parlay, legs } = data;

  if (!parlay) {
    el.innerHTML = header(null) + waitingRoom() + emptyState(NO_PARLAY_TITLE, `Aún no se ha completado ningún análisis.${scanning}`);
    startWaitingClock(el);
    return;
  }
  if (parlay.status === "no_parlay") {
    el.innerHTML = header(parlay) + waitingRoom() + emptyState(NO_VALID_TITLE,
      `${parlay.message ? esc(parlay.message) + "<br><br>" : ""}
       Último análisis: ${esc(fmtDateTime(parlay.analyzed_at))}${isNum(parlay.candidates_count) ? ` · ${parlay.candidates_count} mercados evaluados` : ""}.
       <br><a href="#/analysis" style="color:var(--accent)">Ver mercados analizados</a>${scanning}`);
    startWaitingClock(el);
    return;
  }
  // Integridad: un parley publicado debe tener exactamente dos patas.
  if (legs.length !== 2) {
    el.innerHTML = header(parlay) + `<div class="notice err">El último parley tiene ${legs.length} selección(es) registradas en lugar de 2. No se muestra hasta que el servidor lo corrija.</div>` + emptyState(NO_VALID_TITLE, scanning, radarIcon);
    return;
  }

  // En modo prueba la caja se muestra siempre (y no se guarda), para poder repetir la demo.
  const revealed = !isFixtureMode() && localStorage.getItem(REVEAL_KEY) === parlay.id;
  if (!revealed && parlay.status === "published") {
    renderGift(el, parlay, legs);
  } else {
    renderCards(el, parlay, legs, false);
  }
}

// ---------------- Caja de regalo ----------------
function renderGift(el, parlay, legs) {
  el.innerHTML = header(parlay) + `
    <div class="gift-stage">
      <div>
        <button class="gift" id="gift" aria-label="Abrir el parley de hoy">
          <div class="gift-glow"></div>
          <div class="gift-lid"><div class="gift-ribbon-v"></div><div class="gift-bow"></div></div>
          <div class="gift-body"><div class="gift-ribbon-v"></div></div>
          <div class="gift-badge">PARLEY LISTO</div>
          <div class="gift-icons">${["soccer", "baseball", "football", "basketball", "soccer", "basketball", "baseball", "football"]
            .map((s) => `<span>${sportIcon(s)}</span>`).join("")}</div>
        </button>
        <div class="gift-hint">Tu parley de hoy está listo.<br><b>Toca la caja para abrirlo</b></div>
      </div>
    </div>`;
  const gift = el.querySelector("#gift");
  gift.addEventListener("click", () => {
    if (gift.dataset.busy) return;
    gift.dataset.busy = "1";
    whistle(); // dentro del toque: iOS solo permite sonido así
    if (!isFixtureMode()) localStorage.setItem(REVEAL_KEY, parlay.id);
    gift.classList.add("opening");
    setTimeout(() => {
      gift.classList.remove("opening");
      gift.classList.add("open");
      confetti();
      gift.querySelectorAll(".gift-icons span").forEach((s, i, all) => {
        const a = (i / all.length) * Math.PI * 2 - Math.PI / 2;
        const r = 120 + Math.random() * 70;
        s.style.setProperty("--dx", `${Math.cos(a) * r}px`);
        s.style.setProperty("--dy", `${Math.sin(a) * r - 40}px`);
        s.style.setProperty("--rot", `${(Math.random() - 0.5) * 540}deg`);
        s.style.animationDelay = `${i * 30}ms`;
        s.classList.add("fly");
      });
      gift.classList.add("gone");
      el.querySelector(".gift-hint").style.opacity = "0";
      setTimeout(() => renderCards(el, parlay, legs, true), 1000);
    }, 480);
  });
}

// ---------------- Tarjetas ----------------
function legCard(p, i, animate) {
  const sp = sportOf(p.sport);
  const flag = STATUS_TXT[p.current_status];
  const sideTxt = p.side === "no" ? "NO" : "SÍ";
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
      <div class="mk">${esc(p.market_title)}<small>${esc(marketTypeName(p.market_type))} · comprar <b>${sideTxt}</b> · ${esc(p.market_ticker)}</small></div>
    </div>
    <div class="leg-nums">
      <div><div class="k">Precio Kalshi</div><div class="v">${cents(p.price_ask)}</div></div>
      <div><div class="k">Prob. IA</div><div class="v">${pct(p.model_prob, 0)}</div></div>
      <div><div class="k">Valor esp.</div><div class="v ${p.ev_per_contract >= 0 ? "pos" : "neg"}">${signed(p.ev_per_contract, 1, 100, "¢")}</div></div>
    </div>
    <div class="leg-why">${esc(p.summary)}</div>
    ${flag ? `<div class="notice leg-flag">${esc(flag)}</div>` : ""}
    ${!p.model_validated ? `<div class="faint" style="font-size:11.5px;margin-top:8px">⚠ Modelo no validado todavía para esta categoría.</div>` : ""}
  </a>`;
}

function renderCards(el, parlay, legs, animate) {
  const invalid = parlay.status === "invalidated";
  const native = parlay.native_combo_ticker;
  el.innerHTML = header(parlay) + `
    ${invalid ? `<div class="notice err">Este parley fue invalidado después de publicarse (${esc(parlay.message || "nueva información")}). Se conserva tal como se publicó para evaluar resultados con honestidad.</div>` : ""}
    <div class="odds-hero ${animate ? "reveal-odds" : ""}">
      <div>
        <div class="label">Cuota decimal combinada estimada</div>
        <div class="big num">${dec(parlay.combined_decimal)}</div>
        <div class="sub">${native ? `Combinada disponible en Kalshi: ${esc(native)} a ${cents(parlay.native_combo_ask)}` : "Ilustrativa: en Kalshi son dos operaciones separadas"}</div>
      </div>
      <div class="right">
        <div class="label">Prob. conjunta IA</div>
        <div class="prob num">${pct(parlay.joint_prob, 0)}</div>
        <div class="sub">${parlay.joint_prob_low != null ? `IC ${pct(parlay.joint_prob_low, 0)}–${pct(parlay.joint_prob_high, 0)}` : ""}</div>
      </div>
    </div>
    <div class="legs">${legs.map((p, i) => legCard(p, i, animate)).join("")}</div>
    <button class="btn btn-primary btn-block" id="kalshi" style="margin-top:14px">Armar en Kalshi ↗</button>
    <button class="btn btn-block" id="why" style="margin-top:10px">¿Por qué estas selecciones?</button>
    <div class="btn-row">
      <button class="btn btn-primary" id="calc">Calculadora</button>
      <button class="btn" id="copy">Copiar parley</button>
    </div>
    <div class="parlay-meta">
      <span>Analizado: ${esc(fmtDateTime(parlay.analyzed_at))}</span>
      <span>Actualizado: ${esc(fmtDateTime(parlay.updated_at))}</span>
      ${parlay.correlation_note ? `<span>Correlación: ${esc(parlay.correlation_note)}</span>` : ""}
    </div>
    <p class="faint" style="font-size:11.5px;margin:14px 4px 0">Las probabilidades son estimaciones de un modelo, no garantías. La app no ejecuta operaciones en Kalshi.</p>`;
  wireImageFallbacks(el);
  if (animate) {
    el.querySelectorAll(".leg.revealing").forEach((c, i) => setTimeout(() => { c.classList.remove("revealing"); c.classList.add("revealed"); }, 150 + i * 260));
  }
  el.querySelector("#kalshi")?.addEventListener("click", () => openKalshiSteps(legs));
  el.querySelector("#why").addEventListener("click", () => openWhy(parlay, legs));
  el.querySelector("#calc").addEventListener("click", () => openCalculator(parlay, legs));
  el.querySelector("#copy").addEventListener("click", async () => {
    const ok = await copyText(parlayText(parlay, legs));
    toast(ok ? "Parley copiado" : "No se pudo copiar");
  });
}

// ---------------- Armar en Kalshi ----------------
// Kalshi no ofrece un enlace público con la combinada ya armada (crearla exige la sesión del
// usuario en su API), así que abrimos cada mercado exacto e indicamos qué lado tocar.
// La app nunca coloca órdenes: el usuario elige el monto y confirma dentro de Kalshi.
function openKalshiSteps(legs) {
  const steps = legs.map((p, i) => {
    const url = kalshiMarketUrl(p);
    const side = p.side === "no" ? "NO" : "SÍ";
    return `<div class="panel" style="margin-bottom:10px">
      <div class="faint" style="font-size:12px">Selección ${i + 1} · ${esc(sportOf(p.sport).name)}</div>
      <div style="font-weight:700;margin:4px 0 2px">${esc(p.event_name || p.subject_name)}</div>
      <div style="font-size:14px">Toca <b>${side}</b> en «${esc(p.market_title)}» · precio registrado ${cents(p.price_ask)}</div>
      ${url ? `<a class="btn btn-primary btn-block kstep" style="margin-top:10px" href="${esc(url)}" target="_blank" rel="noopener" data-i="${i}">Abrir selección ${i + 1} en Kalshi ↗</a>` : `<p class="faint" style="font-size:12px;margin:8px 0 0">Sin enlace directo: busca ${esc(p.market_ticker)} en Kalshi.</p>`}
    </div>`;
  }).join("");
  openSheet("Armar en Kalshi", `
    <p style="font-size:14px;margin-top:0">Abre cada selección, toca el lado indicado y añádelas a la misma combinada en Kalshi. Después solo pones el monto y confirmas tú.</p>
    ${steps}
    <p class="faint" style="font-size:11.5px;margin-bottom:0">Kalshi no permite enviar una combinada ya armada por enlace sin iniciar sesión con tu cuenta, y esta app no guarda tus credenciales ni opera por ti. El precio puede haber cambiado desde que se publicó.</p>`,
    (body) => body.querySelectorAll(".kstep").forEach((a) => a.addEventListener("click", () => {
      a.textContent = `✓ Selección ${Number(a.dataset.i) + 1} abierta`;
      a.classList.remove("btn-primary");
    })));
}

// ---------------- Texto para copiar ----------------
export function parlayText(parlay, legs) {
  const lines = [`PARLEY IA — ${parlay.target_date}${isFixtureMode() ? " [DATOS DE PRUEBA, NO REALES]" : ""}`, ""];
  legs.forEach((p, i) => {
    lines.push(
      `${i + 1}) ${sportOf(p.sport).name} · ${p.competition}`,
      `   Partido: ${p.event_name}`,
      `   ${p.subject_type === "player" ? "Jugador" : "Equipo"}: ${p.subject_name}${p.subject_team ? ` (${p.subject_team})` : ""}`,
      `   Mercado: ${p.market_title}`,
      `   Línea: ${p.line ?? "—"} · Lado: ${p.side === "no" ? "NO" : "SÍ"}`,
      `   Precio al publicar: ${cents(p.price_ask)} (prob. IA ${pct(p.model_prob, 0)})`,
      `   Fecha: ${fmtDateTime(p.event_start)}`,
      `   Contrato: ${p.market_ticker}`,
      ...(kalshiMarketUrl(p) ? [`   ${kalshiMarketUrl(p)}`] : []),
      ""
    );
  });
  lines.push(`Cuota combinada ilustrativa: ${dec(parlay.combined_decimal)} · Prob. conjunta IA: ${pct(parlay.joint_prob, 0)}`);
  lines.push(parlay.native_combo_ticker ? `Combinada Kalshi: ${parlay.native_combo_ticker}` : "En Kalshi: dos operaciones separadas.");
  lines.push("Estimaciones estadísticas, no garantías. Comprueba el precio actual antes de operar.");
  return lines.join("\n");
}

// ---------------- ¿Por qué? ----------------
function openWhy(parlay, legs) {
  const r = parlay.reasoning || {};
  const listOr = (arr, cls) => (arr?.length ? `<ul class="list ${cls}">${arr.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="faint">Sin datos registrados.</p>`);
  const html = `
    ${r.why_combination ? `<div class="panel"><h3>Por qué esta combinación</h3><p class="muted" style="margin:0">${esc(r.why_combination)}</p></div>` : ""}
    ${legs.map((p, i) => {
      const x = p.explanation || {};
      return `<div class="panel">
        <h3>${i + 1}. ${esc(selectionTitle(p, " — "))}</h3>
        <p class="muted" style="margin-top:0">${esc(p.summary)}</p>
        <dl class="kv"><dt>Prob. modelo</dt><dd>${pct(p.model_prob)}</dd><dt>Precio (prob. implícita)</dt><dd>${cents(p.price_ask)}</dd><dt>Valor esperado / contrato</dt><dd>${signed(p.ev_per_contract, 1, 100, "¢")}</dd></dl>
        <div class="section-title" style="margin:14px 0 6px">A favor</div>${listOr(x.factors_for, "pro")}
        <div class="section-title" style="margin:14px 0 6px">Riesgos</div>${listOr(x.factors_against, "con")}
        ${x.uncertainty ? `<p class="faint" style="font-size:12.5px">Incertidumbre: ${esc(x.uncertainty)}</p>` : ""}
      </div>`;
    }).join("")}
    <div class="panel"><h3>Probabilidad conjunta y correlación</h3>
      <p class="muted" style="margin-top:0">${esc(r.joint_explanation || parlay.correlation_note || "Sin explicación registrada.")}</p>
      <dl class="kv"><dt>Método</dt><dd>${esc(parlay.joint_method || "—")}</dd><dt>Correlación estimada</dt><dd>${parlay.correlation != null ? dec(parlay.correlation, 2) : "no estimable"}</dd><dt>Prob. conjunta</dt><dd>${pct(parlay.joint_prob)}</dd></dl>
      ${r.uncertainty ? `<p class="faint" style="font-size:12.5px">${esc(r.uncertainty)}</p>` : ""}
    </div>
    <div class="panel"><h3>Alternativas descartadas</h3>
      ${r.excluded_summary ? `<p class="muted" style="margin-top:0">${r.excluded_summary.evaluated ?? "—"} mercados evaluados · ${r.excluded_summary.green ?? 0} verdes · ${r.excluded_summary.yellow ?? 0} amarillos · ${r.excluded_summary.red ?? 0} rojos</p>` : ""}
      ${r.alternatives?.length ? `<div class="rows">${r.alternatives.map((a) => `<div class="row"><div class="r-main"><div class="r-title">${esc(a.label)}</div><div class="r-sub">${esc(a.reason_rejected)}</div></div></div>`).join("")}</div>` : `<p class="faint">Sin alternativas registradas.</p>`}
    </div>`;
  openSheet("¿Por qué estas selecciones?", html);
}

// ---------------- Calculadora ----------------
function openCalculator(parlay, legs) {
  const [a, b] = legs;
  const html = `
    <label class="field"><span>Cantidad total a invertir (USD)</span><input id="amt" type="number" inputmode="decimal" min="1" step="1" value="20"></label>
    <div class="seg" id="mode"><button data-m="split" class="on">Dividir 50/50</button><button data-m="each">Misma cantidad en cada una</button></div>
    <div id="out"></div>
    <p class="faint" style="font-size:11.5px">Cálculo con el precio registrado al publicar y la comisión estimada de Kalshi (taker). El precio real puede haber cambiado y la profundidad del libro puede ser menor que tu orden. No incluye impuestos.</p>`;
  openSheet("Calculadora de ganancias", html, (body) => {
    let mode = "split";
    const amt = body.querySelector("#amt");
    const out = body.querySelector("#out");
    const legBox = (p, pos) => `
      <div class="panel">
        <h3>${esc(selectionTitle(p, " — "))}</h3>
        <dl class="kv">
          <dt>Precio por contrato</dt><dd>${cents(p.price_ask)} (cuota ${dec(1 / p.price_ask)})</dd>
          <dt>Contratos</dt><dd>${pos.contracts}</dd>
          <dt>Costo</dt><dd>${money(pos.cost)}</dd>
          <dt>Comisión estimada</dt><dd>${money(pos.fee)}</dd>
          <dt>Retorno bruto si gana</dt><dd>${money(pos.grossIfWin)}</dd>
          <dt>Ganancia neta si gana</dt><dd class="pos">${money(pos.netIfWin)}</dd>
          <dt>Pérdida si pierde</dt><dd class="neg">${money(pos.lossIfLose)}</dd>
          ${isNum(p.depth_at_ask) && pos.contracts > p.depth_at_ask ? `<dt class="neg">Liquidez insuficiente</dt><dd class="neg">solo ${Math.floor(p.depth_at_ask)} contratos a este precio</dd>` : ""}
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
        nativeBox = `<div class="panel"><h3>Combinada nativa de Kalshi (${esc(parlay.native_combo_ticker)})</h3>
          <dl class="kv"><dt>Contratos a ${cents(parlay.native_combo_ask)}</dt><dd>${pn.contracts}</dd><dt>Comisión estimada</dt><dd>${money(pn.fee)}</dd>
          <dt>Ganancia neta si aciertan ambas</dt><dd class="pos">${money(pn.netIfWin)}</dd><dt>Pérdida si falla alguna</dt><dd class="neg">${money(pn.lossIfLose)}</dd></dl></div>`;
      }
      out.innerHTML = legBox(a, pa) + legBox(b, pb) + `
        <div class="panel"><h3>Resultado conjunto de las dos operaciones</h3>
          <dl class="kv">
            <dt>Inversión total (con comisiones)</dt><dd>${money(outlay)}</dd>
            <dt>Aciertan ambas</dt><dd class="${both >= 0 ? "pos" : "neg"}">${money(both)}</dd>
            <dt>Solo acierta la 1</dt><dd class="${onlyA >= 0 ? "pos" : "neg"}">${money(onlyA)}</dd>
            <dt>Solo acierta la 2</dt><dd class="${onlyB >= 0 ? "pos" : "neg"}">${money(onlyB)}</dd>
            <dt>Fallan ambas</dt><dd class="neg">${money(-outlay)}</dd>
            <dt>Prob. IA de acertar ambas</dt><dd>${pct(parlay.joint_prob)}</dd>
          </dl>
        </div>
        ${nativeBox}
        <div class="panel"><h3>Referencia ilustrativa (cuota ${dec(parlay.combined_decimal)})</h3>
          <p class="muted" style="margin:0 0 8px;font-size:13px">Si existiera una apuesta combinada a esa cuota y se arriesgara ${money(total)} entero:</p>
          <dl class="kv"><dt>Retorno bruto</dt><dd>${money(illus)}</dd><dt>Ganancia neta</dt><dd>${money(illus - total)}</dd><dt>Pérdida</dt><dd class="neg">${money(-total)}</dd></dl>
          <p class="faint" style="font-size:11.5px;margin-bottom:0">${parlay.native_combo_ticker ? "Usa la combinada nativa de arriba para el precio real." : "No es una operación ejecutable en Kalshi para estos contratos."}</p>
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
