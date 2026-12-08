// Cerradura de entrada: contraseña de 4 cifras CADA VEZ que se entra en la app
// (al abrirla y al volver a ella desde otra app o desde la pantalla de inicio).
// Al acertar, se abren dos puertas coloniales de madera y aparece la app.
// OJO: es una cerradura de la interfaz, no seguridad fuerte: el código de la web es público.
// Por eso aquí solo se guarda la huella SHA-256 (con sal) de la contraseña, nunca la contraseña.

const SALT = "parley-ia:";
const HASH = "02c34c192ff49a5465b4a8550a71aaae488dc6f9f6cd90309612cbda35df3e46";
const MAX_FAILS = 5, COOLDOWN = 30_000;

let unlocked = false; // solo en memoria: no se recuerda entre entradas
localStorage.removeItem("unlock_until"); // restos de la versión que recordaba 24 h

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const leaf = `<i class="door-panel p1"></i><i class="door-panel p2"></i><i class="door-panel p3"></i>
  <i class="hinge h1"></i><i class="hinge h2"></i><span class="knob"></span>`;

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
  el.setAttribute("aria-label", "Introduce la contraseña");
  el.innerHTML = `
    <div class="door door-l">${leaf}</div>
    <div class="door door-r">${leaf}</div>
    <div class="lock-ui">
      <img class="lock-logo" src="icons/icon.svg" alt="" width="58" height="58">
      <div class="lock-title">Parley IA</div>
      <div class="lock-sub" aria-live="polite">Introduce la contraseña</div>
      <div class="pin">${'<span class="pin-box"></span>'.repeat(4)}</div>
      <div class="pad">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-k="${n}">${n}</button>`).join("")}
        <span></span><button type="button" data-k="0">0</button>
        <button type="button" data-k="del" class="pad-del" aria-label="Borrar">⌫</button>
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
      el.classList.add("ok");
      sub.textContent = "¡Bienvenido!";
      setTimeout(() => el.classList.add("open"), 350);
      setTimeout(() => {
        el.remove();
        window.removeEventListener("keydown", onKey);
        if (!document.getElementById("lock")) document.body.classList.remove("locked-app");
      }, 2000);
      return;
    }
    fails++;
    el.classList.add("bad");
    if (fails >= MAX_FAILS) { blockedUntil = Date.now() + COOLDOWN; fails = 0; sub.textContent = "Demasiados intentos. Espera 30 segundos."; }
    else sub.textContent = "Contraseña incorrecta";
    setTimeout(() => { el.classList.remove("bad"); code = ""; paint(); busy = false; }, 600);
  }

  function press(k) {
    if (busy) return;
    if (Date.now() < blockedUntil) { sub.textContent = "Demasiados intentos. Espera 30 segundos."; return; }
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
