// Núcleo 3D v2 (DEMOSTRACIÓN, ruta #/demo): anillo del vídeo + nodos orbitales con partidos REALES de
// Kalshi, unidos al anillo por hilos eléctricos, con rayos y descargas.
//
// Datos (nunca inventados):
//  · Kalshi: el backend consulta la API oficial (GitHub Actions) y guarda los mercados en Supabase. Aquí
//    solo cuentan los partidos con un mercado ABIERTO visto en la última hora (getKalshiMatchedEvents).
//  · Estado y marcador: se verifican en directo contra el marcador público de ESPN desde el navegador
//    (sin claves). Que el mercado esté abierto NO significa que el partido esté en juego: LIVE solo si ESPN
//    dice que se está jugando. Si ESPN no responde, se usa el dato del backend solo si es reciente.
//  · Prioridad: EN VIVO, después PRÓXIMOS (los más cercanos) y, si faltan, FINAL de las últimas horas.
//
// Animación: un único bucle (el del anillo) mueve anillo, nodos, hilos y rayos a la vez, sincronizados.

import { mountRing, project, RING2 } from "./ring.js";
import { getKalshiMatchedEvents, isConfigured } from "./api.js";
import { sportOf, SPORT_ICON, kalshiMarketUrl } from "./util.js";
import { L, locale } from "./i18n.js";

const G = RING2;
const MAX_NODES = 6;
const NS = "http://www.w3.org/2000/svg";
const ESPN_PATH = {
  nba: "basketball/nba", nfl: "football/nfl", epl: "soccer/eng.1", laliga: "soccer/esp.1", seriea: "soccer/ita.1",
  bundesliga: "soccer/ger.1", ligue1: "soccer/fra.1", ucl: "soccer/uefa.champions", mls: "soccer/usa.1",
  ligamx: "soccer/mex.1", ufc: "mma/ufc",
};
const STATUS_COLOR = { live: [1.0, 0.33, 0.42], upcoming: [0.42, 0.78, 1.0], final: [0.72, 0.7, 0.9] };
const STATUS_HEX = { live: "#f03a52", upcoming: "#2f86d6", final: "#8a84b8" };

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- datos
const etDate = (iso) => {
  // ESPN agrupa los partidos por día de la costa este de EE. UU.
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  return p.replace(/-/g, "");
};

async function espnBoard(league, ymd) {
  const path = ESPN_PATH[league];
  if (!path) return null;
  const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${path}/scoreboard?dates=${ymd}&limit=300`, { cache: "no-store" });
  if (!r.ok) throw new Error("espn " + r.status);
  const j = await r.json();
  const out = new Map();
  for (const ev of j.events || []) {
    for (const comp of ev.competitions || []) {
      const st = (comp.status || ev.status || {}).type || {};
      const cs = comp.competitors || [];
      const home = cs.find((c) => c.homeAway === "home") || cs[0], away = cs.find((c) => c.homeAway === "away") || cs[1];
      const info = {
        state: st.state, name: st.name || "", short: st.shortDetail || st.detail || "",
        clock: (comp.status || {}).displayClock, period: (comp.status || {}).period,
        home: home && { score: home.score, abbr: home.team?.abbreviation || home.athlete?.shortName, logo: home.team?.logo || home.athlete?.headshot?.href, name: home.team?.displayName || home.athlete?.displayName },
        away: away && { score: away.score, abbr: away.team?.abbreviation || away.athlete?.shortName, logo: away.team?.logo || away.athlete?.headshot?.href, name: away.team?.displayName || away.athlete?.displayName },
      };
      out.set(String(comp.id), info);
      out.set(String(ev.id), info);
    }
  }
  return out;
}

function teamView(t, espn) {
  const name = t?.display_name || t?.name || espn?.name || "";
  let abbr = t?.abbr || espn?.abbr || "";
  if (!abbr && name) abbr = name.replace(/[^A-Za-zÀ-ÿ ]/g, "").split(" ").filter(Boolean).pop()?.slice(0, 3).toUpperCase() || "";
  return { name, abbr: abbr.slice(0, 5), logo: t?.logo_url || espn?.logo || "" };
}

// Partidos vistos EN VIVO en esta sesión y cuándo se vio por primera vez que terminaron: al acabar, el nodo
// muestra FINAL con el marcador unos minutos y después deja su sitio a otro partido.
const seenLive = new Set(), finalAt = new Map();
const FINAL_SHOW_MS = 12 * 60e3;

/** Lista de enfrentamientos verificados para los nodos (máx. 6). */
export async function loadMatches() {
  if (!isConfigured()) return { items: [], note: L("Conexión con Kalshi no configurada", "Kalshi connection not configured"), configured: false };
  const { events, teams, kalshi, checkedAt } = await getKalshiMatchedEvents();
  const now = Date.now();
  // Solo hace falta verificar en ESPN los que pueden estar en juego o recién terminados
  const need = events.filter((e) => ESPN_PATH[e.league] && new Date(e.start_time).getTime() < now + 20 * 60e3 && new Date(e.start_time).getTime() > now - 10 * 3600e3);
  const boards = new Map();
  await Promise.all([...new Set(need.map((e) => `${e.league}|${etDate(e.start_time)}`))].map(async (k) => {
    const [lg, ymd] = k.split("|");
    try { boards.set(k, await espnBoard(lg, ymd)); } catch { boards.set(k, null); }
  }));
  const items = [];
  for (const e of events) {
    const start = new Date(e.start_time).getTime();
    const espnId = e.id.split(":").pop();
    const board = boards.get(`${e.league}|${etDate(e.start_time)}`);
    const live = board?.get(espnId);
    let status = null, detail = "", hs = null, as = null, verified = "";
    if (live) {
      verified = "ESPN";
      if (/POSTPONED|CANCEL|SUSPEND|DELAY/i.test(live.name)) continue;
      status = live.state === "in" ? "live" : live.state === "post" ? "final" : "upcoming";
      detail = live.short;
      if (status !== "upcoming") { hs = live.home?.score; as = live.away?.score; }
    } else {
      // Sin respuesta de ESPN: un partido futuro programado es fiable; "en juego" o "final" solo si el dato es reciente
      const fresh = now - new Date(e.updated_at).getTime() < 25 * 60e3;
      if (e.status === "scheduled" && start > now) status = "upcoming";
      else if (fresh && e.status === "in_progress") status = "live";
      else if (fresh && e.status === "final") status = "final";
      else continue;
      verified = "backend";
      detail = e.status_detail || "";
      if (status !== "upcoming") { hs = e.home_score; as = e.away_score; }
    }
    if (status === "upcoming" && start > now + 36 * 3600e3) continue;
    if (status === "final" && start < now - 8 * 3600e3) continue;
    if (status === "live") seenLive.add(e.id);
    let recentFinal = false;
    if (status === "final" && seenLive.has(e.id)) {
      if (!finalAt.has(e.id)) finalAt.set(e.id, now);
      recentFinal = now - finalAt.get(e.id) < FINAL_SHOW_MS;
    }
    const km = kalshi?.[e.id];
    const url = km ? kalshiMarketUrl({ series_ticker: km.series_ticker, event_ticker: km.event_ticker, event_name: String(km.event_title || "").split(":")[0] }) : "";
    items.push({ url, recentFinal,
      id: e.id, sport: e.sport, league: e.league, start, status, detail, verified,
      home: teamView(teams[e.home_team_id], live?.home), away: teamView(teams[e.away_team_id], live?.away),
      hs: hs ?? null, as: as ?? null,
    });
  }
  // EN VIVO, los que acaban de terminar (FINAL unos minutos), PRÓXIMOS y, si faltan, otros FINAL
  const rk = (m) => (m.status === "live" ? 0 : m.recentFinal ? 1 : m.status === "upcoming" ? 2 : 3);
  items.sort((a, b) => rk(a) - rk(b) || (a.status === "final" ? b.start - a.start : a.start - b.start));
  const pick = items.slice(0, MAX_NODES);
  const espnOk = [...boards.values()].some(Boolean), espnFail = [...boards.values()].some((b) => !b);
  return { items: pick, checkedAt, configured: true, espnOk, espnFail, needEspn: boards.size > 0, counts: { live: items.filter((i) => i.status === "live").length, upcoming: items.filter((i) => i.status === "upcoming").length } };
}

// ---------------------------------------------------------------- tarjetas (SVG)
function timeLabel(ms, ampm = false) {
  const d = new Date(ms), today = new Date();
  const hm = ampm ? d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })
    : d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(today)) / 86400000);
  if (diff === 0) return `${L("HOY", "TODAY")} ${hm}`;
  if (diff === 1) return `${L("MAÑ.", "TMRW")} ${hm}`;
  return `${d.toLocaleDateString(locale, { weekday: "short" }).toUpperCase()} ${hm}`;
}

function statusLine(m, ampm = false) {
  if (m.status === "live") return `● ${L("EN VIVO", "LIVE")}${m.detail ? " · " + m.detail.slice(0, 9) : ""}`;
  if (m.status === "final") return L("FINAL", "FINAL");
  return timeLabel(m.start, ampm);
}

// Demo: el nodo ES la cápsula: los dos escudos enfrentados dentro, marcador o VS en el centro y la hora AM/PM.
function podLogo(t, x) {
  const ini = esc((t.abbr || "?").slice(0, 3));
  return `<circle cx="${x}" cy="-5" r="12.5" fill="#f1f3f7" stroke="#d7dce5" stroke-width=".7"/>
    <text x="${x}" y="-2.2" text-anchor="middle" font-size="7" font-weight="800" fill="#5b6475">${ini}</text>
    ${t.logo ? `<image href="${esc(t.logo)}" x="${x - 11}" y="-16" width="22" height="22" preserveAspectRatio="xMidYMid meet" class="mlogo"/>` : ""}`;
}
function podMarkup(m) {
  const col = STATUS_HEX[m.status];
  const mid = m.status === "upcoming" || m.hs == null || m.as == null
    ? `<text y="-2" text-anchor="middle" font-size="9" font-weight="800" fill="#9aa2b1" letter-spacing=".08em">VS</text>`
    : `<text y="-1" text-anchor="middle" font-size="12.5" font-weight="800" fill="#1d2433">${esc(`${m.hs}–${m.as}`)}</text>`;
  const icon = (SPORT_ICON[m.sport] || SPORT_ICON.other || "").replace(/^<svg[^>]*>|<\/svg>$/g, "");
  return `<g class="mcard pod">
      <rect class="pod-halo" x="-55" y="-29" width="110" height="58" rx="29" fill="none" stroke="${col}" stroke-width="5" opacity=".18"/>
      <rect x="-52" y="-26" width="104" height="52" rx="26" fill="#ffffff" fill-opacity=".82" stroke="${col}" stroke-width="1" stroke-opacity=".7"/>
      <rect x="-52" y="-26" width="104" height="52" rx="26" fill="url(#mcard-sheen)"/>
      <rect class="pod-scan" x="-49" y="-23" width="98" height="46" rx="23" fill="none" stroke="#b6c2d6" stroke-width=".6" stroke-dasharray="14 160" opacity=".8"/>
      ${podLogo(m.home, -30)}
      ${podLogo(m.away, 30)}
      ${mid}
      <text y="17.5" text-anchor="middle" font-size="7" font-weight="800" fill="${col}" letter-spacing=".04em" class="${m.status === "live" ? "mlive" : ""}">${esc(statusLine(m, true))}</text>
      <circle cx="0" cy="-26" r="6.5" fill="#ffffff" stroke="${col}" stroke-width=".9"/>
      <svg x="-4.3" y="-30.3" width="8.6" height="8.6" viewBox="0 0 32 32">${icon}</svg>
    </g>`;
}

function logoMarkup(t, x) {
  const ini = esc((t.abbr || "?").slice(0, 3));
  return `<circle cx="${x}" cy="-8" r="9.5" fill="#f1f3f7" stroke="#d7dce5" stroke-width=".6"/>
    <text x="${x}" y="-5.3" text-anchor="middle" font-size="6.5" font-weight="800" fill="#5b6475">${ini}</text>
    ${t.logo ? `<image href="${esc(t.logo)}" x="${x - 9.5}" y="-17.5" width="19" height="19" preserveAspectRatio="xMidYMid meet" class="mlogo"/>` : ""}`;
}

function cardMarkup(m) {
  const col = STATUS_HEX[m.status];
  const score = m.status === "upcoming" || m.hs == null || m.as == null ? `<text y="-3" text-anchor="middle" font-size="10" font-weight="800" fill="#9aa2b1">VS</text>`
    : `<text y="-2" text-anchor="middle" font-size="13.5" font-weight="800" fill="#1d2433">${esc(m.home.abbr && m.away.abbr ? `${m.hs} – ${m.as}` : `${m.hs}-${m.as}`)}</text>`;
  const icon = (SPORT_ICON[m.sport] || SPORT_ICON.other || "").replace(/^<svg[^>]*>|<\/svg>$/g, "");
  return `<line class="mstem" x1="0" y1="0" x2="0" y2="0" stroke="${col}"/>
    <g class="mcard">
      <rect x="-52" y="-23" width="104" height="46" rx="12" fill="#ffffff" fill-opacity=".84" stroke="${col}" stroke-width="1" stroke-opacity=".7"/>
      <rect x="-52" y="-23" width="104" height="46" rx="12" fill="url(#mcard-sheen)"/>
      ${logoMarkup(m.home, -36)}
      ${logoMarkup(m.away, 36)}
      <text x="-36" y="15" text-anchor="middle" font-size="7.6" font-weight="800" fill="#3a4252">${esc(m.home.abbr)}</text>
      <text x="36" y="15" text-anchor="middle" font-size="7.6" font-weight="800" fill="#3a4252">${esc(m.away.abbr)}</text>
      ${score}
      <text y="12.5" text-anchor="middle" font-size="6.4" font-weight="800" fill="${col}" class="${m.status === "live" ? "mlive" : ""}">${esc(statusLine(m))}</text>
      <circle cx="0" cy="-23" r="7.5" fill="#ffffff" stroke="${col}" stroke-width="1"/>
      <svg x="-5" y="-28" width="10" height="10" viewBox="0 0 32 32">${icon}</svg>
    </g>`;
}

// ---------------------------------------------------------------- animación conjunta
const MAXV = 20000;

// ---------------------------------------------------------------- corona dorada (detrás del título)
// Mismo «material» que el anillo: cientos de filamentos de luz finos sobre una superficie 3D que gira despacio,
// pero en tonos de oro. Superficie: aro de radio 1 alrededor del eje vertical con 5 puntas (altura h(θ)).
const CROWN = { cx: 170, by: 132, S: 46, tilt: 0.42, F: 6, N: 560, K: 8 };
const crownH = (t) => 0.42 + 0.62 * Math.pow((Math.cos(5 * t) + 1) / 2, 3.2);   // banda + 5 puntas
const GOLD = [[1.0, 0.58, 0.08], [1.0, 0.68, 0.16], [1.0, 0.78, 0.3], [1.0, 0.88, 0.5]];
const CROWN_SEED = Array.from({ length: 400 }, (_, i) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); });

/** Arranca el núcleo v2 en la escena. Devuelve { stop }. */
export function startCore(arena, svg, reduceMotion, opts = {}) {
  const demo = !!opts.demo;
  // Onda luminosa que recorre el círculo interior cuando un rayo del título llega al regalo
  let wave = -1;
  arena.addEventListener("core-zap", () => { if (!reduceMotion()) wave = 0; });
  const host = arena.querySelector(".core-nodes");
  const statusEl = arena.querySelector(".core-status");
  let items = [], nodes = [];
  const data = new Float32Array(MAXV * 8);
  let nV = 0;
  const C = Math.cos(G.tilt), Sn = Math.sin(G.tilt);
  const P = (x, y, z) => { const yu = y * C + z * Sn, d = z * C - y * Sn, k = G.F / (G.F + d); return [G.cx + x * k * G.S, G.cy - yu * k * G.S, d, k]; };
  const push = (p, r, g, b, a, size = 0) => { if (nV >= MAXV) return; const o = nV++ * 8; data[o] = p[0]; data[o + 1] = p[1]; data[o + 2] = p[2]; data[o + 3] = r; data[o + 4] = g; data[o + 5] = b; data[o + 6] = a; data[o + 7] = size; };
  const seg = (p, q, r, g, b, a) => { push(p, r, g, b, a); push(q, r, g, b, a); };
  const bolts = [];
  let lastPh = 0, rndTick = -1, jitter = new Float32Array(MAX_NODES * 20 * 2);

  const build = (list) => {
    host.textContent = "";
    nodes = list.map((m, i) => {
      const g = document.createElementNS(NS, "g");
      g.setAttribute("class", `mnode ${m.status}`);
      g.innerHTML = demo ? podMarkup(m) : cardMarkup(m);
      g.querySelectorAll("image.mlogo").forEach((im) => im.addEventListener("error", () => im.remove(), { once: true }));
      // Tocar el partido abre su página en Kalshi (sin abrir el regalo que hay debajo)
      const card = g.querySelector(".mcard");
      if (m.url) {
        card.classList.add("tappable");
        card.setAttribute("role", "link");
        card.setAttribute("aria-label", `${m.home.name || m.home.abbr} vs ${m.away.name || m.away.abbr}: ${L("abrir en Kalshi", "open on Kalshi")}`);
        card.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); window.open(m.url, "_blank", "noopener"); });
      }
      host.appendChild(g);
      return { m, g, card: g.querySelector(".mcard"), stem: g.querySelector(".mstem"), i, d: 0, discharge: Math.random() * 3 };
    });
  };

  const frame = (ph, U, frac) => {
    nV = 0;
    const dt = Math.max(0, Math.min(0.1, ph - lastPh)); lastPh = ph;
    const n = nodes.length;
    const tick = Math.floor(ph * 14);
    if (tick !== rndTick) { rndTick = tick; for (let i = 0; i < jitter.length; i++) jitter[i] = Math.random() * 2 - 1; }
    // --- hilos eléctricos anillo → nodo
    const order = [];
    for (const nd of nodes) {
      const i = nd.i, base = (Math.PI * 2 * i) / Math.max(n, 1);
      // demo: misma velocidad que la capa media del anillo, en una órbita inclinada (por detrás pasan por
      // encima del regalo y por delante por debajo del anillo: nunca tapan la caja)
      const u = -Math.PI / 2 + base + ph * (demo ? 0.10 : 0.06);
      const ex = demo ? 1.58 : 1.56 + 0.05 * (i % 2), ez = demo ? 1.75 : 2.02 + 0.1 * ((i + 1) % 2);
      const yN = demo ? 0.1 + 0.6 * Math.sin(u) + 0.03 * Math.sin(ph * 0.9 + i * 2.1)
        : 0.1 + 0.12 * (((i * 7) % 3) - 1) + 0.04 * Math.sin(ph * 0.9 + i * 2.1);
      const N3 = [ex * Math.cos(u), yN, ez * Math.sin(u)];
      const ra = G.R + G.r + 0.03;
      const A3 = [ra * Math.cos(u), 0.06, ra * Math.sin(u)];
      const col = STATUS_COLOR[nd.m.status];
      nd.discharge -= dt;
      const strike = nd.discharge < 0 && nd.discharge > -0.16;  // descarga fuerte que llega hasta el nodo
      if (nd.discharge < -0.16) nd.discharge = 1.8 + Math.random() * 2.2;
      const M = 18, pulse = (ph * 0.7 + i * 0.31) % 1;
      let prevB = null, prevJ = null;
      for (let s = 0; s <= M; s++) {
        const t = s / M, bump = Math.sin(Math.PI * t);
        const x = A3[0] + (N3[0] - A3[0]) * t, z = A3[2] + (N3[2] - A3[2]) * t;
        const y = A3[1] + (N3[1] - A3[1]) * t + 0.16 * bump;
        const pb = P(x, y, z);
        const jx = jitter[(i * 20 + s) * 2] * 0.05 * bump, jy = jitter[(i * 20 + s) * 2 + 1] * 0.05 * bump;
        const pj = P(x + jx, y + jy, z - jx);
        if (prevB) {
          const glow = Math.exp(-(((t - pulse) / 0.07) ** 2));
          seg(prevB, pb, 0.55 + 0.4 * glow, 0.5 + 0.45 * glow, 1.0, 0.32 + 0.65 * glow);         // hilo base (siempre unido)
          const ja = strike ? 0.95 : 0.22 + 0.25 * (jitter[(i * 20 + s) * 2] > 0.2 ? 1 : 0);
          seg(prevJ, pj, strike ? 0.95 : 0.45, strike ? 0.97 : 0.85, 1.0, ja);                       // filamento eléctrico
        }
        prevB = pb; prevJ = pj;
      }
      // partículas que viajan por la conexión
      for (let j = 0; j < 3; j++) {
        const t = (ph * 0.45 + j / 3 + i * 0.2) % 1, bump = Math.sin(Math.PI * t);
        const p = P(A3[0] + (N3[0] - A3[0]) * t, A3[1] + (N3[1] - A3[1]) * t + 0.16 * bump, A3[2] + (N3[2] - A3[2]) * t);
        push(p, 0.9, 0.95, 1.0, 0.85, 3.2);
      }
      const pN = P(...N3), pA = P(...A3);
      // destellos en los puntos de conexión y el nodo (esfera luminosa con halo)
      const fl = 0.55 + 0.45 * Math.sin(ph * 5 + i * 1.3);
      push(pA, 0.6, 0.9, 1.0, strike ? 1 : 0.55 * fl, strike ? 14 : 7);
      push(pN, col[0], col[1], col[2], strike ? 0.75 : 0.42, demo ? (strike ? 70 : 52) : strike ? 34 : 24);
      if (!demo) push(pN, Math.min(1, col[0] + 0.3), Math.min(1, col[1] + 0.3), Math.min(1, col[2] + 0.3), 1, 9);
      nd.N = pN; nd.d = pN[2];
      order.push(nd);
    }
    // --- pequeños relámpagos alrededor del anillo
    if (!reduceMotion()) {
      if (bolts.length < 3 && Math.random() < dt * 2.6) {
        const u0 = Math.random() * Math.PI * 2, du = (0.2 + Math.random() * 0.25) * (Math.random() < 0.5 ? -1 : 1);
        const v0 = -0.4 + Math.random() * 1.9, v1 = v0 + (Math.random() - 0.5) * 1.4;
        bolts.push({ u0, du, v0, v1, life: 0.14 + Math.random() * 0.14, c: [[0.55, 0.9, 1.0], [0.7, 0.55, 1.0], [0.95, 0.95, 1.0]][Math.floor(Math.random() * 3)] });
      }
    }
    for (let b = bolts.length - 1; b >= 0; b--) {
      const B = bolts[b];
      B.life -= dt;
      if (B.life <= 0) { bolts.splice(b, 1); continue; }
      let prev = null, prev2 = null;
      const K = 10;
      for (let s = 0; s <= K; s++) {
        const t = s / K, u = B.u0 + B.du * t, v = B.v0 + (B.v1 - B.v0) * t;
        const out = 1.0 + (s && s < K ? (Math.random() * 0.22 + 0.04) : 0.02) * Math.sin(Math.PI * t) * 1.4;
        const rr = G.r * out;
        const x = (G.R + rr * Math.cos(v)) * Math.cos(u), y = rr * Math.sin(v), z = (G.R + rr * Math.cos(v)) * Math.sin(u);
        const p = P(x, y, z), p2 = [p[0] + 0.7, p[1] + 0.5, p[2]];
        if (prev) { seg(prev, p, B.c[0], B.c[1], B.c[2], 0.95); seg(prev2, p2, B.c[0], B.c[1], B.c[2], 0.45); }
        prev = p; prev2 = p2;
      }
    }
    // --- onda de energía en el círculo interior (dos frentes desde atrás, donde cae el rayo, hasta delante)
    if (wave >= 0) {
      wave += dt;
      const T = 1.15, t = Math.min(1, wave / T), rad = G.R - G.r + 0.03;
      const u0 = Math.PI / 2, reach = Math.PI * (1 - Math.pow(1 - t, 2.2));
      const fade = t < 0.85 ? 1 : 1 - (t - 0.85) / 0.15;
      for (const dir of [-1, 1]) {
        const K = 26, tail = 1.25;
        let prev = null;
        for (let k = 0; k <= K; k++) {
          const f = k / K, uu = u0 + dir * Math.max(0, reach - tail * (1 - f));
          const p = P(rad * Math.cos(uu), 0.012, rad * Math.sin(uu));
          const a = fade * Math.pow(f, 1.6);
          if (prev) { seg(prev, p, 0.55 + 0.45 * f, 0.85 + 0.15 * f, 1.0, a); seg([prev[0], prev[1] + 0.6, prev[2]], [p[0], p[1] + 0.6, p[2]], 0.6, 0.8, 1.0, a * 0.5); }
          prev = p;
        }
        const head = P(rad * Math.cos(u0 + dir * reach), 0.012, rad * Math.sin(u0 + dir * reach));
        push(head, 0.85, 0.95, 1.0, fade, 22);
        push(head, 1, 1, 1, fade, 7);
      }
      // destello donde cae y donde se encuentran los dos frentes
      if (t < 0.25) push(P(0, 0.02, rad), 0.8, 0.9, 1.0, 1 - t / 0.25, 46);
      if (t > 0.8) push(P(0, 0.02, -rad), 0.85, 0.95, 1.0, fade, 40);
      // todo el círculo interior se enciende un instante
      const glow = 0.5 * Math.exp(-wave * 3);
      if (glow > 0.02) {
        let prev = null;
        for (let k = 0; k <= 48; k++) {
          const uu = (k / 48) * Math.PI * 2, p = P(rad * Math.cos(uu), 0.012, rad * Math.sin(uu));
          if (prev) seg(prev, p, 0.6, 0.8, 1.0, glow);
          prev = p;
        }
      }
      if (wave > T) wave = -1;
    }
    // --- corona de oro y sus rayos hacia cada partido que muestra el anillo (todo en la capa de atrás: d > 0)
    crown(ph, order);
    const nLines = nV;
    // halos eléctricos en el borde del anillo (puntos grandes y tenues que laten)
    for (let h = 0; h < 10; h++) {
      const u = (h / 10) * Math.PI * 2 + ph * (demo ? 0.10 : 0.06), a = 0.12 + 0.12 * Math.sin(ph * 2.3 + h * 1.7);
      push(P((G.R + G.r + 0.05) * Math.cos(u), 0, (G.R + G.r + 0.05) * Math.sin(u)), 0.45, 0.5, 1.0, a, 26);
    }
    // re-dibujar puntos tras líneas: los puntos de los hilos están mezclados; se separan por tipo
    placeCards(order);
    return { data: data.subarray(0, nV * 8), nLines: countLines(nLines), nPoints: nV - countLines(nLines) };
  };
  // Proyección de la corona (inclinada para ver el aro desde un poco arriba). Profundidad siempre > 0: lienzo de atrás.
  const CC = Math.cos(CROWN.tilt), CS = Math.sin(CROWN.tilt);
  const PC = (x, y, z) => { const yu = y * CC + z * CS, d = z * CC - y * CS, k = CROWN.F / (CROWN.F + d); return [CROWN.cx + x * k * CROWN.S, CROWN.by - yu * k * CROWN.S, 1 + d]; };
  const crownJit = new Float32Array(MAX_NODES * 20 * 2);
  function crown(ph, order) {
    // gira al revés que el anillo; cada 4 s da un acelerón repentino (~0,7 s) y vuelve a su velocidad normal
    const BURST = 4, B_LEN = 0.7, B_ANG = 2.6, bf = Math.min(1, (ph % BURST) / B_LEN);
    const rot = -(ph * 0.12 + B_ANG * (Math.floor(ph / BURST) + bf * bf * (3 - 2 * bf)));
    const R = CROWN.N, K = CROWN.K, sd = CROWN_SEED;
    // filamentos que suben por la superficie, un poco retorcidos (efecto vórtice como el anillo)
    for (let i = 0; i < R; i++) {
      const r0 = sd[i % 400], r1 = sd[(i * 7 + 3) % 400];
      const th0 = (i / R) * Math.PI * 2 + rot * (0.8 + 0.4 * r1);
      const len = 0.55 + 0.45 * r0, start = (1 - len) * sd[(i * 13 + 5) % 400];
      const c = GOLD[i % 4];
      let prev = null;
      for (let s2 = 0; s2 <= K; s2++) {
        const f = start + len * (s2 / K);
        const th = th0 + 0.22 * (f - 0.5) + 0.03 * Math.sin(f * 6 + ph * 1.3 + i);
        const rr = 1 + 0.035 * Math.sin(f * 9 + ph * 1.7 + r0 * 40);
        const x = rr * Math.cos(th), z = rr * Math.sin(th), y = f * crownH(th - rot);   // las puntas giran con la corona
        const p = PC(x, y, z);
        if (prev) {
          const front = z < 0 ? 1 : 0.38, ends = Math.pow(Math.sin(Math.PI * (s2 / K)), 0.6);
          seg(prev, p, c[0], c[1], c[2], (0.4 + 0.5 * r1) * front * ends);
        }
        prev = p;
      }
    }
    // contorno de las puntas y aros de la base: lo que hace que se lea como corona
    const rim = (yf, off, a, steps = 120) => {
      let prev = null;
      for (let k = 0; k <= steps; k++) {
        const th = (k / steps) * Math.PI * 2 + rot, rr = 1 + off;
        const x = rr * Math.cos(th), z = rr * Math.sin(th), y = yf === null ? crownH(th - rot) : yf;
        const p = PC(x, y, z);
        if (prev) seg(prev, p, 1.0, 0.8, 0.34, a * (z < 0 ? 1 : 0.5));
        prev = p;
      }
    };
    rim(null, 0, 1); rim(null, 0.025, 0.6); rim(null, -0.025, 0.6); rim(null, 0.05, 0.3);
    rim(0, 0, 1, 90); rim(0.04, 0.02, 0.6, 90); rim(0.1, 0.02, 0.5, 90); rim(0.3, 0.02, 0.5, 90); rim(0.36, 0.02, 0.35, 90); rim(0.18, 0.015, 0.4, 90); rim(0.24, 0.015, 0.35, 90);
    // cuerpo dorado suave: resplandor a lo largo de la banda (le da volumen, como la luz del anillo)
    for (let k = 0; k < 24; k++) {
      const th = (k / 24) * Math.PI * 2 + rot, z = Math.sin(th);
      push(PC(Math.cos(th), 0.2, z), 1.0, 0.6, 0.12, z < 0 ? 0.24 : 0.1, 28);
    }
    // chispas que recorren la corona y joyas en las puntas
    for (let j = 0; j < 14; j++) {
      const th = sd[j * 11 % 400] * Math.PI * 2 + rot, f = (ph * (0.25 + 0.2 * sd[j * 5 % 400]) + sd[j * 3 % 400]) % 1;
      const z = Math.sin(th);
      push(PC(Math.cos(th), f * crownH(th - rot), z), 1.0, 0.95, 0.75, z < 0 ? 0.9 : 0.35, 2.6);
    }
    // estrella dorada de 5 puntas en cada punta de la corona (siempre de frente, titila y gira un poco)
    for (let t = 0; t < 5; t++) {
      const th = (t / 5) * Math.PI * 2, thr = th + rot, z = Math.sin(thr);
      const tip = PC(Math.cos(thr), crownH(th) + 0.02, z);
      const fl = 0.7 + 0.3 * Math.sin(ph * 3 + t * 1.7), vis = z < 0 ? 1 : 0.45;
      const c = [tip[0], tip[1] - 6.5, tip[2]], R0 = 5.2 * (0.9 + 0.1 * fl), spin = Math.sin(ph * 0.8 + t) * 0.25;
      for (const k of [1, 0.78, 0.56, 0.34]) {
        let prev = null;
        for (let q = 0; q <= 10; q++) {
          const a = -Math.PI / 2 + spin + (q * Math.PI) / 5, r = (q % 2 ? 0.42 : 1) * R0 * k;
          const p = [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a), c[2]];
          if (prev) seg(prev, p, 1.0, 0.78 + 0.15 * (1 - k), 0.22 + 0.4 * (1 - k), (0.95 - 0.25 * (1 - k)) * vis * fl);
          prev = p;
        }
      }
      push(c, 1.0, 0.72, 0.2, 0.5 * vis * fl, 20);
      push(c, 1.0, 0.97, 0.8, 0.95 * vis, 4.5);
    }
    // destello: cada pocos segundos un brillo recorre el borde de las puntas y la corona centellea
    const fp = (ph % BURST) / 1.1;   // el destello acompaña al acelerón
    if (fp < 1) {
      const thg = rot + fp * Math.PI * 2, zg = Math.sin(thg), env = Math.sin(Math.PI * fp);
      const g = PC(Math.cos(thg), crownH(thg - rot), zg);
      push(g, 1.0, 0.95, 0.75, env * (zg < 0 ? 1 : 0.4), 40);
      push(g, 1.0, 1.0, 0.95, env * (zg < 0 ? 1 : 0.4), 9);
      push([CROWN.cx, CROWN.by - 22, 1], 1.0, 0.8, 0.35, 0.35 * env, 150);
    }
    push([CROWN.cx, CROWN.by - 18, 1], 1.0, 0.7, 0.25, 0.18, 120);   // resplandor dorado suave
    // rayos corona → partido: mismo dibujo que los del anillo (hilo base, filamento eléctrico, pulso, partículas)
    for (const nd of order) {
      if (!nd.N) continue;
      const i = nd.i, N = nd.N;
      const xb = 0.75 * clamp((N[0] - CROWN.cx) / 130, -1, 1), A = PC(xb, 0, -Math.sqrt(1 - xb * xb));
      A[2] = 1;
      const dx = N[0] - A[0], dy = N[1] - A[1], L2 = Math.hypot(dx, dy) || 1, nx = -dy / L2, ny = dx / L2;
      const bow = (i % 2 ? 1 : -1) * Math.min(18, L2 * 0.08);
      nd.cdis = (nd.cdis ?? Math.random() * 3) - Math.max(0, Math.min(0.1, ph - (nd.cph ?? ph)));
      nd.cph = ph;
      const strike = nd.cdis < 0 && nd.cdis > -0.16;
      if (nd.cdis < -0.16) nd.cdis = 1.8 + Math.random() * 2.2;
      if (Math.floor(ph * 14) !== nd.ctk) { nd.ctk = Math.floor(ph * 14); for (let q = 0; q < 40; q++) crownJit[i * 40 + q] = Math.random() * 2 - 1; }
      const M = 18, pulse = (ph * 0.7 + i * 0.31) % 1;
      let prevB = null, prevJ = null;
      for (let s2 = 0; s2 <= M; s2++) {
        const t = s2 / M, bump = Math.sin(Math.PI * t);
        const bx = A[0] + dx * t + nx * bow * bump, by = A[1] + dy * t + ny * bow * bump;
        const j = crownJit[i * 40 + s2 * 2] * 3.2 * bump;
        const pb = [bx, by, 1], pj = [bx + nx * j, by + ny * j, 1];
        if (prevB) {
          const glow = Math.exp(-(((t - pulse) / 0.07) ** 2));
          for (const o of [-0.55, 0, 0.55]) {   // tres hilos juntos: rayo más grueso
            seg([prevB[0] + nx * o, prevB[1] + ny * o, 1], [pb[0] + nx * o, pb[1] + ny * o, 1], 1.0, 0.66 + 0.3 * glow, 0.14 + 0.5 * glow, (0.4 + 0.6 * glow) * (o ? 0.7 : 1));
          }
          const ja = strike ? 0.95 : 0.22 + 0.25 * (crownJit[i * 40 + s2 * 2] > 0.2 ? 1 : 0);
          seg(prevJ, pj, 1.0, strike ? 0.95 : 0.78, strike ? 0.75 : 0.3, ja);
          seg([prevJ[0] + nx * 0.5, prevJ[1] + ny * 0.5, 1], [pj[0] + nx * 0.5, pj[1] + ny * 0.5, 1], 1.0, strike ? 0.95 : 0.78, strike ? 0.75 : 0.3, ja * 0.7);
        }
        prevB = pb; prevJ = pj;
      }
      for (let q = 0; q < 3; q++) {
        const t = (ph * 0.45 + q / 3 + i * 0.2) % 1, bump = Math.sin(Math.PI * t);
        push([A[0] + dx * t + nx * bow * bump, A[1] + dy * t + ny * bow * bump, 1], 1.0, 0.9, 0.6, 0.85, 4.2);
      }
      const fl = 0.55 + 0.45 * Math.sin(ph * 5 + i * 1.3);
      push(A, 1.0, 0.8, 0.35, strike ? 1 : 0.55 * fl, strike ? 14 : 7);
    }
  }
  // Los puntos se han ido metiendo entre las líneas: reordenar para que las líneas queden primero
  const tmp = new Float32Array(MAXV * 8);
  function countLines(_n) {
    let li = 0, pi = 0;
    const pts = [];
    for (let v = 0; v < nV; v++) {
      if (data[v * 8 + 7] > 0) pts.push(v);
      else { tmp.set(data.subarray(v * 8, v * 8 + 8), li * 8); li++; }
    }
    for (const v of pts) { tmp.set(data.subarray(v * 8, v * 8 + 8), (li + pi) * 8); pi++; }
    data.set(tmp.subarray(0, nV * 8));
    return li;
  }

  let lastOrder = "";
  function placeCards(order) {
    for (const nd of order) {
      if (!nd.N) continue;
      const [x, y, d, k] = nd.N;
      if (demo) {   // la cápsula va sobre el propio nodo, con tamaño según la profundidad
        const sc = clamp(0.62 + (k - 0.86) * 1.05, 0.6, 1.0);
        const cx = clamp(x, 48, 292);
        nd.card.setAttribute("transform", `translate(${cx.toFixed(1)} ${y.toFixed(1)}) scale(${sc.toFixed(3)})`);
        nd.g.setAttribute("opacity", (0.55 + 0.45 * clamp((k - 0.86) / 0.38, 0, 1)).toFixed(2));
        continue;
      }
      const above = y < G.cy;
      const sc = clamp(0.84 + (k - 1) * 1.1, 0.8, 1.06);
      const off = 16 + 23 * sc;
      const cx = clamp(x, 56, 284), cy = above ? y - off : y + off;
      const vis = reduceMotion() ? 1 : smooth(14, 52, Math.abs(y - G.cy));
      nd.card.setAttribute("transform", `translate(${cx.toFixed(1)} ${cy.toFixed(1)}) scale(${sc.toFixed(3)})`);
      nd.g.setAttribute("opacity", (0.25 + 0.75 * vis).toFixed(2));
      nd.stem.setAttribute("x1", x.toFixed(1)); nd.stem.setAttribute("y1", y.toFixed(1));
      nd.stem.setAttribute("x2", cx.toFixed(1)); nd.stem.setAttribute("y2", (above ? cy + 23 * sc : cy - 23 * sc).toFixed(1));
    }
    // los de delante por encima de los de detrás (solo se reordena si cambia)
    const sorted = order.slice().sort((a, b) => b.d - a.d);
    const key = sorted.map((n) => n.i).join(",");
    if (key !== lastOrder) { lastOrder = key; for (const nd of sorted) host.appendChild(nd.g); }
  }

  const ring = mountRing(arena, reduceMotion, G, { lockQuality: demo, frame, stop: () => { stopped = true; clearInterval(timer); clearInterval(liveTimer); } });
  let stopped = false, timer = 0, liveTimer = 0;
  const setStatus = (html) => { if (statusEl) statusEl.innerHTML = html; };
  async function refresh() {
    try {
      const r = await loadMatches();
      if (stopped || !arena.isConnected) return;
      const key = JSON.stringify(r.items.map((m) => [m.id, m.status, m.hs, m.as, m.detail, m.url]));
      if (key !== items.key) { items = r.items; items.key = key; build(items); ring?.redraw?.(); }
      if (!r.configured) setStatus(esc(r.note));
      else if (!r.items.length) setStatus(L("Ahora mismo no hay partidos verificados con mercado abierto en Kalshi", "No verified games with an open Kalshi market right now"));
      else {
        // Se dice exactamente de dónde sale el estado (sin afirmar una verificación que no se hizo)
        const src = !r.needEspn ? L("aún no empiezan: estado del calendario", "not started yet: schedule status")
          : r.espnOk && !r.espnFail ? L("estado verificado con ESPN", "status checked with ESPN")
          : r.espnOk ? L("estado verificado con ESPN (parcial)", "status checked with ESPN (partial)")
          : L("ESPN no responde: estado del backend", "ESPN not responding: backend status");
        setStatus(`${L("Partidos con mercado en Kalshi", "Games with a Kalshi market")}: <b>${r.counts.live}</b> ${L("en vivo", "live")} · <b>${r.counts.upcoming}</b> ${L("próximos", "upcoming")} · ${src} · ${new Date().toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`);
      }
    } catch (e) {
      if (!stopped) setStatus(L("No se pudieron cargar los partidos (se reintenta solo)", "Could not load games (retrying automatically)"));
    }
  }
  refresh();
  timer = setInterval(() => { if (!document.hidden) refresh(); }, 60e3);
  // Con partidos en juego, el marcador se comprueba cada 30 s
  liveTimer = setInterval(() => { if (!document.hidden && items.some?.((m) => m.status === "live")) refresh(); }, 30e3);
  if (!ring) { stopped = true; clearInterval(timer); clearInterval(liveTimer); }
  return { stop: () => ring?.stop() };
}
