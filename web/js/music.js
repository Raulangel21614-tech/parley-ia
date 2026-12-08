// Música de fondo: la pista del usuario (audio/musica.m4a, sacada de su propio video), en bucle sin cortes.
// Cada vuelta baja de volumen poco a poco al final y la siguiente entra subiendo desde cero mientras la anterior
// se apaga (fundido cruzado), así no se nota dónde termina y vuelve a empezar. Todo con Web Audio. iOS solo deja sonar audio
// tras un toque, y lo silencia con el interruptor de silencio. El botón del altavoz la apaga y enciende.

const KEY = "music";            // "off" = el usuario la silenció
const VOLUME = 0.38;            // la pista ya viene masterizada fuerte: así queda de fondo
const SRC = "audio/musica.m4a";

const FADE_OUT = 4.5;            // segundos que tarda en apagarse al final de cada vuelta
const FADE_IN = 3.5;             // segundos que tarda en subir al empezar la siguiente
const OVERLAP = 2.5;             // la siguiente empieza esto antes de que acabe la anterior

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
    .then((b) => { buffer = b; if (running) play(); return b; })
    .catch((e) => { console.warn("música:", e); loading = null; });
  return loading;
}

// Programa una vuelta de la pista en el instante t con su propio volumen: sube al empezar y baja al terminar.
function voice(t, first) {
  const src = ac.createBufferSource(), g = ac.createGain(), dur = buffer.duration;
  src.buffer = buffer;
  src.connect(g).connect(master);
  const fin = first ? 0.05 : FADE_IN;              // la primera vez ya hay una subida general del volumen
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(1, t + fin);
  g.gain.setValueAtTime(1, t + dur - FADE_OUT);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  src.start(t);
  src.stop(t + dur + 0.05);
  voices.add(src);
  src.onended = () => voices.delete(src);
  nextStart = t + dur - OVERLAP;
}

function schedule() {
  if (!buffer || !ac) return;
  while (nextStart < ac.currentTime + 3) voice(Math.max(nextStart, ac.currentTime + 0.05), false);
}

function play() {
  if (!buffer || source) return;
  source = true;
  voice(ac.currentTime + 0.05, true);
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
