// NOVA · centro visual de búsqueda y análisis deportivo (sin voz, sin micrófono, sin conversación).
// Se busca un jugador, equipo o liga; NOVA detecta el deporte y muestra estadísticas reales de ESPN
// con números grandes y gráficas. Nada se inventa: si un dato no existe, se dice.

import { search, playerProfile, teamProfile, leagueBoard, summarize, numOf, statName, SPORT_NAME, LEAGUES, playerLive, teamLive } from "./nova-data.js";
import { projectPlayer, projectTeam, pAtLeast } from "./nova-engine.js";
import { barChart, wireChart, fmt, fmtDay } from "./nova-chart.js";
import { sfx } from "./nova-sfx.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const BLUE = ["#4fd2ff", "#2f5bff"], VIOLET = ["#c08bff", "#6d3cff"], GREEN = ["#5cf0b0", "#159a74"], RED = ["#ff7a8f", "#b02a48"];
const LUPA = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M15.4 15.4 21 21" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>`;
// Rostro de NOVA: mujer androide (dibujo propio en SVG, no es una persona real). Piel de porcelana, iris cian
// luminosos y media cara de metal pulido con juntas y una línea de luz.
const FACE = `<svg class="nova-face" viewBox="0 0 64 64" aria-hidden="true"><defs>
  <linearGradient id="nf-bg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#f7f9fc"/><stop offset="1" stop-color="#cdd6e3"/></linearGradient>
  <radialGradient id="nf-sk" cx=".42" cy=".38" r=".7"><stop offset="0" stop-color="#fbeee5"/><stop offset=".55" stop-color="#ecd0bf"/><stop offset="1" stop-color="#c49a85"/></radialGradient>
  <linearGradient id="nf-mt" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#c9d1dc"/><stop offset=".6" stop-color="#8994a6"/><stop offset=".8" stop-color="#e3e8ef"/><stop offset="1" stop-color="#7a8597"/></linearGradient>
  <linearGradient id="nf-hr" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#4a5262"/><stop offset=".45" stop-color="#22262f"/><stop offset="1" stop-color="#3a404d"/></linearGradient>
  <radialGradient id="nf-ir" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#e6fdff"/><stop offset=".45" stop-color="#5fe0ff"/><stop offset="1" stop-color="#0b78b8"/></radialGradient>
  <linearGradient id="nf-lp" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#c77a80"/><stop offset="1" stop-color="#a95d66"/></linearGradient>
  <clipPath id="nf-face"><path d="M32 13C42 13 45 21 44.6 29C44.1 37 39 45 32 46.6C25 45 19.9 37 19.4 29C19 21 22 13 32 13Z"/></clipPath>
</defs>
  <rect width="64" height="64" fill="url(#nf-bg)"/>
  <path d="M26.5 43L37.5 43L39 56L25 56Z" fill="#d9b8a5"/><path d="M26.5 43L37.5 43L37.8 47Q32 50 26.2 47Z" fill="#b08672" opacity=".55"/>
  <path d="M8 64C9 56 17 52.5 25 52L32 55L39 52C47 52.5 55 56 56 64Z" fill="url(#nf-mt)"/>
  <path d="M25 52L32 55L39 52" stroke="#5fe0ff" stroke-width=".7" fill="none" opacity=".9"/>
  <path d="M32 13C42 13 45 21 44.6 29C44.1 37 39 45 32 46.6C25 45 19.9 37 19.4 29C19 21 22 13 32 13Z" fill="url(#nf-sk)"/>
  <g clip-path="url(#nf-face)">
    <path d="M37.6 12L48 12L48 48L34.5 48L37.4 39.5L39.6 33L38.8 24Z" fill="url(#nf-mt)"/>
    <path d="M37.6 12L38.8 24L39.6 33L37.4 39.5L34.5 48" stroke="#5fe0ff" stroke-width=".55" fill="none"/>
    <path d="M38.9 21.5L45 20.5M39.5 33.2L45 35M37.6 39.2L42 41.8" stroke="#6f7a8c" stroke-width=".4"/>
    <circle cx="42.2" cy="27.6" r=".8" fill="#5fe0ff"/>
    <path d="M20 37Q24 44 31.5 46" stroke="#a87a66" stroke-width="1.2" fill="none" opacity=".35"/>
  </g>
  <path d="M18.4 31C16.6 16 24.6 9 32 9C40 9 47.6 15 45.8 31C45 23 41.6 16.8 33 16.2C27 16 21.2 20.4 18.4 31Z" fill="url(#nf-hr)"/>
  <path d="M22 18Q28 12.4 37 13.4" stroke="#8a93a4" stroke-width=".6" fill="none" opacity=".7"/>
  <path d="M22.8 25.6Q26 23.9 29.3 25.2" stroke="#5a4436" stroke-width=".9" stroke-linecap="round" fill="none"/>
  <path d="M34.7 25.2Q38 23.9 41.2 25.6" stroke="#4b5566" stroke-width=".9" stroke-linecap="round" fill="none"/>
  <path d="M23.3 29.2Q26.3 26.9 29.4 29.2Q26.3 30.9 23.3 29.2Z" fill="#fbfbfd"/>
  <path d="M34.6 29.2Q37.7 26.9 40.7 29.2Q37.7 30.9 34.6 29.2Z" fill="#f2f6fb"/>
  <circle cx="26.4" cy="29" r="1.55" fill="url(#nf-ir)"/><circle cx="37.6" cy="29" r="1.55" fill="url(#nf-ir)"/>
  <circle cx="26.4" cy="29" r=".6" fill="#06263a"/><circle cx="37.6" cy="29" r=".6" fill="#06263a"/>
  <circle cx="26.9" cy="28.5" r=".38" fill="#fff"/><circle cx="38.1" cy="28.5" r=".38" fill="#fff"/>
  <circle cx="37.6" cy="29" r="2.6" fill="#5fe0ff" opacity=".16"/>
  <path d="M23 29.1Q26.3 26.4 29.6 29M34.4 29Q37.7 26.4 41 29.1" stroke="#2a2420" stroke-width=".55" fill="none" stroke-linecap="round"/>
  <path d="M32.4 30.5Q33 34.5 33.6 36.3Q32.6 37.2 31 36.8" stroke="#b78a74" stroke-width=".6" fill="none" stroke-linecap="round"/>
  <ellipse cx="24.2" cy="35" rx="2.6" ry="1.4" fill="#e7a99c" opacity=".3"/>
  <path d="M28.4 40.3Q30.4 39.1 32 39.8Q33.6 39.1 35.6 40.3Q32 40.9 28.4 40.3Z" fill="url(#nf-lp)"/>
  <path d="M28.4 40.3Q32 43.3 35.6 40.3Q32 41.1 28.4 40.3Z" fill="#b8656e"/>
  <path d="M30.2 41.5Q32 42.1 33.8 41.5" stroke="#f3c4c4" stroke-width=".45" fill="none" opacity=".8"/>
</svg>`;
const dateLong = (iso) => new Date(iso).toLocaleString("es-MX", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

let panel = null, seq = 0, current = null;

// ---------------------------------------------------------------- botón
/** Botón de NOVA (rostro androide). floating = sobre la barra inferior; si no, dentro del anillo. */
export function mountNova(host, floating = false) {
  if (!host || host.querySelector(floating ? ".nova-btn.nova-float" : ".nova-btn:not(.nova-float)")) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = floating ? "nova-btn nova-float" : "nova-btn";
  b.setAttribute("aria-label", "Abrir NOVA: búsqueda y análisis deportivo");
  b.innerHTML = `<span class="nova-orb"><i class="nova-ring"></i>${FACE}</span><span class="nova-tag">NOVA</span>`;
  b.addEventListener("click", (e) => { e.stopPropagation(); if (b.dataset.dragged) { delete b.dataset.dragged; return; } openNova(); });
  host.appendChild(b);
  draggable(b);
}

/** NOVA se puede arrastrar a cualquier lado; la posición se recuerda (fracción del ancho/alto, vale para cualquier pantalla). */
const POS_KEY = "novaPos";
function draggable(b) {
  const place = (fx, fy) => {
    fx = Math.min(0.9, Math.max(0.1, fx)); fy = Math.min(0.9, Math.max(0.08, fy));
    Object.assign(b.style, { left: fx * 100 + "%", top: fy * 100 + "%", right: "auto", bottom: "auto", transform: "translate(-50%, -50%)" });
    return [fx, fy];
  };
  try { const p = JSON.parse(localStorage.getItem(POS_KEY)); if (Array.isArray(p)) place(p[0], p[1]); } catch { /* posición guardada rota: se usa la de siempre */ }
  b.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    const box = b.classList.contains("nova-float") ? null : b.offsetParent?.getBoundingClientRect();
    const r = box || { left: 0, top: 0, width: innerWidth, height: innerHeight };
    const sx = e.clientX, sy = e.clientY;
    let pos = null;
    b.setPointerCapture?.(e.pointerId);
    const move = (ev) => {
      if (!pos && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 8) return;   // un toque normal sigue abriendo NOVA
      pos = place((ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height);
    };
    const up = () => {
      b.removeEventListener("pointermove", move); b.removeEventListener("pointerup", up); b.removeEventListener("pointercancel", up);
      if (pos) { b.dataset.dragged = "1"; localStorage.setItem(POS_KEY, JSON.stringify(pos)); }
    };
    b.addEventListener("pointermove", move); b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up);
  });
}

// ---------------------------------------------------------------- panel
function ensurePanel() {
  if (panel) return panel;
  panel = document.createElement("div");
  panel.className = "nova";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-label", "NOVA, búsqueda y análisis deportivo");
  panel.innerHTML = `<div class="nv-card">
      <div class="nv-head">
        <div class="nv-brand"><span class="nv-logo">${FACE}</span><div><b>NOVA</b><span>Búsqueda y análisis deportivo</span></div></div>
        <button type="button" class="nv-x" aria-label="Cerrar NOVA">✕</button>
      </div>
      <form class="nv-search" autocomplete="off">
        <span class="nv-lupa">${LUPA}</span>
        <input type="search" enterkeyhint="search" placeholder="Jugador, equipo o liga…" aria-label="Buscar jugador, equipo o liga">
        <button type="button" class="nv-clear" aria-label="Borrar búsqueda" hidden>✕</button>
      </form>
      <div class="nv-body" tabindex="-1"></div>
    </div>`;
  document.body.appendChild(panel);
  const input = panel.querySelector("input"), clear = panel.querySelector(".nv-clear");
  panel.querySelector(".nv-x").addEventListener("click", closeNova);
  panel.addEventListener("click", (e) => { if (e.target === panel) closeNova(); });
  // Sonido en cada toque dentro de NOVA: las barras suenan más agudas cuanto más altas
  panel.addEventListener("pointerdown", (e) => {
    const bar = e.target.closest(".ng-bar");
    if (bar) sfx("bar", +bar.dataset.r);
    else if (e.target.closest(".nv-res, .nv-gt")) sfx("open");
    else if (e.target.closest("button")) sfx("tap");
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && panel.classList.contains("on")) closeNova(); });
  let t = 0;
  input.addEventListener("input", () => {
    clear.hidden = !input.value;
    clearTimeout(t);
    t = setTimeout(() => runSearch(input.value), 280);
  });
  clear.addEventListener("click", () => { input.value = ""; clear.hidden = true; home(); input.focus(); });
  panel.querySelector(".nv-search").addEventListener("submit", (e) => { e.preventDefault(); clearTimeout(t); runSearch(input.value, true); input.blur(); });
  return panel;
}

/** Abre NOVA. item = {kind,id,sport,league,name} abre directamente esa ficha (p. ej. desde el radar). */
export function openNova(item = null) {
  ensurePanel();
  panel.classList.add("on");
  document.body.classList.add("nova-open");
  if (item) { panel.querySelector("input").value = item.name || ""; panel.querySelector(".nv-clear").hidden = !item.name; openItem(item); }
  else if (!current) home();
  if (!item) setTimeout(() => panel.querySelector("input").focus({ preventScroll: true }), 260);
}
export function closeNova() {
  panel?.classList.remove("on");
  document.body.classList.remove("nova-open");
}

const body = () => panel.querySelector(".nv-body");
function setBody(html) { const b = body(); b.innerHTML = html; b.scrollTop = 0; return b; }
const loading = (txt) => `<div class="nv-load"><div class="nv-scan"><i></i></div><span>${esc(txt)}</span></div>`;
/** Los números grandes suben desde 0 hasta su valor real (solo números simples; «7-3» se deja tal cual). */
function countUp(root) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  root.querySelectorAll(".nv-tile b, .nv-split b, .nv-hit em b, .nv-pbig b, .nv-wdl b").forEach((el) => {
    const m = (el.dataset.v ??= el.textContent.trim()).match(/^([+-]?)(\d+(?:\.\d+)?)$/);
    if (!m) return;
    const to = parseFloat(m[2]), dec = (m[2].split(".")[1] || "").length, t0 = performance.now(), D = 900;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / D), e = 1 - (1 - k) ** 3;
      el.textContent = m[1] + (to * e).toFixed(dec);
      if (k < 1 && el.isConnected) requestAnimationFrame(step);
    };
    el.textContent = m[1] + (0).toFixed(dec);
    requestAnimationFrame(step);
  });
}
/** Barras de frecuencia: «superó X en n de N partidos». */
const hitRow = (label, k, n, i = 0, title = "") => {
  const p = n ? k / n : 0;
  return `<div class="nv-hit ${p >= 0.7 ? "good" : p <= 0.3 ? "bad" : ""}"${title ? ` title="${esc(title)}"` : ""}><span>${label}</span><div class="nv-hbar"><i style="--w:${Math.max(2, p * 100).toFixed(0)}%;--d:${(i * 0.08).toFixed(2)}s"></i></div><em><b>${k}</b> de ${n} · ${Math.round(p * 100)} %</em></div>`;
};
/** Líneas de referencia alrededor del promedio (como las de los mercados «X o más»). */
const linesFor = (a) => {
  if (a == null) return [];
  if (a < 3) return [1, 2, 3];
  const st = a >= 15 ? 5 : a >= 6 ? 2 : 1, r = (x) => Math.max(st, Math.round(x / st) * st);
  return [...new Set([r(a * 0.8), r(a), r(a * 1.2)])];
};
const probRow = (label, p, i = 0) => `<div class="nv-hit ${p >= 0.6 ? "good" : p <= 0.35 ? "bad" : ""}"><span>${label}</span><div class="nv-hbar"><i style="--w:${Math.max(2, p * 100).toFixed(0)}%;--d:${(i * 0.08).toFixed(2)}s"></i></div><em><b>${Math.round(p * 100)}</b> %</em></div>`;
const pct0 = (p) => `${Math.round(p * 100)} %`;
const SEASON_ALIAS = { totalRebounds: "avgRebounds" };
const mean = (a) => (a?.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
/** Estado físico según la lista pública de lesionados (ESPN). */
function injuryCard(d) {
  if (d.sport === "soccer") return "";
  const i = d.injury;
  if (!i) return `<div class="nv-inj ok">✓ Estado físico: no aparece en la lista de lesionados de ESPN.</div>`;
  const out = /^out$|injured reserve|suspend/i.test(i.status);
  return `<div class="nv-inj ${out ? "out" : "warn"}">${out ? "✕" : "!"} Estado físico: <b>${esc(i.status)}</b>${i.part ? ` · ${esc(i.part)}` : ""}${i.returnDate ? ` · regreso estimado ${esc(fmtDay(i.returnDate))}` : ""}${i.comment ? `<br><small>${esc(i.comment)}</small>` : ""}</div>`;
}
/** Tarjeta EN VIVO del jugador (lo que lleva en el partido de ahora). */
function playerLiveCard(d) {
  const L = d.live;
  if (!L) return "";
  return `<div class="nv-live" data-live><div class="nv-lt"><i></i>EN VIVO · ${esc(L.event)} · ${esc(L.detail)}</div><div class="nv-ls">${esc(L.score)}</div>
    ${L.played ? `<div class="nv-tiles">${d.keys.filter((k) => L.v[k] != null).map((k) => tile(statName(k, d.labels[d.names.indexOf(k)]), esc(fmt(numOf(L.v[k]))), "lleva hoy")).join("")}</div>` : `<small>Su equipo juega ahora, pero aún no tiene estadísticas en este partido.</small>`}</div>`;
}
function teamLiveCard(d) {
  const L = d.live;
  if (!L) return "";
  return `<div class="nv-live" data-live><div class="nv-lt"><i></i>EN VIVO · ${esc(L.detail)}</div><div class="nv-ls">${esc(d.abbr || d.name)} ${fmt(L.gf)} - ${fmt(L.ga)} ${esc(L.rival)}</div>
    <small>${L.local ? "Local" : "Visitante"} · ${esc(L.event)}</small>
    ${L.keys.length ? `<div class="nv-tiles">${L.keys.map((k) => tile(statName(k), esc(L.stats[k]), "en este partido")).join("")}</div>` : ""}</div>`;
}
const note = (txt, cls = "") => `<div class="nv-note ${cls}">${txt}</div>`;

function home() {
  current = null;
  const ex = [
    { q: "Stephen Curry", s: "NBA" }, { q: "Real Madrid", s: "Fútbol" }, { q: "Patrick Mahomes", s: "NFL" },
    { q: "Aaron Judge", s: "MLB" }, { q: "Connor McDavid", s: "NHL" }, { q: "Liga MX", s: "Liga" },
  ];
  setBody(`<div class="nv-home">
      <p>Escribe un <b>jugador</b>, un <b>equipo</b> o una <b>liga</b>. NOVA detecta el deporte y te muestra sus estadísticas reales con gráficas.</p>
      <div class="nv-chips">${ex.map((x) => `<button type="button" class="nv-chip" data-q="${esc(x.q)}">${esc(x.q)} <small>${esc(x.s)}</small></button>`).join("")}</div>
      <div class="nv-src">Datos: ESPN (servicios públicos). NOVA no apuesta ni ejecuta órdenes.</div>
    </div>`).querySelectorAll(".nv-chip").forEach((c) => c.addEventListener("click", () => {
    const input = panel.querySelector("input"); input.value = c.dataset.q; panel.querySelector(".nv-clear").hidden = false; runSearch(c.dataset.q, true);
  }));
}

async function runSearch(q, auto = false) {
  const my = ++seq;
  q = q.trim();
  if (q.length < 2) { if (!q) home(); return; }
  setBody(loading("Buscando…"));
  let items = [];
  try { items = await search(q); } catch { if (my === seq) setBody(note("No se pudo conectar con la fuente de datos. Revisa tu conexión e inténtalo de nuevo.", "err")); return; }
  if (my !== seq) return;
  if (!items.length) { setBody(note(`No encontré jugadores, equipos ni ligas con «${esc(q)}».`)); return; }
  // Enter / ejemplo: si el primer resultado coincide claramente, se abre directamente
  const n = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (auto && n(items[0].name).includes(n(q))) { openItem(items[0], items); return; }
  showResults(items);
}
function showResults(items) {
  current = null;
  const b = setBody(`<div class="nv-list">${items.map((it, i) => `<button type="button" class="nv-res" data-i="${i}">
      ${it.img ? `<img src="${esc(it.img)}" alt="" loading="lazy">` : `<span class="nv-ph">${esc((it.abbr || it.name || "?").slice(0, 3))}</span>`}
      <span class="nv-rt"><b>${esc(it.name)}</b><small>${esc(it.kind === "player" ? "Jugador" : it.kind === "team" ? "Equipo" : "Liga")} · ${esc(it.sub)}</small></span>
      <span class="nv-go">›</span></button>`).join("")}</div>`);
  b.querySelectorAll(".nv-res").forEach((r) => r.addEventListener("click", () => openItem(items[+r.dataset.i], items)));
  b.querySelectorAll("img").forEach((im) => im.addEventListener("error", () => im.replaceWith(Object.assign(document.createElement("span"), { className: "nv-ph", textContent: "·" }))));
}

async function openItem(it, back = null) {
  const my = ++seq;
  setBody(loading(it.kind === "team" ? "Analizando el equipo…" : it.kind === "league" ? "Cargando la liga…" : "Analizando al jugador…"));
  try {
    const d = it.kind === "team" ? await teamProfile(it) : it.kind === "league" ? await leagueBoard(it) : await playerProfile(it);
    if (my !== seq) return;
    current = d;
    const html = d.kind === "player" ? playerView(d) : d.kind === "team" ? teamView(d) : d.kind === "fighter" ? fighterView(d) : d.kind === "tennis" ? tennisView(d) : leagueView(d);
    const b = setBody((back ? `<button type="button" class="nv-back">‹ Resultados</button>` : "") + html);
    b.querySelector(".nv-back")?.addEventListener("click", () => showResults(back));
    wire(b, d);
    countUp(b);
  } catch (e) {
    if (my !== seq) return;
    setBody((back ? `<button type="button" class="nv-back">‹ Resultados</button>` : "") + note(`No se pudieron cargar los datos de ${esc(it.name)} (${esc(e.message)}).`, "err"));
    body().querySelector(".nv-back")?.addEventListener("click", () => showResults(back));
  }
}

// ---------------------------------------------------------------- vistas
const hero = (d, sub, extra = "") => `<div class="nv-hero" style="${d.color ? `--tc:${d.color}` : ""}">
    ${d.img ? `<img class="nv-face" src="${esc(d.img)}" alt="">` : `<span class="nv-face ph">${esc((d.abbr || d.name || "?").slice(0, 3))}</span>`}
    <div class="nv-hi"><span class="nv-sport">${esc(SPORT_NAME[d.sport] || "")}${d.league && LEAGUES[d.league] ? ` · ${esc(LEAGUES[d.league].name)}` : ""}</span>
      <h2>${esc(d.name)}</h2><div class="nv-sub">${sub}</div>${extra}</div>
  </div>`;
const tile = (label, big, small = "", cls = "") => `<div class="nv-tile ${cls}"><span>${esc(label)}</span><b>${big}</b>${small ? `<small>${small}</small>` : ""}</div>`;
const nextCard = (n, extra = "") => n ? `<div class="nv-next"><div class="nv-nt">PRÓXIMO PARTIDO</div><b>${esc(n.name)}</b><span>${esc(dateLong(n.date))}</span>${extra}</div>` : "";

function playerView(d) {
  if (!d.games.length) return hero(d, esc([d.team, d.position].filter(Boolean).join(" · "))) + note("ESPN no tiene partidos oficiales recientes con estadísticas para este jugador.");
  // Tendencia: últimos 5 frente a los últimos 10, para señalar dónde destaca ahora
  const g10 = d.games.slice(0, 10);
  const tiles = d.keys.map((k) => {
    const s10 = summarize(g10, k, 10), s5 = summarize(g10, k, 5);
    const trend = s10.avg ? (s5.avg - s10.avg) / Math.max(0.5, s10.avg) : 0;
    return { k, s10, s5, trend };
  });
  const best = tiles.filter((t) => t.s10.avg > 0).sort((a, b) => b.trend - a.trend)[0];
  const lead = tiles.filter((t) => t.s10.avg != null).sort((a, b) => (b.s10.avg || 0) - (a.s10.avg || 0))[0];
  const seasonRow = d.season ? (() => {
    const want = d.season.names.map((n, i) => ({ n, l: d.season.labels[i], v: d.season.values[i] })).filter((x) => /^avg|Pct$|gamesPlayed/.test(x.n)).slice(0, 12);
    return want.length ? `<div class="nv-sec">Temporada (${esc(/regular/i.test(d.season.label) ? "fase regular" : d.season.label)})</div><div class="nv-season">${want.map((x) => `<div><span>${esc(x.l)}</span><b>${esc(x.v)}</b></div>`).join("")}</div>` : "";
  })() : "";
  return hero(d, esc([d.team, d.position, d.jersey ? `#${d.jersey}` : ""].filter(Boolean).join(" · ")),
      d.teamLogo ? `<img class="nv-teamlogo" src="${esc(d.teamLogo)}" alt="">` : "")
    + injuryCard(d) + playerLiveCard(d)
    + nextCard(d.next)
    + `<div class="nv-sec">Últimos ${Math.min(10, d.games.length)} partidos oficiales</div>
      <div class="nv-tiles">${tiles.map((t) => tile(statName(t.k, d.labels[d.names.indexOf(t.k)]), fmt(t.s10.avg),
        `últ. 5: ${fmt(t.s5.avg)} ${t.trend > 0.1 ? "▲" : t.trend < -0.1 ? "▼" : "•"} · máx ${fmt(t.s10.max)} · mín ${fmt(t.s10.min)}`,
        t === best && t.trend > 0.1 ? "hot" : "")).join("")}</div>
      ${best && best.trend > 0.1 ? `<div class="nv-flag">▲ En racha: ${esc(statName(best.k))} — ${fmt(best.s5.avg)} de promedio en los últimos 5, por encima de su media de 10 (${fmt(best.s10.avg)}).</div>` : ""}
      <div class="nv-sec">Gráfica por partido</div>
      <div class="nv-ctrl"><div class="nv-stats">${d.keys.map((k, i) => `<button type="button" class="nv-pill${i === 0 ? " on" : ""}" data-k="${esc(k)}">${esc(statName(k, d.labels[d.names.indexOf(k)]))}</button>`).join("")}</div>
        <div class="nv-seg"><button type="button" data-n="5">5</button><button type="button" data-n="10" class="on">10</button></div></div>
      <div class="nv-chart"></div><div class="nv-sum"></div>
      <div class="nv-sec">Proyección del próximo partido · motor NOVA</div><div data-proj></div>
      <div class="nv-sec">Frecuencia de líneas</div><div class="nv-lines" data-lines></div>
      <div class="nv-split" data-split></div>`
    + seasonRow
    + `<div class="nv-src">Fuente: ${esc(d.source)}. ${lead ? `Su estadística principal: ${esc(statName(lead.k))} (${fmt(lead.s10.avg)} de promedio en 10 partidos).` : ""} Un partido sin participación no cuenta como cero.</div>`;
}

function teamView(d) {
  if (!d.games.length) return hero(d, esc(d.record)) + note("ESPN no tiene partidos terminados recientes para este equipo en esta competición.") + nextCard(d.next);
  const g10 = d.games, g5 = d.games.slice(0, 5);
  const wdl = (gs) => { const w = gs.filter((g) => g.res === "W").length, l = gs.filter((g) => g.res === "L").length, dr = gs.filter((g) => g.res === "D").length; return d.sport === "soccer" ? `${w}-${dr}-${l}` : `${w}-${l}${dr ? `-${dr}` : ""}`; };
  const av = (gs, k) => { const v = gs.map((g) => g[k]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const home = g10.filter((g) => g.local), away = g10.filter((g) => !g.local);
  const unit = d.sport === "soccer" || d.sport === "hockey" ? "Goles" : d.sport === "baseball" ? "Carreras" : "Puntos";
  const form = `<div class="nv-form">${g10.slice().reverse().map((g) => `<i class="r${g.res}" title="${esc(`${g.res} ${g.gf}-${g.ga} ${g.rival}`)}">${g.res === "W" ? "G" : g.res === "L" ? "P" : g.res === "D" ? "E" : "·"}</i>`).join("")}</div>`;
  const gfA = av(g10, "gf"), gaA = av(g10, "ga");
  // Promedios por partido de las estadísticas de equipo (últimos 5 con ficha)
  const statTiles = d.teamKeys.map((k) => { const s = summarize(g5, k, 5); return s.n ? tile(statName(k), fmt(s.avg), `máx ${fmt(s.max)} · mín ${fmt(s.min)}`) : ""; }).join("");
  // Tendencias de los últimos 10 (todo calculado con sus marcadores reales)
  const done = g10.filter((g) => g.gf != null && g.ga != null), N = done.length;
  const cnt = (f) => done.filter(f).length;
  let streak = "";
  if (g10[0]?.res) { let k = 0; while (k < g10.length && g10[k].res === g10[0].res) k++; const r0 = g10[0].res, word = r0 === "W" ? "victoria" : r0 === "L" ? "derrota" : "empate";
    streak = k > 1 ? `${k} ${word}s ${r0 === "D" ? "seguidos" : "seguidas"}` : `${word} en el último partido`; }
  const totAvg = N ? done.reduce((a, g) => a + g.gf + g.ga, 0) / N : null;
  const tl = totAvg != null ? Math.floor(totAvg) + 0.5 : null;
  const trends = N ? (d.sport === "soccer"
    ? [hitRow("+2.5", cnt((g) => g.gf + g.ga > 2.5), N, 0, "más de 2.5 goles en el partido"), hitRow("Ambos", cnt((g) => g.gf > 0 && g.ga > 0), N, 1, "ambos equipos marcan"),
       hitRow("0 recib.", cnt((g) => g.ga === 0), N, 2, "portería a cero"), hitRow("Marcó", cnt((g) => g.gf > 0), N, 3, "marcó al menos un gol")]
    : [hitRow(`+${fmt(tl)}`, cnt((g) => g.gf + g.ga > tl), N, 0, `total del partido por encima de ${tl}`), hitRow("Ganó", cnt((g) => g.res === "W"), N, 1),
       hitRow(`+${fmt(Math.floor(gfA) + 0.5)}`, cnt((g) => g.gf > Math.floor(gfA) + 0.5), N, 2, `${unit.toLowerCase()} a favor por encima de ${Math.floor(gfA) + 0.5}`)]).join("") : "";
  const trendBlock = N ? `<div class="nv-sec">Tendencias (últimos ${N})</div>
      <div class="nv-sum">${d.sport === "soccer" ? "Más de 2.5 goles · ambos marcan · portería a cero · marcó" : `Total del partido (prom. ${fmt(totAvg)}) · victorias · ${unit.toLowerCase()} a favor`}${streak ? ` · Racha actual: <b>${esc(streak)}</b>` : ""}</div>
      <div class="nv-lines">${trends}</div>` : "";
  let next = "";
  if (d.next) {
    const proj = "";   // la proyección completa del cruce está en su propia sección (motor NOVA)
    next = nextCard(d.next, `${d.next.rival ? `<span>${d.next.local ? "Local" : "Visitante"} vs ${esc(d.next.rival)}</span>` : ""}
      ${d.next.espnWin != null ? `<div class="nv-pbar"><i style="width:${Math.max(3, Math.min(97, d.next.espnWin))}%"></i></div><span>Proyección de ESPN: ${fmt(d.next.espnWin)} % de victoria</span>` : ""}
      ${d.next.line ? `<span>Línea: ${esc(d.next.line)}</span>` : ""}${proj}`);
  }
  // Proyección del cruce con el motor NOVA (ataque × defensa de ambos, localía; Poisson en goles)
  let projBlock = "";
  if (d.next) {
    const me = { gf: g10.map((g) => g.gf).filter((x) => x != null), ga: g10.map((g) => g.ga).filter((x) => x != null),
      gfHome: home.map((g) => g.gf).filter((x) => x != null), gfAway: away.map((g) => g.gf).filter((x) => x != null) };
    const pr = projectTeam(me, d.oppForm, { local: d.next.local, sport: d.sport });
    d.proj = pr.ok ? pr : null;
    projBlock = `<div class="nv-sec">Proyección del próximo partido · motor NOVA</div>` + (pr.ok ? `<div class="nv-proj2"><div class="nv-pt">${esc(d.next.local ? "LOCAL" : "VISITANTE")} VS ${esc(d.next.rival || "")} · ${esc(dateLong(d.next.date))}</div>
      <div class="nv-pbig"><b>${fmt(pr.gf)}</b><span>–</span><b>${fmt(pr.ga)}</b><span>${unit.toLowerCase()} esperados</span></div>
      <div class="nv-prange">${pr.top ? `Marcador más probable: <b>${esc(pr.top)}</b> · ` : ""}Total esperado <b>${fmt(pr.total)}</b></div>
      <div class="nv-wdl"><div><span>GANA</span><b>${Math.round(pr.pW * 100)}</b>%<div class="nv-hbar"><i style="--w:${(pr.pW * 100).toFixed(0)}%"></i></div></div>
        ${d.sport === "soccer" ? `<div><span>EMPATE</span><b>${Math.round(pr.pD * 100)}</b>%<div class="nv-hbar"><i style="--w:${(pr.pD * 100).toFixed(0)}%;--d:.1s"></i></div></div>` : `<div><span>TOTAL +${fmt(pr.tl)}</span><b>${Math.round(pr.pOver * 100)}</b>%<div class="nv-hbar"><i style="--w:${(pr.pOver * 100).toFixed(0)}%;--d:.1s"></i></div></div>`}
        <div><span>PIERDE</span><b>${Math.round(pr.pL * 100)}</b>%<div class="nv-hbar"><i style="--w:${(pr.pL * 100).toFixed(0)}%;--d:.2s"></i></div></div></div>
      ${d.sport === "soccer" ? `<div class="nv-lines" style="margin-top:10px">${probRow("+2.5", pr.pOver25, 0)}${probRow("Ambos", pr.pBTTS, 1)}</div>` : ""}
      ${d.next.espnWin != null ? `<div class="nv-src">Referencia externa: ESPN da ${fmt(d.next.espnWin)} % de victoria${d.next.line ? ` · línea ${esc(d.next.line)}` : ""}.</div>` : ""}
      <div class="nv-sec" style="margin-top:12px">Cómo se calculó</div>
      <ol class="nv-steps">${pr.steps.map((x, i) => `<li style="--i:${i}"><span>${esc(x.t)}</span><b>${x.v == null ? "" : fmt(x.v)}</b></li>`).join("")}
        <li style="--i:${pr.steps.length}"><span>${unit} esperados = ataque × defensa rival ÷ referencia${d.sport === "soccer" || d.sport === "hockey" ? "; probabilidades con distribución de Poisson" : "; probabilidades con distribución normal"}</span><b></b></li></ol>
      <div class="nv-src">Con sus últimos ${pr.n} partidos y los ${pr.m} del rival. Estimación estadística, no una garantía.</div></div>` : note(esc(pr.reason)));
  }
  return hero(d, esc([d.record && `Balance ${d.record}`, d.standing].filter(Boolean).join(" · ")))
    + teamLiveCard(d)
    + form
    + `<div class="nv-sec">Últimos ${g10.length} partidos</div>
      <div class="nv-tiles">${tile(`${unit} a favor`, fmt(gfA), "promedio por partido")}${tile(`${unit} en contra`, fmt(gaA), "promedio por partido")}
        ${tile(d.sport === "soccer" ? "G-E-P (10)" : "G-P (10)", wdl(g10), `últ. 5: ${wdl(g5)}`)}
        ${tile("Como local", home.length ? wdl(home) : "—", home.length ? `${fmt(av(home, "gf"))} a favor · ${fmt(av(home, "ga"))} en contra` : "")}
        ${tile("Como visitante", away.length ? wdl(away) : "—", away.length ? `${fmt(av(away, "gf"))} a favor · ${fmt(av(away, "ga"))} en contra` : "")}
        ${tile("Diferencia", gfA != null ? (gfA - gaA > 0 ? "+" : "") + fmt(gfA - gaA) : "—", "por partido")}</div>
      <div class="nv-sec">${unit}: a favor y en contra</div>
      <div class="nv-ctrl"><div></div><div class="nv-seg" data-for="gfga"><button type="button" data-n="5">5</button><button type="button" data-n="10" class="on">10</button></div></div>
      <div class="nv-chart" data-chart="gfga"></div>` + trendBlock
    + (statTiles ? `<div class="nv-sec">Estadísticas por partido (últimos 5)</div><div class="nv-tiles">${statTiles}</div>
      <div class="nv-ctrl"><div class="nv-stats">${d.teamKeys.map((k, i) => `<button type="button" class="nv-pill${i === 0 ? " on" : ""}" data-k="${esc(k)}">${esc(statName(k))}</button>`).join("")}</div></div>
      <div class="nv-chart" data-chart="team"></div>` : "")
    + next + projBlock
    + `<div class="nv-src">Fuente: ${esc(d.source)}.</div>`;
}

function fighterView(d) {
  const w = d.fights.filter((f) => f.res === "W").length, l = d.fights.filter((f) => f.res === "L").length, o = d.fights.length - w - l;
  return hero(d, esc(d.weight || "UFC"), d.flag ? `<img class="nv-teamlogo" src="${esc(d.flag)}" alt="">` : "")
    + `<div class="nv-tiles">${tile("Récord (G-P-E)", esc(d.record || "—"))}${tile("Victorias por KO/TKO", esc((d.ko || "—").split("-")[0]), d.ko ? `derrotas por KO: ${esc(d.ko.split("-")[1] ?? "—")}` : "")}
      ${tile("Por sumisión", esc((d.sub || "—").split("-")[0]), d.sub ? `derrotas por sumisión: ${esc(d.sub.split("-")[1] ?? "—")}` : "")}
      ${tile(`Últimos ${d.fights.length} combates`, `${w}-${l}`, o ? `victorias-derrotas · ${o} sin resultado/empate` : "victorias-derrotas")}</div>`
    + (d.fights.length ? `<div class="nv-sec">Asalto en que terminó cada combate</div><div class="nv-chart" data-chart="fights"></div>
      <div class="nv-fights">${d.fights.map((f) => `<div class="nv-fight r${esc(f.res)}"><i>${f.res === "W" ? "G" : f.res === "L" ? "P" : esc(f.res)}</i><span><b>vs ${esc(f.rival)}</b><small>${esc(f.evento)} · ${esc(fmtDay(f.fecha))}${f.titulo ? " · título" : ""}</small></span><em>${esc(f.metodo)}${f.asalto ? ` · R${f.asalto} ${esc(f.reloj)}` : ""}</em></div>`).join("")}</div>` : note("ESPN no tiene combates registrados para este peleador."))
    + `<div class="nv-src">Fuente: ${esc(d.source)}. Boxeo: ESPN no publica estadísticas de boxeo en su servicio gratuito.</div>`;
}
function tennisView(d) {
  return hero(d, esc([d.age && `${d.age} años`, d.hand && `Mano: ${d.hand}`].filter(Boolean).join(" · ")), d.flag ? `<img class="nv-teamlogo" src="${esc(d.flag)}" alt="">` : "")
    + `<div class="nv-tiles">${tile("Edad", esc(d.age || "—"))}${tile("Altura", esc(d.height || "—"))}${tile("Mano", esc(d.hand || "—"))}${tile("Debut", esc(d.debut || "—"))}</div>`
    + note("ESPN no publica en su servicio gratuito estadísticas por partido de tenis (sets, juegos, servicio). NOVA solo muestra lo que la fuente confirma.")
    + `<div class="nv-src">Fuente: ${esc(d.source)}.</div>`;
}
function leagueView(d) {
  if (!d.events.length) return `<div class="nv-sec">${esc(d.name)}</div>` + note("No hay partidos en el calendario de hoy para esta liga.");
  return `<div class="nv-sec">${esc(d.name)} · partidos de la jornada</div><div class="nv-games">${d.events.map((e) => `<div class="nv-game">
      <span class="nv-gst ${e.state === "in" ? "live" : ""}">${e.state === "in" ? "EN VIVO" : esc(e.state === "post" ? "FINAL" : new Date(e.date).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" }))}</span>
      ${e.teams.map((t) => `<button type="button" class="nv-gt" data-id="${esc(t.id)}" data-name="${esc(t.name)}">${t.logo ? `<img src="${esc(t.logo)}" alt="">` : ""}<span>${esc(t.name)}</span>${e.state !== "pre" && t.score != null ? `<b>${esc(t.score)}</b>` : ""}</button>`).join("")}
      <small>${esc(e.detail)}</small></div>`).join("")}</div><div class="nv-src">Toca un equipo para ver su análisis. Fuente: ESPN.</div>`;
}

// ---------------------------------------------------------------- gráficas e interacción
function wire(b, d) {
  b.querySelectorAll("img").forEach((im) => im.addEventListener("error", () => { im.style.visibility = "hidden"; }));
  if (d.kind === "player" && d.games.length) {
    let key = d.keys[0], n = 10;
    const draw = () => {
      const gs = d.games.slice(0, n).reverse();
      const s = summarize(d.games, key, n);
      const cols = gs.map((g) => ({ top: g.abr || "", bottom: fmtDay(g.fecha),
        tip: `<b>${esc(fmtDay(g.fecha))}</b> · ${g.local ? "vs" : "en"} ${esc(g.rival || "")} · ${esc(g.res || "")} ${esc(g.marcador || "")}<br>${esc(statName(key))}: <b>${esc(fmt(numOf(g.v[key])))}</b>` }));
      const box = b.querySelector(".nv-chart");
      const values = gs.map((g) => numOf(g.v[key])), kinds = gs.map(() => "");
      // En vivo: lo que lleva hoy, como última barra (roja y latiendo)
      const lv = d.live?.played ? numOf(d.live.v[key]) : null;
      if (lv != null) { values.push(lv); kinds.push("live"); cols.push({ top: "HOY", bottom: "● vivo", tip: `<b>EN VIVO</b> · ${esc(d.live.event)} · ${esc(d.live.detail)}<br>${esc(statName(key))} hasta ahora: <b>${esc(fmt(lv))}</b>` }); }
      box.innerHTML = barChart({ series: [{ name: statName(key), color: BLUE, values }], cols, avgLine: s.avg, kinds });
      wireChart(box, cols);
      drawProj();
      const hiG = gs.find((g) => numOf(g.v[key]) === s.max), loG = gs.find((g) => numOf(g.v[key]) === s.min);
      // Frecuencia: cuántas veces llegó a cada línea, y reparto local / visitante / consistencia
      const vals = gs.map((g) => ({ v: numOf(g.v[key]), g })).filter((x) => x.v != null);
      b.querySelector("[data-lines]").innerHTML = vals.length ? linesFor(s.avg).map((L, i) => hitRow(`${fmt(L)}+`, vals.filter((x) => x.v >= L).length, vals.length, i)).join("")
        : `<div class="nv-sum">Sin datos de esta estadística.</div>`;
      const avgOf = (xs) => (xs.length ? xs.reduce((a, x) => a + x.v, 0) / xs.length : null);
      const loc = vals.filter((x) => x.g.local), vis = vals.filter((x) => !x.g.local);
      const sd = vals.length > 1 ? Math.sqrt(vals.reduce((a, x) => a + (x.v - s.avg) ** 2, 0) / vals.length) : null;
      const cv = sd != null && s.avg ? sd / s.avg : null;
      const nextAbr = d.next?.name ? vals.filter((x) => x.g.abr && new RegExp(`\\b${x.g.abr}\\b`).test(d.next.name)) : [];
      b.querySelector("[data-split]").innerHTML = vals.length ? `<div><span>Local</span><b>${fmt(avgOf(loc))}</b><small>${loc.length} part.</small></div>
        <div><span>Visitante</span><b>${fmt(avgOf(vis))}</b><small>${vis.length} part.</small></div>
        <div><span>Consistencia</span><b style="font-size:15px">${cv == null ? "—" : cv < 0.25 ? "Alta" : cv < 0.5 ? "Media" : "Baja"}</b><small>${sd == null ? "" : `±${fmt(sd)} de variación`}</small></div>
        ${nextAbr.length ? `<div style="grid-column:1/-1"><span>Contra su próximo rival (${esc(nextAbr[0].g.abr)}) en estos partidos</span><b>${fmt(avgOf(nextAbr))}</b><small>${nextAbr.length} partido(s)</small></div>` : ""}` : "";
      countUp(b.querySelector("[data-lines]")); countUp(b.querySelector("[data-split]"));
      b.querySelector(".nv-sum").innerHTML = s.n ? `<b>${fmt(s.avg)}</b> de promedio en ${s.n} partidos · total ${fmt(s.total)} · máx <b>${fmt(s.max)}</b>${hiG ? ` vs ${esc(hiG.abr)} (${esc(fmtDay(hiG.fecha))})` : ""} · mín <b>${fmt(s.min)}</b>${loG ? ` vs ${esc(loG.abr)}` : ""}` : "Sin datos de esta estadística en esos partidos.";
    };
    // Proyección del próximo partido para la estadística elegida (motor NOVA, nova-engine.js)
    const drawProj = () => {
      const el = b.querySelector("[data-proj]");
      if (!el) return;
      if (!d.next) { el.innerHTML = note("No hay un próximo partido programado: no se calcula proyección."); return; }
      const label = statName(key, d.labels[d.names.indexOf(key)]);
      const sIdx = d.season ? d.season.names.indexOf(SEASON_ALIAS[key] || `avg${key[0].toUpperCase()}${key.slice(1)}`) : -1;
      const of = d.ownForm, op = d.oppForm;
      const ref = of?.gf.length >= 5 && op?.ga.length >= 5 ? mean([mean(of.gf), mean(of.ga), mean(op.gf), mean(op.ga)]) : null;
      const pr = projectPlayer(d.games.map((g) => ({ v: numOf(g.v[key]), local: g.local, fecha: g.fecha, min: numOf(g.v.minutes ?? g.v.timeOnIce) })), {
        seasonAvg: sIdx >= 0 ? numOf(d.season.values[sIdx]) : null, nextLocal: d.next.local, nextDate: d.next.date,
        oppFactor: ref ? mean(op.ga) / ref : null, injury: d.injury, sport: d.sport,
      });
      if (!pr.ok) { el.innerHTML = note(`Sin proyección de ${esc(label)}: ${esc(pr.reason)}`); return; }
      const lines = [...new Set([Math.max(1, Math.round(pr.value * 0.8)), Math.max(1, Math.round(pr.value)), Math.max(1, Math.round(pr.value * 1.2))])];
      el.innerHTML = `<div class="nv-proj2"><div class="nv-pt">PROYECCIÓN · ${esc(d.next.short || d.next.name)} · ${esc(dateLong(d.next.date))}</div>
        <div class="nv-pbig"><b>${fmt(pr.value)}</b><span>${esc(label)}</span></div>
        <div class="nv-prange">Rango probable: <b>${fmt(pr.low)} – ${fmt(pr.high)}</b> · confianza <span class="nv-conf ${pr.conf}">${pr.conf}</span>${pr.rest != null ? ` · ${pr.rest} día(s) de descanso` : ""}</div>
        <div class="nv-chart" data-pchart style="margin-top:10px"></div>
        <div class="nv-sec" style="margin-top:12px">Probabilidad según el modelo</div>
        <div class="nv-lines">${lines.map((L, i) => probRow(`${L}+`, pAtLeast(L, pr.value, pr.sd, pr.discrete), i)).join("")}</div>
        <div class="nv-sec" style="margin-top:12px">Cómo se calculó</div>
        <ol class="nv-steps">${pr.steps.map((x, i) => `<li style="--i:${i}"><span>${esc(x.t)}</span><b>${fmt(x.v)}</b></li>`).join("")}</ol>
        <div class="nv-src">Estimación estadística con sus partidos reales, su estado físico, la localía y el rival. No es una garantía${pr.doubt ? "; con su estado de duda la incertidumbre es mayor" : ""}.</div></div>`;
      // Gráfica individual: sus últimos 5 partidos y la barra dorada de la proyección con su rango
      const g5 = d.games.slice(0, 5).reverse();
      const pc = g5.map((g) => ({ top: g.abr || "", bottom: fmtDay(g.fecha), tip: `<b>${esc(fmtDay(g.fecha))}</b> · ${g.local ? "vs" : "en"} ${esc(g.rival || "")}<br>${esc(label)}: <b>${esc(fmt(numOf(g.v[key])))}</b>` }));
      pc.push({ top: d.next.oppAbbr || "PRÓX.", bottom: "proyección", tip: `<b>Proyección</b>: ${esc(fmt(pr.value))} ${esc(label)} (rango ${esc(fmt(pr.low))}–${esc(fmt(pr.high))})` });
      const pbox = el.querySelector("[data-pchart]");
      pbox.innerHTML = barChart({ series: [{ name: label, color: BLUE, values: [...g5.map((g) => numOf(g.v[key])), +pr.value.toFixed(1)] }], cols: pc, kinds: [...g5.map(() => ""), "proj"], bands: { [g5.length]: { low: pr.low, high: pr.high } }, trend: false, marks: false });
      wireChart(pbox, pc);
      countUp(el);
    };
    b.querySelectorAll(".nv-pill").forEach((p) => p.addEventListener("click", () => { b.querySelectorAll(".nv-pill").forEach((x) => x.classList.toggle("on", x === p)); key = p.dataset.k; draw(); }));
    b.querySelectorAll(".nv-seg button").forEach((p) => p.addEventListener("click", () => { b.querySelectorAll(".nv-seg button").forEach((x) => x.classList.toggle("on", x === p)); n = +p.dataset.n; draw(); }));
    draw();
    if (d.live) keepLive(b, d, () => playerLive({ sport: d.sport, league: d.league, teamId: d.teamId, id: d.id, names: d.names, labels: d.labels }), playerLiveCard, draw);
  }
  if (d.kind === "team" && d.games.length) {
    let n = 10, key = d.teamKeys[0];
    const unit = d.sport === "soccer" || d.sport === "hockey" ? "Goles" : d.sport === "baseball" ? "Carreras" : "Puntos";
    const drawGF = () => {
      const gs = d.games.slice(0, n).reverse();
      const cols = gs.map((g) => ({ top: g.abr, bottom: fmtDay(g.fecha), tip: `<b>${esc(fmtDay(g.fecha))}</b> · ${g.local ? "vs" : "en"} ${esc(g.rival)} · <b>${esc(g.gf)}-${esc(g.ga)}</b> (${g.res === "W" ? "victoria" : g.res === "L" ? "derrota" : g.res === "D" ? "empate" : "—"})` }));
      const box = b.querySelector('[data-chart="gfga"]');
      const gfv = gs.map((g) => g.gf), gav = gs.map((g) => g.ga), kinds = gs.map(() => "");
      if (d.live && d.live.gf != null) { gfv.push(d.live.gf); gav.push(d.live.ga); kinds.push("live"); cols.push({ top: "HOY", bottom: "● vivo", tip: `<b>EN VIVO</b> · ${esc(d.live.detail)} · vs ${esc(d.live.rival)} · <b>${esc(d.live.gf)}-${esc(d.live.ga)}</b>` }); }
      if (d.proj) { gfv.push(+d.proj.gf.toFixed(1)); gav.push(+d.proj.ga.toFixed(1)); kinds.push("proj"); cols.push({ top: "PROY.", bottom: "próximo", tip: `<b>Proyección</b> vs ${esc(d.next?.rival || "")}: ${esc(fmt(d.proj.gf))} a favor · ${esc(fmt(d.proj.ga))} en contra` }); }
      box.innerHTML = barChart({ series: [{ name: `${unit} a favor`, color: GREEN, values: gfv }, { name: `${unit} en contra`, color: RED, values: gav }], cols, kinds });
      wireChart(box, cols);
    };
    const drawTeam = () => {
      const box = b.querySelector('[data-chart="team"]');
      if (!box || !key) return;
      const gs = d.games.slice(0, 5).reverse();
      const s = summarize(d.games, key, 5);
      const cols = gs.map((g) => ({ top: g.abr, bottom: fmtDay(g.fecha), tip: `<b>${esc(fmtDay(g.fecha))}</b> · ${g.local ? "vs" : "en"} ${esc(g.rival)}<br>${esc(statName(key))}: <b>${esc(fmt(numOf(g.v[key])))}</b>` }));
      box.innerHTML = barChart({ series: [{ name: statName(key), color: VIOLET, values: gs.map((g) => numOf(g.v[key])) }], cols, avgLine: s.avg });
      wireChart(box, cols);
    };
    b.querySelectorAll('.nv-seg[data-for="gfga"] button').forEach((p) => p.addEventListener("click", () => { p.parentNode.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === p)); n = +p.dataset.n; drawGF(); }));
    b.querySelectorAll(".nv-pill").forEach((p) => p.addEventListener("click", () => { b.querySelectorAll(".nv-pill").forEach((x) => x.classList.toggle("on", x === p)); key = p.dataset.k; drawTeam(); }));
    drawGF(); drawTeam();
    if (d.live) keepLive(b, d, () => teamLive({ sport: d.sport, league: d.league, id: d.id }), teamLiveCard, drawGF);
  }
  if (d.kind === "fighter" && d.fights.length) {
    const fs = d.fights.slice().reverse();
    const cols = fs.map((f) => ({ top: (f.rival.split(" ").pop() || "").slice(0, 7), bottom: String(new Date(f.fecha).getFullYear()), tip: `<b>${f.res === "W" ? "Victoria" : f.res === "L" ? "Derrota" : "Sin resultado / empate"}</b> vs ${esc(f.rival)} · ${esc(f.metodo)} · asalto ${esc(f.asalto ?? "—")} (${esc(f.reloj)})` }));
    const box = b.querySelector('[data-chart="fights"]');
    box.innerHTML = barChart({ series: [{ name: "Asalto", color: VIOLET, values: fs.map((f) => f.asalto) }], cols, marks: false });
    wireChart(box, cols);
  }
  if (d.kind === "league") {
    b.querySelectorAll(".nv-gt").forEach((t) => t.addEventListener("click", () => openItem({ kind: "team", id: t.dataset.id, name: t.dataset.name, sport: d.sport, league: d.league }, null)));
  }
}

/** Mientras la ficha siga abierta y el partido en vivo, cada 40 s se actualiza la tarjeta EN VIVO y la barra de hoy
 *  (sin repetir las animaciones de entrada). Se detiene al cambiar de ficha, al cerrar NOVA o al terminar el partido. */
function keepLive(b, d, fetchLive, card, redraw) {
  const my = seq;
  const t = setInterval(async () => {
    if (my !== seq || !b.isConnected) { clearInterval(t); return; }
    if (!panel.classList.contains("on") || document.hidden) return;
    let L = null;
    try { L = await fetchLive(); } catch { return; }
    if (my !== seq) return;
    d.live = L;
    const el = b.querySelector("[data-live]");
    if (el) el.outerHTML = card(d) || "";
    b.classList.add("ng-still"); redraw();   // se queda: quitarla haría que las barras volvieran a crecer a medias
    if (!L) clearInterval(t);
  }, 40000);
}
