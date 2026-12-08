// Música de fondo de estadio, a volumen bajo: murmullo del público (con ovaciones de vez en cuando),
// bombo y palmas, bajo y acordes. Todo se genera aquí mismo con Web Audio: no hay archivos ni canciones
// de terceros. iOS solo deja sonar audio tras un toque, y lo silencia con el interruptor de silencio.

const KEY = "music";            // "off" = el usuario la silenció
const VOLUME = 0.085;           // bajo: de fondo, que no moleste
const BPM = 112, STEP = 60 / BPM / 4;

let ac = null, master = null, crowd = null, noiseBuf = null;
let timer = null, nextTime = 0, step = 0, running = false, nextCheer = 0;

export const isEnabled = () => localStorage.getItem(KEY) !== "off";

/** Llamar dentro de un toque: crea y despierta el audio (en silencio) para que iOS lo permita después. */
export function prime() {
  try {
    if (!ac) init();
    if (ac.state === "suspended") ac.resume();
  } catch { /* sin Web Audio: no hay música */ }
}

export function start() {
  if (!isEnabled()) return;
  prime();
  if (!ac || running) return;
  running = true;
  if (ac.state === "suspended") ac.resume();
  nextTime = ac.currentTime + 0.1;
  nextCheer = ac.currentTime + 12 + Math.random() * 15;
  timer = setInterval(tick, 50);
  master.gain.cancelScheduledValues(ac.currentTime);
  master.gain.setValueAtTime(master.gain.value, ac.currentTime);
  master.gain.linearRampToValueAtTime(VOLUME, ac.currentTime + 2.5);
}

export function pause() {
  if (!ac || !running) return;
  running = false;
  clearInterval(timer);
  master.gain.cancelScheduledValues(ac.currentTime);
  master.gain.setValueAtTime(master.gain.value, ac.currentTime);
  master.gain.linearRampToValueAtTime(0, ac.currentTime + 0.3);
  setTimeout(() => { if (!running && ac) ac.suspend(); }, 400);
}

export function setEnabled(on) {
  localStorage.setItem(KEY, on ? "on" : "off");
  if (on) start(); else pause();
}

function init() {
  ac = new (window.AudioContext || window.webkitAudioContext)();
  master = ac.createGain();
  master.gain.value = 0;
  const soft = ac.createBiquadFilter();
  soft.type = "lowpass";
  soft.frequency.value = 5000;
  master.connect(soft).connect(ac.destination);

  // Ruido base (1 s) para palmas, platillos y el público
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  // Público: ruido rosado suave filtrado (voces lejanas), con un vaivén lento
  const len = ac.sampleRate * 6, cb = ac.createBuffer(2, len, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = cb.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
    }
  }
  const src = ac.createBufferSource();
  src.buffer = cb;
  src.loop = true;
  const bp = ac.createBiquadFilter();
  bp.type = "bandpass"; bp.frequency.value = 650; bp.Q.value = 0.5;
  crowd = ac.createGain();
  crowd.gain.value = 0.32;
  src.connect(bp).connect(crowd).connect(master);
  src.start();
  const lfo = ac.createOscillator(), lg = ac.createGain();
  lfo.frequency.value = 0.11; lg.gain.value = 0.07;
  lfo.connect(lg).connect(crowd.gain);
  lfo.start();
}

// ---------- instrumentos
function env(g, t, peak, a, d) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function kick(t) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.frequency.setValueAtTime(120, t);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.16);
  env(g, t, 0.9, 0.004, 0.32);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + 0.4);
}
function noiseHit(t, type, freq, q, peak, dec) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf;
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  env(g, t, peak, 0.002, dec);
  s.connect(f).connect(g).connect(master);
  s.start(t, Math.random() * 0.5); s.stop(t + dec + 0.05);
}
const clap = (t) => { for (const dt of [0, 0.011, 0.022]) noiseHit(t + dt, "bandpass", 1500, 1.2, 0.5, dt === 0.022 ? 0.16 : 0.02); };
const hat = (t, v) => noiseHit(t, "highpass", 7500, 0.7, 0.12 * v, 0.045);
function drum(t, f) { // tambor de grada
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = "triangle";
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.22);
  env(g, t, 0.55, 0.003, 0.28);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + 0.35);
}
function bass(t, f, dur) {
  const o = ac.createOscillator(), lp = ac.createBiquadFilter(), g = ac.createGain();
  o.type = "sawtooth"; o.frequency.value = f;
  lp.type = "lowpass"; lp.frequency.value = 380;
  env(g, t, 0.26, 0.01, dur);
  o.connect(lp).connect(g).connect(master);
  o.start(t); o.stop(t + dur + 0.05);
}
function stab(t, notes) {
  const lp = ac.createBiquadFilter(), g = ac.createGain();
  lp.type = "lowpass"; lp.frequency.value = 1700;
  env(g, t, 0.07, 0.01, 0.3);
  lp.connect(g).connect(master);
  for (const f of notes) {
    const o = ac.createOscillator();
    o.type = "square"; o.frequency.value = f;
    o.connect(lp); o.start(t); o.stop(t + 0.36);
  }
}
function cheer(t) { // ovación: el público sube y vuelve a bajar
  crowd.gain.cancelScheduledValues(t);
  crowd.gain.setValueAtTime(0.32, t);
  crowd.gain.linearRampToValueAtTime(0.85, t + 0.9);
  crowd.gain.setValueAtTime(0.85, t + 1.8);
  crowd.gain.linearRampToValueAtTime(0.32, t + 4.5);
}

// Progresión original de 4 compases (Mi menor → Do → Sol → Re)
const BASS = [82.41, 65.41, 98.0, 73.42];
const CHORDS = [[329.63, 392.0, 493.88], [261.63, 329.63, 392.0], [293.66, 392.0, 493.88], [293.66, 369.99, 440.0]];

function scheduleStep(i, t) {
  const s = i % 16, bar = Math.floor(i / 16) % 4;
  if (s === 0 || s === 7 || s === 8 || (s === 11 && bar % 2)) kick(t);
  if (s === 4 || s === 12) clap(t);
  if (s % 2 === 0) hat(t, s % 4 === 2 ? 1 : 0.55);
  if ([0, 3, 6, 8, 10, 14].includes(s)) bass(t, BASS[bar] * (s === 10 ? 2 : 1), STEP * 1.6);
  if ((s === 0 || s === 10) && (bar === 0 || bar === 2)) stab(t, CHORDS[bar]);
  if (s === 6 && (bar === 1 || bar === 3)) stab(t, CHORDS[bar]);
  if (bar === 3 && s >= 12) drum(t, [150, 130, 115, 100][s - 12]);   // redoble de grada
}

function tick() {
  if (!ac) return;
  while (nextTime < ac.currentTime + 0.25) {
    scheduleStep(step, nextTime);
    nextTime += STEP;
    step++;
  }
  if (ac.currentTime > nextCheer) {
    cheer(ac.currentTime + 0.05);
    nextCheer = ac.currentTime + 20 + Math.random() * 25;
  }
}
