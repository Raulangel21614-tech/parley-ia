// NOVA · gráficas SVG dibujadas solo con datos reales: una barra por partido, valor exacto encima,
// fecha y rival debajo, línea de promedio y máximo/mínimo señalados. Para equipos, barras dobles (a favor / en contra).

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const fmt = (v) => (v == null ? "—" : Number.isInteger(v) ? String(v) : (Math.round(v * 10) / 10).toFixed(1));
export const fmtDay = (iso) => new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: "America/New_York" });
let chartSeq = 0;   // ids únicos por gráfica: con dos gráficas en pantalla, la segunda no toma los colores de la primera
const nice = (x) => { const p = 10 ** Math.floor(Math.log10(x)), f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };

/**
 * series: [{ name, color:[top,bottom], values:[number|null] }] (orden: más antiguo → más reciente)
 * cols:   [{ top, bottom, tip }] etiquetas del eje X (rival y fecha) y texto al tocar
 */
/** kinds (opcional, uno por columna): "" partido normal · "live" lo que lleva hoy (en vivo) · "proj" proyección del motor.
 *  bands: { [índice]: { low, high } } rango probable de una proyección (barra de error). */
export function barChart({ series, cols, avgLine = null, marks = true, trend = true, kinds = [], bands = {} }) {
  const n = cols.length, multi = series.length > 1, u = `ngc${++chartSeq}`;
  const all = series.flatMap((s) => s.values).concat(Object.values(bands).map((b) => b.high)).filter((v) => v != null);
  const real = (i) => !kinds[i];   // solo los partidos jugados cuentan para máximo, mínimo y tendencia
  const rawMax = Math.max(1, ...all), minRaw = Math.min(0, ...all);
  const step = nice((rawMax - minRaw) / 4 || 1);
  const max = Math.ceil(rawMax / step) * step, minV = Math.floor(minRaw / step) * step;
  const W = 340, H = 214, L = 26, R = 6, T = 24, B = 40, iw = W - L - R, ih = H - T - B;
  const y = (v) => T + ih - ((v - minV) / (max - minV || 1)) * ih;
  const slot = iw / Math.max(1, n), gw = slot * (multi ? 0.8 : 0.66), bw = gw / series.length;
  let defs = "", grid = "", bars = "", xl = "";
  series.forEach((s, i) => { defs += `<linearGradient id="${u}g${i}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${s.color[0]}"/><stop offset="1" stop-color="${s.color[1]}" stop-opacity=".5"/></linearGradient>`; });
  defs += `<linearGradient id="${u}sw" x1="0" x2="1"><stop offset="0" stop-color="#8ef0ff" stop-opacity="0"/><stop offset=".5" stop-color="#8ef0ff" stop-opacity=".16"/><stop offset="1" stop-color="#8ef0ff" stop-opacity="0"/></linearGradient>`;
  defs += `<linearGradient id="${u}pj" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset="1" stop-color="#ff9d2e" stop-opacity=".35"/></linearGradient>`;
  defs += `<linearGradient id="${u}lv" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ff6b8a"/><stop offset="1" stop-color="#ff2d55" stop-opacity=".45"/></linearGradient>`;
  defs += `<filter id="${u}glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
  for (let v = minV; v <= max + 1e-9; v += step) {
    const yy = y(v).toFixed(1);
    grid += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" class="ng-g"/><text x="${L - 4}" y="${(+yy + 3).toFixed(1)}" text-anchor="end" class="ng-y">${fmt(+v.toFixed(1))}</text>`;
  }
  const s0 = series[0].values.filter((v, i) => v != null && real(i));
  const hi = marks && !multi && s0.length > 1 ? Math.max(...s0) : null, lo = marks && !multi && s0.length > 1 ? Math.min(...s0) : null;
  let hiDone = false, loDone = false;
  series.forEach((s, si) => s.values.forEach((v, i) => {
    const x = L + slot * i + (slot - gw) / 2 + bw * si, w = Math.max(2, bw - (multi ? 1.5 : 0));
    if (v == null) { bars += `<text x="${(x + w / 2).toFixed(1)}" y="${(T + ih - 4).toFixed(1)}" text-anchor="middle" class="ng-na">s/d</text>`; return; }
    const y0 = y(Math.max(0, minV)), y1 = y(v), top = Math.min(y0, y1), h = Math.max(1.5, Math.abs(y0 - y1));
    const kind = kinds[i] || "";
    const isHi = !kind && v === hi && !hiDone && (hiDone = true), isLo = !kind && !isHi && v === lo && !loDone && (loDone = true);
    const cls = (isHi ? " hi" : isLo ? " lo" : "") + (kind ? ` ${kind}` : "");
    const b = bands[i];
    const whisk = b ? `<g class="ng-band"><line x1="${(x + w / 2).toFixed(1)}" x2="${(x + w / 2).toFixed(1)}" y1="${y(b.high).toFixed(1)}" y2="${y(b.low).toFixed(1)}"/><line x1="${(x + w * 0.2).toFixed(1)}" x2="${(x + w * 0.8).toFixed(1)}" y1="${y(b.high).toFixed(1)}" y2="${y(b.high).toFixed(1)}"/><line x1="${(x + w * 0.2).toFixed(1)}" x2="${(x + w * 0.8).toFixed(1)}" y1="${y(b.low).toFixed(1)}" y2="${y(b.low).toFixed(1)}"/></g>` : "";
    bars += `<g class="ng-bar${cls}" data-i="${i}" data-r="${((v - minV) / (max - minV || 1)).toFixed(2)}" tabindex="0" role="button" style="--d:${(i * 0.06 + si * 0.03).toFixed(3)}s">
      <rect x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${kind === "proj" ? `url(#${u}pj)` : kind === "live" ? `url(#${u}lv)` : v < 0 ? "#ff5d7a" : `url(#${u}g${si})`}"${isHi ? ` filter="url(#${u}glow)"` : ""}/>
      ${whisk}
      <text x="${(x + w / 2).toFixed(1)}" y="${(v < 0 ? top + h + 10 : (b ? Math.min(top, y(b.high)) : top) - 5).toFixed(1)}" text-anchor="middle" class="ng-v">${fmt(v)}</text>
      ${isHi ? `<text x="${(x + w / 2).toFixed(1)}" y="${(top - 15).toFixed(1)}" text-anchor="middle" class="ng-tag hi">MÁX</text>` : ""}
      ${isLo ? `<text x="${(x + w / 2).toFixed(1)}" y="${(top - 15).toFixed(1)}" text-anchor="middle" class="ng-tag lo">MÍN</text>` : ""}
    </g>`;
  }));
  cols.forEach((c, i) => {
    const cx = (L + slot * i + slot / 2).toFixed(1);
    xl += `<text x="${cx}" y="${H - B + 14}" text-anchor="middle" class="ng-x">${esc(c.top)}</text><text x="${cx}" y="${H - B + 26}" text-anchor="middle" class="ng-x2">${esc(c.bottom)}</text>`;
  });
  const av = avgLine != null ? `<line x1="${L}" x2="${W - R}" y1="${y(avgLine).toFixed(1)}" y2="${y(avgLine).toFixed(1)}" class="ng-avg"/><rect x="${L + 1}" y="${(y(avgLine) - 11).toFixed(1)}" width="44" height="10" rx="3" class="ng-avgb"/><text x="${L + 23}" y="${(y(avgLine) - 3.5).toFixed(1)}" text-anchor="middle" class="ng-avgt">prom. ${fmt(avgLine)}</text>` : "";
  // Tendencia: media móvil de 3 partidos, dibujada como una línea que se traza sola (solo con una serie y ≥4 datos)
  let tr = "";
  if (trend && !multi && s0.length >= 4) {
    const v0 = series[0].values.filter((_, i) => real(i)), pts = [];
    v0.forEach((_, i) => {
      const w = v0.slice(Math.max(0, i - 2), i + 1).filter((x) => x != null);
      if (i >= 2 && w.length) pts.push(`${(L + slot * i + slot / 2).toFixed(1)},${y(w.reduce((a, b) => a + b, 0) / w.length).toFixed(1)}`);
    });
    if (pts.length > 1) tr = `<polyline points="${pts.join(" ")}" class="ng-trend" pathLength="1"/><text x="${W - R}" y="${T - 12}" text-anchor="end" class="ng-trt">— tendencia (3 partidos)</text>`;
  }
  const sweep = `<rect x="${L}" y="${T}" width="60" height="${ih}" fill="url(#${u}sw)" class="ng-sweep" style="--sw:${iw - 60}px"/>`;
  const legend = multi ? `<div class="ng-leg">${series.map((s) => `<span><i style="background:${s.color[0]}"></i>${esc(s.name)}</span>`).join("")}</div>` : "";
  return `<div class="ng">${legend}<svg viewBox="0 0 ${W} ${H}" class="ng-svg" role="img"><defs>${defs}</defs><g class="ng-grid">${grid}</g>${sweep}${bars}${tr}<g class="ng-avgg">${av}</g><g class="ng-xl">${xl}</g></svg><div class="ng-tip" hidden></div></div>`;
}

/** Conecta el toque en cada barra: muestra el detalle del partido. */
export function wireChart(root, cols) {
  // Los números de cada barra cuentan desde 0 mientras la barra crece
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches && !root.closest?.(".ng-still")) root.querySelectorAll(".ng-v").forEach((t) => {
    const m = t.textContent.match(/^(-?)(\d+(?:\.\d+)?)$/);
    if (!m) return;
    const to = parseFloat(m[2]), dec = (m[2].split(".")[1] || "").length, delay = parseFloat(getComputedStyle(t.closest(".ng-bar")).getPropertyValue("--d")) * 1000 || 0;
    t.textContent = m[1] + (0).toFixed(dec);
    setTimeout(() => {
      const t0 = performance.now();
      const step = (now) => { const k = Math.min(1, (now - t0) / 650); t.textContent = m[1] + (to * (1 - (1 - k) ** 3)).toFixed(dec); if (k < 1 && t.isConnected) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }, delay + 200);
  });
  root.querySelectorAll(".ng").forEach((box) => {
    const tip = box.querySelector(".ng-tip");
    box.querySelectorAll(".ng-bar").forEach((g) => {
      const show = () => {
        box.querySelectorAll(".ng-bar.on").forEach((x) => x.classList.remove("on", "pop"));
        g.classList.add("on");
        void g.getBoundingClientRect();   // reinicia la animación de rebote
        g.classList.add("pop");
        tip.innerHTML = cols[+g.dataset.i]?.tip || "";
        tip.hidden = !tip.innerHTML;
      };
      g.addEventListener("click", show);
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(); } });
    });
  });
}
