// Cerradura de entrada: contraseña de 4 cifras CADA VEZ que se entra en la app
// (al abrirla y al volver a ella desde otra app o desde la pantalla de inicio).
// Al acertar, se abren dos puertas coloniales de madera y aparece la app.
// OJO: es una cerradura de la interfaz, no seguridad fuerte: el código de la web es público.
// Por eso aquí solo se guarda la huella SHA-256 (con sal) de la contraseña, nunca la contraseña.

import { L } from "./i18n.js";

const SALT = "parley-ia:";
const HASH = "02c34c192ff49a5465b4a8550a71aaae488dc6f9f6cd90309612cbda35df3e46";
const MAX_FAILS = 5, COOLDOWN = 30_000;

let unlocked = false; // solo en memoria: no se recuerda entre entradas
localStorage.removeItem("unlock_until"); // restos de la versión que recordaba 24 h

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------- sonidos (generados aquí mismo, sin archivos): «clic» por cifra y chirrido de puerta vieja.
// iOS solo deja sonar audio tras un toque y lo silencia con el interruptor de silencio.
let ac = null;
function audio() {
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === "suspended") ac.resume();
  } catch { ac = null; }
  return ac;
}
function playBuffer(buf, gain = 1) {
  const src = ac.createBufferSource(), g = ac.createGain();
  src.buffer = buf; g.gain.value = gain;
  src.connect(g).connect(ac.destination);
  src.start();
}
function clickSound() {
  if (!audio()) return;
  const sr = ac.sampleRate, n = Math.round(sr * 0.045), buf = ac.createBuffer(1, n, sr), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    // golpecito de madera: tono corto que cae + chasquido de ruido
    d[i] = (Math.sin(2 * Math.PI * (1900 - 9000 * t) * t) * Math.exp(-t * 140) + (Math.random() * 2 - 1) * Math.exp(-t * 900) * 0.5) * 0.55;
  }
  playBuffer(buf);
}
let creakBuf = null;
function doorSound() {
  if (!audio()) return;
  if (!creakBuf) {
    // Chirrido por «pega y suelta» (stick-slip): un tren de golpecitos de ritmo irregular que hace
    // resonar la madera, más un pestillo al principio y un golpe sordo al final.
    const sr = ac.sampleRate, dur = 1.9, n = Math.round(sr * dur);
    creakBuf = ac.createBuffer(1, n, sr);
    const d = creakBuf.getChannelData(0);
    const modes = [[470, 260], [930, 340], [1610, 520], [2380, 700]]; // [Hz, amortiguación]
    const pulse = (t0, amp) => {
      const i0 = Math.round(t0 * sr), len = Math.round(sr * 0.03);
      for (let k = 0; k < len && i0 + k < n; k++) {
        const t = k / sr;
        let s = 0;
        for (const [f, dmp] of modes) s += Math.sin(2 * Math.PI * f * t) * Math.exp(-t * dmp);
        d[i0 + k] += s * amp * 0.15;
      }
    };
    // pestillo
    for (let k = 0; k < sr * 0.04; k++) { const t = k / sr; d[k] += (Math.random() * 2 - 1) * Math.exp(-t * 180) * 0.5; }
    let t = 0.12, rate = 28, drift = 0;
    while (t < 1.55) {
      drift += (Math.random() - 0.5) * 9;
      drift = Math.max(-18, Math.min(30, drift));
      rate = 34 + 26 * Math.sin(t * 5.1) + drift;           // el tono del chirrido sube y baja
      const env = Math.min(1, (t - 0.12) / 0.15) * Math.min(1, (1.55 - t) / 0.3);
      pulse(t, env * (0.6 + Math.random() * 0.5));
      t += 1 / Math.max(12, rate);
    }
    // golpe sordo de la puerta al abrirse del todo
    for (let k = 0; k < sr * 0.25; k++) {
      const tt = k / sr, i = Math.round(1.6 * sr) + k;
      if (i < n) d[i] += Math.sin(2 * Math.PI * 85 * tt) * Math.exp(-tt * 18) * 0.5;
    }
  }
  playBuffer(creakBuf, 0.9);
}

// Puertas de filamentos de luz (como la rueda) con un deportista arriba y otro abajo en cada hoja
const leaf = (a, b) => `<i class="door-fil"></i><i class="ath q${a}"></i><i class="ath q${b}"></i><i class="door-edge"></i>`;

/** Al salir de la app: cerrar las puertas ya (así al volver, y en el selector de apps, no se ve nada). */
export function relock() {
  unlocked = false;
  const opening = document.getElementById("lock");
  if (opening && opening.classList.contains("ok")) opening.remove(); // salió justo al acertar: cerrar de nuevo
  ensureUnlocked();
}

/** Muestra la cerradura si la app no está abierta en esta entrada. */
export function ensureUnlocked() {
  if (unlocked || document.getElementById("lock")) return;
  const el = document.createElement("div");
  el.id = "lock";
  el.className = "lock";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", L("Introduce la contraseña", "Enter the passcode"));
  el.innerHTML = `
    <div class="door door-l">${leaf(0, 2)}</div>
    <div class="door door-r">${leaf(1, 3)}</div>
    <div class="lock-ui">
      <img class="lock-logo" src="icons/icon.svg" alt="" width="58" height="58">
      <div class="lock-title">Parlay IA</div>
      <div class="lock-sub" aria-live="polite">${L("Introduce la contraseña", "Enter the passcode")}</div>
      <div class="pin">${'<span class="pin-box"></span>'.repeat(4)}</div>
      <div class="pad">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-k="${n}">${n}</button>`).join("")}
        <span></span><button type="button" data-k="0">0</button>
        <button type="button" data-k="del" class="pad-del" aria-label="${L("Borrar", "Delete")}">⌫</button>
      </div>
    </div>`;
  document.body.appendChild(el);
  document.body.classList.add("locked-app");

  const boxes = [...el.querySelectorAll(".pin-box")];
  const sub = el.querySelector(".lock-sub");
  let code = "", busy = false, fails = 0, blockedUntil = 0;

  const paint = () => boxes.forEach((b, i) => { b.textContent = code[i] || ""; b.classList.toggle("filled", i < code.length); });

  async function check() {
    busy = true;
    const ok = (await sha256(SALT + code)) === HASH;
    if (ok) {
      unlocked = true;
      window.dispatchEvent(new Event("app-unlocked"));
      el.classList.add("ok");
      sub.textContent = L("¡Bienvenido!", "Welcome!");
      setTimeout(() => { el.classList.add("open"); doorSound(); }, 350);
      setTimeout(() => {
        el.remove();
        window.removeEventListener("keydown", onKey);
        if (!document.getElementById("lock")) document.body.classList.remove("locked-app");
      }, 2000);
      return;
    }
    fails++;
    el.classList.add("bad");
    if (fails >= MAX_FAILS) { blockedUntil = Date.now() + COOLDOWN; fails = 0; sub.textContent = L("Demasiados intentos. Espera 30 segundos.", "Too many attempts. Wait 30 seconds."); }
    else sub.textContent = L("Contraseña incorrecta", "Wrong passcode");
    setTimeout(() => { el.classList.remove("bad"); code = ""; paint(); busy = false; }, 600);
  }

  function press(k) {
    if (busy) return;
    if (Date.now() < blockedUntil) { sub.textContent = L("Demasiados intentos. Espera 30 segundos.", "Too many attempts. Wait 30 seconds."); return; }
    clickSound();
    if (k === "del") code = code.slice(0, -1);
    else if (code.length < 4) code += k;
    paint();
    if (code.length === 4) check();
  }

  el.querySelector(".pad").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-k]");
    if (b) press(b.dataset.k);
  });
  function onKey(e) {
    if (!el.isConnected) return;
    if (/^[0-9]$/.test(e.key)) press(e.key);
    else if (e.key === "Backspace") press("del");
  }
  window.addEventListener("keydown", onKey);
}

// ---------- PIN de Configuración (engranaje): otro código de 4 cifras, aparte del de entrada.
// Se pide cada vez que se abre Configuración (al salir de ella o de la app se vuelve a cerrar).
// Igual que arriba: cerradura de la interfaz, solo se guarda la huella SHA-256 (con sal), nunca el código.
const SETTINGS_SALT = "parley-ia-ajustes:";
const SETTINGS_HASH = "1403aeeb7eeb19f6d4bbba268eb36362d9c7e4075817ded63f55d429eb9c0054";
let settingsOk = false;
export const settingsUnlocked = () => settingsOk;
export function relockSettings() {
  settingsOk = false;
  document.getElementById("pin-gate")?.dispatchEvent(new Event("cancel-gate"));
}

/** Pide el PIN de Configuración. Devuelve true si se acierta, false si se cancela. */
export function askSettingsPin() {
  if (settingsOk) return Promise.resolve(true);
  document.getElementById("pin-gate")?.dispatchEvent(new Event("cancel-gate"));
  return new Promise((resolve) => {
    const el = document.createElement("div");
    el.id = "pin-gate";
    el.className = "pin-gate";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", L("PIN de Configuración", "Settings PIN"));
    el.innerHTML = `
      <div class="lock-ui">
        <div class="gate-icon" aria-hidden="true">⚙️</div>
        <div class="lock-title">${L("Configuración", "Settings")}</div>
        <div class="lock-sub" aria-live="polite">${L("Introduce el PIN de ajustes", "Enter the settings PIN")}</div>
        <div class="pin">${'<span class="pin-box"></span>'.repeat(4)}</div>
        <div class="pad">
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-k="${n}">${n}</button>`).join("")}
          <button type="button" data-k="cancel" class="pad-del pad-cancel">${L("Cancelar", "Cancel")}</button><button type="button" data-k="0">0</button>
          <button type="button" data-k="del" class="pad-del" aria-label="${L("Borrar", "Delete")}">⌫</button>
        </div>
      </div>`;
    document.body.appendChild(el);
    const boxes = [...el.querySelectorAll(".pin-box")];
    const sub = el.querySelector(".lock-sub");
    let code = "", busy = false, fails = 0, blockedUntil = 0, done = false;
    const paint = () => boxes.forEach((b, i) => { b.textContent = code[i] ? "•" : ""; b.classList.toggle("filled", i < code.length); });
    const finish = (ok) => {
      if (done) return;
      done = true;
      window.removeEventListener("keydown", onKey);
      if (ok) { el.classList.add("ok"); setTimeout(() => el.remove(), 250); } else el.remove();
      resolve(ok);
    };
    el.addEventListener("cancel-gate", () => finish(false));
    async function check() {
      busy = true;
      if ((await sha256(SETTINGS_SALT + code)) === SETTINGS_HASH) {
        settingsOk = true;
        sub.textContent = L("Correcto", "Correct");
        finish(true);
        return;
      }
      fails++;
      el.classList.add("bad");
      if (fails >= MAX_FAILS) { blockedUntil = Date.now() + COOLDOWN; fails = 0; sub.textContent = L("Demasiados intentos. Espera 30 segundos.", "Too many attempts. Wait 30 seconds."); }
      else sub.textContent = L("PIN incorrecto", "Wrong PIN");
      setTimeout(() => { el.classList.remove("bad"); code = ""; paint(); busy = false; }, 600);
    }
    function press(k) {
      if (k === "cancel") { finish(false); return; }
      if (busy) return;
      if (Date.now() < blockedUntil) { sub.textContent = L("Demasiados intentos. Espera 30 segundos.", "Too many attempts. Wait 30 seconds."); return; }
      clickSound();
      if (k === "del") code = code.slice(0, -1);
      else if (code.length < 4) code += k;
      paint();
      if (code.length === 4) check();
    }
    el.querySelector(".pad").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-k]");
      if (b) press(b.dataset.k);
    });
    function onKey(e) {
      if (!el.isConnected || document.getElementById("lock")) return;
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("del");
      else if (e.key === "Escape") press("cancel");
    }
    window.addEventListener("keydown", onKey);
  });
}
