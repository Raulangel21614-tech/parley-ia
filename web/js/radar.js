// Radar deportivo de «En vivo»: lienzo con anillos, barrido giratorio y partículas; encima, señales reales
// (escudos, rostros y equipos de los marcadores de ESPN) que aparecen cuando las alcanza el barrido y se
// desvanecen. Con partidos en vivo muestra esos; si no, los próximos de hoy, y lo dice (nunca finge un directo).
// Tocar una señal abre su ficha en NOVA.

import { radarSignals } from "./nova-data.js";
import { openNova } from "./nova.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const TAU = Math.PI * 2;
const SWEEP_S = 4.2;          // segundos por vuelta
const MAX_BLIPS = 7;
const REFRESH_MS = 120e3;

let R = null;   // estado único del radar (se conserva entre recargas de la pantalla)

function build() {
  const el = document.createElement("div");
  el.className = "radar-x";
  el.innerHTML = `<div class="rx-dial"><canvas class="rx-cv" aria-hidden="true"></canvas><div class="rx-blips"></div>
      <div class="rx-center"><b>SCAN</b></div></div>
    <div class="rx-status"><i class="rx-dot"></i><span>Conectando con los marcadores…</span></div>`;
  return {
    el, cv: el.querySelector(".rx-cv"), layer: el.querySelector(".rx-blips"), status: el.querySelector(".rx-status span"), dot: el.querySelector(".rx-dot"),
    signals: [], queue: [], blips: [], dots: [], parts: [], raf: 0, t0: performance.now(), last: 0, fetched: 0, size: 0, dpr: 1, loading: false,
  };
}

/** Monta (o mueve) el radar dentro de slot. Se puede llamar en cada recarga de la pantalla. */
export function mountRadar(slot) {
  if (!slot) return;
  if (!R) R = build();
  slot.appendChild(R.el);
  resize();
  if (!R.ro) { R.ro = new ResizeObserver(resize); R.ro.observe(R.el.querySelector(".rx-dial")); }
  if (Date.now() - R.fetched > REFRESH_MS) load();
  if (!R.raf) R.raf = requestAnimationFrame(frame);
}

function resize() {
  const dial = R.el.querySelector(".rx-dial");
  const s = dial.clientWidth;   // tamaño sin transformaciones CSS
  if (!s) return;
  // Nitidez: lienzo a la densidad real de la pantalla (hasta 3×)
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  if (s === R.size && dpr === R.dpr) return;
  R.size = s; R.dpr = dpr;
  R.cv.width = Math.round(s * dpr); R.cv.height = Math.round(s * dpr);
  R.parts = Array.from({ length: 70 }, () => ({ a: Math.random() * TAU, r: Math.sqrt(Math.random()) * 0.96, v: (Math.random() - 0.5) * 0.04, z: Math.random() }));
}

async function load() {
  if (R.loading) return;
  R.loading = true;
  try {
    const d = await radarSignals();
    R.fetched = Date.now();
    R.signals = d.signals;
    R.queue = [];
    R.status.textContent = d.live
      ? `${d.live} partido${d.live === 1 ? "" : "s"} en vivo detectado${d.live === 1 ? "" : "s"} · toca una señal para analizarla`
      : d.total ? `Sin partidos en vivo ahora · mostrando la programación próxima (${d.total} partidos)` : "Sin partidos en vivo ni próximos en las ligas vigiladas";
    R.dot.classList.toggle("live", d.live > 0);
    // Puntos de actividad: uno por partido (ángulo estable por equipo)
    R.dots = d.signals.filter((s) => s.type === "team").map((s) => ({ a: hashAng(s.id + s.league), r: 0.25 + (hashAng(s.name) / TAU) * 0.65, live: s.live, f: 0 }));
  } catch {
    R.status.textContent = "No se pudo leer la fuente de marcadores; se reintenta en unos minutos";
    R.fetched = Date.now() - REFRESH_MS + 30e3;
  } finally { R.loading = false; }
}
function hashAng(s) { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 3600) / 3600 * TAU; }

/** Siguiente señal a mostrar (rota por todas antes de repetir). */
function nextSignal() {
  if (!R.signals.length) return null;
  if (!R.queue.length) R.queue = R.signals.slice().sort(() => Math.random() - 0.5);
  const busy = new Set(R.blips.map((b) => b.s.type + b.s.id));
  for (let k = 0; k < R.queue.length; k++) { const s = R.queue.shift(); if (!busy.has(s.type + s.id)) return s; R.queue.push(s); }
  return null;
}

function spawn(sweepA) {
  const s = nextSignal();
  if (!s) return;
  // Justo detrás del barrido, para que «aparezca» cuando la línea pasa; unos cerca del borde y otros dentro,
  // y siempre separada de las señales que ya están a la vista (sin amontonarse)
  let a = 0, r = 0, ok = false;
  for (let k = 0; k < 10 && !ok; k++) {
    a = sweepA - 0.12 - Math.random() * (0.25 + k * 0.35);
    r = s.type === "player" ? 0.3 + Math.random() * 0.34 : 0.45 + Math.random() * 0.42;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    ok = R.blips.every((o) => Math.hypot(Math.cos(o.a) * o.r - x, Math.sin(o.a) * o.r - y) > 0.42);
  }
  if (!ok) return;   // no hay hueco ahora: se intenta en la siguiente pasada
  const node = document.createElement("button");
  node.type = "button";
  node.className = `rx-blip ${s.type}${s.live ? " live" : ""}`;
  node.setAttribute("aria-label", `${s.name}: abrir en NOVA`);
  node.innerHTML = `${s.img ? `<img src="${esc(s.img)}" alt="" draggable="false">` : `<span class="rx-ini">${esc((s.abbr || s.short || s.name).slice(0, 3))}</span>`}
    <span class="rx-lbl"><b>${esc(s.type === "team" ? s.abbr || s.name : s.short || s.name)}</b>${s.tag ? `<small>${esc(s.tag)}</small>` : ""}</span>`;
  node.querySelector("img")?.addEventListener("error", (e) => { e.target.replaceWith(Object.assign(document.createElement("span"), { className: "rx-ini", textContent: (s.abbr || s.name).slice(0, 3) })); });
  node.addEventListener("click", (e) => { e.stopPropagation(); openNova({ kind: s.type === "team" ? "team" : "player", id: s.id, name: s.name, sport: s.sport, league: s.league }); });
  const x = 50 + Math.cos(a) * r * 50, y = 50 + Math.sin(a) * r * 50;
  node.style.left = `${x}%`; node.style.top = `${y}%`;
  if (x > 62) node.classList.add("lbl-left");
  R.layer.appendChild(node);
  requestAnimationFrame(() => node.classList.add("in"));
  R.blips.push({ s, a, r, node, born: performance.now(), life: 6500 + Math.random() * 3500 });
}

function frame(now) {
  R.raf = 0;
  if (!R.el.isConnected) return;           // fuera de «En vivo»: se para (se reanuda al volver)
  R.raf = requestAnimationFrame(frame);
  if (document.hidden) { R.last = 0; return; }
  if (Date.now() - R.fetched > REFRESH_MS) load();
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const t = (now - R.t0) / 1000;
  const sweepA = reduce ? -Math.PI / 4 : ((t / SWEEP_S) % 1) * TAU - Math.PI / 2;
  draw(sweepA, t, reduce);
  // Ciclo de vida de las señales
  for (let i = R.blips.length - 1; i >= 0; i--) {
    const b = R.blips[i];
    const age = now - b.born;
    const d = angDist(sweepA, b.a);
    if (d < 0.18 && age > 900) { b.node.classList.add("ping"); setTimeout(() => b.node.classList.remove("ping"), 450); }
    if (age > b.life && !b.out) { b.out = true; b.node.classList.remove("in"); b.node.classList.add("out"); setTimeout(() => b.node.remove(), 900); R.blips.splice(i, 1); }
  }
  if (!R.last || now - R.last > 1100) {
    R.last = now;
    if (R.blips.length < Math.min(MAX_BLIPS, R.signals.length)) spawn(sweepA);
  }
}
const angDist = (s, a) => { let d = (s - a) % TAU; if (d < 0) d += TAU; return d; };   // cuánto ha pasado el barrido desde a

function draw(sweepA, t, reduce) {
  const c = R.cv.getContext("2d"), S = R.cv.width, r = S / 2, cx = r, cy = r;
  c.clearRect(0, 0, S, S);
  c.save();
  c.beginPath(); c.arc(cx, cy, r - 1, 0, TAU); c.clip();
  // Fondo con profundidad
  const bg = c.createRadialGradient(cx, cy, 0, cx, cy, r);
  bg.addColorStop(0, "#0a2a3a"); bg.addColorStop(0.55, "#06141f"); bg.addColorStop(1, "#02070d");
  c.fillStyle = bg; c.fillRect(0, 0, S, S);
  // Rejilla hexagonal muy tenue
  c.strokeStyle = "rgba(70,200,255,.05)"; c.lineWidth = 1 * R.dpr;
  const step = S / 14;
  for (let x = -step; x < S + step; x += step) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + S * 0.3, S); c.stroke(); }
  // Anillos concéntricos y referencias
  for (let k = 1; k <= 4; k++) {
    c.beginPath(); c.arc(cx, cy, (r - 6 * R.dpr) * k / 4, 0, TAU);
    c.strokeStyle = k === 4 ? "rgba(90,230,255,.55)" : "rgba(80,220,255,.2)"; c.lineWidth = (k === 4 ? 1.6 : 1) * R.dpr; c.stroke();
  }
  c.strokeStyle = "rgba(80,220,255,.16)"; c.lineWidth = 1 * R.dpr;
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4; c.beginPath(); c.moveTo(cx - Math.cos(a) * r, cy - Math.sin(a) * r); c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); c.stroke(); }
  // Marcas de grados en el borde
  for (let k = 0; k < 72; k++) {
    const a = k / 72 * TAU, l = (k % 6 === 0 ? 9 : 4) * R.dpr;
    c.beginPath(); c.moveTo(cx + Math.cos(a) * (r - 3 * R.dpr), cy + Math.sin(a) * (r - 3 * R.dpr)); c.lineTo(cx + Math.cos(a) * (r - 3 * R.dpr - l), cy + Math.sin(a) * (r - 3 * R.dpr - l));
    c.strokeStyle = k % 6 === 0 ? "rgba(120,240,255,.6)" : "rgba(120,240,255,.25)"; c.stroke();
  }
  // Barrido: estela cónica y línea luminosa
  const trail = 1.25;
  if (c.createConicGradient) {
    const g = c.createConicGradient(sweepA - trail, cx, cy);
    g.addColorStop(0, "rgba(40,255,190,0)"); g.addColorStop(trail / TAU * 0.7, "rgba(40,230,255,.10)"); g.addColorStop(trail / TAU, "rgba(60,255,200,.38)"); g.addColorStop(trail / TAU + 0.0001, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, r, sweepA - trail, sweepA); c.closePath(); c.fill();
  } else {
    for (let k = 0; k < 24; k++) { const a0 = sweepA - trail * (k + 1) / 24, a1 = sweepA - trail * k / 24; c.fillStyle = `rgba(50,240,220,${0.3 * (1 - k / 24) ** 2})`; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, r, a0, a1); c.closePath(); c.fill(); }
  }
  c.shadowColor = "rgba(90,255,220,.9)"; c.shadowBlur = 12 * R.dpr;
  c.strokeStyle = "rgba(170,255,235,.95)"; c.lineWidth = 2 * R.dpr;
  c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(sweepA) * r, cy + Math.sin(sweepA) * r); c.stroke();
  c.shadowBlur = 0;
  // Partículas que derivan; se iluminan al paso del barrido
  for (const p of R.parts) {
    if (!reduce) p.a += p.v * 0.016;
    const d = angDist(sweepA, p.a), glow = d < 1 ? 1 - d : 0;
    const x = cx + Math.cos(p.a) * p.r * r, y = cy + Math.sin(p.a) * p.r * r;
    c.fillStyle = `rgba(${glow > 0.1 ? "150,255,220" : "90,200,255"},${0.18 + 0.6 * glow * glow + 0.12 * p.z})`;
    c.beginPath(); c.arc(x, y, (0.8 + 1.4 * p.z + 1.2 * glow) * R.dpr, 0, TAU); c.fill();
  }
  // Puntos de actividad (partidos reales): parpadean al pasar el barrido; los de partidos en vivo, en verde
  for (const p of R.dots) {
    const d = angDist(sweepA, p.a), glow = d < 1.6 ? 1 - d / 1.6 : 0;
    const x = cx + Math.cos(p.a) * p.r * r, y = cy + Math.sin(p.a) * p.r * r, s = (2.4 + 2.6 * glow) * R.dpr;
    c.fillStyle = p.live ? `rgba(80,255,150,${0.35 + 0.65 * glow})` : `rgba(120,200,255,${0.25 + 0.6 * glow})`;
    c.shadowColor = p.live ? "#3dff9a" : "#5fc8ff"; c.shadowBlur = 10 * glow * R.dpr;
    c.beginPath(); c.arc(x, y, s, 0, TAU); c.fill();
    if (glow > 0.6) { c.strokeStyle = `rgba(150,255,220,${(glow - 0.6) * 1.5})`; c.lineWidth = 1 * R.dpr; c.beginPath(); c.arc(x, y, s + (1 - glow) * 18 * R.dpr, 0, TAU); c.stroke(); }
  }
  c.shadowBlur = 0;
  // Brillo central y viñeta
  const cg = c.createRadialGradient(cx, cy, 0, cx, cy, r * 0.22);
  cg.addColorStop(0, "rgba(120,240,255,.35)"); cg.addColorStop(1, "rgba(120,240,255,0)");
  c.fillStyle = cg; c.fillRect(0, 0, S, S);
  const vg = c.createRadialGradient(cx, cy, r * 0.7, cx, cy, r);
  vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,.55)");
  c.fillStyle = vg; c.fillRect(0, 0, S, S);
  c.restore();
}
