// Música de fondo: la pista del usuario (audio/musica.m4a, sacada de su propio video), en bucle sin cortes.
// Se reproduce con Web Audio (bucle exacto, sin el hueco que deja <audio loop>). iOS solo deja sonar audio
// tras un toque, y lo silencia con el interruptor de silencio. El botón del altavoz la apaga y enciende.

const KEY = "music";            // "off" = el usuario la silenció
const VOLUME = 0.38;            // la pista ya viene masterizada fuerte: así queda de fondo
const SRC = "audio/musica.m4a";

let ac = null, master = null, buffer = null, loading = null, source = null, running = false;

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

function play() {
  if (!buffer || source) return;
  source = ac.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.connect(master);
  source.start();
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
