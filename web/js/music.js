// Música de fondo: la pista del usuario (audio/musica.m4a, sacada de su propio video), en bucle sin cortes.
// Cada vuelta entra muy baja y sube despacio, y al final baja poco a poco hasta el silencio; la siguiente empieza
// cuando la anterior ya se apagó (sin solaparse: dos pistas a la vez desacompasadas se notaban como un corte).
// Se recortan los silencios del principio y del final del archivo para que el fundido caiga sobre la música. Todo con Web Audio. iOS solo deja sonar audio
// tras un toque, y lo silencia con el interruptor de silencio. El botón del altavoz la apaga y enciende.

const KEY = "music";            // "off" = el usuario la silenció
const VOLUME = 0.38;            // la pista ya viene masterizada fuerte: así queda de fondo
const SRC = "audio/musica.m4a";

const FADE_OUT = 5;              // segundos que tarda en apagarse al final de cada vuelta (la pista dura ~31 s)
const FADE_IN = 4;               // segundos que tarda en subir al empezar (también la primera vez)
const GAP = 0.4;                 // pausa en silencio entre una vuelta y la siguiente
const CURVE = 64;                // puntos de las curvas de volumen (suaves, sin escalones)
const fadeCurve = (up) => Float32Array.from({ length: CURVE }, (_, i) => { const x = i / (CURVE - 1); return up ? Math.sin(x * Math.PI / 2) ** 2 : Math.cos(x * Math.PI / 2) ** 2; });
let trim = { off: 0, dur: 0 };   // parte con música real del archivo (sin silencios en los extremos)

let ac = null, master = null, buffer = null, loading = null, source = null, running = false;
let nextStart = 0, scheduler = 0;
const voices = new Set();

export const isEnabled = () => localStorage.getItem(KEY) !== "off";

/** Llamar dentro de un toque: crea y despierta el audio (en silencio) para que iOS lo permita después. */
export function prime() {
  try {
    if (!ac) init();
    if (ac.state === "suspended") ac.resume();
    load();
  } catch { /* sin Web Audio: no hay música */ }
}

function init() {
  ac = new (window.AudioContext || window.webkitAudioContext)();
  master = ac.createGain();
  master.gain.value = 0;
  master.connect(ac.destination);
}

function load() {
  if (buffer || loading || !ac) return loading;
  loading = fetch(SRC)
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
    .then((data) => new Promise((ok, fail) => {
      // Safari antiguo solo admite la forma con callbacks
      const p = ac.decodeAudioData(data, ok, fail);
      if (p && p.then) p.then(ok, fail);
    }))
    .then((b) => { buffer = b; trim = findMusic(b); if (running) play(); return b; })
    .catch((e) => { console.warn("música:", e); loading = null; });
  return loading;
}

/** Dónde empieza y termina la música de verdad (por encima de un umbral muy bajo), para no fundir sobre silencio. */
function findMusic(b) {
  const d = b.getChannelData(0), sr = b.sampleRate, thr = 0.003;
  let a = 0, z = d.length - 1;
  while (a < z && Math.abs(d[a]) < thr) a++;
  while (z > a && Math.abs(d[z]) < thr) z--;
  const off = a / sr, dur = (z - a) / sr;
  return dur > FADE_IN + FADE_OUT + 2 ? { off, dur } : { off: 0, dur: b.duration };
}

// Programa una vuelta de la pista en el instante t: entra desde casi cero, sube despacio y al final baja hasta el silencio.
function voice(t) {
  const src = ac.createBufferSource(), g = ac.createGain(), dur = trim.dur || buffer.duration;
  src.buffer = buffer;
  src.connect(g).connect(master);
  g.gain.value = 0;   // sin otro evento en t: Safari rechaza una curva que se cruza con otra programación
  g.gain.setValueCurveAtTime(fadeCurve(true), t, FADE_IN);
  g.gain.setValueCurveAtTime(fadeCurve(false), t + dur - FADE_OUT, FADE_OUT);
  src.start(t, trim.off, dur);
  src.stop(t + dur + 0.05);
  voices.add(src);
  src.onended = () => voices.delete(src);
  nextStart = t + dur + GAP;
}

function schedule() {
  if (!buffer || !ac) return;
  while (nextStart < ac.currentTime + 3) voice(Math.max(nextStart, ac.currentTime + 0.05));
}

function play() {
  if (!buffer || source) return;
  source = true;
  voice(ac.currentTime + 0.05);
  scheduler = setInterval(schedule, 500);
  master.gain.cancelScheduledValues(ac.currentTime);
  master.gain.setValueAtTime(master.gain.value, ac.currentTime);
  master.gain.linearRampToValueAtTime(VOLUME, ac.currentTime + 1.5);
}

export function start() {
  if (!isEnabled()) return;
  prime();
  if (!ac || running) return;
  running = true;
  if (ac.state === "suspended") ac.resume();
  if (buffer) {
    if (source) {   // estaba en pausa: sube el volumen donde se quedó
      master.gain.cancelScheduledValues(ac.currentTime);
      master.gain.setValueAtTime(master.gain.value, ac.currentTime);
      master.gain.linearRampToValueAtTime(VOLUME, ac.currentTime + 1.5);
    } else play();
  }
}

export function pause() {
  if (!ac || !running) return;
  running = false;
  master.gain.cancelScheduledValues(ac.currentTime);
  master.gain.setValueAtTime(master.gain.value, ac.currentTime);
  master.gain.linearRampToValueAtTime(0, ac.currentTime + 0.3);
  setTimeout(() => { if (!running && ac) ac.suspend(); }, 400);
}

export function setEnabled(on) {
  localStorage.setItem(KEY, on ? "on" : "off");
  if (on) start(); else pause();
}
