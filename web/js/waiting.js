// Sala de espera: cinco deportistas genéricos (personajes dibujados, no personas reales) sentados
// mirando un reloj de pared con la hora real mientras la IA sigue analizando.
// Todo es SVG propio; las animaciones respetan «reducir movimiento» del iPhone (ver app.css).

const TONES = {
  medium: { base: "#c68642", shade: "#9a5f2c", hi: "#e0a970", lip: "#8a4a2c", iris: "#3a2414" },
  fair:   { base: "#efc8a8", shade: "#cf9c7b", hi: "#fbe2cd", lip: "#b8706a", iris: "#4a6a8a" },
  deep:   { base: "#5e3b22", shade: "#3f2615", hi: "#8a5a38", lip: "#3e2216", iris: "#1e130b" },
  brown:  { base: "#8d5524", shade: "#653a17", hi: "#b27846", lip: "#5a2e18", iris: "#24170c" },
  light:  { base: "#e8b993", shade: "#c48d66", hi: "#f6d6ba", lip: "#a8655a", iris: "#4b3a26" },
};

const defs = (p, t) => `
  <defs>
    <radialGradient id="${p}-skin" cx=".42" cy=".36" r=".72">
      <stop offset="0" stop-color="${t.hi}"/><stop offset=".55" stop-color="${t.base}"/><stop offset="1" stop-color="${t.shade}"/>
    </radialGradient>
    <linearGradient id="${p}-limb" x1="0" x2="1">
      <stop offset="0" stop-color="${t.shade}"/><stop offset=".45" stop-color="${t.base}"/><stop offset=".62" stop-color="${t.hi}"/><stop offset="1" stop-color="${t.shade}"/>
    </linearGradient>
    <linearGradient id="${p}-shine" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/>
    </linearGradient>
  </defs>`;

const chair = `
  <ellipse cx="80" cy="229" rx="62" ry="5" fill="#000" opacity=".35"/>
  <rect x="38" y="64" width="84" height="86" rx="7" fill="#2c3342"/>
  <rect x="43" y="69" width="74" height="76" rx="5" fill="#3d465a"/>
  <rect x="34" y="150" width="5" height="78" rx="2" fill="#232937"/>
  <rect x="121" y="150" width="5" height="78" rx="2" fill="#232937"/>`;
const seat = `
  <rect x="27" y="139" width="106" height="9" rx="3.5" fill="#5d6780"/>
  <path d="M29 147h102l-5 9H34z" fill="#454e64"/>`;

// Cara realista de frente con la mirada hacia el reloj (arriba)
function face(p, t, hair = "#1b1410") {
  const eye = (cx) => `
    <g class="eye">
      <path d="M${cx - 3.6} 43.2Q${cx} 40.6 ${cx + 3.6} 43.2Q${cx} 44.9 ${cx - 3.6} 43.2Z" fill="#f3efe9"/>
      <circle cx="${cx}" cy="42.3" r="1.6" fill="${t.iris}"/><circle cx="${cx}" cy="42.3" r=".72" fill="#0b0b0b"/>
      <circle cx="${cx + .5}" cy="41.8" r=".38" fill="#fff"/>
      <path d="M${cx - 3.8} 43.1Q${cx} 40.2 ${cx + 3.8} 43" fill="none" stroke="${t.shade}" stroke-width=".9"/>
      <path d="M${cx - 3.7} 43.15Q${cx} 40.35 ${cx + 3.7} 43.05" fill="none" stroke="#1a1310" stroke-width=".55"/>
    </g>`;
  return `
    <path d="M73 58L87 58L88.5 77Q80 81 71.5 77Z" fill="url(#${p}-limb)"/>
    <ellipse cx="80" cy="67.5" rx="8.5" ry="2.6" fill="${t.shade}" opacity=".7"/>
    <ellipse cx="64.6" cy="45.5" rx="2.7" ry="5.2" fill="${t.base}"/><ellipse cx="95.4" cy="45.5" rx="2.7" ry="5.2" fill="${t.base}"/>
    <path d="M64.8 44q1 2.6 .4 5" stroke="${t.shade}" stroke-width=".7" fill="none"/><path d="M95.2 44q-1 2.6-.4 5" stroke="${t.shade}" stroke-width=".7" fill="none"/>
    <path d="M65 42C65 29 71 25 80 25C89 25 95 29 95 42C95 55 90 65 80 67C70 65 65 55 65 42Z" fill="url(#${p}-skin)"/>
    <path d="M66 50C67 58 72 64 80 66.5C88 64 93 58 94 50C93 60 88 66 80 67C72 66 67 60 66 50Z" fill="${t.shade}" opacity=".45"/>
    <ellipse cx="71" cy="50" rx="3.6" ry="2.2" fill="${t.shade}" opacity=".18"/><ellipse cx="89" cy="50" rx="3.6" ry="2.2" fill="${t.shade}" opacity=".18"/>
    <path d="M69 38.6Q73 36.4 77 37.9" stroke="${hair}" stroke-width="1.6" stroke-linecap="round" fill="none"/>
    <path d="M83 37.9Q87 36.4 91 38.6" stroke="${hair}" stroke-width="1.6" stroke-linecap="round" fill="none"/>
    ${eye(73)}${eye(87)}
    <path d="M70.2 44.8Q73 45.9 75.8 44.8M84.2 44.8Q87 45.9 89.8 44.8" stroke="${t.shade}" stroke-width=".55" fill="none" opacity=".6"/>
    <path d="M78.6 41Q77.7 47 77 51.4" stroke="${t.shade}" stroke-width=".8" fill="none" opacity=".55"/>
    <ellipse cx="80.4" cy="50.6" rx=".9" ry="2.1" fill="${t.hi}" opacity=".55"/>
    <path d="M76 52.7Q77.2 55.1 80 55.3Q82.8 55.1 84 52.7" stroke="${t.shade}" stroke-width="1" fill="none"/>
    <ellipse cx="77.9" cy="54" rx=".95" ry=".5" fill="#1a1008" opacity=".45"/><ellipse cx="82.1" cy="54" rx=".95" ry=".5" fill="#1a1008" opacity=".45"/>
    <path d="M75.4 55.2Q73.9 57.6 74.6 60.3M84.6 55.2Q86.1 57.6 85.4 60.3" stroke="${t.shade}" stroke-width=".6" fill="none" opacity=".4"/>
    <path d="M75 59.5Q77.5 58.2 80 58.9Q82.5 58.2 85 59.5Q80 60.5 75 59.5Z" fill="${t.lip}"/>
    <path d="M75.6 59.7Q80 62.8 84.4 59.7Q80 60.7 75.6 59.7Z" fill="${t.lip}" opacity=".8"/>
    <path d="M75 59.6Q80 60.4 85 59.6" stroke="#1a0e08" stroke-width=".55" fill="none" opacity=".7"/>
    <ellipse cx="80" cy="61.6" rx="2" ry=".6" fill="${t.hi}" opacity=".35"/>`;
}

// Un deportista: cada pieza (pelo, ropa, brazos, accesorio) depende del deporte
function athlete({ id, tone, hair, top, torso, thighs, shins, shoes, arms, extra = "", over = "", hairColor }) {
  const t = TONES[tone];
  return `<svg viewBox="0 0 160 236" class="ath ath-${id}" role="img" aria-hidden="true">${defs(id, t)}
    ${chair}
    <g class="breathe">${torso(id, t)}</g>
    ${seat}
    ${thighs(id, t)}
    <g class="shins">${shins(id, t)}${shoes}</g>
    <g class="head">${face(id, t, hairColor)}${hair(id, t)}</g>
    ${over}
    ${arms(id, t)}
    ${extra}
  </svg>`;
}

// --------- piezas compartidas
const TORSO = "M44 84C44 78 50 75 58 74L70 72Q80 77 90 72L102 74C110 75 116 78 116 84L112 120L110 142L50 142L48 120Z";
const thighPair = (fill, stroke = "none") => `
  <path d="M50 138L78 138L77.5 158Q64 164.5 51.5 158Z" fill="${fill}" stroke="${stroke}"/>
  <path d="M82 138L110 138L108.5 158Q96 164.5 82.5 158Z" fill="${fill}" stroke="${stroke}"/>`;
const shinPair = (fill) => `
  <path d="M54 158L75 158L72.5 210L57.5 210Z" fill="${fill}"/>
  <path d="M85 158L106 158L102.5 210L87.5 210Z" fill="${fill}"/>`;
const shoePair = (fill, sole = "#e9e9e9") => `
  <path d="M54 207h21q4 0 5 6l.5 5H51.5l.5-5q.5-6 2-6Z" fill="${fill}"/><rect x="51" y="217" width="29.5" height="3" rx="1.4" fill="${sole}"/>
  <path d="M85 207h21q1.5 0 2 6l.5 5H80.5l.5-5q1-6 4-6Z" fill="${fill}"/><rect x="80" y="217" width="29.5" height="3" rx="1.4" fill="${sole}"/>`;
const handAt = (x, y, p) => `<ellipse cx="${x}" cy="${y}" rx="6.2" ry="5.2" fill="url(#${p}-skin)"/><path d="M${x - 4} ${y + 1.5}q4 2.6 8 0" stroke="#000" stroke-opacity=".18" stroke-width=".7" fill="none"/>`;
const restLeft = (p, sleeve) => `
  <path d="M46 80Q37.5 84 37 100L38 122L48.5 122L52 98Z" fill="url(#${p}-limb)"/>
  ${sleeve ? `<path d="M46 79Q37 83 36.5 97L50.5 99L53 86Z" fill="${sleeve}"/>` : ""}
  <path d="M37 118L48.5 118L65 141L56.5 148Z" fill="url(#${p}-limb)"/>${handAt(61, 147, p)}`;
const restRight = (p, sleeve) => `
  <path d="M114 80Q122.5 84 123 100L122 122L111.5 122L108 98Z" fill="url(#${p}-limb)"/>
  ${sleeve ? `<path d="M114 79Q123 83 123.5 97L109.5 99L107 86Z" fill="${sleeve}"/>` : ""}
  <path d="M123 118L111.5 118L95 141L103.5 148Z" fill="url(#${p}-limb)"/>${handAt(99, 147, p)}`;
const muscles = (t) => `
  <path d="M58 86Q68 96 79 90M81 90Q92 96 102 86" stroke="${t.shade}" stroke-width="1.1" fill="none" opacity=".7"/>
  <path d="M80 92V138M70 104q10 3 20 0M71 116q9 2.5 18 0M72 127q8 2 16 0" stroke="${t.shade}" stroke-width=".9" fill="none" opacity=".55"/>
  <ellipse cx="68" cy="93" rx="8" ry="3" fill="${t.hi}" opacity=".25"/><ellipse cx="92" cy="93" rx="8" ry="3" fill="${t.hi}" opacity=".25"/>`;

// --------- 1. Fútbol: balón dando toques en la rodilla
const soccerBall = `<g class="prop juggle"><g class="spin">
  <circle r="9" fill="#f5f5f5"/><circle r="9" fill="url(#ball-shade)"/>
  <path d="M0-3.4L3.2-1 2-2.6 2 2.8-2 2.8-3.2-1Z" fill="#1d1d1d"/>
  <path d="M0-9v5.6M8.6-2.8 3.2-1M5.3 7.3 2 2.8M-5.3 7.3-2 2.8M-8.6-2.8-3.2-1" stroke="#1d1d1d" stroke-width=".8"/>
  <path d="M-3-8.5 0-9 3-8.5 2-6.5-2-6.5ZM8.3-1 8.9 2 7.4 4.4 6-1.6ZM-8.3-1-8.9 2-7.4 4.4-6-1.6Z" fill="#1d1d1d"/>
</g></g>`;
const SOCCER = athlete({
  id: "soc", tone: "medium", hairColor: "#1b120c",
  hair: () => `<path d="M64.5 41C63.5 26 71 21.5 80 21.5C90 21.5 97 26.5 95.5 41C94.8 35 92.5 31.5 88 30.2C83 32.4 74 31.6 69 33.6C66.5 35.5 65.2 38 64.5 41Z" fill="#1b120c"/>
    <path d="M70 24Q80 18 92 25Q86 22.5 80 24Q75 23 70 24Z" fill="#2c1e14"/>
    <path d="M65 40q-.4-6 1.2-9M95 40q.4-6-1.2-9" stroke="#3a2a1e" stroke-width="1.6" opacity=".6"/>`,
  torso: (p, t) => `<path d="${TORSO}" fill="#c8102e"/><path d="${TORSO}" fill="url(#${p}-shine)"/>
    <path d="M70 72L80 86L90 72" fill="none" stroke="#fff" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M73 73L80 83L87 73Z" fill="url(#${p}-skin)"/>
    <text x="99" y="104" font-size="11" font-weight="800" fill="#fff" font-family="system-ui" text-anchor="middle">10</text>
    <path d="M57 98q2 6 1 14" stroke="#000" stroke-opacity=".18" stroke-width="2" fill="none"/>`,
  thighs: () => thighPair("#f2f2f2") + `<path d="M50 138h60v4H50z" fill="#d9d9d9"/>`,
  shins: () => shinPair("#c8102e") + `<path d="M55 166h20M85.5 166h20" stroke="#fff" stroke-width="2.2"/>`,
  shoes: shoePair("#111", "#e4c200"),
  arms: (p) => restLeft(p, "#c8102e") + `
    <path d="M114 80Q122.5 84 123.5 100L124.5 124L114.5 125L108 98Z" fill="url(#${p}-limb)"/>
    <path d="M114 79Q123 83 123.5 97L109.5 99L107 86Z" fill="#c8102e"/>
    <path d="M124.5 120L114.5 121L117 140L126 139Z" fill="url(#${p}-limb)"/>${handAt(121.5, 142, p)}`,
  extra: `<defs><radialGradient id="ball-shade" cx=".35" cy=".3" r=".8"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient></defs>
    <g transform="translate(96 141)">${soccerBall}</g>`,
});

// --------- 2. Béisbol: lanza la bola y la atrapa con el guante
const BASEBALL = athlete({
  id: "bsb", tone: "fair", hairColor: "#6b4a2b",
  hair: () => `<path d="M64 39C63 25 71 19.5 80 19.5C89 19.5 97 25 96 39Z" fill="#1c2a4a"/>
    <path d="M64 39C63 25 71 19.5 80 19.5C89 19.5 97 25 96 39Z" fill="url(#bsb-shine)"/>
    <path d="M80 19.5V39M71 21.5Q73 30 72 39M89 21.5Q87 30 88 39" stroke="#0f1830" stroke-width=".6" fill="none"/>
    <circle cx="80" cy="20" r="1.3" fill="#0f1830"/>
    <path d="M61.5 38.6Q80 34.6 98.5 38.6Q97 42.8 80 41.4Q63 42.8 61.5 38.6Z" fill="#162240"/>
    <text x="80" y="33" font-size="7.5" font-weight="900" fill="#e8e8e8" font-family="Georgia,serif" text-anchor="middle">P</text>
    <path d="M65 44q-1 4 0 7M95 44q1 4 0 7" stroke="#6b4a2b" stroke-width="2" opacity=".7"/>
    <path d="M70 57Q80 66 90 57Q88 65 80 66.6Q72 65 70 57Z" fill="#6b4a2b" opacity=".35"/>`,
  torso: (p) => `<defs><pattern id="pin" width="5" height="10" patternUnits="userSpaceOnUse"><rect width="5" height="10" fill="#f4f4f1"/><path d="M2.5 0v10" stroke="#1c2a4a" stroke-width=".6"/></pattern></defs>
    <path d="${TORSO}" fill="url(#pin)"/><path d="${TORSO}" fill="url(#${p}-shine)"/>
    <path d="M71 72L80 84L89 72" fill="none" stroke="#1c2a4a" stroke-width="2"/><path d="M73 73L80 82L87 73Z" fill="url(#${p}-skin)"/>
    <path d="M80 84V142" stroke="#1c2a4a" stroke-width="1"/><circle cx="82.5" cy="96" r=".9" fill="#1c2a4a"/><circle cx="82.5" cy="110" r=".9" fill="#1c2a4a"/><circle cx="82.5" cy="124" r=".9" fill="#1c2a4a"/>
    <path d="M49 136h62v6H49z" fill="#1c2a4a"/>`,
  thighs: () => thighPair("#b9bcc2") + `<path d="M64 140v20M96 140v20" stroke="#1c2a4a" stroke-width="1.2" opacity=".6"/>`,
  shins: () => shinPair("#1c2a4a"),
  shoes: shoePair("#151515", "#f0f0f0"),
  arms: (p) => restLeft(p, "url(#pin)") + `
    <path d="M114 80Q122.5 84 123 100L122 122L111.5 122L108 98Z" fill="url(#${p}-limb)"/>
    <path d="M114 79Q123 83 123.5 97L109.5 99L107 86Z" fill="url(#pin)"/>
    <path d="M123 118L111.5 118L95 136L104 143Z" fill="url(#${p}-limb)"/>
    <g class="glove"><path d="M86 128C86 118 92 114 98 116L106 118C113 120 115 128 112 136L109 146C106 152 94 153 89 147C86 141 86 134 86 128Z" fill="#8a4b20"/>
    <path d="M90 126q8-6 18-2M91 132q8-4 17-1M92 138q7-3 15 0" stroke="#5e300f" stroke-width="1" fill="none"/>
    <path d="M89 128C93 125 99 125 103 128C101 134 94 135 89 132Z" fill="#6a3613"/>
    <path d="M86.5 129q-2 6 1 12" stroke="#c98a4d" stroke-width="1" stroke-dasharray="1.5 1.2" fill="none"/></g>`,
  extra: `<g transform="translate(96 128)"><g class="prop toss"><circle r="4.3" fill="#fbfbf7"/><circle r="4.3" fill="url(#ball-shade-b)"/>
    <path d="M-2.6-3.4Q-1 0-2.6 3.4M2.6-3.4Q1 0 2.6 3.4" stroke="#d2232a" stroke-width=".7" stroke-dasharray=".9 .6" fill="none"/></g></g>
    <defs><radialGradient id="ball-shade-b" cx=".35" cy=".3" r=".8"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></radialGradient></defs>`,
});

// --------- 3. NBA: balón girando sobre un dedo
const NBA = athlete({
  id: "nba", tone: "deep", hairColor: "#0d0a08",
  hair: () => `<path d="M64.6 40C63.8 27 71 22.5 80 22.5C89 22.5 96.2 27 95.4 40C94 34 90 30 80 30C70 30 66 34 64.6 40Z" fill="#0d0a08"/>
    <g fill="#16110c">${Array.from({ length: 14 }, (_, i) => `<circle cx="${66 + (i % 7) * 4.6}" cy="${26 + Math.floor(i / 7) * 3.2 + (i % 2)}" r="1.9"/>`).join("")}</g>
    <path d="M64 35.5Q80 30.5 96 35.5L96 39.5Q80 34.5 64 39.5Z" fill="#f5f5f5"/>
    <path d="M70 57Q74 65 80 66Q86 65 90 57Q89 66 80 67.2Q71 66 70 57Z" fill="#0d0a08" opacity=".55"/>
    <path d="M76 58.6Q80 57.6 84 58.6" stroke="#0d0a08" stroke-width="1.2" opacity=".6"/>`,
  torso: (p, t) => `<path d="${TORSO}" fill="url(#${p}-skin)"/>${muscles(t)}
    <path d="M56 76Q58 96 52 142H108Q102 96 104 76Q96 84 92 74Q80 92 68 74Q64 84 56 76Z" fill="#1d3f8a"/>
    <path d="M56 76Q58 96 52 142H108Q102 96 104 76Q96 84 92 74Q80 92 68 74Q64 84 56 76Z" fill="url(#${p}-shine)"/>
    <path d="M56 76Q64 84 68 74Q80 92 92 74Q96 84 104 76" fill="none" stroke="#f08a1c" stroke-width="2"/>
    <text x="80" y="118" font-size="20" font-weight="900" fill="#f08a1c" font-family="system-ui" text-anchor="middle" stroke="#fff" stroke-width=".6">7</text>`,
  thighs: () => thighPair("#1d3f8a") + `<path d="M50 138h60v3H50z" fill="#f08a1c"/><path d="M52 156q12 5 25 0M83 156q12 5 25 0" stroke="#f08a1c" stroke-width="1.5" fill="none"/>`,
  shins: (p) => `<path d="M54 158L75 158L72.5 210L57.5 210Z" fill="url(#${p}-limb)"/><path d="M85 158L106 158L102.5 210L87.5 210Z" fill="url(#${p}-limb)"/>
    <path d="M56.5 180h17.5l-1.5 30H58ZM86.5 180h17.5l-1.5 30H88Z" fill="#f4f4f4"/>`,
  shoes: shoePair("#f4f4f4", "#f08a1c") + `<path d="M56 211q8-3 16 0M86 211q8-3 16 0" stroke="#1d3f8a" stroke-width="1.6" fill="none"/>`,
  arms: (p) => restLeft(p, null) + `
    <path d="M113 80Q121 80 127 86L133 98L124 103L114 92Z" fill="url(#${p}-limb)"/>
    <g class="spinarm"><path d="M133 98L124 103L119 68L127 66Z" fill="url(#${p}-limb)"/>
    <ellipse cx="123" cy="64" rx="5" ry="5.6" fill="url(#${p}-skin)"/><path d="M122.5 60V49" stroke="${TONES.deep.base}" stroke-width="2.6" stroke-linecap="round"/>
    <g transform="translate(122.5 37)"><clipPath id="nba-clip"><circle r="11.5"/></clipPath>
      <circle r="11.5" fill="#e0701e"/><circle r="11.5" fill="url(#bb-shade)"/>
      <g clip-path="url(#nba-clip)"><g class="seams">${[-23, -11.5, 0, 11.5, 23].map((x) => `<path d="M${x} -12Q${x + 5} 0 ${x} 12" stroke="#2a1306" stroke-width=".9" fill="none"/>`).join("")}</g>
      <path d="M-12 0H12" stroke="#2a1306" stroke-width=".9"/></g></g></g>`,
  extra: `<defs><radialGradient id="bb-shade" cx=".35" cy=".3" r=".85"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient></defs>`,
});

// --------- 4. Boxeo: choca los guantes
const glove = (cls, x, flip) => `<g class="${cls}"><g transform="translate(${x} 104)${flip ? " scale(-1 1)" : ""}">
  <path d="M-10-6C-10-14-3-17 4-16C11-15 13-9 12-2C11 6 7 11 0 11C-7 11-10 5-10-6Z" fill="#c1121f"/>
  <path d="M-10-6C-10-14-3-17 4-16C11-15 13-9 12-2C11 6 7 11 0 11C-7 11-10 5-10-6Z" fill="url(#box-gl)"/>
  <path d="M-9-3Q-3-8 3-6" stroke="#7c0a13" stroke-width="1.1" fill="none"/>
  <rect x="-7" y="9" width="14" height="7" rx="2" fill="#f4f4f4"/><path d="M-3 10v5M0 10v5M3 10v5" stroke="#bbb" stroke-width=".6"/></g></g>`;
const BOXING = athlete({
  id: "box", tone: "brown", hairColor: "#0e0907",
  hair: () => `<path d="M64.8 40C64.2 28 71 23.5 80 23.5C89 23.5 95.8 28 95.2 40C94 33.5 89 30 80 30.5C71 30 66 33.5 64.8 40Z" fill="#0e0907"/>
    <path d="M65 40q0-6 2-9M95 40q0-6-2-9" stroke="#0e0907" stroke-width="2" opacity=".5"/>
    <path d="M75.5 57.6Q80 56.4 84.5 57.6" stroke="#0e0907" stroke-width="1.4" stroke-linecap="round" opacity=".85"/>
    <path d="M78 63.5Q80 65 82 63.5" stroke="#0e0907" stroke-width="1.6" opacity=".8"/>`,
  torso: (p, t) => `<path d="${TORSO}" fill="url(#${p}-skin)"/>${muscles(t)}
    <path d="M49 134h62v8H49z" fill="#111"/><path d="M49 134h62v2H49z" fill="#d4a017"/>`,
  over: `<path d="M56 74Q66 70 72 75L74 98Q68 100 64 96L60 80Q52 80 48 86Q50 77 56 74Z" fill="#f2f2f2"/>
    <path d="M104 74Q94 70 88 75L86 98Q92 100 96 96L100 80Q108 80 112 86Q110 77 104 74Z" fill="#f2f2f2"/>
    <path d="M64 96q4 2 10 2M96 96q-4 2-10 2" stroke="#cfcfcf" stroke-width="1"/>`,
  thighs: () => thighPair("#d4a017") + `<path d="M50 138h60" stroke="#111" stroke-width="3"/><path d="M76 140v18M84 140v18" stroke="#111" stroke-width="1.6"/>`,
  shins: (p) => `<path d="M54 158L75 158L72.5 210L57.5 210Z" fill="url(#${p}-limb)"/><path d="M85 158L106 158L102.5 210L87.5 210Z" fill="url(#${p}-limb)"/>
    <path d="M57 186h16l-.5 24H58ZM87 186h16l-.5 24H88Z" fill="#141414"/><path d="M57.5 190h15M87.5 190h15" stroke="#fff" stroke-width="1.2"/>`,
  shoes: shoePair("#141414", "#e6e6e6"),
  arms: (p) => `
    <path d="M46 80Q37.5 84 37 100L38 120L48.5 121L52 98Z" fill="url(#${p}-limb)"/>
    <path d="M38 118L48.5 120L66 112L62 103Z" fill="url(#${p}-limb)"/>
    <path d="M114 80Q122.5 84 123 100L122 120L111.5 121L108 98Z" fill="url(#${p}-limb)"/>
    <path d="M122 118L111.5 120L94 112L98 103Z" fill="url(#${p}-limb)"/>
    <defs><radialGradient id="box-gl" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient></defs>
    ${glove("gl-l", 67, false)}${glove("gl-r", 93, true)}`,
});

// --------- 5. MMA: puño contra la palma, pierna inquieta
const MMA = athlete({
  id: "mma", tone: "light", hairColor: "#3b2a1c",
  hair: (p, t) => `<path d="M65 40C64.5 28 71 23.4 80 23.4C89 23.4 95.5 28 95 40C94 33 89 29 80 29C71 29 66 33 65 40Z" fill="${t.shade}" opacity=".35"/>
    <ellipse cx="75" cy="30" rx="6" ry="2.6" fill="#fff" opacity=".28"/>
    <path d="M65.5 47C66 58 71 66.5 80 68C89 66.5 94 58 94.5 47C93 53 91 56.5 88.5 57.5Q84 56.5 80 57.6Q76 56.5 71.5 57.5C69 56.5 67 53 65.5 47Z" fill="#3b2a1c"/>
    <path d="M74.5 59.3Q80 61.4 85.5 59.3Q80 63 74.5 59.3Z" fill="${t.lip}"/>
    <path d="M73 57.2Q80 55 87 57.2" stroke="#3b2a1c" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M94 43q2 1 2 5" stroke="${t.shade}" stroke-width="1.6" fill="none"/>`,
  torso: (p, t) => `<path d="${TORSO}" fill="url(#${p}-skin)"/>${muscles(t)}
    <path d="M100 84q6 8 4 20q-3-4-7-6q4-6 3-14Z" fill="#2a3b4a" opacity=".5"/>
    <path d="M49 134h62v8H49z" fill="#111"/>`,
  thighs: () => `<g class="jitter">${thighPair("#151515")}<path d="M50 140l6 18M110 140l-6 18" stroke="#d62828" stroke-width="4"/></g>`,
  shins: (p) => `<path d="M54 158L75 158L72.5 210L57.5 210Z" fill="url(#${p}-limb)"/><g class="jitter"><path d="M85 158L106 158L102.5 210L87.5 210Z" fill="url(#${p}-limb)"/></g>`,
  shoes: `<path d="M56 207h17q5 0 6 7l.5 5H54Z" fill="url(#mma-limb)"/><path d="M60 218h-3M64 219h-3" stroke="#000" stroke-opacity=".25"/>
    <g class="jitter"><path d="M87 207h17q4 0 5 7l.5 5H84Z" fill="url(#mma-limb)"/></g>`,
  arms: (p) => `
    <path d="M46 80Q37.5 84 37 100L38 120L48.5 121L52 98Z" fill="url(#${p}-limb)"/>
    <path d="M38 118L48.5 120L70 116L67 106Z" fill="url(#${p}-limb)"/>
    <path d="M67 103Q74 99 77 104L78 118Q72 121 67 117Z" fill="#f4f4f4"/><path d="M68 108h9M68 112h9" stroke="#d6d6d6" stroke-width=".8"/>
    <path d="M114 80Q122.5 84 123 100L122 120L111.5 121L108 98Z" fill="url(#${p}-limb)"/>
    <g class="punch"><path d="M122 118L111.5 120L92 116L95 106Z" fill="url(#${p}-limb)"/>
      <rect x="83" y="104" width="13" height="13" rx="4" fill="#f4f4f4"/><path d="M85 108h9M85 111.5h9M85 115h9" stroke="#cfcfcf" stroke-width=".8"/></g>`,
});

const PEOPLE = [
  { svg: SOCCER, name: "Fútbol", color: "#38d39f" },
  { svg: BASEBALL, name: "Béisbol", color: "#ff6b5a" },
  { svg: NBA, name: "NBA", color: "#ff9f1a" },
  { svg: BOXING, name: "Boxeo", color: "#ffc83d" },
  { svg: MMA, name: "MMA", color: "#ff4d6d" },
];

const clock = `<svg viewBox="0 0 120 120" class="wclock" aria-label="Reloj">
  <circle cx="60" cy="60" r="57" fill="#1a1f2b" stroke="#c9ced8" stroke-width="4"/>
  <circle cx="60" cy="60" r="51" fill="#f6f4ee"/>
  ${Array.from({ length: 60 }, (_, i) => `<rect x="59.4" y="${i % 5 ? 11 : 10}" width="${i % 5 ? 1.2 : 2.6}" height="${i % 5 ? 3 : 7}" fill="#20242e" transform="rotate(${i * 6} 60 60)"/>`).join("")}
  ${[12, 3, 6, 9].map((n, i) => `<text x="${60 + 37 * Math.sin(i * Math.PI / 2)}" y="${60 - 37 * Math.cos(i * Math.PI / 2) + 4.5}" font-size="12" font-weight="700" fill="#20242e" text-anchor="middle" font-family="system-ui">${n}</text>`).join("")}
  <g class="h-hour"><rect x="57.6" y="31" width="4.8" height="32" rx="2.4" fill="#20242e"/></g>
  <g class="h-min"><rect x="58.4" y="17" width="3.2" height="46" rx="1.6" fill="#20242e"/></g>
  <g class="h-sec"><rect x="59.4" y="13" width="1.2" height="56" fill="#e63946"/><circle cx="60" cy="60" r="3.2" fill="#e63946"/></g>
  <circle cx="60" cy="60" r="1.4" fill="#fff"/>
  <ellipse cx="44" cy="32" rx="26" ry="12" fill="#fff" opacity=".18" transform="rotate(-30 44 32)"/>
</svg>`;

export function waitingRoom() {
  return `<section class="waiting" aria-label="La IA sigue analizando">
    <div class="wclock-wrap">${clock}<div class="wclock-cap">La IA sigue analizando…</div></div>
    <div class="bench">${PEOPLE.map((p) => `<figure>${p.svg}<figcaption style="color:${p.color}">${p.name}</figcaption></figure>`).join("")}</div>
  </section>`;
}

/** Pone el reloj en la hora real y lo hace avanzar mientras la pantalla siga visible. */
export function startWaitingClock(root) {
  const svg = root.querySelector(".wclock");
  if (!svg) return;
  const set = (sel, deg) => svg.querySelector(sel)?.setAttribute("transform", `rotate(${deg} 60 60)`);
  const tick = () => {
    if (!document.contains(svg)) return clearInterval(timer);
    const d = new Date();
    const s = d.getSeconds(), m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60;
    set(".h-sec", s * 6); set(".h-min", m * 6); set(".h-hour", h * 30);
  };
  const timer = setInterval(tick, 1000);
  tick();
}
