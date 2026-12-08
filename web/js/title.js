// Título futurista de la pantalla principal: letras propias (trazos rectos con esquinas biseladas),
// corriente eléctrica que chisporrotea a su alrededor y, de vez en cuando, un rayo que baja hasta el regalo.
// Todo en SVG, sin filtros (el brillo es un doble trazo), para que vaya fluido en el móvil.

const NS = "http://www.w3.org/2000/svg";

// Glifos en una rejilla de 10 × 14 (y hacia abajo). w = ancho del glifo.
const GLYPHS = {
  P: { w: 10, d: "M0 14V0H7L10 3V5L7 8H0" },
  A: { w: 10, d: "M0 14V4L4 0H6L10 4V14M0 8.5H10" },
  R: { w: 10, d: "M0 14V0H7L10 3V5L7 8H0M5.5 8L10 14" },
  L: { w: 9, d: "M0 0V14H9" },
  Y: { w: 10, d: "M0 0L5 6.5L10 0M5 6.5V14" },
  D: { w: 10, d: "M0 0H6L10 4V10L6 14H0Z" },
  E: { w: 9, d: "M9 0H0V14H9M0 7H6.5" },
  H: { w: 10, d: "M0 0V14M10 0V14M0 7H10" },
  O: { w: 10, d: "M3 0H7L10 3V11L7 14H3L0 11V3Z" },
  T: { w: 10, d: "M0 0H10M5 0V14" },
  S: { w: 10, d: "M10 0H3L0 3V5L3 7H7L10 9V11L7 14H0" },
  "'": { w: 2, d: "M1 0V4" },
};
// Tipografía B (demo): ancha, redondeada y hueca, como un tubo de neón (rejilla 12 × 14)
const GLYPHS_B = {
  P: { w: 12, d: "M0 14V2.5Q0 0 2.5 0H9.5Q12 0 12 2.5V5.5Q12 8 9.5 8H0" },
  A: { w: 12, d: "M0 14V2.5Q0 0 2.5 0H9.5Q12 0 12 2.5V14M0 8H12" },
  R: { w: 12, d: "M0 14V2.5Q0 0 2.5 0H9.5Q12 0 12 2.5V5.5Q12 8 9.5 8H0M7.5 8L12 14" },
  L: { w: 11, d: "M0 0V11.5Q0 14 2.5 14H11" },
  Y: { w: 12, d: "M0 0V4.5Q0 7 2.5 7H9.5Q12 7 12 4.5V0M6 7V14" },
  D: { w: 12, d: "M0 0H8.5Q12 0 12 3.5V10.5Q12 14 8.5 14H0Z" },
  E: { w: 11, d: "M11 0H2.5Q0 0 0 2.5V11.5Q0 14 2.5 14H11M0 7H8" },
  H: { w: 12, d: "M0 0V14M12 0V14M0 7H12" },
  O: { w: 12, d: "M2.5 0H9.5Q12 0 12 2.5V11.5Q12 14 9.5 14H2.5Q0 14 0 11.5V2.5Q0 0 2.5 0Z" },
  T: { w: 12, d: "M0 0H12M6 0V14" },
  S: { w: 12, d: "M12 0H2.5Q0 0 0 2.5V4.5Q0 7 2.5 7H9.5Q12 7 12 9.5V11.5Q12 14 9.5 14H0" },
  "'": { w: 2, d: "M1 0V4" },
};
const GAP = 4.2, SPACE = 8;

/** Marcado del título (va dentro del SVG de la escena). text en mayúsculas; cx, baseline y altura de letra. */
export function futureTitle(text, cx, baseline, capH, style = "a") {
  const B = style === "b", GL = B ? GLYPHS_B : GLYPHS, GP = B ? 5.2 : GAP;
  const s = capH / 14;
  const chars = [...text.toUpperCase()];
  let w = 0;
  chars.forEach((c, i) => { w += c === " " ? SPACE : (GL[c]?.w ?? 10) + (i < chars.length - 1 ? GP : 0); });
  let x = 0, paths = "";
  const boxes = [];
  for (const c of chars) {
    if (c === " ") { x += SPACE; continue; }
    const g = GL[c];
    if (!g) { x += 10 + GP; continue; }
    paths += `<path transform="translate(${x.toFixed(2)} 0)" d="${g.d}"/>`;
    boxes.push([x, g.w]);
    x += g.w + GP;
  }
  const x0 = cx - (w * s) / 2, y0 = baseline - capH;
  // Cajas de cada letra en coordenadas de la escena (para que la corriente las rodee)
  const data = boxes.map(([bx, bw]) => [+(x0 + bx * s).toFixed(1), +(bw * s).toFixed(1)].join(",")).join(";");
  return `<g class="ftitle" data-boxes="${data}" data-top="${y0.toFixed(1)}" data-h="${capH}">
    <defs>
      <linearGradient id="ft-grad" gradientUnits="userSpaceOnUse" x1="${x0 - 60}" x2="${x0 + w * s + 60}" y1="0" y2="0">
        <stop offset="0" stop-color="#7fd8ff"/><stop offset=".42" stop-color="#e9f6ff"/><stop offset=".5" stop-color="#ffffff"/>
        <stop offset=".58" stop-color="#e3d6ff"/><stop offset="1" stop-color="#a98bff"/>
        <animate attributeName="x1" values="${x0 - 260};${x0 + 120};${x0 - 260}" dur="6s" repeatCount="indefinite"/>
        <animate attributeName="x2" values="${x0 + w * s - 80};${x0 + w * s + 300};${x0 + w * s - 80}" dur="6s" repeatCount="indefinite"/>
      </linearGradient>
    </defs>
    ${B ? `<g transform="translate(${x0.toFixed(2)} ${y0.toFixed(2)}) scale(${s.toFixed(4)})" fill="none" stroke-linejoin="round" stroke-linecap="round">
      <g class="ft-glow2" stroke="#4f5dff" stroke-width="${(11 / s).toFixed(2)}">${paths}</g>
      <g class="ft-glow" stroke="#4cc2ff" stroke-width="${(6.4 / s).toFixed(2)}">${paths}</g>
      <g class="ft-core" stroke="url(#ft-grad)" stroke-width="${(4.4 / s).toFixed(2)}">${paths}</g>
      <g class="ft-hollow" stroke="#070b26" stroke-width="${(1.9 / s).toFixed(2)}">${paths}</g>
      <g class="ft-pulse" stroke="#9fe3ff" stroke-width="${(0.7 / s).toFixed(2)}" stroke-dasharray="3 9">${paths}</g>
    </g>` : `<g transform="translate(${x0.toFixed(2)} ${y0.toFixed(2)}) scale(${s.toFixed(4)})" fill="none" stroke-linejoin="miter" stroke-linecap="square">
      <g class="ft-glow2" stroke="#5a6bff" stroke-width="${(10 / s).toFixed(2)}">${paths}</g>
      <g class="ft-glow" stroke="#59c8ff" stroke-width="${(5.2 / s).toFixed(2)}">${paths}</g>
      <g class="ft-core" stroke="url(#ft-grad)" stroke-width="${(3 / s).toFixed(2)}">${paths}</g>
      <g class="ft-hot" stroke="#fff" stroke-width="${(1 / s).toFixed(2)}">${paths}</g>
    </g>`}
    <g class="ft-arcs"></g>
  </g>`;
}

// Línea quebrada entre dos puntos (desplazamiento del punto medio)
function jagged(ax, ay, bx, by, rough, depth, out) {
  if (depth === 0) { out.push(bx, by); return; }
  const mx = (ax + bx) / 2 + (Math.random() * 2 - 1) * rough * (by - ay === 0 ? 0.4 : 1);
  const my = (ay + by) / 2 + (Math.random() * 2 - 1) * rough * 0.5;
  jagged(ax, ay, mx, my, rough / 2, depth - 1, out);
  jagged(mx, my, bx, by, rough / 2, depth - 1, out);
}
const clampI = (v, a, b) => Math.max(a, Math.min(b, v));
const ptsStr = (a) => { let s = ""; for (let i = 0; i < a.length; i += 2) s += `${a[i].toFixed(1)},${a[i + 1].toFixed(1)} `; return s; };

/** Arranca la corriente del título. target(): {x, y} del punto del regalo donde caen los rayos. Devuelve stop(). */
export function runTitleFx(svg, target, reduceMotion, onStrike, opts = {}) {
  const MULTI = opts.multi || 1, EVERY = opts.every || [4500, 10000];
  const root = svg.querySelector(".ftitle");
  if (!root) return () => {};
  const arcs = root.querySelector(".ft-arcs");
  const boxes = root.dataset.boxes.split(";").map((b) => b.split(",").map(Number));
  const top = +root.dataset.top, h = +root.dataset.h, bot = top + h;
  if (reduceMotion()) return () => {};
  // Polilíneas reutilizadas (sin crear nodos en cada fotograma)
  const mk = (cls) => { const p = document.createElementNS(NS, "polyline"); p.setAttribute("class", cls); arcs.appendChild(p); return p; };
  const N_ARC = 4;
  const small = Array.from({ length: N_ARC }, () => [mk("fa-glow"), mk("fa-core")]);
  const sets = Array.from({ length: MULTI }, () => ({ bolt: [mk("fb-glow"), mk("fb-core")], branch: [mk("fb-glow br"), mk("fb-core br")], pts: null, delay: 0 }));
  const flash = document.createElementNS(NS, "ellipse");
  flash.setAttribute("class", "fb-flash"); flash.setAttribute("rx", "34"); flash.setAttribute("ry", "13");
  arcs.appendChild(flash);
  const life = new Array(N_ARC).fill(0);
  let raf = 0, last = 0, nextBolt = performance.now() + 2500 + Math.random() * 2500, boltT = -1, stopped = false;

  const newArc = (k) => {
    // Corriente que salta entre dos letras vecinas o recorre el borde de una letra
    const i = Math.floor(Math.random() * boxes.length);
    const [bx, bw] = boxes[i];
    const pts = [];
    if (Math.random() < 0.55 && i < boxes.length - 1) {
      const [cx2, cw2] = boxes[i + 1];
      const upper = Math.random() < 0.5;
      const y = upper ? top - 1.5 - Math.random() * 3 : bot + 1.5 + Math.random() * 3;
      const ax = bx + bw * (0.5 + Math.random() * 0.5), cx = cx2 + cw2 * Math.random() * 0.5;
      pts.push(ax, upper ? top : bot);
      jagged(ax, upper ? top : bot, (ax + cx) / 2, y + (upper ? -3 : 3), 4, 2, pts);
      jagged((ax + cx) / 2, y + (upper ? -3 : 3), cx, upper ? top : bot, 4, 2, pts);
    } else {
      const side = Math.random() < 0.5 ? -1 : 1;
      const x = side < 0 ? bx - 2 : bx + bw + 2;
      const y1 = top + Math.random() * h * 0.4, y2 = y1 + h * (0.35 + Math.random() * 0.4);
      pts.push(x, y1);
      jagged(x, y1, x + side * 1.5, y2, 5, 3, pts);
    }
    const s = ptsStr(pts);
    small[k][0].setAttribute("points", s);
    small[k][1].setAttribute("points", s);
    life[k] = 0.09 + Math.random() * 0.16;
  };

  const shapeBolt = (S, bi) => {
    // Cada rayo sale de una letra distinta (repartidas por el título) y todos convergen en el regalo
    const n = boxes.length, idx = MULTI === 1 ? Math.floor(Math.random() * n)
      : clampI(Math.round(((bi + 0.5) / MULTI) * n - 0.5 + (Math.random() - 0.5) * (n / MULTI) * 0.8), 0, n - 1);
    const [bx, bw] = boxes[idx];
    const t = target();
    const ax = bx + bw / 2, ay = bot + 2, tx = t.x + (Math.random() * 2 - 1) * 10, ty = t.y;
    S.pts = [ax, ay];
    jagged(ax, ay, tx, ty, Math.max(10, Math.hypot(tx - ax, ty - ay) * 0.2), 6, S.pts);
    // Rama que se separa a media altura
    const j = 2 * (8 + Math.floor(Math.random() * 30));
    const sx = S.pts[j], sy = S.pts[j + 1];
    const br = [sx, sy];
    jagged(sx, sy, sx + (Math.random() < 0.5 ? -1 : 1) * (18 + Math.random() * 26), sy + 26 + Math.random() * 24, 9, 4, br);
    S.bolt.forEach((p) => p.setAttribute("points", ptsStr(S.pts)));
    S.branch.forEach((p) => p.setAttribute("points", ptsStr(br)));
    flash.setAttribute("cx", tx.toFixed(1)); flash.setAttribute("cy", ty.toFixed(1));
  };
  const newBolt = () => {
    sets.forEach((S, bi) => { shapeBolt(S, bi); S.delay = bi === 0 ? 0 : 0.03 + Math.random() * 0.09; });
    boltT = 0;
    onStrike?.();
  };

  const loop = (now) => {
    if (stopped || !svg.isConnected) return;
    raf = requestAnimationFrame(loop);
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
    if (now - last < 15) return;
    last = now;
    if (document.querySelector(".arena.opening")) { arcs.style.opacity = "0"; return; }
    arcs.style.opacity = "";
    for (let k = 0; k < N_ARC; k++) {
      life[k] -= dt;
      const on = life[k] > 0;
      small[k][0].style.opacity = on ? 0.55 : 0;
      small[k][1].style.opacity = on ? 0.95 : 0;
      if (life[k] < -(0.05 + Math.random() * 0.5)) newArc(k);
      else if (on && Math.random() < 0.35) newArc(k);   // tiembla mientras vive
    }
    if (boltT < 0 && now > nextBolt) newBolt();
    if (boltT >= 0) {
      boltT += dt;
      // Tres parpadeos en ~0,5 s
      const env = (bt) => bt < 0 ? 0 : bt < 0.07 ? 1 : bt < 0.12 ? 0.25 : bt < 0.2 ? 0.95 : bt < 0.26 ? 0.2 : bt < 0.36 ? 0.8 : Math.max(0, 0.8 - (bt - 0.36) * 5);
      for (const S of sets) {
        const a = env(boltT - S.delay);
        S.bolt[0].style.opacity = a * 0.7; S.bolt[1].style.opacity = a;
        S.branch[0].style.opacity = a * 0.5; S.branch[1].style.opacity = a * 0.8;
        if (boltT - S.delay > 0.1 && boltT - S.delay < 0.2 && Math.random() < 0.5) {   // re-encendido con otra forma
          const P0 = S.pts, n = P0.length;
          S.pts = [P0[0], P0[1]];
          jagged(P0[0], P0[1], P0[n - 2], P0[n - 1], 18, 6, S.pts);
          S.bolt.forEach((p) => p.setAttribute("points", ptsStr(S.pts)));
        }
      }
      flash.style.opacity = Math.min(1, env(boltT) * 1.1);
      if (boltT > 0.75) {
        boltT = -1;
        sets.forEach((S) => [...S.bolt, ...S.branch].forEach((p) => (p.style.opacity = 0)));
        flash.style.opacity = 0;
        nextBolt = now + EVERY[0] + Math.random() * (EVERY[1] - EVERY[0]);
      }
    }
  };
  sets.forEach((S) => [...S.bolt, ...S.branch].forEach((p) => (p.style.opacity = 0)));
  flash.style.opacity = 0;
  raf = requestAnimationFrame(loop);
  return () => { stopped = true; cancelAnimationFrame(raf); };
}
