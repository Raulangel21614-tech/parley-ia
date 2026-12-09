// «Clic» limpio al pulsar un botón, enlace o control de la app: un tono puro muy corto que baja de agudo a medio (sin ruido).
// Generado aquí mismo con Web Audio (sin archivos). Contexto propio: la música apaga el suyo al silenciarla.
// iOS solo deja sonar audio tras un toque y lo silencia con el interruptor de silencio.

let ac = null, buf = null;

function makeClick() {
  const sr = ac.sampleRate, n = Math.round(sr * 0.05);
  buf = ac.createBuffer(1, n, sr);
  const d = buf.getChannelData(0);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    phase += (2 * Math.PI * (1500 + 1100 * Math.exp(-t * 90))) / sr;  // 2600 Hz → 1500 Hz
    const env = Math.min(1, t / 0.0015) * Math.exp(-t * 85);           // ataque de 1,5 ms sin chasquido
    d[i] = (Math.sin(phase) + 0.18 * Math.sin(2 * phase)) * env * 0.16;
  }
}

export function tap(e) {
  if (e.target.closest?.("#lock, .nova")) return;   // el teclado del código y NOVA tienen sus propios sonidos
  // Solo suena al pulsar algo que hace algo (botón, enlace, pestaña, casilla…), no al tocar el fondo o un texto
  if (!e.target.closest?.('button, a[href], [role="button"], input, select, label, summary')) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === "suspended") ac.resume();
    if (!buf) makeClick();
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.connect(ac.destination);
    src.start();
  } catch { /* sin Web Audio: sin clic */ }
}
