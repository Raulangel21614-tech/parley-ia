// Escena del parlay: un regalo en el centro y cinco deportistas genéricos (personajes dibujados, no
// personas reales) corriendo y jugando a su alrededor. Mientras no hay parlay, el regalo tiene un
// candado ROJO y vibra; cuando hay parlay, el candado se abre en VERDE con destellos.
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
const thigh = (p, cloth, back) => `<path d="M-5-1C-6 9-4.6 19-3.6 26L3.6 26C4.6 18 6 8 5-1Z" fill="url(#${p}-lb)"/>${cloth ? `<path d="M-5.8-2L5.8-2L5.4 ${cloth.len}L-4.8 ${cloth.len}Z" fill="${cloth.fill}"/><path d="M-5.8-2L5.8-2L5.4 ${cloth.len}L-4.8 ${cloth.len}Z" fill="url(#vol)"/>` : ""}`;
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
  <g transform="translate(0 18)"><g class="elbow-${side}">${forearm(p, o[`hand_${side}`])}${o[`prop_${side}`] || ""}${side === "f" ? `<rect class="finger" x="-1.2" y="17" width="2.4" height="8.5" rx="1.2" fill="url(#${p}-sk)"/>` : ""}</g></g></g></g>`;

const TORSO = "M-7.2-52C-8.8-66-7.8-80-4.4-89.5L7.4-89.5C10.4-81 9.8-66 7.6-52Z";

function figure(p, t, o) {
  return `<g class="bob">
    <g filter="url(#dim)">${arm("b", 1, -86, p, o)}${leg("b", 0, -52, p, o)}</g>
    <path d="M.4-94L5.6-94L6.4-86L-.4-86Z" fill="url(#${p}-lb)"/>
    <path d="${TORSO}" fill="${o.shirt}"/>${o.torsoDetail || ""}
    <path d="${TORSO}" fill="url(#shine)"/><path d="${TORSO}" fill="url(#vol)"/>
    <path d="M-6.4-62Q0-59.6 7.4-62M-5.6-74Q0-72.4 6.6-75" stroke="#000" stroke-opacity=".1" stroke-width=".7" fill="none"/>
    <path d="M.2-89.6L6.4-89.6L6-87Q3.2-85.4.4-87Z" fill="#000" opacity=".22"/>
    <path d="M-3.4-89.4Q2.4-85.6 7.6-89.4" stroke="#000" stroke-opacity=".28" stroke-width="1.1" fill="none"/>
    ${leg("f", 0, -52, p, o)}
    <g transform="translate(3.2 -101) scale(.82)"><g class="head">${head(p, t, o.hairColor)}${o.hair}</g></g>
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
    <ellipse cx="3" cy="1.5" rx="15" ry="3" fill="url(#footsh)"/>
    <g class="run run-${r.id}">${figure(r.id, t, r.o)}</g></g></g></g></g>`;
}

// ---------- regalo con candado
const sparkles = [[96, 214], [244, 206], [86, 300], [256, 296], [128, 182], [214, 178], [170, 192], [106, 352], [236, 350]]
  .map(([x, y], i) => `<path class="spark" style="animation-delay:${(i * 0.17).toFixed(2)}s" d="M${x} ${y - 9}L${x + 2.2} ${y - 2.2}L${x + 9} ${y}L${x + 2.2} ${y + 2.2}L${x} ${y + 9}L${x - 2.2} ${y + 2.2}L${x - 9} ${y}L${x - 2.2} ${y - 2.2}Z" fill="#eaffd0"/>`).join("");

const giftSvg = `
  <ellipse class="gift-floor" cx="170" cy="358" rx="90" ry="11"/>
  <g class="gift-shake">
    <!-- cuerpo: papel azul con lunares y estrellas doradas -->
    <rect x="114" y="252" width="112" height="104" rx="5" fill="url(#boxg2)"/>
    <rect x="114" y="252" width="112" height="104" rx="5" fill="url(#giftdots)"/>
    <rect x="121" y="257" width="15" height="94" rx="5" fill="#fff" opacity=".08"/>
    <rect x="114" y="252" width="112" height="16" fill="url(#lidshadow)"/>
    <rect x="114" y="338" width="112" height="18" rx="5" fill="#000" opacity=".16"/>
    <!-- cinta en cruz, satinada -->
    <rect x="114" y="299" width="112" height="18" fill="url(#satinh)"/>
    <path d="M114 299H226M114 317H226" stroke="#9c6500" stroke-width=".8" opacity=".7"/>
    <rect x="161" y="252" width="18" height="104" fill="url(#satinv)"/>
    <path d="M161 252V356M179 252V356" stroke="#9c6500" stroke-width=".8" opacity=".7"/>
    <path class="glint" d="M128 270l1.3 3.4 3.4 1.3-3.4 1.3-1.3 3.4-1.3-3.4-3.4-1.3 3.4-1.3z" fill="#fff"/>
    <path class="glint g2" d="M212 336l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z" fill="#fff"/>
    <g class="gift-lid2">
      <!-- tapa -->
      <rect x="106" y="226" width="128" height="28" rx="5" fill="url(#lidg2)"/>
      <rect x="106" y="226" width="128" height="28" rx="5" fill="url(#giftdots)"/>
      <rect x="109" y="228.5" width="122" height="3.5" rx="1.7" fill="#fff" opacity=".22"/>
      <rect x="106" y="250" width="128" height="2.6" fill="#f2c230" opacity=".9"/>
      <rect x="161" y="226" width="18" height="28" fill="url(#satinv)"/>
      <!-- etiqueta colgando -->
      <path d="M214 249c1 5 2 8 3.5 12" stroke="#f3e2b0" stroke-width="1" fill="none"/>
      <g transform="rotate(-10 218 271)">
        <path d="M210 262h16v18a2 2 0 0 1-2 2h-12a2 2 0 0 1-2-2z" fill="#fff6dc" stroke="#d8b25a" stroke-width="1"/>
        <circle cx="218" cy="265.5" r="1.4" fill="#c9a24a"/>
        <text x="218" y="279" text-anchor="middle" font-size="11" font-weight="900" fill="#c8102e" font-family="system-ui">?</text>
      </g>
      <!-- lazo: dos lazadas con pliegue, nudo y dos cintas colgando -->
      <path d="M166 230L150 254L155.5 251L158 257.5L171 232Z" fill="url(#satinv)" stroke="#a96d00" stroke-width=".7"/>
      <path d="M174 230L190 254L184.5 251L182 257.5L169 232Z" fill="url(#satinv)" stroke="#a96d00" stroke-width=".7"/>
      <path d="M170 225C152 193 116 192 120 212C123 228 150 231 170 227Z" fill="url(#bowg)" stroke="#a96d00" stroke-width="1"/>
      <path d="M170 226C158 210 137 205 131 211C134 220 152 226 170 227Z" fill="#a46a00" opacity=".55"/>
      <path d="M124 208C128 199 141 199 152 205" stroke="#fff3b8" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".7"/>
      <path d="M170 225C188 193 224 192 220 212C217 228 190 231 170 227Z" fill="url(#bowg)" stroke="#a96d00" stroke-width="1"/>
      <path d="M170 226C182 210 203 205 209 211C206 220 188 226 170 227Z" fill="#a46a00" opacity=".55"/>
      <path d="M190 204C200 199 212 200 216 207" stroke="#fff3b8" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".7"/>
      <rect x="161.5" y="215" width="17" height="15" rx="6" fill="url(#knotg)" stroke="#a96d00" stroke-width="1"/>
      <ellipse cx="167" cy="219.5" rx="3.5" ry="2" fill="#fff8d0" opacity=".7"/>
    </g>
    <g class="lock">
      <path class="shackle" d="M156 300V286A14 14 0 0 1 184 286V300" fill="none" stroke-width="6.5" stroke-linecap="round"/>
      <rect class="lock-body" x="148" y="296" width="44" height="36" rx="7"/>
      <rect x="148" y="296" width="44" height="36" rx="7" fill="url(#shine)"/>
      <circle cx="170" cy="310" r="4.4" fill="#111" opacity=".75"/><path d="M168 312h4l1.4 9h-6.8Z" fill="#111" opacity=".75"/>
    </g>
  </g>
  <g class="sparks">${sparkles}</g>`;

const DEFS = `<defs>${RING_DEFS}
  <linearGradient id="vol" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".32"/><stop offset=".35" stop-color="#000" stop-opacity="0"/><stop offset=".68" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>
  <radialGradient id="footsh"><stop offset="0" stop-color="#1d2433" stop-opacity=".32"/><stop offset="1" stop-color="#1d2433" stop-opacity="0"/></radialGradient>
  <filter id="dim"><feComponentTransfer><feFuncR type="linear" slope=".72"/><feFuncG type="linear" slope=".72"/><feFuncB type="linear" slope=".72"/></feComponentTransfer></filter>
  <linearGradient id="shine" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient>
  <radialGradient id="ballsh" cx=".35" cy=".3" r=".85"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".4"/></radialGradient>
  <pattern id="pin" width="3" height="10" patternUnits="userSpaceOnUse"><rect width="3" height="10" fill="#f4f4f1"/><path d="M1.5 0v10" stroke="#1c2a4a" stroke-width=".45"/></pattern>
  <linearGradient id="boxg" x1="0" x2="1"><stop offset="0" stop-color="#1f2a52"/><stop offset=".5" stop-color="#33447e"/><stop offset="1" stop-color="#1a2346"/></linearGradient>
  <linearGradient id="lidg" x1="0" x2="1"><stop offset="0" stop-color="#2a3870"/><stop offset=".5" stop-color="#4357a0"/><stop offset="1" stop-color="#25315f"/></linearGradient>
  <pattern id="stripes" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="14" fill="#fff" opacity=".05"/></pattern>
  <linearGradient id="turf" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="292" y2="760"><stop offset="0" stop-color="#2f8a3a"/><stop offset=".35" stop-color="#27793a"/><stop offset="1" stop-color="#1d6a2e"/></linearGradient>
  <linearGradient id="turf-fade" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="292" y2="552"><stop offset="0" stop-color="#000" stop-opacity=".25"/><stop offset=".15" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></linearGradient>
  <linearGradient id="boxg2" x1="0" x2="1"><stop offset="0" stop-color="#132a63"/><stop offset=".38" stop-color="#2b52b5"/><stop offset=".72" stop-color="#1e3d8c"/><stop offset="1" stop-color="#0f2152"/></linearGradient>
  <linearGradient id="lidg2" x1="0" x2="1"><stop offset="0" stop-color="#1b3777"/><stop offset=".4" stop-color="#3a64cc"/><stop offset=".75" stop-color="#2a4ea6"/><stop offset="1" stop-color="#162d66"/></linearGradient>
  <linearGradient id="lidshadow" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".4"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
  <linearGradient id="satinv" x1="0" x2="1"><stop offset="0" stop-color="#b97900"/><stop offset=".3" stop-color="#ffd84d"/><stop offset=".48" stop-color="#fff2b0"/><stop offset=".7" stop-color="#f2b705"/><stop offset="1" stop-color="#a66c00"/></linearGradient>
  <linearGradient id="satinh" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#b97900"/><stop offset=".3" stop-color="#ffd84d"/><stop offset=".48" stop-color="#fff2b0"/><stop offset=".7" stop-color="#f2b705"/><stop offset="1" stop-color="#a66c00"/></linearGradient>
  <radialGradient id="bowg" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#fff0a0"/><stop offset=".45" stop-color="#ffcf33"/><stop offset="1" stop-color="#d99600"/></radialGradient>
  <radialGradient id="knotg" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#ffe680"/><stop offset=".6" stop-color="#f0b400"/><stop offset="1" stop-color="#b57a00"/></radialGradient>
  <pattern id="giftdots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="1.7" fill="#ffd54a" opacity=".55"/><path d="M16 12.5l.9 2.3 2.3.9-2.3.9-.9 2.3-.9-2.3-2.3-.9 2.3-.9z" fill="#ffe27a" opacity=".6"/></pattern>  <clipPath id="ladder-clip" clipPathUnits="userSpaceOnUse"><rect x="-200" y="0" width="740" height="240"/></clipPath>
  <linearGradient id="skyg" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="-160" y2="206"><stop offset="0" stop-color="#030817"/><stop offset=".45" stop-color="#0a1b45"/><stop offset=".74" stop-color="#16367a"/><stop offset=".9" stop-color="#3c64b0"/><stop offset="1" stop-color="#e59a5c"/></linearGradient>
  <pattern id="crowd-a" width="28" height="13" patternUnits="userSpaceOnUse"><rect width="28" height="13" fill="#18202f"/><rect x="1" y="7" width="5.4" height="6" rx="2.2" fill="#c8102e"/><circle cx="3.7" cy="5.3" r="2" fill="#e2b48c"/><rect x="8" y="8" width="5.4" height="5" rx="2.2" fill="#1e62d0"/><circle cx="10.7" cy="6.3" r="2" fill="#8d5a3b"/><rect x="15" y="7" width="5.4" height="6" rx="2.2" fill="#f2c230"/><circle cx="17.7" cy="5.3" r="2" fill="#c68e64"/><rect x="22" y="8" width="5.4" height="5" rx="2.2" fill="#eeeeee"/><circle cx="24.7" cy="6.3" r="2" fill="#5e3b26"/><rect y="12.2" width="28" height=".8" fill="#3b4459"/></pattern>
  <pattern id="crowd-b" width="28" height="13" patternUnits="userSpaceOnUse"><rect width="28" height="13" fill="#18202f"/><rect x="1" y="8" width="5.4" height="5" rx="2.2" fill="#2e9b46"/><circle cx="3.7" cy="6.3" r="2" fill="#8d5a3b"/><rect x="8" y="7" width="5.4" height="6" rx="2.2" fill="#eeeeee"/><circle cx="10.7" cy="5.3" r="2" fill="#e2b48c"/><rect x="15" y="8" width="5.4" height="5" rx="2.2" fill="#c8102e"/><circle cx="17.7" cy="6.3" r="2" fill="#5e3b26"/><rect x="22" y="7" width="5.4" height="6" rx="2.2" fill="#1e62d0"/><circle cx="24.7" cy="5.3" r="2" fill="#c68e64"/><rect y="12.2" width="28" height=".8" fill="#3b4459"/></pattern>
  <radialGradient id="floodglow"><stop offset="0" stop-color="#fffbe6" stop-opacity=".95"/><stop offset=".25" stop-color="#fff3c4" stop-opacity=".45"/><stop offset="1" stop-color="#fff3c4" stop-opacity="0"/></radialGradient>
  <linearGradient id="beamg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff8dc" stop-opacity=".16"/><stop offset="1" stop-color="#fff8dc" stop-opacity="0"/></linearGradient>
  <linearGradient id="concrete" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#5b6478"/><stop offset="1" stop-color="#2c3344"/></linearGradient>
  ${RUNNERS.map((r) => gradients(r.id, TONES[r.tone])).join("")}
  <linearGradient id="box-sk" x1="0" x2="1"><stop offset="0" stop-color="#653a17"/><stop offset=".55" stop-color="#8d5524"/><stop offset=".8" stop-color="#b27846"/><stop offset="1" stop-color="#653a17"/></linearGradient>
  <linearGradient id="mma-sk" x1="0" x2="1"><stop offset="0" stop-color="#c48d66"/><stop offset=".55" stop-color="#e8b993"/><stop offset=".8" stop-color="#f6d6ba"/><stop offset="1" stop-color="#c48d66"/></linearGradient>
</defs>`;

// ---------- título animado y la letra que se cae
import { L } from "./i18n.js";
import { RING_DEFS, RING_BACK, RING_FRONT, RING_ORBS, GIFT_HALO, runRingObjects, mountRing, RING2 } from "./ring.js";
import { startCore } from "./core.js";
import { runTitleFx } from "./title.js";
import { mountNova } from "./nova.js";
// Núcleo 3D con nodos de partidos de Kalshi (aprobado: es la pantalla principal). "demo" = igual con la etiqueta DEMO.
let arenaMode = "v2";
export function setArenaMode(m) { arenaMode = m === "demo" ? "demo" : m === "v1" ? "v1" : "v2"; }
const TITLE = L("Parlay de hoy", "Today's Parlay");
// Título minimalista: letra fina y espaciada, gris con un filo blanco (como los títulos de Apple)
const minimalTitle = (text, cx, y) => `<g class="mtitle" aria-hidden="true">
  <defs><linearGradient id="mt-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#e3e9f3"/><stop offset="1" stop-color="#b9c4d6"/></linearGradient></defs>
  <text x="${cx}" y="${y + 0.7}" text-anchor="middle" class="mt-edge">${text.toUpperCase()}</text>
  <text x="${cx}" y="${y}" text-anchor="middle" fill="url(#mt-fill)">${text.toUpperCase()}</text>
  <path d="M${cx - 18} ${y + 7}H${cx + 18}" stroke="#ffffff" stroke-opacity=".45" stroke-width=".6" stroke-linecap="round"/></g>`;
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
/** Arranca el título animado y las escenas de los jugadores. Llamar tras pintar giftArena. */
export function startArena(root) {
  if (current) current.stopped = true;
  const svg = root.querySelector(".arena-svg");
  if (!svg) return;
  const ctl = { stopped: false, svg, onFrame: null };
  current = ctl;
  // Anillo WebGL (detrás y delante del regalo)
  const arenaEl = svg.closest(".arena");
  const v2 = arenaEl?.classList.contains("core2");
  const isDemo = v2;   // aprobado: el centro de control, los rayos múltiples y la onda van en la pantalla principal
  if (arenaEl && v2) startCore(arenaEl, svg, reduceMotion, { demo: isDemo });
  if (arenaEl && v2) codeRain(arenaEl.querySelector(".code-rain"), reduceMotion);
  if (arenaEl) mountNova(arenaEl);   // NOVA: búsqueda y análisis deportivo
  else if (arenaEl) mountRing(arenaEl, reduceMotion);
  // Objetos deportivos que el anillo atrae (en la v2 los sustituyen los nodos de partidos)
  if (!v2) runRingObjects(ctl, svg, tween, reduceMotion).catch((e) => { if (e !== ABORT) console.warn("ring:", e); });
  // v2: título futurista con corriente; de vez en cuando un rayo baja hasta el regalo
  if (v2) {
    const giftTop = () => {
      const g = svg.querySelector(".gift-core"), m = svg.getScreenCTM();
      if (!g || !m) return { x: 170, y: 250 };
      const r = g.getBoundingClientRect(), inv = m.inverse();
      const pt = new DOMPoint(r.left + r.width / 2, r.top + r.height * 0.12).matrixTransform(inv);
      return { x: pt.x, y: pt.y };
    };
    const zap = () => {
      arenaEl.classList.add("zap"); setTimeout(() => arenaEl.classList.remove("zap"), 520);
      if (isDemo) setTimeout(() => arenaEl.dispatchEvent(new CustomEvent("core-zap")), 60);   // onda en el círculo interior
    };
    runTitleFx(svg, giftTop, reduceMotion, zap, isDemo ? { multi: 3, every: [3500, 7000] } : undefined);
  }
  const letters = v2 ? [] : buildTitle(svg);
  if (!letters) return; // sin medidas (no visible): se queda el título fijo
  // Cada ~10 s empieza una escena (si la anterior aún dura, 2 s después de que acabe).
  // Se alternan: alguien espía el regalo, se cae una letra (y la suben con la escalera) o hay una broma.
  // En la v2 los jugadores se quedan en el campo: sin escaleras que salgan del regalo ni nadie encima de él
  const ORDER = v2 ? ["prank"] : ["peek", "letter", "prank", "peek", "letter"];
  (async () => {
    const wait = (ms) => tween(ctl, ms, () => {});
    await wait(4000);
    for (let i = 0; ; i++) {
      const t0 = performance.now();
      if (!reduceMotion() && !svg.closest(".arena").classList.contains("opening")) {
        const kind = ORDER[i % ORDER.length];
        if (kind === "letter") await letterEpisode(ctl, letters, pickRunner());
        else if (kind === "peek") await peekEpisode(ctl, pickRunner());
        else { const a = pickRunner(); await prankEpisode(ctl, a, pickRunner()); }
      }
      await wait(Math.max(2000, 10000 - (performance.now() - t0)));
    }
  })().catch((e) => { if (e !== ABORT) console.warn("arena:", e); });
}
const pickRunner = () => { const id = draw("runner", RUN_ACTIVE.map((r) => r.id)); return RUN_ACTIVE.find((r) => r.id === id); };

function ladderMarkup(H) {
  let rungs = "";
  for (let y = -14; y > -H + 4; y -= 15) rungs += `<rect x="-8" y="${y}" width="16" height="2.6" rx="1" fill="#b9c0cb"/>`;
  return `${rungs}<rect x="-10.5" y="${-H}" width="3.4" height="${H}" rx="1.4" fill="#dfe3e9"/><rect x="7.1" y="${-H}" width="3.4" height="${H}" rx="1.4" fill="#c5ccd6"/>
    <rect x="-11" y="-2" width="4.4" height="3" rx="1" fill="#333"/><rect x="6.6" y="-2" width="4.4" height="3" rx="1" fill="#333"/>`;
}

const POSES = ["idle", "carry", "reach", "climb", "wag", "push", "tired", "laugh"];

/** El jugador deja de correr por libre y pasa a nuestras órdenes (los demás siguen a lo suyo). */
function grab(ctl, R) {
  const svg = ctl.svg, g = svg.querySelector(`.runner[data-id="${R.id}"]`);
  const mover = g.querySelector(".mover"), facer = g.querySelector(".facer"), run = g.querySelector(".run");
  const T = parseFloat(getComputedStyle(mover).animationDuration) || 12;
  const a = {
    R, g, s: R.scale, isBack: R.lane < 356,
    x: parseM(getComputedStyle(mover).transform).e, y: R.lane,
    face: parseM(getComputedStyle(facer).transform).a < 0 ? -1 : 1, lean: 0,
  };
  a.wasDir = a.face;
  a.set = () => {
    g.setAttribute("transform", `translate(0 ${a.y.toFixed(1)})`);
    mover.style.transform = `translateX(${a.x.toFixed(1)}px)`;
    facer.style.transform = `scaleX(${a.face})`;
    run.style.transform = a.lean ? `rotate(${a.lean.toFixed(1)}deg)` : "";
  };
  g.classList.add("held");
  a.set();
  // Los de atrás pasan delante del regalo mientras actúan
  if (a.isBack) svg.insertBefore(g, svg.querySelector(".runner[data-front]"));
  a.pose = (...c) => { g.classList.remove(...POSES); if (c.length) g.classList.add(...c); };
  a.speed = (c) => (c ? run.style.setProperty("--c", c) : run.style.removeProperty("--c"));
  a.walkTo = async (tx, ty, v = 85) => {
    const fx = a.x, fy = a.y, d = Math.hypot(tx - fx, ty - fy);
    if (Math.abs(tx - fx) > 1) a.face = tx > fx ? 1 : -1;
    await tween(ctl, Math.max(250, (d / v) * 1000), (t) => { a.x = fx + (tx - fx) * t; a.y = fy + (ty - fy) * t; a.set(); });
  };
  /** Vuelve a su carril y sigue corriendo desde donde está, en la dirección que llevaba. */
  a.release = async () => {
    a.pose(); a.speed(null); a.lean = 0; a.set();
    if (Math.abs(a.y - R.lane) > 1) await a.walkTo(a.x, R.lane);
    if (a.isBack) svg.insertBefore(g, svg.querySelector(".gift-core") || svg.querySelector(".gift-floor"));
    const x = clamp(a.x, -34, 374);
    const p = a.wasDir > 0 ? ((x + 34) / 408) * 0.5 : 0.5 + ((374 - x) / 408) * 0.5;
    for (const el of [mover, facer]) {
      el.style.transform = "";
      el.style.setProperty("animation-delay", `${(-p * T).toFixed(2)}s`, "important");
    }
    run.style.transform = "";
    g.setAttribute("transform", `translate(0 ${R.lane})`);
    g.classList.remove("held");
  };
  return a;
}

/** Saca una escalera del regalo (la tapa se levanta un poco) y la planta en (tx, ty). */
async function ladderOut(ctl, beforeEl, H, tx, ty) {
  const svg = ctl.svg, arena = svg.closest(".arena");
  const wrap = document.createElementNS(NS, "g"), lad = document.createElementNS(NS, "g");
  lad.innerHTML = ladderMarkup(H);
  wrap.appendChild(lad);
  wrap.setAttribute("clip-path", "url(#ladder-clip)");
  const at = (lx, ly, r = 0) => lad.setAttribute("transform", `translate(${lx.toFixed(1)} ${ly.toFixed(1)}) rotate(${r.toFixed(1)})`);
  at(170, GIFT_TOP + H);
  svg.insertBefore(wrap, beforeEl);
  arena.classList.add("lid-peek");
  await tween(ctl, 800, (t) => at(170, GIFT_TOP + H * (1 - ease(t))));
  wrap.removeAttribute("clip-path");
  arena.classList.remove("lid-peek");
  const sw = tx > 170 ? 1 : -1;
  await tween(ctl, 850, (t) => { const k = ease(t); at(170 + (tx - 170) * k, GIFT_TOP + (ty - GIFT_TOP) * k - 50 * Math.sin(Math.PI * t), sw * 14 * Math.sin(Math.PI * t)); });
  return {
    async back() {
      arena.classList.add("lid-peek");
      await tween(ctl, 750, (t) => { const k = ease(t); at(tx + (170 - tx) * k, ty + (GIFT_TOP - ty) * k - 50 * Math.sin(Math.PI * t), -sw * 14 * Math.sin(Math.PI * t)); });
      wrap.setAttribute("clip-path", "url(#ladder-clip)");
      await tween(ctl, 600, (t) => at(170, GIFT_TOP + H * ease(t)));
      arena.classList.remove("lid-peek");
      wrap.remove();
    },
  };
}

// ---------- Escena 1: se cae una letra del título y un jugador la vuelve a subir con la escalera
async function letterEpisode(ctl, L, R) {
  const svg = ctl.svg;
  const letter = L[draw("letter", L.map((_, i) => i))];
  const floor = R.lane < 356 ? WORK_LANE : R.lane, s = R.scale;

  const fly = document.createElementNS(NS, "text");
  fly.setAttribute("class", "lt-fly");
  fly.setAttribute("text-anchor", "middle");
  fly.setAttribute("dominant-baseline", "central");
  fly.textContent = letter.ch;
  const place = (x, y, r) => fly.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${r.toFixed(1)})`);

  const x0 = letter.x, y0 = TITLE_Y - 11, yl = floor - 9;
  const rot = (Math.random() < 0.5 ? -1 : 1) * (78 + Math.random() * 14);
  place(x0, y0, 0);
  svg.appendChild(fly);
  letter.el.classList.add("gone");
  await tween(ctl, 900, (t) => place(x0, y0 + (yl - y0) * t * t, rot * t * t));
  await tween(ctl, 420, (t) => place(x0, yl - 14 * Math.sin(Math.PI * t), rot));
  await tween(ctl, 240, (t) => place(x0, yl - 4 * Math.sin(Math.PI * t), rot));

  const a = grab(ctl, R);
  const dir = Math.sign(letter.x - a.x) || 1;
  const xp = clamp(letter.x - dir * 18 * s, 14, 326);
  await a.walkTo(xp, floor);
  a.face = letter.x >= xp ? 1 : -1;
  a.pose("idle", "carry");
  a.set();

  const hand = () => [a.x + a.face * 30 * s, a.y - 84 * s];
  {
    const [hx, hy] = hand();
    await tween(ctl, 380, (t) => { const k = ease(t); place(x0 + (hx - x0) * k, yl + (hy - yl) * k - 18 * Math.sin(Math.PI * t), rot * (1 - k)); });
  }
  ctl.onFrame = () => { const [hx, hy] = hand(); place(hx, hy, 0); };

  const topFeet = TITLE_Y - 10 + 121 * s;
  const ladder = await ladderOut(ctl, a.g, Math.round(floor - topFeet + 14), xp, floor);

  a.pose("climb", "carry");
  await tween(ctl, ((floor - topFeet) / 52) * 1000, (t) => { a.y = floor - (floor - topFeet) * t; a.set(); });
  a.pose("idle", "reach");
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
  a.pose("climb");
  await tween(ctl, 1700, (t) => { a.y = topFeet + (floor - topFeet) * t; a.set(); });
  a.pose("idle");
  await ladder.back();
  await a.release();
}

// ---------- Escena 2: sube por la escalera, levanta la tapa, mira dentro y dice «no» con el dedo
async function peekEpisode(ctl, R) {
  const arena = ctl.svg.closest(".arena");
  const a = grab(ctl, R), s = a.s;
  const side = a.x < 170 ? -1 : 1;           // lado del regalo por el que sube
  const xp = 170 + side * 78, floor = 372;
  await a.walkTo(xp, floor);
  a.face = -side;                            // mirando hacia el regalo
  a.pose("idle");
  a.set();
  const topFeet = 222 + 103 * s;              // los ojos quedan justo por encima de la tapa
  const ladder = await ladderOut(ctl, a.g, Math.round(floor - 238), xp, floor);
  a.pose("climb");
  await tween(ctl, Math.max(450, ((floor - topFeet) / 45) * 1000), (t) => { a.y = floor - (floor - topFeet) * t; a.set(); });
  // levanta la tapa y se asoma
  a.pose("idle", "reach");
  arena.classList.add(side < 0 ? "lid-lift-l" : "lid-lift-r");
  await tween(ctl, 450, (t) => { a.lean = 20 * ease(t); a.set(); });
  await tween(ctl, 1200, () => {});
  arena.classList.remove("lid-lift-l", "lid-lift-r");
  await tween(ctl, 350, (t) => { a.lean = 20 * (1 - ease(t)); a.set(); });
  // se gira hacia nosotros y dice que no con el dedo (y la cabeza)
  a.face = side;
  a.pose("idle", "wag");
  a.set();
  await tween(ctl, 1800, () => {});
  a.pose("climb");
  await tween(ctl, Math.max(400, ((floor - topFeet) / 55) * 1000), (t) => { a.y = topFeet + (floor - topFeet) * t; a.set(); });
  a.pose("idle");
  await ladder.back();
  await a.release();
}

// ---------- Escena 3: uno empuja a otro de broma, el otro se cae, se levanta y lo persigue hasta agotarse
async function prankEpisode(ctl, RA, RB) {
  if (RA.id === RB.id) return;
  const lane = RA.lane >= 480 ? 524 : 400;
  const a = grab(ctl, RA), b = grab(ctl, RB);
  // B se para a mirar el regalo; A se le acerca por detrás
  const bx = clamp(b.x, 80, 260);
  await b.walkTo(bx, lane, 95);
  b.face = bx < 170 ? 1 : -1;
  b.pose("idle");
  b.set();
  const behind = bx - b.face * 24 * b.s;
  await a.walkTo(behind - b.face * 30, lane, 110);
  a.speed(".9s");
  await a.walkTo(behind, lane, 45);         // de puntillas
  a.speed(null);
  a.face = b.face;
  a.pose("idle", "push");
  a.set();
  // ¡empujón! B sale despedido hacia delante y cae de bruces
  const fx = b.x;
  await tween(ctl, 480, (t) => { b.x = fx + b.face * 26 * ease(t); b.lean = 82 * t * t; b.y = lane - 10 * Math.sin(Math.PI * t); b.set(); });
  a.pose("idle", "laugh");
  await tween(ctl, 700, () => {});
  await tween(ctl, 450, (t) => { b.lean = 82 * (1 - ease(t)); b.set(); });
  b.face = -b.face;                          // se gira, ve a A riéndose…
  b.set();
  await tween(ctl, 250, () => {});
  // …y lo persigue. A corre de lado a lado; B va detrás, cada vez más lento, hasta agotarse.
  a.pose(); b.pose();
  a.speed(".4s"); b.speed(".45s");
  const hist = [];
  let ax = a.x, adir = b.face > 0 ? 1 : -1, last = performance.now();
  const D = 6500;
  await tween(ctl, D, (t) => {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    ax += adir * 135 * dt;
    if (ax > 318) { ax = 318; adir = -1; } else if (ax < 22) { ax = 22; adir = 1; }
    a.x = ax; a.face = adir; a.set();
    hist.push([now, ax]);
    const lag = 380 + 1300 * t;               // B se va quedando atrás
    const target = now - lag;
    while (hist.length > 2 && hist[1][0] <= target) hist.shift();
    const vmax = 130 - 60 * t;                // y cada vez corre menos
    const step = clamp(hist[0][1] - b.x, -vmax * dt, vmax * dt);
    if (Math.abs(step) > 0.05) b.face = step > 0 ? 1 : -1;
    b.x += step;
    b.speed(t > 0.7 ? ".6s" : ".45s");
    b.set();
  });
  // B se rinde: inclinado, con las manos en las rodillas, jadeando. A se ríe desde lejos.
  b.speed(null);
  b.pose("idle", "tired");
  await tween(ctl, 400, (t) => { b.lean = 24 * ease(t); b.set(); });
  a.speed(null);
  a.face = b.x > a.x ? 1 : -1;
  a.pose("idle", "laugh");
  a.set();
  await tween(ctl, 1800, () => {});
  b.lean = 0;
  await Promise.all([a.release(), b.release()]);
}

// ---------- estadio de fondo: cielo al atardecer, techo, tres gradas con público, vallas LED y torres de focos
const STADIUM = (() => {
  let s = 11;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const SHIRTS = ["#c8102e", "#1e62d0", "#f2c230", "#eeeeee", "#2e9b46", "#ff7a1a"];
  const SKIN = ["#e2b48c", "#c68e64", "#8d5a3b", "#5e3b26"];
  // aficionados que saltan, repartidos por las gradas (más pequeños cuanto más arriba)
  let fans = "";
  const tiers = [[208, 228, 0.62], [236, 256, 0.8], [264, 280, 1]];
  for (let i = 0; i < 44; i++) {
    const [y0, y1, k] = tiers[i % 3];
    const x = -150 + rnd() * 640, y = y0 + 6 * k + rnd() * (y1 - y0 - 8 * k);
    const sh = SHIRTS[Math.floor(rnd() * SHIRTS.length)], sk = SKIN[Math.floor(rnd() * SKIN.length)];
    const arms = rnd() < 0.55 ? `<path d="M-2.2 1.5L-4 -4.5M2.2 1.5L4 -4.5" stroke="${sk}" stroke-width="1.3" stroke-linecap="round"/>` : "";
    fans += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${k})"><g class="fan" style="--d:${(rnd() * 1.2).toFixed(2)}s">${arms}<rect x="-2.8" y="0" width="5.6" height="6" rx="2.2" fill="${sh}"/><circle cy="-1.9" r="2.1" fill="${sk}"/></g></g>`;
  }
  // banderas que ondean
  let flags = "";
  for (let i = 0; i < 7; i++) {
    const x = -120 + i * 92 + rnd() * 30, y = 238 + rnd() * 30, c = SHIRTS[i % SHIRTS.length];
    flags += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><path d="M0 0V-14" stroke="#ddd" stroke-width=".8"/><path class="flag" d="M0 -14h11l-2 3.5 2 3.5H0z" fill="${c}"/></g>`;
  }
  // flashes de cámaras
  let flashes = "";
  for (let i = 0; i < 18; i++) flashes += `<circle class="flash" cx="${(-150 + rnd() * 640).toFixed(1)}" cy="${(208 + rnd() * 72).toFixed(1)}" r="1.3" style="--d:${(rnd() * 6).toFixed(2)}s"/>`;
  // estrellas tenues arriba
  let stars = "";
  for (let i = 0; i < 70; i++) stars += `<circle cx="${(-150 + rnd() * 640).toFixed(1)}" cy="${(-260 + rnd() * 420).toFixed(1)}" r="${(0.4 + rnd() * 0.6).toFixed(2)}" fill="#fff" opacity="${(0.3 + rnd() * 0.5).toFixed(2)}"/>`;
  // vallas LED: el texto corre en bucle
  let led = "";
  for (let x = -300; x < 760; x += 90) led += `<text x="${x}" y="290.2" font-size="8" font-weight="900" letter-spacing="1">PARLAY IA ★</text>`;
  const tower = (x, dir) => `<g class="tower">
      <polygon points="${x + dir * 4},139 ${170 + dir * 40},300 ${170 - dir * 150},300" fill="url(#beamg)"/>
      <path d="M${x} 292L${x + dir * 3} 142M${x + dir * 6} 292L${x + dir * 3} 142" stroke="#4a5263" stroke-width="1.6"/>
      <path d="M${x + 0.5} 280L${x + dir * 5.5} 260L${x + 0.8} 240L${x + dir * 5} 220L${x + 1.2} 200L${x + dir * 4.6} 180L${x + 1.6} 160" stroke="#3a4152" stroke-width=".7" fill="none"/>
      <rect x="${x + dir * 3 - 13}" y="128" width="26" height="14" rx="1.5" fill="#262c38" stroke="#596274" stroke-width=".8"/>
      ${[0, 1, 2, 3].map((c) => [0, 1].map((r) => `<circle cx="${x + dir * 3 - 9 + c * 6}" cy="${132 + r * 6}" r="2.1" fill="#fffbe6"/>`).join("")).join("")}
      <circle class="flood" cx="${x + dir * 3}" cy="135" r="30" fill="url(#floodglow)"/>
    </g>`;
  return `<g class="stadium" aria-hidden="true">
    <rect x="-320" y="-700" width="980" height="912" fill="url(#skyg)"/>
    ${stars}
    <g fill="#fff" opacity=".07"><ellipse cx="60" cy="176" rx="46" ry="5"/><ellipse cx="250" cy="168" rx="60" ry="6"/><ellipse cx="300" cy="186" rx="34" ry="4"/><ellipse cx="120" cy="96" rx="52" ry="5"/><ellipse cx="-10" cy="60" rx="40" ry="4"/><ellipse cx="290" cy="40" rx="48" ry="5"/></g>
    <circle cx="292" cy="104" r="8" fill="#f6f1dc" opacity=".9"/><circle cx="295.5" cy="101.5" r="7" fill="#0d2152" opacity=".55"/>
    <!-- techo de la tribuna con lucecitas debajo -->
    <path d="M-320 198Q170 186 660 198V207H-320Z" fill="#1c2230"/>
    <path d="M-320 205Q170 193 660 205" stroke="#7a8499" stroke-width="1" fill="none"/>
    <g fill="#fff6c8">${Array.from({ length: 22 }, (_, i) => `<circle cx="${-300 + i * 46}" cy="${203.5 - 6 * Math.cos(((-300 + i * 46) - 170) / 980 * Math.PI)}" r=".9"/>`).join("")}</g>
    <!-- gradas -->
    <rect x="-320" y="207" width="980" height="23" fill="url(#crowd-a)"/>
    <rect x="-320" y="230" width="980" height="3.5" fill="url(#concrete)"/>
    <rect x="-320" y="233.5" width="980" height="25" fill="url(#crowd-b)"/>
    <rect x="-320" y="258.5" width="980" height="3.5" fill="url(#concrete)"/>
    <rect x="-320" y="262" width="980" height="20" fill="url(#crowd-a)"/>
    <rect x="-320" y="207" width="980" height="23" fill="#000" opacity=".28"/>
    <rect x="-320" y="233.5" width="980" height="25" fill="#000" opacity=".14"/>
    ${flags}
    <g class="fans">${fans}</g>
    ${flashes}
    <!-- vallas publicitarias LED -->
    <rect x="-320" y="282" width="980" height="11" fill="#06090f"/>
    <rect x="-320" y="282" width="980" height="1" fill="#39404f"/>
    <g class="led">${led}</g>
    ${tower(10, 1)}
    ${tower(330, -1)}
  </g>`;
})();

// ---------- césped: franjas de corte en perspectiva, borde con briznas y matas sueltas
const GRASS = (() => {
  const bands = [[292, 304], [304, 318], [318, 336], [336, 358], [358, 386], [386, 420], [420, 462], [462, 510], [510, 562], [562, 620], [620, 685], [685, 760], [760, 845], [845, 940], [940, 1100]];
  let s = 7;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280); // pseudoaleatorio fijo: igual en cada pintado
  let blades = "";
  for (let x = -40; x <= 380; x += 4.2) {
    const h = 5 + rnd() * 7, lean = (rnd() - 0.5) * 4;
    blades += `M${x.toFixed(1)} 298L${(x + 1.6 + lean).toFixed(1)} ${(298 - h).toFixed(1)}L${(x + 3.2).toFixed(1)} 298Z`;
  }
  let tufts = "";
  for (let i = 0; i < 110; i++) {
    const y = 310 + rnd() * 560, x = -60 + rnd() * 460, k = Math.min(0.6 + (y - 300) / 180, 3.2);
    tufts += `M${x.toFixed(1)} ${y.toFixed(1)}l${(-2.4 * k).toFixed(1)} ${(-5 * k).toFixed(1)}M${x.toFixed(1)} ${y.toFixed(1)}l${(0.4 * k).toFixed(1)} ${(-6.5 * k).toFixed(1)}M${x.toFixed(1)} ${y.toFixed(1)}l${(2.8 * k).toFixed(1)} ${(-4.6 * k).toFixed(1)}`;
  }
  return `<g class="grass" aria-hidden="true">
    <rect x="-320" y="292" width="980" height="808" fill="url(#turf)"/>
    ${bands.map(([a, b], i) => i % 2 ? `<rect x="-320" y="${a}" width="980" height="${b - a}" fill="#fff" opacity=".045"/>` : "").join("")}
    <path d="${blades}" fill="#3a9a45"/>
    <path d="${tufts}" stroke="#56b85f" stroke-width="1.1" stroke-linecap="round" fill="none" opacity=".75"/>
    <rect x="-320" y="292" width="980" height="260" fill="url(#turf-fade)"/>
  </g>`;
})();

// ---------- Fondo futurista animado (v2): espacio con estrellas, nebulosas, barrido de luz, horizonte de neón
// y un suelo de rejilla en perspectiva cuyas líneas avanzan hacia nosotros. Todo SVG + CSS (sin filtros).
const FUTURE_BG = (() => {
  let sd = 77;
  const rnd = () => ((sd = (sd * 9301 + 49297) % 233280) / 233280);
  const HZ = 452, VPX = 170;
  let stars = "";
  for (let i = 0; i < 90; i++) {
    const x = -60 + rnd() * 460, y = -40 + rnd() * (HZ - 10), r = 0.35 + rnd() * (rnd() < 0.15 ? 1.3 : 0.7);
    stars += `<circle class="fstar" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" style="--d:${(rnd() * 5).toFixed(2)}s;--t:${(2.2 + rnd() * 3).toFixed(2)}s"/>`;
  }
  let vlines = "";
  for (let i = -14; i <= 14; i++) vlines += `<path d="M${VPX} ${HZ}L${(VPX + i * 46).toFixed(1)} 760"/>`;
  let hlines = "";
  for (let i = 0; i < 9; i++) hlines += `<path class="fgrid-h" style="--d:${(-i * 0.5).toFixed(2)}s" d="M-400 ${HZ}H740"/>`;
  let hexes = "";
  for (let i = 0; i < 12; i++) {
    const x = rnd() * 340, y = 120 + rnd() * 320, k = 0.5 + rnd() * 0.9;
    hexes += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${k.toFixed(2)})"><path class="fhex" style="--d:${(rnd() * 9).toFixed(2)}s" d="M0-7L6-3.5V3.5L0 7L-6 3.5V-3.5Z"/></g>`;
  }
  return `<g class="future" aria-hidden="true">
    <defs>
      <linearGradient id="fsky" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="-160" y2="${HZ}"><stop offset="0" stop-color="#01020a"/><stop offset=".45" stop-color="#050a2a"/><stop offset=".8" stop-color="#120c45"/><stop offset="1" stop-color="#2a1260"/></linearGradient>
      <linearGradient id="ffloor" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${HZ}" y2="760"><stop offset="0" stop-color="#1a0b45"/><stop offset=".25" stop-color="#090a2c"/><stop offset="1" stop-color="#03040f"/></linearGradient>
      <radialGradient id="fneb1"><stop offset="0" stop-color="#7a4dff" stop-opacity=".45"/><stop offset="1" stop-color="#7a4dff" stop-opacity="0"/></radialGradient>
      <radialGradient id="fneb2"><stop offset="0" stop-color="#22b8ff" stop-opacity=".32"/><stop offset="1" stop-color="#22b8ff" stop-opacity="0"/></radialGradient>
      <radialGradient id="fneb3"><stop offset="0" stop-color="#ff3fb4" stop-opacity=".22"/><stop offset="1" stop-color="#ff3fb4" stop-opacity="0"/></radialGradient>
      <linearGradient id="fbeam" x1="0" x2="1"><stop offset="0" stop-color="#8fd8ff" stop-opacity="0"/><stop offset=".5" stop-color="#8fd8ff" stop-opacity=".16"/><stop offset="1" stop-color="#8fd8ff" stop-opacity="0"/></linearGradient>
      <linearGradient id="fhz" x1="0" x2="1"><stop offset="0" stop-color="#22b8ff" stop-opacity="0"/><stop offset=".3" stop-color="#5fd0ff"/><stop offset=".5" stop-color="#c9a8ff"/><stop offset=".7" stop-color="#5fd0ff"/><stop offset="1" stop-color="#22b8ff" stop-opacity="0"/></linearGradient>
      <linearGradient id="fgridfade" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${HZ}" y2="760"><stop offset="0" stop-color="#7f8cff" stop-opacity=".05"/><stop offset=".2" stop-color="#7f8cff" stop-opacity=".45"/><stop offset="1" stop-color="#9a7dff" stop-opacity=".7"/></linearGradient>
      <clipPath id="ffloor-clip" clipPathUnits="userSpaceOnUse"><rect x="-400" y="${HZ}" width="1140" height="320"/></clipPath>
    </defs>
    <rect x="-400" y="-200" width="1140" height="${HZ + 200}" fill="url(#fsky)"/>
    <ellipse class="fneb fneb-a" cx="70" cy="150" rx="190" ry="120" fill="url(#fneb1)"/>
    <ellipse class="fneb fneb-b" cx="290" cy="250" rx="170" ry="110" fill="url(#fneb2)"/>
    <ellipse class="fneb fneb-c" cx="200" cy="40" rx="160" ry="90" fill="url(#fneb3)"/>
    <g class="fstars">${stars}</g>
    <rect class="fbeam" x="-200" y="-200" width="140" height="${HZ + 200}" fill="url(#fbeam)"/>
    <g class="fhexes">${hexes}</g>
    <rect x="-400" y="${HZ}" width="1140" height="320" fill="url(#ffloor)"/>
    <g clip-path="url(#ffloor-clip)" stroke="url(#fgridfade)" stroke-width=".8" fill="none">${vlines}${hlines}</g>
    <ellipse class="fhz-glow" cx="${VPX}" cy="${HZ}" rx="260" ry="22" fill="url(#fneb1)"/>
    <rect class="fhz" x="-60" y="${HZ - 0.8}" width="460" height="1.6" fill="url(#fhz)"/>
  </g>`;
})();
// ---------- Fondo de la pantalla principal: azul limpio y minimalista. Decorativo: no muestra cifras inventadas
// (los únicos datos reales de la escena son los partidos de los nodos).
const AI_BG = (() => {
  const HZ = 452, VPX = 170, CX = 170, CY = 318;
  const arc = (r, a0, a1, ry = 0.5) => {
    const p0 = [CX + r * Math.cos(a0), CY + r * Math.sin(a0) * ry], p1 = [CX + r * Math.cos(a1), CY + r * Math.sin(a1) * ry];
    return `M${p0[0].toFixed(1)} ${p0[1].toFixed(1)}A${r} ${r * ry} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p1[0].toFixed(1)} ${p1[1].toFixed(1)}`;
  };
  let vlines = "", hlines = "";
  for (let i = -14; i <= 14; i++) vlines += `<path d="M${VPX} ${HZ}L${(VPX + i * 46).toFixed(1)} 760"/>`;
  for (let i = 0; i < 9; i++) hlines += `<path class="fgrid-h" style="--d:${(-i * 0.5).toFixed(2)}s" d="M-400 ${HZ}H740"/>`;
  // Azul limpio: cielo degradado de azul profundo a azul eléctrico, un resplandor suave detrás de la rueda,
  // dos órbitas finas y un suelo con rejilla tenue. Sin estrellas, hexágonos ni barridos: minimalista.
  return `<g class="future ai clean" aria-hidden="true">
    <defs>
      <linearGradient id="aisky" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="-160" y2="${HZ}"><stop offset="0" stop-color="#03123d"/><stop offset=".45" stop-color="#0a2a86"/><stop offset=".8" stop-color="#1652d8"/><stop offset="1" stop-color="#3a7bff"/></linearGradient>
      <linearGradient id="aifloor" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${HZ}" y2="760"><stop offset="0" stop-color="#2a63ec"/><stop offset=".35" stop-color="#0f3399"/><stop offset="1" stop-color="#051646"/></linearGradient>
      <radialGradient id="aicore" cx="${CX}" cy="${CY}" r="200" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#7fb2ff" stop-opacity=".45"/><stop offset=".5" stop-color="#4f86ff" stop-opacity=".16"/><stop offset="1" stop-color="#4f86ff" stop-opacity="0"/></radialGradient>
      <linearGradient id="aigrid" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${HZ}" y2="760"><stop offset="0" stop-color="#bcd4ff" stop-opacity="0"/><stop offset=".25" stop-color="#bcd4ff" stop-opacity=".18"/><stop offset="1" stop-color="#bcd4ff" stop-opacity=".3"/></linearGradient>
      <linearGradient id="aihz" x1="0" x2="1"><stop offset="0" stop-color="#cfe0ff" stop-opacity="0"/><stop offset=".5" stop-color="#ffffff"/><stop offset="1" stop-color="#cfe0ff" stop-opacity="0"/></linearGradient>
      <clipPath id="aifloor-clip" clipPathUnits="userSpaceOnUse"><rect x="-400" y="${HZ}" width="1140" height="320"/></clipPath>
    </defs>
    <rect x="-400" y="-200" width="1140" height="${HZ + 200}" fill="url(#aisky)"/>
    <circle cx="${CX}" cy="${CY}" r="200" fill="url(#aicore)"/>
    <g class="ai-hud" fill="none">
      <ellipse cx="${CX}" cy="${CY}" rx="182" ry="91" stroke="#ffffff" stroke-width=".5" opacity=".22"/>
      <g class="ai-rot"><path d="${arc(172, -2.6, -1.4)}M${arc(172, 0.4, 1.3).slice(1)}" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round" opacity=".55"/></g>
    </g>
    <text x="170" y="166" text-anchor="middle" class="ai-label">${L("CENTRO DE CONTROL · IA DEPORTIVA", "CONTROL CENTER · SPORTS AI")}</text>
    <rect x="-400" y="${HZ}" width="1140" height="320" fill="url(#aifloor)"/>
    <g clip-path="url(#aifloor-clip)" stroke="url(#aigrid)" stroke-width=".6" fill="none">${vlines}${hlines}</g>
    <ellipse cx="${VPX}" cy="${HZ}" rx="260" ry="20" fill="url(#aicore)"/>
    <rect class="fhz" x="-60" y="${HZ - 0.6}" width="460" height="1.2" fill="url(#aihz)"/>
    <radialGradient id="aivig" gradientUnits="userSpaceOnUse" cx="170" cy="330" r="300" gradientTransform="translate(170 330) scale(.72 1) translate(-170 -330)">
      <stop offset=".5" stop-color="#021257" stop-opacity="0"/><stop offset=".78" stop-color="#021257" stop-opacity=".55"/><stop offset="1" stop-color="#010a3a" stop-opacity=".92"/></radialGradient>
    <rect x="-400" y="-200" width="1140" height="1000" fill="url(#aivig)"/>
  </g>`;
})();

// Jugadores en la v2: un poco más pequeños y abajo, en su franja del suelo (delante del núcleo)
const V2_LANES = { nba: 500, bsb: 508, soc: 518, box: 528, mma: 538 };
let RUN_ACTIVE = RUNNERS;
const runnersFor = (v2) => (v2 ? RUNNERS.map((r) => ({ ...r, lane: V2_LANES[r.id] ?? 520, scale: +(r.scale * 0.72).toFixed(3) })) : RUNNERS);

/** state: "locked" (sin parlay: candado rojo) o "ready" (parlay listo: candado verde y destellos). */
/** sports: deportes del parlay (o de lo que se está analizando); el anillo solo atrae esos objetos. */
export function giftArena(state = "locked", sports = []) {
  RUN_ACTIVE = runnersFor(arenaMode !== "v1");
  const back = RUN_ACTIVE.filter((r) => r.lane < 356), front = RUN_ACTIVE.filter((r) => r.lane >= 356).sort((a, b) => a.lane - b.lane);
  const label = state === "ready" ? L("Parlay listo: toca el regalo para abrirlo", "Parlay ready: tap the gift to open it") : L("La IA sigue analizando: el regalo se abrirá cuando haya un parlay", "The AI is still analyzing: the gift will open when there is a parlay");
  const v2 = arenaMode !== "v1";
  // v2: el regalo original, sin cambios de diseño, un 30 % más pequeño y centrado en el agujero del anillo
  const gy = RING2.cy - 16;
  const gift = v2 ? `<g class="gift-core" transform="translate(170 ${gy}) scale(.7) translate(-170 -296)">${giftSvg}</g>` : giftSvg;
  const halo = v2 ? `<ellipse class="gift-halo" cx="170" cy="${gy}" rx="64" ry="54" fill="url(#gift-halo)"/>` : GIFT_HALO;
  return `<div class="arena ${state}${v2 ? " core2" : ""}" role="img" aria-label="${label}" data-sports="${[...new Set(sports)].filter((x) => /^[a-z_]+$/.test(x)).join(",")}">
    <svg viewBox="0 36 340 572" preserveAspectRatio="xMidYMid meet" class="arena-bg" aria-hidden="true">${DEFS}
      ${v2 ? AI_BG : `${STADIUM}${GRASS}`}
    </svg>
    ${v2 ? `<canvas class="code-rain" aria-hidden="true"></canvas>` : ""}
    ${RING_BACK}
    <svg viewBox="0 36 340 572" preserveAspectRatio="xMidYMid meet" class="arena-svg">
      ${v2 ? minimalTitle(TITLE, 170, TITLE_Y) : `<g class="ttl"><text class="ttl-full" x="170" y="${TITLE_Y}" text-anchor="middle">${TITLE}</text></g>`}
      ${back.map(runnerSvg).join("")}
      ${halo}
      ${gift}
      ${front.map(runnerSvg).join("")}
      ${RING_ORBS}
    </svg>
    ${RING_FRONT}
    ${v2 ? `<svg viewBox="0 36 340 572" preserveAspectRatio="xMidYMid meet" class="arena-nodes" aria-hidden="true">
      <defs><linearGradient id="mcard-sheen" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
      <g class="core-nodes"></g></svg>
    ${arenaMode === "demo" ? `<div class="core-tag">DEMO · ${L("núcleo 3D con partidos de Kalshi", "3D core with Kalshi games")}</div>` : ""}` : ""}
    ${state === "ready" ? `<div class="arena-hint">${L("¡Parlay listo! <b>Toca el regalo</b>", "Parlay ready! <b>Tap the gift</b>")}</div>` : ""}
  </div>`;
}

/** Lluvia de código estilo hacker en el fondo: caracteres color cristal, muy transparentes. Se para sola al salir de la pantalla. */
function codeRain(cv, still) {
  if (!cv) return;
  const ctx = cv.getContext("2d"), dpr = Math.min(2, devicePixelRatio || 1), FS = 14, TRAIL = 20, GAP = 1.0;
  const CH = "01アイウエオカキクケコサシスセソタチツテトナニヌネノ0123456789ABCDEF<>{}[]=+*#$%";
  const pick = () => CH[(Math.random() * CH.length) | 0];
  let cols = [], w = 0, h = 0, last = 0;
  const size = () => {
    w = cv.clientWidth; h = cv.clientHeight;
    cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cols = Array.from({ length: Math.ceil(w / (FS * GAP)) }, () => ({ y: Math.random() * (h + TRAIL * FS), v: 1.2 + Math.random() * 2.2, s: Array.from({ length: TRAIL }, pick), a: 0.55 + Math.random() * 0.45 }));
  };
  const draw = (t) => {
    if (!cv.isConnected) return;               // la pantalla cambió: fin
    if (cv.clientWidth !== w || cv.clientHeight !== h) size();
    if (t - last > 33) {                          // ~30 fotogramas por segundo bastan
      last = t;
      ctx.clearRect(0, 0, w, h);
      ctx.font = `${FS}px ui-monospace, Menlo, monospace`;
      cols.forEach((c, i) => {
        if (!still) { c.y += c.v * 2.4; if (c.y - TRAIL * FS > h) { c.y = -Math.random() * 120; c.v = 1.2 + Math.random() * 2.2; } }   // vuelve a caer enseguida: lluvia constante
        if (Math.random() < 0.06) c.s[(Math.random() * TRAIL) | 0] = pick();
        for (let k = 0; k < TRAIL; k++) {
          const y = c.y - k * FS, fade = 1 - k / TRAIL;
          if (y < -FS || y > h + FS) continue;
          // cabeza blanca cristal; la cola se vuelve azul hielo y se desvanece
          ctx.fillStyle = k === 0 ? `rgba(240,250,255,${0.85 * c.a})` : `rgba(175,220,255,${0.5 * fade * c.a})`;
          ctx.fillText(c.s[k], i * FS * GAP + 2, y);
        }
      });
    }
    if (!still) requestAnimationFrame(draw);
  };
  size(); requestAnimationFrame(draw);
}
