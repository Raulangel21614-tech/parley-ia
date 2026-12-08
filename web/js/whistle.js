// Silbato de árbitro sintetizado con Web Audio (sin archivos ni descargas).
// Un silbato de bola ("pea whistle") es un tono agudo (~3 kHz) con un trino rápido (~30 Hz)
// producido por la bola al girar, más algo de soplido (ruido). Se generan dos pitidos: corto + largo.
// Debe llamarse desde un toque del usuario (iOS solo permite audio así) y respeta el modo silencio.

const KEY = "whistle_enabled";
export const whistleEnabled = () => localStorage.getItem(KEY) !== "0";
export const setWhistleEnabled = (on) => localStorage.setItem(KEY, on ? "1" : "0");

let ctx = null;

export function blast(ac, t0, dur, gainPeak) {
  const out = ac.createGain();
  out.connect(ac.destination);
  // Envolvente: ataque rápido, cuerpo estable, final corto.
  out.gain.setValueAtTime(0.0001, t0);
  out.gain.exponentialRampToValueAtTime(gainPeak, t0 + 0.025);
  out.gain.setValueAtTime(gainPeak, t0 + dur - 0.06);
  out.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  // Tono principal con trino (modulación de frecuencia) y una pequeña subida al empezar.
  const osc = ac.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(2650, t0);
  osc.frequency.linearRampToValueAtTime(3050, t0 + 0.05);
  const trill = ac.createOscillator();
  trill.frequency.value = 32;
  const trillDepth = ac.createGain();
  trillDepth.gain.value = 170;
  trill.connect(trillDepth).connect(osc.frequency);
  // Trémolo del mismo trino (la bola corta el aire de forma intermitente).
  const am = ac.createGain();
  am.gain.value = 0.75;
  const amLfo = ac.createGain();
  amLfo.gain.value = 0.25;
  trill.connect(amLfo).connect(am.gain);
  osc.connect(am).connect(out);

  // Segundo armónico suave para que suene metálico.
  const h2 = ac.createOscillator();
  h2.type = "sine";
  h2.frequency.setValueAtTime(5300, t0);
  h2.frequency.linearRampToValueAtTime(6100, t0 + 0.05);
  trillDepth.connect(h2.frequency);
  const h2g = ac.createGain();
  h2g.gain.value = 0.12;
  h2.connect(h2g).connect(out);

  // Soplido: ruido filtrado alrededor del tono.
  const len = Math.ceil(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const noise = ac.createBufferSource();
  noise.buffer = buf;
  const bp = ac.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 3000;
  bp.Q.value = 6;
  const ng = ac.createGain();
  ng.gain.value = 0.18;
  noise.connect(bp).connect(ng).connect(out);

  for (const n of [osc, trill, h2, noise]) { n.start(t0); n.stop(t0 + dur + 0.02); }
}

/** Toca el silbato (corto + largo). No hace nada si está desactivado o el navegador no tiene Web Audio. */
export function whistle() {
  if (!whistleEnabled()) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try {
    ctx = ctx || new AC();
    if (ctx.state === "suspended") ctx.resume();
    const t = ctx.currentTime + 0.02;
    blast(ctx, t, 0.18, 0.32);
    blast(ctx, t + 0.28, 0.75, 0.36);
  } catch (e) {
    console.warn("silbato:", e);
  }
}
