// NOVA · gráficas SVG dibujadas solo con datos reales: una barra por partido, valor exacto encima,
// fecha y rival debajo, línea de promedio y máximo/mínimo señalados. Para equipos, barras dobles (a favor / en contra).

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const fmt = (v) => (v == null ? "—" : Number.isInteger(v) ? String(v) : (Math.round(v * 10) / 10).toFixed(1));
export const fmtDay = (iso) => new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: "America/New_York" });
const nice = (x) => { const p = 10 ** Math.floor(Math.log10(x)), f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };

/**
 * series: [{ name, color:[top,bottom], values:[number|null] }] (orden: más antiguo → más reciente)
 * cols:   [{ top, bottom, tip }] etiquetas del eje X (rival y fecha) y texto al tocar
 */
export function barChart({ series, cols, avgLine = null, marks = true }) {
  const n = cols.length, multi = series.length > 1;
  const all = series.flatMap((s) => s.values).filter((v) => v != null);
  const rawMax = Math.max(1, ...all), minRaw = Math.min(0, ...all);
  const step = nice((rawMax - minRaw) / 4 || 1);
  const max = Math.ceil(rawMax / step) * step, minV = Math.floor(minRaw / step) * step;
  const W = 340, H = 214, L = 26, R = 6, T = 24, B = 40, iw = W - L - R, ih = H - T - B;
  const y = (v) => T + ih - ((v - minV) / (max - minV || 1)) * ih;
  const slot = iw / Math.max(1, n), gw = slot * (multi ? 0.8 : 0.66), bw = gw / series.length;
  let defs = "", grid = "", bars = "", xl = "";
  series.forEach((s, i) => { defs += `<linearGradient id="ng${i}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${s.color[0]}"/><stop offset="1" stop-color="${s.color[1]}" stop-opacity=".5"/></linearGradient>`; });
  defs += `<filter id="nglow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
  for (let v = minV; v <= max + 1e-9; v += step) {
    const yy = y(v).toFixed(1);
    grid += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" class="ng-g"/><text x="${L - 4}" y="${(+yy + 3).toFixed(1)}" text-anchor="end" class="ng-y">${fmt(+v.toFixed(1))}</text>`;
  }
  const s0 = series[0].values.filter((v) => v != null);
  const hi = marks && !multi && s0.length > 1 ? Math.max(...s0) : null, lo = marks && !multi && s0.length > 1 ? Math.min(...s0) : null;
  let hiDone = false, loDone = false;
  series.forEach((s, si) => s.values.forEach((v, i) => {
    const x = L + slot * i + (slot - gw) / 2 + bw * si, w = Math.max(2, bw - (multi ? 1.5 : 0));
    if (v == null) { bars += `<text x="${(x + w / 2).toFixed(1)}" y="${(T + ih - 4).toFixed(1)}" text-anchor="middle" class="ng-na">s/d</text>`; return; }
    const y0 = y(Math.max(0, minV)), y1 = y(v), top = Math.min(y0, y1), h = Math.max(1.5, Math.abs(y0 - y1));
    const isHi = v === hi && !hiDone && (hiDone = true), isLo = !isHi && v === lo && !loDone && (loDone = true);
    const cls = isHi ? " hi" : isLo ? " lo" : "";
    bars += `<g class="ng-bar${cls}" data-i="${i}" tabindex="0" role="button" style="--d:${(i * 0.045 + si * 0.02).toFixed(3)}s">
      <rect x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${v < 0 ? "#ff5d7a" : `url(#ng${si})`}"${isHi ? ' filter="url(#nglow)"' : ""}/>
      <text x="${(x + w / 2).toFixed(1)}" y="${(v < 0 ? top + h + 10 : top - 5).toFixed(1)}" text-anchor="middle" class="ng-v">${fmt(v)}</text>
      ${isHi ? `<text x="${(x + w / 2).toFixed(1)}" y="${(top - 15).toFixed(1)}" text-anchor="middle" class="ng-tag hi">MÁX</text>` : ""}
      ${isLo ? `<text x="${(x + w / 2).toFixed(1)}" y="${(top - 15).toFixed(1)}" text-anchor="middle" class="ng-tag lo">MÍN</text>` : ""}
    </g>`;
  }));
  cols.forEach((c, i) => {
    const cx = (L + slot * i + slot / 2).toFixed(1);
    xl += `<text x="${cx}" y="${H - B + 14}" text-anchor="middle" class="ng-x">${esc(c.top)}</text><text x="${cx}" y="${H - B + 26}" text-anchor="middle" class="ng-x2">${esc(c.bottom)}</text>`;
  });
  const av = avgLine != null ? `<line x1="${L}" x2="${W - R}" y1="${y(avgLine).toFixed(1)}" y2="${y(avgLine).toFixed(1)}" class="ng-avg"/><rect x="${L + 1}" y="${(y(avgLine) - 11).toFixed(1)}" width="44" height="10" rx="3" class="ng-avgb"/><text x="${L + 23}" y="${(y(avgLine) - 3.5).toFixed(1)}" text-anchor="middle" class="ng-avgt">prom. ${fmt(avgLine)}</text>` : "";
  const legend = multi ? `<div class="ng-leg">${series.map((s) => `<span><i style="background:${s.color[0]}"></i>${esc(s.name)}</span>`).join("")}</div>` : "";
  return `<div class="ng">${legend}<svg viewBox="0 0 ${W} ${H}" class="ng-svg" role="img"><defs>${defs}</defs>${grid}${bars}${av}${xl}</svg><div class="ng-tip" hidden></div></div>`;
}

/** Conecta el toque en cada barra: muestra el detalle del partido. */
export function wireChart(root, cols) {
  root.querySelectorAll(".ng").forEach((box) => {
    const tip = box.querySelector(".ng-tip");
    box.querySelectorAll(".ng-bar").forEach((g) => {
      const show = () => {
        box.querySelectorAll(".ng-bar.on").forEach((x) => x.classList.remove("on"));
        g.classList.add("on");
        tip.innerHTML = cols[+g.dataset.i]?.tip || "";
        tip.hidden = !tip.innerHTML;
      };
      g.addEventListener("click", show);
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(); } });
    });
  });
}
