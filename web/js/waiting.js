// Escena del parley: un regalo en el centro y cinco deportistas genéricos (personajes dibujados, no
// personas reales) corriendo y jugando a su alrededor. Mientras no hay parley, el regalo tiene un
// candado ROJO y vibra; cuando hay parley, el candado se abre en VERDE con destellos.
// Todo es SVG propio; las animaciones respetan «reducir movimiento» del iPhone (ver app.css).

const TONES = {
  medium: { base: "#c68642", shade: "#9a5f2c", hi: "#e0a970", lip: "#8a4a2c", iris: "#3a2414" },
  fair:   { base: "#efc8a8", shade: "#cf9c7b", hi: "#fbe2cd", lip: "#b8706a", iris: "#4a6a8a" },
  deep:   { base: "#5e3b22", shade: "#3f2615", hi: "#8a5a38", lip: "#3e2216", iris: "#1e130b" },
  brown:  { base: "#8d5524", shade: "#653a17", hi: "#b27846", lip: "#5a2e18", iris: "#24170c" },
  light:  { base: "#e8b993", shade: "#c48d66", hi: "#f6d6ba", lip: "#a8655a", iris: "#4b3a26" },
};

const gradients = (p, t) => `
  <radialGradient id="${p}-sk" cx=".45" cy=".35" r=".75"><stop offset="0" stop-color="${t.hi}"/><stop offset=".55" stop-color="${t.base}"/><stop offset="1" stop-color="${t.shade}"/></radialGradient>
  <linearGradient id="${p}-lb" x1="0" x2="1"><stop offset="0" stop-color="${t.shade}"/><stop offset=".5" stop-color="${t.base}"/><stop offset=".7" stop-color="${t.hi}"/><stop offset="1" stop-color="${t.shade}"/></linearGradient>`;

// ---------- cabeza de perfil (mira a la derecha), centrada en 0,0, ~23 de alto
function head(p, t, hair) {
  return `
    <ellipse cx="-1.4" cy=".8" rx="1.9" ry="3.1" fill="${t.base}"/><path d="M-1.6-.8q1 1.4.2 3.2" stroke="${t.shade}" stroke-width=".5" fill="none"/>
    <path d="M-8 2C-9-9-4-12.4 1-12.4C6-12.4 8.5-8.4 8.6-3.2L9.2-1C9.6.3 10.9 1.7 11 2.4C11 3.1 10.1 3.3 9.6 3.5L9.8 4.6C9.9 5.2 9.4 5.6 9.4 6C9.6 6.7 9.2 7.4 8.6 7.7C8.4 9.4 7 10.6 4.6 10.9C2 11.1 0 10 -1.6 8.4C-4.6 7.8-7.4 5.6-8 2Z" fill="url(#${p}-sk)"/>
    <path d="M8.6 7.7C8.4 9.4 7 10.6 4.6 10.9C2 11.1 0 10-1.6 8.4C1 9.6 5 9.6 8.6 7.7Z" fill="${t.shade}" opacity=".5"/>
    <path d="M3.6-3.7Q6-4.8 8.1-3.7" stroke="${hair}" stroke-width="1.1" stroke-linecap="round" fill="none"/>
    <path d="M4-1.5Q5.7-2.8 7.3-1.6Q5.8-.6 4-1.5Z" fill="#f3efe9"/><circle cx="6.3" cy="-1.65" r=".8" fill="${t.iris}"/><circle cx="6.5" cy="-1.75" r=".36" fill="#0b0b0b"/>
    <path d="M3.9-1.55Q5.7-3.1 7.4-1.65" stroke="#1a1310" stroke-width=".5" fill="none"/>
    <path d="M9.2 2.7q-.9.5-1.6.1" stroke="${t.shade}" stroke-width=".6" fill="none"/>
    <path d="M8.2 5.05L9.75 5" stroke="${t.lip}" stroke-width=".9" stroke-linecap="round"/>
    <ellipse cx="5.4" cy="2.4" rx="2" ry="1.3" fill="${t.shade}" opacity=".22"/>`;
}

// ---------- extremidades (articulación en 0,0, hacia abajo)
const thigh = (p, cloth, back) => `<path d="M-5-1C-6 9-4.6 19-3.6 26L3.6 26C4.6 18 6 8 5-1Z" fill="url(#${p}-lb)"/>${cloth ? `<path d="M-5.8-2L5.8-2L5.4 ${cloth.len}L-4.8 ${cloth.len}Z" fill="${cloth.fill}"/>` : ""}`;
const shin = (p, sock, shoe, bare) => `<path d="M-3.6 0C-4 10-2.6 18-2.4 24L2.4 24C2.8 16 4 8 3.6 0Z" fill="url(#${p}-lb)"/>
  ${sock ? `<path d="M-3.3 ${sock.from}L3.4 ${sock.from}L2.5 24L-2.5 24Z" fill="${sock.fill}"/>` : ""}
  ${bare ? `<path d="M-3 22.5L6 22.5Q9.5 23.4 9.5 26L-3.4 26Z" fill="url(#${p}-lb)"/>`
         : `<path d="M-3.4 22L7 22Q10.6 22.8 10.6 26.2L-3.8 26.2Z" fill="${shoe}"/><path d="M-3.8 25.2H10.6" stroke="#ddd" stroke-width="1.1"/>`}`;
const upperArm = (p, sleeve) => `<path d="M-3.2-1C-3.8 7-3.2 14-2.7 18L2.7 18C3.1 12 3.8 6 3.2-1Z" fill="url(#${p}-lb)"/>${sleeve ? `<path d="M-4.2-2.4L4.2-2.4L3.8 8L-3.8 8Z" fill="${sleeve}"/>` : ""}`;
const forearm = (p, hand) => `<path d="M-2.7 0L-2.2 15L2.2 15L2.7 0Z" fill="url(#${p}-lb)"/>${hand || `<circle cx="0" cy="16.4" r="3" fill="url(#${p}-sk)"/>`}`;

// Una pierna/brazo con su articulación intermedia animable
const leg = (side, x, y, p, o) => `<g transform="translate(${x} ${y})"><g class="thigh-${side}">${thigh(p, o.shorts)}
  <g transform="translate(0 26)"><g class="knee-${side}">${shin(p, o.sock, o.shoe, o.bare)}</g></g></g></g>`;
const arm = (side, x, y, p, o) => `<g transform="translate(${x} ${y})"><g class="arm-${side}">${upperArm(p, o.sleeve)}
  <g transform="translate(0 18)"><g class="elbow-${side}">${forearm(p, o[`hand_${side}`])}${o[`prop_${side}`] || ""}</g></g></g></g>`;

const TORSO = "M-7.2-52C-8.8-66-7.8-80-4.4-89.5L7.4-89.5C10.4-81 9.8-66 7.6-52Z";

function figure(p, t, o) {
  return `<g class="bob">
    <g filter="url(#dim)">${arm("b", 1, -86, p, o)}${leg("b", 0, -52, p, o)}</g>
    <path d="M.4-94L5.6-94L6.4-86L-.4-86Z" fill="url(#${p}-lb)"/>
    <path d="${TORSO}" fill="${o.shirt}"/>${o.torsoDetail || ""}
    <path d="${TORSO}" fill="url(#shine)"/>
    ${leg("f", 0, -52, p, o)}
    <g transform="translate(3.2 -101) scale(.82)">${head(p, t, o.hairColor)}${o.hair}</g>
    ${arm("f", 1, -86, p, o)}
    ${o.extra || ""}
  </g>`;
}

// ---------- los cinco deportistas
const glove = (c) => `<circle cx="0" cy="17.4" r="4.6" fill="${c}"/><circle cx="-1.3" cy="15.8" r="1.6" fill="#fff" opacity=".25"/><rect x="-3" y="12.4" width="6" height="2.6" rx="1" fill="#f2f2f2"/>`;
const mmaGlove = `<circle cx="0" cy="16.8" r="3.6" fill="#141414"/><rect x="-2.6" y="13" width="5.2" height="2.4" rx="1" fill="#f2f2f2"/>`;

const RUNNERS = [
  { id: "soc", tone: "medium", lane: 392, scale: 1.12, name: "Fútbol", o: {
      shirt: "#c8102e", sleeve: "#c8102e", hairColor: "#1b120c", shorts: { fill: "#f2f2f2", len: 14 }, sock: { from: 6, fill: "#c8102e" }, shoe: "#111",
      torsoDetail: `<text x="1" y="-64" font-size="10" font-weight="800" fill="#fff" font-family="system-ui" text-anchor="middle">11</text>`,
      hair: `<path d="M-8.2-1.5C-9.6-10-3.4-13.8 2-13.4C7-13 9.6-9.6 9-5.6C6.4-8.4 1.6-8.8-1.6-7.2C-3.8-5.4-5.4-3.2-6.4-.6Z" fill="#1b120c"/>`,
      extra: `<g transform="translate(19 -6)"><g class="ball-roll"><g class="ball-spin"><circle r="6" fill="#f5f5f5"/><path d="M0-2.3L2.2-.7 1.3 1.9-1.3 1.9-2.2-.7Z" fill="#1d1d1d"/><path d="M0-6V-2.3M5.7-1.9 2.2-.7M3.5 4.9 1.3 1.9M-3.5 4.9-1.3 1.9M-5.7-1.9-2.2-.7" stroke="#1d1d1d" stroke-width=".6"/><circle r="6" fill="url(#ballsh)"/></g></g></g>` } },
  { id: "bsb", tone: "fair", lane: 330, scale: 1.0, name: "Béisbol", o: {
      shirt: "url(#pin)", sleeve: "url(#pin)", hairColor: "#6b4a2b", shorts: { fill: "#b9bcc2", len: 26 }, sock: { from: 4, fill: "#1c2a4a" }, shoe: "#151515",
      torsoDetail: `<path d="M1-89V-52" stroke="#1c2a4a" stroke-width=".7"/><path d="M-8-55H8" stroke="#1c2a4a" stroke-width="3"/>`,
      hair: `<path d="M-8.8-3C-9.2-11-3.2-14.2 2-13.8C7-13.4 9.4-9.8 9.2-5.6L15.4-4.8Q16-3.4 14.2-3.1L-8.8-3Z" fill="#1c2a4a"/><path d="M-8.8-3C-9.2-11-3.2-14.2 2-13.8C7-13.4 9.4-9.8 9.2-5.6Z" fill="url(#shine)"/>`,
      hand_f: `<path d="M-6 12C-7 18-4 23 1 23C6 23 8 18 7 12C6 8-4 8-6 12Z" fill="#8a4b20"/><path d="M-4 14q5-3 9 0M-4 18q5-2 9 0" stroke="#5e300f" stroke-width=".8" fill="none"/>`,
      prop_f: `<g transform="translate(1 14)"><g class="fly-ball"><circle r="3" fill="#fbfbf7"/><path d="M-1.8-2.4Q-.7 0-1.8 2.4M1.8-2.4Q.7 0 1.8 2.4" stroke="#d2232a" stroke-width=".5" fill="none"/></g></g>` } },
  { id: "nba", tone: "deep", lane: 300, scale: 0.94, name: "NBA", o: {
      shirt: "#1d3f8a", sleeve: null, hairColor: "#0d0a08", shorts: { fill: "#1d3f8a", len: 22 }, sock: { from: 8, fill: "#f4f4f4" }, shoe: "#f4f4f4",
      torsoDetail: `<path d="M-4.4-89.5Q1-80 7.4-89.5" stroke="#f08a1c" stroke-width="1.4" fill="none"/><text x="1.5" y="-62" font-size="12" font-weight="900" fill="#f08a1c" font-family="system-ui" text-anchor="middle">8</text>`,
      hair: `<path d="M-8.4-2C-9.4-10-3.6-13.4 1.6-13.2C6.6-13 9-10 8.8-6.4C5-9-1-9.4-4-7.4C-6-5.4-7.4-3.6-8.4-2Z" fill="#0d0a08"/><path d="M-8.6-5.4Q0-9.6 9-6.6L9-4.2Q0-7.4-8.4-3Z" fill="#f4f4f4"/><path d="M-1.6 8.4C1 10.6 5 11 8.6 7.7C6 9 2 9.4-1.6 8.4Z" fill="#0d0a08" opacity=".7"/>`,
      extra: `<g transform="translate(15 -42)"><g class="dribble"><circle r="7" fill="#e0701e"/><path d="M-7 0H7M0-7Q3.5 0 0 7M-5-5Q-2 0-5 5M5-5Q2 0 5 5" stroke="#2a1306" stroke-width=".6" fill="none"/><circle r="7" fill="url(#ballsh)"/></g></g>` } },
  { id: "box", tone: "brown", lane: 430, scale: 1.16, name: "Boxeo", o: {
      shirt: "url(#box-sk)", sleeve: null, hairColor: "#0e0907", shorts: { fill: "#d4a017", len: 16 }, sock: { from: 10, fill: "#141414" }, shoe: "#141414",
      torsoDetail: `<path d="M-1-82Q4-78 8.6-82M-.4-72Q4-70 8-72M0-64Q4-62.4 8-64" stroke="#653a17" stroke-width=".7" fill="none" opacity=".7"/><path d="M-8.4-56H8.2" stroke="#111" stroke-width="3"/>`,
      hair: `<path d="M-8.2-1.5C-9.4-10-3.4-13.2 1.8-13C6.8-12.8 9-9.8 8.8-6.4C5.6-8.6 1-8.8-2-7.4C-4.4-5.6-6-3.4-6.8-1Z" fill="#0e0907"/><path d="M8.2 4.2L9.7 4.15" stroke="#0e0907" stroke-width=".9"/>`,
      hand_f: glove("#c1121f"), hand_b: glove("#a50f1b") } },
  { id: "mma", tone: "light", lane: 468, scale: 1.2, name: "MMA", o: {
      shirt: "url(#mma-sk)", sleeve: null, hairColor: "#3b2a1c", shorts: { fill: "#151515", len: 16 }, sock: null, bare: true,
      torsoDetail: `<path d="M-1-82Q4-78 8.6-82M-.4-72Q4-70 8-72M0-64Q4-62.4 8-64" stroke="#c48d66" stroke-width=".7" fill="none" opacity=".8"/><path d="M-8.4-56H8.2" stroke="#d62828" stroke-width="2.4"/>`,
      hair: `<ellipse cx="-1" cy="-9.4" rx="5" ry="2" fill="#fff" opacity=".3"/><path d="M-1.6 7.6C1 11.4 6 11.6 8.8 7.4L9.4 6C8.4 7.2 6.6 6.8 5.6 5.6C4 6.4 2 4.6 1.6 2.4C.4 4.6-.6 6.4-1.6 7.6Z" fill="#3b2a1c"/><path d="M8 4.2L9.8 4" stroke="#3b2a1c" stroke-width="1"/>`,
      hand_f: mmaGlove, hand_b: mmaGlove } },
];

function runnerSvg(r) {
  const t = TONES[r.tone];
  return `<g class="runner" data-id="${r.id}"${r.lane >= 356 ? ` data-front="1"` : ""} transform="translate(0 ${r.lane})"><g class="mover mv-${r.id}"><g class="facer fc-${r.id}"><g transform="scale(${r.scale})">
    <g class="run run-${r.id}">${figure(r.id, t, r.o)}</g></g></g></g></g>`;
}

// ---------- regalo con candado
const sparkles = [[96, 214], [244, 206], [86, 300], [256, 296], [128, 182], [214, 178], [170, 192], [106, 352], [236, 350]]
  .map(([x, y], i) => `<path class="spark" style="animation-delay:${(i * 0.17).toFixed(2)}s" d="M${x} ${y - 9}L${x + 2.2} ${y - 2.2}L${x + 9} ${y}L${x + 2.2} ${y + 2.2}L${x} ${y + 9}L${x - 2.2} ${y + 2.2}L${x - 9} ${y}L${x - 2.2} ${y - 2.2}Z" fill="#eaffd0"/>`).join("");

const giftSvg = `
  <ellipse class="gift-floor" cx="170" cy="356" rx="86" ry="11"/>
  <g class="gift-shake">
    <g class="gift-lid2">
      <path d="M170 226C156 206 136 202 134 214C132 226 152 228 170 226Z" fill="#ffc83d" stroke="#d99a00" stroke-width="1.2"/>
      <path d="M170 226C184 206 204 202 206 214C208 226 188 228 170 226Z" fill="#ffc83d" stroke="#d99a00" stroke-width="1.2"/>
      <rect x="106" y="226" width="128" height="28" rx="6" fill="url(#lidg)"/>
      <rect x="161" y="226" width="18" height="28" fill="#ffc83d"/>
      <rect x="110" y="229" width="120" height="3" rx="1.5" fill="#fff" opacity=".22"/>
      <circle cx="170" cy="224" r="6" fill="#ffd966" stroke="#d99a00" stroke-width="1.2"/>
    </g>
    <rect x="114" y="252" width="112" height="104" rx="6" fill="url(#boxg)"/>
    <rect x="114" y="252" width="112" height="104" rx="6" fill="url(#stripes)"/>
    <rect x="114" y="252" width="112" height="8" fill="#000" opacity=".25"/>
    <rect x="161" y="252" width="18" height="104" fill="#ffc83d"/><rect x="161" y="252" width="5" height="104" fill="#fff" opacity=".25"/>
    <g class="lock">
      <path class="shackle" d="M156 300V286A14 14 0 0 1 184 286V300" fill="none" stroke-width="6.5" stroke-linecap="round"/>
      <rect class="lock-body" x="148" y="296" width="44" height="36" rx="7"/>
      <rect x="148" y="296" width="44" height="36" rx="7" fill="url(#shine)"/>
      <circle cx="170" cy="310" r="4.4" fill="#111" opacity=".75"/><path d="M168 312h4l1.4 9h-6.8Z" fill="#111" opacity=".75"/>
    </g>
  </g>
  <g class="sparks">${sparkles}</g>`;

const DEFS = `<defs>
  <filter id="dim"><feComponentTransfer><feFuncR type="linear" slope=".72"/><feFuncG type="linear" slope=".72"/><feFuncB type="linear" slope=".72"/></feComponentTransfer></filter>
  <linearGradient id="shine" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient>
  <radialGradient id="ballsh" cx=".35" cy=".3" r=".85"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".4"/></radialGradient>
  <pattern id="pin" width="3" height="10" patternUnits="userSpaceOnUse"><rect width="3" height="10" fill="#f4f4f1"/><path d="M1.5 0v10" stroke="#1c2a4a" stroke-width=".45"/></pattern>
  <linearGradient id="boxg" x1="0" x2="1"><stop offset="0" stop-color="#1f2a52"/><stop offset=".5" stop-color="#33447e"/><stop offset="1" stop-color="#1a2346"/></linearGradient>
  <linearGradient id="lidg" x1="0" x2="1"><stop offset="0" stop-color="#2a3870"/><stop offset=".5" stop-color="#4357a0"/><stop offset="1" stop-color="#25315f"/></linearGradient>
  <pattern id="stripes" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="14" fill="#fff" opacity=".05"/></pattern>
  <clipPath id="ladder-clip" clipPathUnits="userSpaceOnUse"><rect x="-200" y="0" width="740" height="240"/></clipPath>
  ${RUNNERS.map((r) => gradients(r.id, TONES[r.tone])).join("")}
  <linearGradient id="box-sk" x1="0" x2="1"><stop offset="0" stop-color="#653a17"/><stop offset=".55" stop-color="#8d5524"/><stop offset=".8" stop-color="#b27846"/><stop offset="1" stop-color="#653a17"/></linearGradient>
  <linearGradient id="mma-sk" x1="0" x2="1"><stop offset="0" stop-color="#c48d66"/><stop offset=".55" stop-color="#e8b993"/><stop offset=".8" stop-color="#f6d6ba"/><stop offset="1" stop-color="#c48d66"/></linearGradient>
</defs>`;

// ---------- título animado y la letra que se cae
const TITLE = "Parley de hoy";
const TITLE_Y = 150;          // línea base del título (coordenadas del SVG)
const WORK_LANE = 374;        // los de atrás pasan delante del regalo para ayudar
const GIFT_TOP = 240;         // por aquí sale la escalera del regalo
const NS = "http://www.w3.org/2000/svg";
const ABORT = Symbol("abort");

const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => t * t * (3 - 2 * t);
const parseM = (s) => (s && s !== "none" ? new DOMMatrix(s) : new DOMMatrix());

// Bolsas barajadas: nunca se repite la misma letra ni el mismo jugador dos veces seguidas
// (y no vuelven a tocar hasta que hayan pasado todos los demás).
const bags = { letter: [], runner: [] }, last = { letter: null, runner: null };
function draw(kind, all) {
  if (!bags[kind].length) {
    let b;
    do { b = all.slice().sort(() => Math.random() - 0.5); } while (b[0] === last[kind]);
    bags[kind] = b;
  }
  const v = bags[kind].shift();
  last[kind] = v;
  return v;
}

function buildTitle(svg) {
  const full = svg.querySelector(".ttl-full");
  if (!full) return null;
  try { if (!full.getComputedTextLength()) return null; } catch { return null; }
  const out = [];
  for (let i = 0; i < TITLE.length; i++) {
    if (TITLE[i] === " ") continue;
    const ext = full.getExtentOfChar(i);
    const t = document.createElementNS(NS, "text");
    const x = ext.x + ext.width / 2;
    t.setAttribute("class", "lt");
    t.setAttribute("x", x.toFixed(1));
    t.setAttribute("y", TITLE_Y);
    t.setAttribute("text-anchor", "middle");
    t.style.setProperty("--i", out.length);
    t.textContent = TITLE[i];
    full.parentNode.appendChild(t);
    out.push({ ch: TITLE[i], x, el: t });
  }
  full.remove();
  return out;
}

function frame() { return new Promise((r) => requestAnimationFrame(r)); }
async function tween(ctl, ms, fn) {
  const t0 = performance.now();
  for (;;) {
    const now = await frame();
    if (ctl.stopped || !ctl.svg.isConnected) throw ABORT;
    const t = Math.min(1, (now - t0) / ms);
    fn(t);
    if (ctl.onFrame) ctl.onFrame();
    if (t >= 1) return;
  }
}

let current = null;
/** Arranca el título animado y, de vez en cuando, la escena de la letra caída. Llamar tras pintar giftArena. */
export function startArena(root) {
  if (current) current.stopped = true;
  const svg = root.querySelector(".arena-svg");
  if (!svg) return;
  const ctl = { stopped: false, svg, onFrame: null };
  current = ctl;
  const letters = buildTitle(svg);
  if (!letters) return; // sin medidas (no visible): se queda el título fijo
  (async () => {
    const wait = (ms) => tween(ctl, ms, () => {});
    await wait(5000);
    for (;;) {
      if (!reduceMotion() && !svg.closest(".arena").classList.contains("opening")) await episode(ctl, letters);
      await wait(14000 + Math.random() * 8000);
    }
  })().catch((e) => { if (e !== ABORT) console.warn("arena:", e); });
}

function ladderMarkup(H) {
  let rungs = "";
  for (let y = -14; y > -H + 4; y -= 15) rungs += `<rect x="-8" y="${y}" width="16" height="2.6" rx="1" fill="#b9c0cb"/>`;
  return `${rungs}<rect x="-10.5" y="${-H}" width="3.4" height="${H}" rx="1.4" fill="#dfe3e9"/><rect x="7.1" y="${-H}" width="3.4" height="${H}" rx="1.4" fill="#c5ccd6"/>
    <rect x="-11" y="-2" width="4.4" height="3" rx="1" fill="#333"/><rect x="6.6" y="-2" width="4.4" height="3" rx="1" fill="#333"/>`;
}

async function episode(ctl, L) {
  const svg = ctl.svg, arena = svg.closest(".arena");
  const letter = L[draw("letter", L.map((_, i) => i))];
  const rid = draw("runner", RUNNERS.map((r) => r.id));
  const R = RUNNERS.find((r) => r.id === rid);
  const g = svg.querySelector(`.runner[data-id="${R.id}"]`);
  if (!g) return;
  const mover = g.querySelector(".mover"), facer = g.querySelector(".facer");
  const s = R.scale, isBack = R.lane < 356, floor = isBack ? WORK_LANE : R.lane;

  // Letra que vuela (encima de todo)
  const fly = document.createElementNS(NS, "text");
  fly.setAttribute("class", "lt-fly");
  fly.setAttribute("text-anchor", "middle");
  fly.setAttribute("dominant-baseline", "central");
  fly.textContent = letter.ch;
  const place = (x, y, r) => fly.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${r.toFixed(1)})`);

  // 1) La letra se cae y rebota en el suelo
  const x0 = letter.x, y0 = TITLE_Y - 11, yl = floor - 9;
  const rot = (Math.random() < 0.5 ? -1 : 1) * (78 + Math.random() * 14);
  place(x0, y0, 0);
  svg.appendChild(fly);
  letter.el.classList.add("gone");
  await tween(ctl, 900, (t) => place(x0, y0 + (yl - y0) * t * t, rot * t * t));
  await tween(ctl, 420, (t) => place(x0, yl - 14 * Math.sin(Math.PI * t), rot));
  await tween(ctl, 240, (t) => place(x0, yl - 4 * Math.sin(Math.PI * t), rot));

  // 2) El jugador elegido deja de correr por libre y va a por ella (los demás siguen a lo suyo)
  const T = parseFloat(getComputedStyle(mover).animationDuration) || 12;
  let x = parseM(getComputedStyle(mover).transform).e, y = R.lane;
  const wasDir = parseM(getComputedStyle(facer).transform).a < 0 ? -1 : 1;
  let face = wasDir;
  const setPos = () => {
    g.setAttribute("transform", `translate(0 ${y.toFixed(1)})`);
    mover.style.transform = `translateX(${x.toFixed(1)}px)`;
    facer.style.transform = `scaleX(${face})`;
  };
  g.classList.add("held");
  setPos();
  const home = g.nextSibling;
  if (isBack) svg.insertBefore(g, svg.querySelector(".runner[data-front]"));

  const walkTo = async (tx, ty) => {
    const fx = x, fy = y, d = Math.hypot(tx - fx, ty - fy);
    if (Math.abs(tx - fx) > 1) face = tx > fx ? 1 : -1;
    await tween(ctl, Math.max(250, (d / 85) * 1000), (t) => { x = fx + (tx - fx) * t; y = fy + (ty - fy) * t; setPos(); });
  };
  const dir = Math.sign(letter.x - x) || 1;
  const xp = clamp(letter.x - dir * 18 * s, 14, 326);
  await walkTo(xp, floor);
  face = letter.x >= xp ? 1 : -1;
  g.classList.add("idle", "carry");
  setPos();

  // 3) La recoge
  const hand = () => [x + face * 30 * s, y - 84 * s];
  {
    const [hx, hy] = hand();
    await tween(ctl, 380, (t) => { const k = ease(t); place(x0 + (hx - x0) * k, yl + (hy - yl) * k - 18 * Math.sin(Math.PI * t), rot * (1 - k)); });
  }
  ctl.onFrame = () => { const [hx, hy] = hand(); place(hx, hy, 0); };

  // 4) Saca una escalera del regalo y la pone junto a la letra
  const topFeet = TITLE_Y - 10 + 121 * s;
  const H = Math.round(floor - topFeet + 14);
  const wrap = document.createElementNS(NS, "g");
  const lad = document.createElementNS(NS, "g");
  lad.innerHTML = ladderMarkup(H);
  wrap.appendChild(lad);
  wrap.setAttribute("clip-path", "url(#ladder-clip)");
  const ladAt = (lx, ly, r = 0) => lad.setAttribute("transform", `translate(${lx.toFixed(1)} ${ly.toFixed(1)}) rotate(${r.toFixed(1)})`);
  ladAt(170, GIFT_TOP + H);
  svg.insertBefore(wrap, g);
  arena.classList.add("lid-peek");
  await tween(ctl, 850, (t) => ladAt(170, GIFT_TOP + H * (1 - ease(t))));
  wrap.removeAttribute("clip-path");
  arena.classList.remove("lid-peek");
  const sw = xp > 170 ? 1 : -1;
  await tween(ctl, 900, (t) => { const k = ease(t); ladAt(170 + (xp - 170) * k, GIFT_TOP + (floor - GIFT_TOP) * k - 50 * Math.sin(Math.PI * t), sw * 14 * Math.sin(Math.PI * t)); });

  // 5) Sube con la letra, la coloca en su sitio y baja
  g.classList.remove("idle");
  g.classList.add("climb");
  await tween(ctl, ((floor - topFeet) / 52) * 1000, (t) => { y = floor - (floor - topFeet) * t; setPos(); });
  g.classList.remove("climb");
  g.classList.add("idle", "reach");
  ctl.onFrame = null;
  {
    const [hx, hy] = hand();
    const tx = letter.x, ty = TITLE_Y - 11;
    await tween(ctl, 520, (t) => { const k = ease(t); place(hx + (tx - hx) * k, hy + (ty - hy) * k - 16 * Math.sin(Math.PI * t), 0); });
  }
  fly.remove();
  letter.el.classList.remove("gone");
  letter.el.classList.add("pop");
  setTimeout(() => letter.el.classList.remove("pop"), 800);
  await tween(ctl, 500, () => {});
  g.classList.remove("idle", "reach", "carry");
  g.classList.add("climb");
  await tween(ctl, 1700, (t) => { y = topFeet + (floor - topFeet) * t; setPos(); });
  g.classList.remove("climb");
  g.classList.add("idle");

  // 6) La escalera vuelve dentro del regalo
  arena.classList.add("lid-peek");
  await tween(ctl, 800, (t) => { const k = ease(t); ladAt(xp + (170 - xp) * k, floor + (GIFT_TOP - floor) * k - 50 * Math.sin(Math.PI * t), -sw * 14 * Math.sin(Math.PI * t)); });
  wrap.setAttribute("clip-path", "url(#ladder-clip)");
  await tween(ctl, 650, (t) => ladAt(170, GIFT_TOP + H * ease(t)));
  arena.classList.remove("lid-peek");
  wrap.remove();

  // 7) Vuelve a su carril y sigue corriendo desde donde está
  g.classList.remove("idle");
  if (isBack) {
    await walkTo(x, R.lane);
    svg.insertBefore(g, home);
  }
  const p = wasDir > 0 ? ((x + 34) / 408) * 0.5 : 0.5 + ((374 - x) / 408) * 0.5;
  for (const el of [mover, facer]) {
    el.style.transform = "";
    el.style.setProperty("animation-delay", `${(-p * T).toFixed(2)}s`, "important");
  }
  g.setAttribute("transform", `translate(0 ${R.lane})`);
  g.classList.remove("held");
}

/** state: "locked" (sin parley: candado rojo) o "ready" (parley listo: candado verde y destellos). */
export function giftArena(state = "locked") {
  const back = RUNNERS.filter((r) => r.lane < 356), front = RUNNERS.filter((r) => r.lane >= 356).sort((a, b) => a.lane - b.lane);
  const label = state === "ready" ? "Parley listo: toca el regalo para abrirlo" : "La IA sigue analizando: el regalo se abrirá cuando haya un parley";
  return `<div class="arena ${state}" role="img" aria-label="${label}">
    <svg viewBox="0 112 340 368" class="arena-svg">${DEFS}
      <g class="ttl"><text class="ttl-full" x="170" y="${TITLE_Y}" text-anchor="middle">${TITLE}</text></g>
      ${back.map(runnerSvg).join("")}
      ${giftSvg}
      ${front.map(runnerSvg).join("")}
    </svg>
    ${state === "ready" ? `<div class="arena-hint">¡Parley listo! <b>Toca el regalo</b></div>` : ""}
  </div>`;
}
