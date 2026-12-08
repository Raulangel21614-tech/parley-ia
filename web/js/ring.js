// Anillo de energía alrededor del regalo: un vórtice elíptico (toroide visto en perspectiva) hecho de
// muchos filamentos finos y curvos azul/violeta, con una corona de nodos que titilan, ondas de luz que
// recorren la corona, partículas y destellos. Los objetos deportivos del parlay orbitan y el anillo los
// "captura". Todo es SVG propio y ligero (sin filtros de desenfoque, que traban el iPhone).
//
// Truco de la perspectiva: el anillo se dibuja como un CÍRCULO y se aplasta en vertical (scale 1×K). Así
// basta con girar el círculo para que parezca que el anillo orbita en 3D. La mitad de atrás se pinta
// detrás del regalo y la de delante, delante: el regalo queda "dentro" del vórtice.

import { sportOf, SPORT_ICON } from "./util.js";

export const RING = { cx: 170, cy: 336, ri: 70, ro: 166, k: 0.4 };
const PALETTE = ["#7d8bff", "#5f9bff", "#9a7dff", "#c4b6ff", "#8fc0ff", "#6f7dff", "#dcd4ff"];

let seed = 23;
const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280); // fijo: mismo dibujo en cada pintado
const pol = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
const f1 = (n) => n.toFixed(1);

/** Filamento curvo: nace en el borde interior oscuro y se arquea hacia el perímetro (giro de vórtice). */
function filament(a, opts = {}) {
  const { ri, ro } = RING;
  const sw = 0.5 + rnd() * 0.4;
  const [x0, y0] = pol(ri + rnd() * 6, a);
  const [x1, y1] = pol(ro - rnd() * 16, a + sw);
  const [cx, cy] = pol((ri + ro) / 2 + 14 + rnd() * 20, a + sw * 0.28);
  const col = opts.color || PALETTE[Math.floor(rnd() * PALETTE.length)];
  const op = opts.op ?? 0.38 + rnd() * 0.45;
  const w = opts.w ?? 0.7 + rnd() * 0.9;
  return `<path d="M${f1(x0)} ${f1(y0)}Q${f1(cx)} ${f1(cy)} ${f1(x1)} ${f1(y1)}" stroke="${col}" stroke-opacity="${op.toFixed(2)}" stroke-width="${w.toFixed(2)}"/>`;
}

function buildDefs() {
  seed = 23;
  // Tres familias de filamentos que titilan con desfase (no pulsan todos a la vez)
  const fams = [[], [], []];
  for (let i = 0; i < 186; i++) fams[i % 3].push(filament((i / 186) * Math.PI * 2 + rnd() * 0.05));
  // Ondas de luz: un sector de filamentos brillantes que da vueltas más rápido que el resto
  const wave = (from, span, n) => {
    let s = "";
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const fade = Math.sin(t * Math.PI); // más intenso en el centro del sector
      s += filament(from + t * span, { color: t > 0.35 && t < 0.65 ? "#e6defc" : "#a9b8ff", op: 0.35 + 0.65 * fade, w: 1 + 0.9 * fade });
    }
    return s;
  };
  const g = (id, inner) => `<g id="${id}" fill="none" stroke-linecap="round">${inner}</g>`;
  return `
    <radialGradient id="ring-pool" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#03051a" stop-opacity=".96"/><stop offset=".62" stop-color="#070b2e" stop-opacity=".88"/><stop offset=".86" stop-color="#0a1040" stop-opacity=".45"/><stop offset="1" stop-color="#0a1040" stop-opacity="0"/></radialGradient>
    <radialGradient id="ring-hole" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#02030c"/><stop offset=".7" stop-color="#070a24"/><stop offset="1" stop-color="#1a1f5c" stop-opacity="0"/></radialGradient>
    <radialGradient id="ring-halo" cx=".5" cy=".5" r=".5"><stop offset=".35" stop-color="#5b5bff" stop-opacity=".0"/><stop offset=".62" stop-color="#6a5cff" stop-opacity=".45"/><stop offset=".8" stop-color="#3d6bff" stop-opacity=".22"/><stop offset="1" stop-color="#3d6bff" stop-opacity="0"/></radialGradient>
    <radialGradient id="gift-halo" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#b9a8ff" stop-opacity=".38"/><stop offset="1" stop-color="#b9a8ff" stop-opacity="0"/></radialGradient>
    <radialGradient id="node-glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#f3efff" stop-opacity=".9"/><stop offset="1" stop-color="#b9a8ff" stop-opacity="0"/></radialGradient>
    <clipPath id="ring-clip-back" clipPathUnits="userSpaceOnUse"><rect x="-400" y="0" width="1140" height="${RING.cy}"/></clipPath>
    <clipPath id="ring-clip-front" clipPathUnits="userSpaceOnUse"><rect x="-400" y="${RING.cy}" width="1140" height="900"/></clipPath>
    ${g("ring-f1", fams[0].join(""))}${g("ring-f2", fams[1].join(""))}${g("ring-f3", fams[2].join(""))}
    ${g("ring-w1", wave(0, 1.15, 26))}${g("ring-w2", wave(Math.PI, 0.8, 16))}`;
}

function nodesAndParticles() {
  seed = 91;
  const { ro, ri } = RING;
  let nodes = "";
  const N = 44;
  for (let i = 0; i < N; i++) {
    const [x, y] = pol(ro + 7, (i / N) * Math.PI * 2);
    const big = i % 5 === 0;
    nodes += `${big ? `<circle cx="${f1(x)}" cy="${f1(y)}" r="8" fill="url(#node-glow)" class="rn-glow" style="--d:${(i * 0.21).toFixed(2)}s"/>` : ""}<circle class="rn" cx="${f1(x)}" cy="${f1(y)}" r="${big ? 2.8 : 2}" style="--d:${(i * 0.21).toFixed(2)}s"/>`;
  }
  let parts = "";
  for (let i = 0; i < 26; i++) {
    const [x, y] = pol(ri + 10 + rnd() * (ro - ri + 14), rnd() * Math.PI * 2);
    parts += `<circle class="rp" cx="${f1(x)}" cy="${f1(y)}" r="${(0.7 + rnd() * 0.9).toFixed(2)}" style="--d:${(rnd() * 4).toFixed(2)}s"/>`;
  }
  return { nodes, parts };
}

const DEF_MARKUP = buildDefs();
const { nodes: NODES, parts: PARTS } = nodesAndParticles();
export const RING_DEFS = DEF_MARKUP;

/** Una mitad del anillo (atrás o delante del regalo). */
function layer(which) {
  const { cx, cy, ri, ro, k } = RING;
  const front = which === "front";
  // Fondo azul marino, halo y centro oscuro: completos (sin recortar), detrás del regalo
  const base = front ? "" : `<g class="ring-base" aria-hidden="true">
    <ellipse cx="${cx}" cy="${cy}" rx="${ro + 46}" ry="${(ro + 46) * k + 22}" fill="url(#ring-pool)"/>
    <ellipse class="ring-halo" cx="${cx}" cy="${cy}" rx="${ro + 34}" ry="${(ro + 34) * k + 14}" fill="url(#ring-halo)"/>
    <ellipse cx="${cx}" cy="${cy}" rx="${ri + 10}" ry="${(ri + 10) * k}" fill="url(#ring-hole)"/>
  </g>`;
  return `${base}<g class="ring ring-${which}" clip-path="url(#ring-clip-${which})" aria-hidden="true">
    <g transform="translate(${cx} ${cy}) scale(1 ${k})">
      <g transform="translate(0 -24) scale(.93)" opacity=".45"><use href="#ring-f2" class="ring-spin"/></g>
      <use href="#ring-f1" class="ring-spin rs1"/>
      <use href="#ring-f2" class="ring-spin rs2"/>
      <use href="#ring-f3" class="ring-spin rs3"/>
      <use href="#ring-w1" class="ring-wave"/>
      <use href="#ring-w2" class="ring-wave2"/>
      <circle r="${ri + 2}" fill="none" stroke="#c4b6ff" stroke-opacity=".5" stroke-width="1.6"/>
      <g class="ring-spin ring-nodes">${NODES}</g>
      <g class="ring-parts">${PARTS}</g>
    </g>
  </g>${front ? `<ellipse class="ring-flash" cx="${cx}" cy="${cy}" rx="${ro + 10}" ry="${(ro + 10) * k}" fill="url(#ring-halo)" aria-hidden="true"/>` : ""}`;
}

export const RING_BACK = layer("back");
export const RING_FRONT = layer("front");
/** Capa de los objetos deportivos: por encima de los jugadores para que se lean bien. */
export const RING_ORBS = `<g class="ring-orbs"></g>`;
/** Halo suave detrás del regalo que late con el anillo (el regalo no se toca). */
export const GIFT_HALO = `<ellipse class="gift-halo" cx="170" cy="292" rx="86" ry="74" fill="url(#gift-halo)"/>`;

// ---------- objetos deportivos que el anillo atrae
const EXTRA_ICON = {
  tennis: `<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="#d4ff3a"/><path d="M5 7c6 4 6 14 0 18M27 7c-6 4-6 14 0 18" fill="none" stroke="#fff" stroke-width="2"/></svg>`,
  glove: `<svg viewBox="0 0 32 32"><path d="M8 26V12c0-2 1-3 2.4-3S12 10 12 11V6.6C12 5 13 4 14.2 4s2.3 1 2.3 2.6V5.8C16.5 4.4 17.5 3.5 18.7 3.5S21 4.5 21 6v1.5c0-1.2 1-2 2-2s2.1.9 2.1 2.2V18c0 5-3.5 8.6-8.4 8.6Z" fill="#a0602a"/><path d="M8 20c-3 0-5-2-5-4.5S5 12 7 13" fill="#8a4f20"/><path d="M12 11v8M16.5 7v11M21 8v10" stroke="#6b3a14" stroke-width="1"/><circle cx="6" cy="17" r="3.2" fill="#f8f5ee"/></svg>`,
};
const iconFor = (sport, alt) => {
  if (sport === "baseball" && alt) return EXTRA_ICON.glove;
  return EXTRA_ICON[sport] || SPORT_ICON[sport] || SPORT_ICON.other;
};

function orbMarkup(sport, alt) {
  const label = sportOf(sport).name;
  const w = 30 + label.length * 4.9;
  const color = sportOf(sport).color;
  return `<line class="orb-link" x1="0" y1="0" x2="0" y2="0"/>
    <g class="orb-body">
      <rect x="${f1(-w / 2)}" y="-10" width="${f1(w)}" height="20" rx="10" fill="#0b1030" fill-opacity=".88" stroke="${color}" stroke-width="1.3"/>
      <svg x="${f1(-w / 2 + 4)}" y="-7.5" width="15" height="15" viewBox="0 0 32 32">${iconFor(sport, alt).replace(/^<svg[^>]*>|<\/svg>$/g, "")}</svg>
      <text x="${f1(-w / 2 + 23)}" y="3.6" font-size="9.5" font-weight="700" fill="#eef0ff">${label}</text>
    </g>`;
}

const ease = (t) => t * t * (3 - 2 * t);
const NS = "http://www.w3.org/2000/svg";

/**
 * Bucle de objetos: aparecen alrededor del anillo, orbitan, el vórtice los atrae (acelerando en espiral),
 * destello de captura y desaparecen. Solo deportes del parlay (data-sports de la escena).
 * `tween(ctl, ms, fn)` y `reduceMotion()` vienen de la escena (se cancelan solos al salir).
 */
export async function runRingObjects(ctl, svg, tween, reduceMotion) {
  const host = svg.querySelector(".ring-orbs");
  const arena = svg.closest(".arena");
  if (!host || !arena) return;
  const wait = (ms) => tween(ctl, ms, () => {});
  let n = 0, lastSport = "";
  await wait(1500);
  for (;;) {
    const sports = (arena.dataset.sports || "").split(",").filter(Boolean);
    if (!sports.length || reduceMotion() || arena.classList.contains("opening")) { await wait(1500); continue; }
    // no repetir el mismo deporte seguido si hay más de uno
    let sport = sports[n % sports.length];
    if (sports.length > 1 && sport === lastSport) sport = sports[(n + 1) % sports.length];
    lastSport = sport;
    const alt = n % 2 === 1;
    n++;
    const g = document.createElementNS(NS, "g");
    g.setAttribute("class", "orb");
    g.innerHTML = orbMarkup(sport, alt);
    host.appendChild(g);
    const body = g.querySelector(".orb-body"), link = g.querySelector(".orb-link");
    const a0 = Math.random() * Math.PI * 2;
    const { cx, ro, k } = RING;
    const ocy = 318, orx = 128, ory = 104;          // órbita exterior (dentro de la pantalla)
    const crx = (RING.ri + ro) / 2, cry = crx * k;   // corona (donde se captura)
    let fx = 0, fy = 0;
    try {
      await tween(ctl, 4600, (t) => {
        let r = 1, ang = a0 + 0.55 * Math.min(t / 0.6, 1), sc = 1, op = 1, lk = 0.55;
        if (t < 0.12) { sc = 0.6 + 0.4 * ease(t / 0.12); op = t / 0.12; }
        if (t > 0.6) {
          const u = Math.min((t - 0.6) / 0.3, 1), e = u * u * u;    // aceleración hacia el vórtice
          r = 1 - e; ang += 1.3 * e; sc = 1 - 0.75 * e; lk = 0.55 * (1 - u);
        }
        // mezcla entre la órbita exterior y la corona del anillo
        const x = cx + Math.cos(ang) * (crx + (orx - crx) * r);
        const y = (RING.cy + (ocy - RING.cy) * r) + Math.sin(ang) * (cry + (ory - cry) * r);
        if (t > 0.9) op = 1 - (t - 0.9) / 0.1;
        fx = x; fy = y;
        body.setAttribute("transform", `translate(${f1(x)} ${f1(y)}) scale(${(sc * 1.35).toFixed(3)})`);
        body.setAttribute("opacity", op.toFixed(2));
        // conector fino hacia el punto de la corona en ese mismo ángulo
        link.setAttribute("x1", f1(x)); link.setAttribute("y1", f1(y));
        link.setAttribute("x2", f1(cx + Math.cos(ang) * ro)); link.setAttribute("y2", f1(RING.cy + Math.sin(ang) * ro * k));
        link.setAttribute("stroke-opacity", (lk * op).toFixed(2));
      });
      // destello de captura en la corona
      const fl = document.createElementNS(NS, "circle");
      fl.setAttribute("class", "orb-flash");
      fl.setAttribute("cx", f1(fx)); fl.setAttribute("cy", f1(fy));
      host.appendChild(fl);
      g.remove();
      await tween(ctl, 520, (t) => { fl.setAttribute("r", (2 + 20 * ease(t)).toFixed(1)); fl.setAttribute("opacity", (1 - t).toFixed(2)); });
      fl.remove();
    } finally {
      g.remove();
    }
    await wait(900 + Math.random() * 900);
  }
}
