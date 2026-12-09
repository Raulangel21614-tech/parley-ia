// NOVA · sonidos de toque sintetizados con Web Audio (sin archivos). Suaves y cortos.
// iOS solo deja sonar audio dentro de un toque, y lo silencia con el interruptor de silencio.

let ac = null;

/** kind: "tap" (botón), "bar" (barra de gráfica; r = altura 0..1 → tono), "open" (abrir una ficha). */
export function sfx(kind = "tap", r = 0.5) {
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === "suspended") ac.resume();
    const t = ac.currentTime;
    const tone = (f0, f1, start, dur, type = "sine", peak = 0.07) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t + start);
      o.frequency.exponentialRampToValueAtTime(f1, t + start + dur);
      g.gain.setValueAtTime(0.0001, t + start);
      g.gain.exponentialRampToValueAtTime(peak, t + start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + start + dur);
      o.connect(g).connect(ac.destination);
      o.start(t + start); o.stop(t + start + dur + 0.02);
    };
    if (kind === "bar") {
      const f = 420 + Math.max(0, Math.min(1, r)) * 780;   // barra más alta → tono más agudo
      tone(f, f * 1.5, 0, 0.11, "triangle", 0.08);
      tone(f * 2, f * 2.2, 0.05, 0.12, "sine", 0.03);
    } else if (kind === "open") {
      tone(520, 1040, 0, 0.16, "sine", 0.06);
      tone(780, 1560, 0.07, 0.18, "triangle", 0.035);
    } else {
      tone(1250, 1700, 0, 0.05, "sine", 0.05);
    }
  } catch { /* sin audio: no pasa nada */ }
}
