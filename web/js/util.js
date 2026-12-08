// Utilidades compartidas: formato, seguridad HTML, iconos y matemáticas de Kalshi.
import { L, locale } from "./i18n.js";

export const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Solo URLs http(s); cualquier otra cosa se descarta. */
export const safeUrl = (u) => {
  try { const x = new URL(u); return x.protocol === "https:" || x.protocol === "http:" ? x.href : ""; }
  catch { return ""; }
};

export const isNum = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));
export const pct = (v, d = 1) => (isNum(v) ? `${(Number(v) * 100).toFixed(d)}%` : "—");
export const cents = (v) => (isNum(v) ? `${Math.round(Number(v) * 100)}¢` : "—");
export const money = (v, d = 2) => (isNum(v) ? `${Number(v) < 0 ? "−" : ""}$${Math.abs(Number(v)).toFixed(d)}` : "—");
export const dec = (v, d = 2) => (isNum(v) ? Number(v).toFixed(d) : "—");
export const signed = (v, d = 1, mult = 100, unit = "%") =>
  isNum(v) ? `${Number(v) >= 0 ? "+" : "−"}${Math.abs(Number(v) * mult).toFixed(d)}${unit}` : "—";

const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
export const fmtDateTime = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d)) return "—";
  return d.toLocaleString(locale, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TZ });
};
export const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }) : "—");
export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" }) : "—");
export const ago = (iso) => {
  if (!iso) return L("nunca", "never");
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return L("hace segundos", "seconds ago");
  if (s < 3600) return L(`hace ${Math.round(s / 60)} min`, `${Math.round(s / 60)} min ago`);
  if (s < 86400) return L(`hace ${Math.round(s / 3600)} h`, `${Math.round(s / 3600)} h ago`);
  return L(`hace ${Math.round(s / 86400)} d`, `${Math.round(s / 86400)} d ago`);
};

export const initials = (name) =>
  String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

// ---------- Kalshi ----------
const FEE_COEF = () => Number(window.APP_CONFIG?.KALSHI_FEE_COEF ?? 0.07);

/** Comisión total (USD) para C contratos a precio P: ceil(coef·C·P·(1−P)) centavos. */
export function kalshiFee(contracts, price) {
  if (!(contracts > 0) || !(price > 0 && price < 1)) return 0;
  return Math.ceil(FEE_COEF() * contracts * price * (1 - price) * 100 - 1e-9) / 100;
}

/** Cuántos contratos se compran con un presupuesto, incluyendo comisión. */
export function contractsForBudget(budget, price) {
  if (!(budget > 0) || !(price > 0 && price < 1)) return 0;
  let c = Math.floor(budget / price);
  while (c > 0 && c * price + kalshiFee(c, price) > budget + 1e-9) c--;
  return c;
}

/** Simula comprar con un presupuesto: devuelve costo, comisión, retorno y ganancia. */
export function positionFor(budget, price) {
  const c = contractsForBudget(budget, price);
  const cost = c * price;
  const fee = kalshiFee(c, price);
  return { contracts: c, cost, fee, outlay: cost + fee, grossIfWin: c * 1, netIfWin: c - cost - fee, lossIfLose: -(cost + fee) };
}

// Kalshi abre el evento exacto con /markets/{serie}/{texto}/{evento}; con solo la serie
// redirige a un partido cualquiera. El texto del medio puede ser cualquiera (se usa el nombre del evento).
const slug = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "evento";
export const kalshiMarketUrl = (p) => {
  if (p?.series_ticker && p?.event_ticker) {
    const s = encodeURIComponent(String(p.series_ticker).toLowerCase());
    const e = encodeURIComponent(String(p.event_ticker).toLowerCase());
    return `https://kalshi.com/markets/${s}/${slug(p.event_name)}/${e}`;
  }
  return safeUrl(p?.kalshi_url) || "";
};

// ---------- Etiquetas ----------
export const LIGHT = {
  green: { label: L("VERDE", "GREEN"), cls: "light-green", desc: L("Respaldo estadístico sólido", "Solid statistical support") },
  yellow: { label: L("AMARILLO", "YELLOW"), cls: "light-yellow", desc: L("Incertidumbre o información pendiente", "Uncertainty or pending information") },
  red: { label: L("ROJO", "RED"), cls: "light-red", desc: L("Descartada", "Discarded") },
};
export const lightBadge = (l) => {
  const x = LIGHT[l];
  return x ? `<span class="light ${x.cls}" title="${esc(x.desc)}">${x.label}</span>` : "";
};

export const STATUS_TXT = {
  active: "",
  price_moved: L("El precio cambió desde la publicación. Recalculando valor.", "The price changed since publication. Recalculating value."),
  invalidated: L("Selección invalidada tras nueva información. Se conserva para el historial.", "Pick invalidated after new information. Kept for the history."),
  closed: L("Mercado cerrado.", "Market closed."),
};

export const SPORT = {
  soccer: { name: L("Fútbol", "Soccer"), color: "#38d39f" },
  baseball: { name: L("Béisbol", "Baseball"), color: "#ff6b5a" },
  football: { name: L("Fútbol americano", "Football"), color: "#c08457" },
  basketball: { name: L("Baloncesto", "Basketball"), color: "#ff9f1a" },
  hockey: { name: "Hockey", color: "#6cb8ff" },
  tennis: { name: L("Tenis", "Tennis"), color: "#d4ff3a" },
  golf: { name: "Golf", color: "#7bd88f" },
  mma: { name: "MMA", color: "#ff4d6d" },
  other: { name: L("Otro", "Other"), color: "#a78bfa" },
};
export const sportOf = (s) => SPORT[s] || { ...SPORT.other, name: s || L("Otro", "Other") };

export const SPORT_ICON = {
  soccer: `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="#f4f6fa"/><path fill="#111827" d="m16 9 4.8 3.5-1.8 5.7h-6l-1.8-5.7zM16 2.2v3.6l-3.4 2.5-3.6-1.3A14 14 0 0 1 16 2.2Zm0 0a14 14 0 0 1 7 4.8l-3.6 1.3L16 5.8M3.3 12.6l2.9 1.1.9 4.3-2.4 3A14 14 0 0 1 3.3 12.6Zm25.4 0a14 14 0 0 1-1.4 8.4l-2.4-3 .9-4.3ZM9.3 27.6l1.1-3.5 4-1.4h3.2l4 1.4 1.1 3.5a14 14 0 0 1-13.4 0Z"/></svg>`,
  baseball: `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="#f8f5ee"/><path d="M8 5.5c3 3 4.3 6.6 4.3 10.5S11 23.5 8 26.5M24 5.5c-3 3-4.3 6.6-4.3 10.5S21 23.5 24 26.5" fill="none" stroke="#e23b3b" stroke-width="1.6" stroke-dasharray="2 1.6"/></svg>`,
  football: `<svg viewBox="0 0 32 32" aria-hidden="true"><ellipse cx="16" cy="16" rx="14" ry="8.5" transform="rotate(-35 16 16)" fill="#8a4b22"/><path d="M11 21 21 11M13.3 15.7l2 2M15.2 13.8l2 2M17.1 11.9l2 2M11.4 17.6l2 2" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><path d="M6 21.5 10.5 26M21.5 6 26 10.5" stroke="#fff" stroke-width="1.4"/></svg>`,
  basketball: `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="#f08a24"/><path d="M2 16h28M16 2v28M6.1 6.1c4.6 4.6 4.6 15.2 0 19.8M25.9 6.1c-4.6 4.6-4.6 15.2 0 19.8" fill="none" stroke="#2a1606" stroke-width="1.5"/></svg>`,
  hockey: `<svg viewBox="0 0 32 32" aria-hidden="true"><ellipse cx="16" cy="20" rx="12" ry="5" fill="#1f2937"/><rect x="4" y="15" width="24" height="5" fill="#1f2937"/><ellipse cx="16" cy="15" rx="12" ry="5" fill="#374151"/></svg>`,
  mma: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M9 6.5C9 4 11 3 13.5 3h6C23.6 3 26 5.6 26 9.6v6.6c0 2.6-1.4 4.6-3.6 5.6H11.6C9.4 20.8 8 19 8 16.6Z" fill="#e63946"/><path d="M8 13.5c-2.2 0-3.5 1.4-3.5 3.3S6 20 8 20" fill="#c1121f"/><rect x="10.5" y="20.5" width="13" height="7.5" rx="1.6" fill="#f1f1f1"/><path d="M10.5 23.5h13" stroke="#c9ccd2" stroke-width="1"/><path d="M12.5 8.5h10" stroke="#ff8a93" stroke-width="1.3" stroke-linecap="round" opacity=".7"/></svg>`,
  other: `<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="#f2c35b" d="M9 4h14v4h5v3a6 6 0 0 1-6 6h-.4A7 7 0 0 1 17 21v3h4v4H11v-4h4v-3a7 7 0 0 1-4.6-4H10a6 6 0 0 1-6-6V8h5Zm-3 6v1a4 4 0 0 0 3.4 4A7 7 0 0 1 9 13v-3Zm20 0h-3v3a7 7 0 0 1-.4 2 4 4 0 0 0 3.4-4Z"/></svg>`,
};
export const sportIcon = (s) => SPORT_ICON[s] || SPORT_ICON.other;

const img = (url, alt) =>
  `<img src="${esc(url)}" alt="${esc(alt || "")}" loading="lazy" referrerpolicy="no-referrer" data-fallback>`;

/** Imagen de la selección + pelota del deporte en la esquina.
 *  Jugador → su foto (o el escudo de su equipo); equipo → su escudo; partido → los dos escudos.
 *  Solo imágenes reales de ESPN/MLB; si no hay o fallan, monograma (nunca se inventan). */
export function avatar(p, extra = "") {
  const ini = esc(initials(p.subject_name));
  const logos = p.logos || p.explanation?.logos;
  const teamLogo = safeUrl(p.team_logo || p.explanation?.team_logo);
  const photo = safeUrl(p.image_url);
  const ball = `<span class="av-ball" title="${esc(sportOf(p.sport).name)}">${sportIcon(p.sport)}</span>`;
  let inner, cls = "";
  if (photo) {
    cls = p.subject_type === "player" ? "player" : "team";
    inner = img(photo, p.subject_name);
  } else if (p.subject_type === "player" && teamLogo) {
    cls = "team"; inner = img(teamLogo, p.subject_team);
  } else if (logos && (safeUrl(logos.away) || safeUrl(logos.home))) {
    cls = "duo";
    inner = [logos.away, logos.home].map((u) => safeUrl(u)
      ? `<span class="duo-cell" data-ini="">${img(safeUrl(u), "")}</span>` : `<span class="duo-cell"></span>`).join("");
  } else {
    cls = p.subject_type === "player" ? "" : "team"; inner = ini;
  }
  return `<div class="av-wrap ${extra}"><div class="avatar ${cls}" data-ini="${cls === "duo" ? "" : ini}">${inner}</div>${ball}</div>`;
}
/** Sustituye imágenes rotas por el monograma. Llamar tras render. */
export function wireImageFallbacks(root) {
  root.querySelectorAll("img[data-fallback]").forEach((img) => {
    img.addEventListener("error", () => {
      const host = img.parentElement;
      host.textContent = host.dataset.ini || "?";
    }, { once: true });
  });
}

export function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), 2400);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch {}
    ta.remove(); return ok;
  }
}

export function openSheet(title, html, onMount) {
  const root = document.getElementById("modal-root");
  root.innerHTML = `<div class="modal-back" data-close></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-grab"></div>
      <div class="sheet-head"><h2>${esc(title)}</h2><button class="close-x" data-close aria-label="${L("Cerrar", "Close")}">✕</button></div>
      <div class="sheet-body">${html}</div>
    </section>`;
  const close = () => { root.innerHTML = ""; document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  root.querySelectorAll("[data-close]").forEach((el) => el.addEventListener("click", close));
  document.addEventListener("keydown", onKey);
  onMount?.(root.querySelector(".sheet-body"), close);
  return close;
}

export const emptyState = (title, text, icon = "") => `
  <div class="empty">
    ${icon ? `<div class="empty-icon">${icon}</div>` : ""}
    <h2>${esc(title)}</h2>
    ${text ? `<p>${text}</p>` : ""}
  </div>`;

export const MARKET_TYPE = {
  moneyline: L("Ganador", "Winner"), spread: L("Hándicap", "Spread"), total: "Total", btts: L("Ambos marcan", "Both teams score"),
  player_points: L("Puntos", "Points"), player_assists: L("Asistencias", "Assists"), player_rebounds: L("Rebotes", "Rebounds"), player_threes: L("Triples", "Threes"),
  player_rush_yds: L("Yardas por tierra", "Rushing yards"), player_rec_yds: L("Yardas por recepción", "Receiving yards"), player_receptions: L("Recepciones", "Receptions"),
  player_pass_yds: L("Yardas de pase", "Passing yards"), player_td: "Touchdown", pitcher_strikeouts: L("Ponches", "Strikeouts"), batter_hits: "Hits",
  player_goals: L("Goles", "Goals"), other: L("Otro", "Other"),
};
export const marketTypeName = (t) => MARKET_TYPE[t] || t || "—";

/** "Sujeto · contrato" sin repetir el nombre cuando el título del contrato ya empieza por él. */
export function selectionTitle(p, sep = " · ") {
  const s = p.subject_name || p.event_name || "";
  const t = p.market_title || "";
  // En mercados del partido (totales, etc.) el sujeto es «A @ B», que ya se ve en el subtítulo: no repetirlo.
  const base = p.subject_type === "game" && t ? t
    : s && !t.toLowerCase().startsWith(s.toLowerCase()) ? `${s}${sep}${t}` : t || s;
  // Si la selección es comprar NO, decirlo claramente: «NO: New York R gana» ≠ «New York R gana».
  return p.side === "no" ? `NO: ${base}` : base;
}
