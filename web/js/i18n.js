// Idioma de la app: español (por defecto) o inglés. Se elige en Configuración y se guarda en este dispositivo.
// Cada texto se escribe en los dos idiomas en el mismo sitio: L("Hola", "Hello").
// Al cambiar de idioma la app se recarga para que TODO (cabecera, pestañas, vistas) quede en el nuevo idioma.

const KEY = "lang";
export const lang = localStorage.getItem(KEY) === "en" ? "en" : "es";
export const isEn = lang === "en";
/** Locale para fechas y horas. */
export const locale = isEn ? "en-US" : "es";

/** Devuelve el texto en el idioma activo. */
export const L = (es, en) => (isEn ? en : es);

export function setLang(l) {
  if (l === lang) return;
  localStorage.setItem(KEY, l === "en" ? "en" : "es");
  location.reload();
}

/** Textos fijos de index.html (cabecera y pestañas). */
export function applyStaticTexts() {
  document.documentElement.lang = lang;
  if (!isEn) return;
  const set = (sel, txt) => { const el = document.querySelector(sel); if (el) el.lastChild.textContent = txt; };
  set('[data-nav="parlay"]', "Parlay");
  set('[data-nav="live"]', "Live");
  set('[data-nav="analysis"]', "Analysis");
  set('[data-nav="history"]', "History");
  set('[data-nav="stats"]', "Stats");
  document.querySelector(".tabbar")?.setAttribute("aria-label", "Sections");
  document.querySelector('.topbar [data-nav="settings"]')?.setAttribute("aria-label", "Settings");
  const st = document.getElementById("data-status");
  if (st) st.textContent = "Checking sources…";
  const tb = document.getElementById("test-banner");
  if (tb) tb.innerHTML = `TEST MODE · FAKE DATA ONLY TO CHECK THE INTERFACE · NOT PREDICTIONS · <a href="./#/parlay" style="color:#fff;text-decoration:underline">Exit demo</a>`;
}
