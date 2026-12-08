// Cerradura de entrada: contraseña de 4 cifras, válida 24 h en ESTE dispositivo.
// Al acertar, se abren dos puertas y aparece la app.
// OJO: es una cerradura de la interfaz, no seguridad fuerte: el código de la web es público.
// Por eso aquí solo se guarda la huella SHA-256 (con sal) de la contraseña, nunca la contraseña.

const KEY = "unlock_until";
const DAY = 24 * 60 * 60 * 1000;
const SALT = "parley-ia:";
const HASH = "02c34c192ff49a5465b4a8550a71aaae488dc6f9f6cd90309612cbda35df3e46";
const MAX_FAILS = 5, COOLDOWN = 30_000;

export const isUnlocked = () => Number(localStorage.getItem(KEY) || 0) > Date.now();

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const doorPanels = `<i class="door-panel p1"></i><i class="door-panel p2"></i><span class="knob"></span>`;

/** Muestra la cerradura si no hay un desbloqueo vigente. No hace nada si ya está abierta o visible. */
export function ensureUnlocked() {
  if (isUnlocked() || document.getElementById("lock")) return;
  const el = document.createElement("div");
  el.id = "lock";
  el.className = "lock";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", "Introduce la contraseña");
  el.innerHTML = `
    <div class="door door-l">${doorPanels}</div>
    <div class="door door-r">${doorPanels}</div>
    <div class="lock-ui">
      <img class="lock-logo" src="icons/icon.svg" alt="" width="64" height="64">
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
      localStorage.setItem(KEY, String(Date.now() + DAY));
      el.classList.add("ok");
      sub.textContent = "¡Bienvenido!";
      setTimeout(() => el.classList.add("open"), 350);
      setTimeout(() => { el.remove(); document.body.classList.remove("locked-app"); window.removeEventListener("keydown", onKey); }, 1900);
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
    if (/^[0-9]$/.test(e.key)) press(e.key);
    else if (e.key === "Backspace") press("del");
  }
  window.addEventListener("keydown", onKey);
}
