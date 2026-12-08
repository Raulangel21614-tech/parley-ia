// Cartelera estadística: gráficas SVG dibujadas SOLO con los datos reales de los datasets (asst-tools.js).
// Barras verticales con el valor exacto encima, eje de fechas/rivales, línea de promedio, umbral opcional,
// comparación agrupada para dos series y barras tocables con el detalle del partido.

import { numOf } from "./asst-tools.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const COLORS = [["#4fd2ff", "#3a5bff"], ["#c08bff", "#7a3cff"], ["#5cf0b0", "#1f9e78"]];
// Fechas en hora del este de EE. UU. (la del partido), igual que las que dice la asistente
const fmtDate = (iso) => new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: "America/New_York" });
const fmtNum = (v) => (v == null ? "—" : Number.isInteger(v) ? String(v) : v.toFixed(1));

/** Devuelve el HTML de la cartelera y una función para conectar sus eventos. */
export function renderBoard(spec) {
  const { series, nombre, umbral } = spec;
  const multi = series.length > 1;
  // Orden cronológico (el más antiguo a la izquierda)
  const S = series.map((o, i) => ({ ...o, filas: o.filas.slice().reverse(), col: COLORS[i % COLORS.length] }));
  const n = Math.max(...S.map((o) => o.filas.length));
  const all = S.flatMap((o) => o.filas.map((f) => numOf(f.valores[spec.key]))).filter((v) => v != null);
  // Eje con divisiones redondas (1, 2, 5, 10…)
  const rawMax = Math.max(1, ...all, umbral ?? 0), minRaw = Math.min(0, ...all);
  const nice = (x) => { const p = 10 ** Math.floor(Math.log10(x)), f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
  const step = nice((rawMax - minRaw) / 4 || 1);
  const max = Math.ceil(rawMax / step) * step, minV = Math.floor(minRaw / step) * step;
  const W = 340, H = 210, padL = 26, padR = 8, padT = 22, padB = 38;
  const iw = W - padL - padR, ih = H - padT - padB;
  const y = (v) => padT + ih - ((v - minV) / (max - minV || 1)) * ih;
  const slot = iw / n, groupW = slot * 0.74, barW = multi ? groupW / S.length : groupW;
  let defs = "", bars = "", labels = "", grid = "";
  S.forEach((o, si) => { defs += `<linearGradient id="bg${si}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${o.col[0]}"/><stop offset="1" stop-color="${o.col[1]}" stop-opacity=".55"/></linearGradient>`; });
  for (let v = minV; v <= max + 1e-9; v += step) {
    const yy = y(v);
    grid += `<line x1="${padL}" x2="${W - padR}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" class="cg"/><text x="${padL - 4}" y="${(yy + 3).toFixed(1)}" text-anchor="end" class="cy">${fmtNum(+v.toFixed(1))}</text>`;
  }
  S.forEach((o, si) => {
    o.filas.forEach((f, i) => {
      const v = numOf(f.valores[spec.key]);
      const x = padL + slot * i + (slot - groupW) / 2 + (multi ? barW * si : 0);
      if (v == null) {   // sin dato o sin participación: no es un cero
        bars += `<text x="${(x + barW / 2).toFixed(1)}" y="${(padT + ih - 4).toFixed(1)}" text-anchor="middle" class="cna">s/d</text>`;
        return;
      }
      const y0 = y(Math.max(0, minV)), y1 = y(v), top = Math.min(y0, y1), h = Math.max(1.5, Math.abs(y0 - y1));
      const neg = v < 0;
      bars += `<g class="cbar" data-s="${si}" data-i="${i}" tabindex="0" role="button" aria-label="${esc(`${o.resumen.jugador}: ${fmtNum(v)} vs ${f.rival_abr || f.rival} el ${fmtDate(f.fecha)}`)}" style="--d:${(i * 0.05 + si * 0.02).toFixed(2)}s">
        <rect x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${(barW - (multi ? 1.5 : 3)).toFixed(1)}" height="${h.toFixed(1)}" rx="2.5" fill="${neg ? "#ff5d7a" : `url(#bg${si})`}"/>
        <text x="${(x + (barW - (multi ? 1.5 : 3)) / 2).toFixed(1)}" y="${(neg ? top + h + 9 : top - 4).toFixed(1)}" text-anchor="middle" class="cv">${fmtNum(v)}</text>
      </g>`;
    });
  });
  // Eje X: fecha y rival del primer conjunto (en comparaciones: «partido n»)
  for (let i = 0; i < n; i++) {
    const cx = padL + slot * i + slot / 2;
    const f = S[0].filas[i];
    labels += multi ? `<text x="${cx.toFixed(1)}" y="${H - padB + 14}" text-anchor="middle" class="cx">P${i + 1}</text>`
      : f ? `<text x="${cx.toFixed(1)}" y="${H - padB + 13}" text-anchor="middle" class="cx">${esc(f.rival_abr || "")}</text><text x="${cx.toFixed(1)}" y="${H - padB + 24}" text-anchor="middle" class="cx2">${esc(fmtDate(f.fecha))}</text>` : "";
  }
  const avgLines = S.map((o) => o.resumen.promedio == null ? "" : `<line x1="${padL}" x2="${W - padR}" y1="${y(o.resumen.promedio).toFixed(1)}" y2="${y(o.resumen.promedio).toFixed(1)}" class="cavg" stroke="${o.col[0]}"/>`).join("");
  const thr = umbral != null ? `<line x1="${padL}" x2="${W - padR}" y1="${y(umbral).toFixed(1)}" y2="${y(umbral).toFixed(1)}" class="cthr"/><text x="${W - padR}" y="${(y(umbral) - 3).toFixed(1)}" text-anchor="end" class="cthrt">${fmtNum(umbral)}</text>` : "";
  const head = S.map((o) => `<div class="bh">
      ${o.s.foto ? `<img src="${esc(o.s.foto)}" alt="" class="bh-img" loading="lazy">` : `<div class="bh-img ph"></div>`}
      <div class="bh-txt"><b style="color:${o.col[0]}">${esc(o.resumen.jugador)}</b><span>${esc(o.s.equipo && o.s.tipo === "jugador" ? o.s.equipo : "")}</span></div>
    </div>`).join("");
  const stats = S.map((o) => `<div class="bs" style="--c:${o.col[0]}">
      ${multi ? `<div class="bs-n">${esc(o.resumen.jugador)}</div>` : ""}
      <div><span>Promedio</span><b>${fmtNum(o.resumen.promedio)}</b></div><div><span>Total</span><b>${fmtNum(o.resumen.total)}</b></div>
      <div><span>Máx.</span><b>${fmtNum(o.resumen.maximo)}</b></div><div><span>Mín.</span><b>${fmtNum(o.resumen.minimo)}</b></div>
      ${umbral != null ? `<div><span>&gt; ${fmtNum(umbral)}</span><b>${o.resumen[`partidos_por_encima_de_${umbral}`] ?? "—"}</b></div>` : ""}
    </div>`).join("");
  const diff = S.length === 2 && S[0].resumen.promedio != null && S[1].resumen.promedio != null
    ? `<div class="bdiff">Diferencia de promedio: <b>${fmtNum(+Math.abs(S[0].resumen.promedio - S[1].resumen.promedio).toFixed(2))}</b> a favor de ${esc(S[0].resumen.promedio >= S[1].resumen.promedio ? S[0].resumen.jugador : S[1].resumen.jugador)}</div>` : "";
  const html = `<div class="board">
    <div class="b-top"><div class="b-title">${esc(spec.titulo || `${nombre} · últimos ${n} partidos`)}</div><button type="button" class="b-close" aria-label="Cerrar cartelera">✕</button></div>
    <div class="b-heads">${head}</div>
    <svg viewBox="0 0 ${W} ${H}" class="b-chart" role="img" aria-label="${esc(`${nombre} por partido`)}"><defs>${defs}</defs>${grid}${avgLines}${thr}${bars}${labels}</svg>
    <div class="b-tip" hidden></div>
    <div class="b-stats">${stats}</div>${diff}
    <div class="b-src">Fuente: ${esc(S[0].s.fuente)} · actualizado ${esc(new Date(S[0].s.actualizado).toLocaleString("es-MX", { dateStyle: "short", timeStyle: "short" }))}${multi ? " · P1 = el partido más antiguo de cada jugador" : ""}</div>
  </div>`;
  const wire = (root, onClose) => {
    const tip = root.querySelector(".b-tip");
    root.querySelector(".b-close")?.addEventListener("click", onClose);
    root.querySelectorAll(".cbar").forEach((g) => {
      const show = () => {
        const o = S[+g.dataset.s], f = o.filas[+g.dataset.i];
        const extra = Object.entries(f.valores).filter(([k, v]) => v != null && k !== spec.key).slice(0, 6)
          .map(([k, v]) => `${esc((o.s.labels[o.s.names.indexOf(k)]) || k)} ${esc(v)}`).join(" · ");
        tip.innerHTML = `<b>${esc(o.resumen.jugador)}</b> · ${esc(new Date(f.fecha).toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "America/New_York" }))}<br>
          ${f.local ? "vs" : "en"} ${esc(f.rival || "")} · ${esc(f.resultado || "")} ${esc(f.marcador || "")}<br><b>${esc(nombre)}: ${esc(fmtNum(numOf(f.valores[spec.key])))}</b>${extra ? `<br><span>${extra}</span>` : ""}`;
        tip.hidden = false;
        root.querySelectorAll(".cbar.on").forEach((x) => x.classList.remove("on"));
        g.classList.add("on");
      };
      g.addEventListener("click", show);
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(); } });
    });
  };
  return { html, wire };
}
