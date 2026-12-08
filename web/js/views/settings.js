import { getSourcesStatus, getSettings, isConfigured, isFixtureMode, NotConfigured } from "../api.js";
import { esc, ago, fmtDateTime, toast, pct } from "../util.js";
import { whistle, whistleEnabled, setWhistleEnabled } from "../whistle.js";
import { pushSupport, currentSubscription, enablePush, disablePush, isIOS, isStandalone } from "../push.js";
import { L, lang, setLang } from "../i18n.js";

function pushStatusText(support, sub) {
  if (!support.ok) return support.reason;
  if (sub) return L("Activadas en este dispositivo", "On for this device");
  if (Notification.permission === "denied")
    return isIOS()
      ? L("Bloqueadas en el iPhone: Ajustes → Notificaciones → Parlay IA → activa «Permitir notificaciones» y vuelve aquí.", "Blocked on the iPhone: Settings → Notifications → Parlay IA → turn on “Allow Notifications” and come back here.")
      : L("Bloqueadas en este navegador: permite las notificaciones para este sitio en sus ajustes.", "Blocked in this browser: allow notifications for this site in its settings.");
  return L("Desactivadas · toca el interruptor", "Off · tap the switch");
}

export async function renderSettings(el, _a, alive) {
  let sources = null, settings = null, err = "";
  try { [sources, settings] = await Promise.all([getSourcesStatus(), getSettings()]); }
  catch (e) { if (!(e instanceof NotConfigured)) err = e.message; }
  if (!alive()) return;
  const sub = await currentSubscription().catch(() => null);
  const support = pushSupport();
  const th = settings?.light_thresholds;
  const pr = settings?.parlay_rules;

  el.innerHTML = `
    <div class="page-head"><div><div class="eyebrow">${L("Preferencias", "Preferences")}</div><h1 class="page-title">${L("Configuración", "Settings")}</h1></div></div>
    <div class="section-title">Idioma · Language</div>
    <div class="panel">
      <div class="toggle"><div><div class="t-label">${L("Idioma de la aplicación", "App language")}</div><div class="t-sub">${L("Cambia todos los textos de la app", "Changes every text in the app")}</div></div></div>
      <div class="seg" id="lang" style="margin:8px 0 0"><button data-l="es" class="${lang === "es" ? "on" : ""}">🇪🇸 Español</button><button data-l="en" class="${lang === "en" ? "on" : ""}">🇺🇸 English</button></div>
      <p class="faint" style="font-size:12px;margin-bottom:0">${L("Los textos que escribe el análisis automático (motivos y resúmenes) pueden seguir en español.", "Texts written by the automatic analysis (reasons and summaries) may stay in Spanish.")}</p>
    </div>
    ${err ? `<div class="notice err">${esc(err)}</div>` : ""}

    <div class="section-title">${L("Notificaciones", "Notifications")}</div>
    <div class="panel">
      <div class="toggle">
        <div><div class="t-label">${L("Avisarme cuando el parlay esté listo", "Notify me when the parlay is ready")}</div><div class="t-sub" id="push-status">${esc(pushStatusText(support, sub))}</div></div>
        <label class="switch"><input type="checkbox" id="push" ${sub ? "checked" : ""} ${support.ok ? "" : "disabled"}><i></i></label>
      </div>
      <p class="faint" style="font-size:12px;margin-bottom:0">${L("En iPhone las notificaciones web usan el sonido estándar del sistema: iOS no permite elegir un sonido personalizado ni activar la vibración desde una app web. Al tocar la notificación se abre “Parlay de hoy”.", "On iPhone, web notifications use the standard system sound: iOS does not allow choosing a custom sound or turning on vibration from a web app. Tapping the notification opens “Today's Parlay”.")}</p>
    </div>

    <div class="section-title">${L("Apariencia", "Appearance")}</div>
    <div class="panel">
      <div class="toggle"><div><div class="t-label">${L("Modo oscuro", "Dark mode")}</div></div>
        <label class="switch"><input type="checkbox" id="dark" ${document.documentElement.dataset.theme !== "light" ? "checked" : ""}><i></i></label></div>
      <div class="toggle"><div><div class="t-label">${L("Volver a mostrar la caja de regalo", "Show the gift box again")}</div><div class="t-sub">${L("La animación aparece una sola vez por parlay nuevo", "The animation appears only once per new parlay")}</div></div>
        <button class="btn" id="reset-gift" style="padding:8px 12px">${L("Restablecer", "Reset")}</button></div>
      <div class="toggle"><div><div class="t-label">${L("Silbato al abrir el parlay", "Whistle when opening the parlay")}</div><div class="t-sub">${L("Suena dentro de la app (respeta el modo silencio)", "Plays inside the app (respects silent mode)")} · <a href="#" id="whistle-test" style="color:var(--accent)">${L("Probar", "Test")}</a></div></div>
        <label class="switch"><input type="checkbox" id="whistle" ${whistleEnabled() ? "checked" : ""}><i></i></label></div>
      <div class="toggle"><div><div class="t-label">${L("Ver demo de la caja de regalo", "See the gift box demo")}</div><div class="t-sub">${L("Datos ficticios con franja roja; no se guarda nada", "Fake data with a red banner; nothing is saved")}</div></div>
        <a class="btn" href="./?fixture=1#/parlay" style="padding:8px 12px;text-decoration:none">${L("Ver demo", "See demo")}</a></div>
    </div>

    <div class="section-title">${L("Instalar en iPhone", "Install on iPhone")}</div>
    <div class="panel">
      ${isStandalone() ? `<p style="margin:0">✓ ${L("La app ya está instalada en este dispositivo.", "The app is already installed on this device.")}</p>` : `
      <ol class="list" style="margin:0">
        <li>${L("Abre esta página en <b>Safari</b>.", "Open this page in <b>Safari</b>.")}</li>
        <li>${L("Toca el botón <b>Compartir</b> (cuadrado con flecha hacia arriba).", "Tap the <b>Share</b> button (square with an up arrow).")}</li>
        <li>${L("Elige <b>Añadir a pantalla de inicio</b> y confirma.", "Choose <b>Add to Home Screen</b> and confirm.")}</li>
        <li>${L("Abre la app desde el nuevo icono y activa las notificaciones aquí.", "Open the app from the new icon and turn on notifications here.")}</li>
      </ol>${!isIOS() ? `<p class="faint" style="font-size:12px;margin-bottom:0">${L("En Android/Chrome: menú ⋮ → Instalar aplicación.", "On Android/Chrome: menu ⋮ → Install app.")}</p>` : ""}`}
    </div>

    <div class="section-title">${L("Estado de las fuentes de datos", "Data source status")}</div>
    <div class="panel">
      ${!isConfigured() && !isFixtureMode() ? `<p class="faint" style="margin:0">${L("Backend no conectado. Rellena", "Backend not connected. Fill in")} <span class="mono">config.js</span> ${L("con la URL y la clave pública de Supabase (ver README).", "with the Supabase URL and public key (see README).")}</p>` :
        sources?.length ? sources.map((s) => `<div class="src-row"><div><b>${esc(s.label)}</b><div class="faint" style="font-size:11.5px">${esc(s.message || s.last_error || "")}</div></div>
          <div style="text-align:right"><span class="${s.ok ? "pos" : "neg"}">${s.ok ? "OK" : L("Con problemas", "Having problems")}</span><div class="faint" style="font-size:11.5px">${L("última actualización", "last update")} ${esc(ago(s.last_success))}</div></div></div>`).join("")
        : `<p class="faint" style="margin:0">${L("Todavía no hay registros de fuentes.", "No source records yet.")}</p>`}
    </div>

    <div class="section-title">${L("Criterios del semáforo", "Traffic-light criteria")}</div>
    <div class="panel">
      ${th ? `<dl class="kv">
        <dt>${L("VERDE: valor esperado mínimo", "GREEN: minimum expected value")}</dt><dd>${pct(th.green_min_ev)}</dd>
        <dt>${L("AMARILLO: valor esperado mínimo", "YELLOW: minimum expected value")}</dt><dd>${pct(th.yellow_min_ev)}</dd>
        <dt>${L("Liquidez mínima (contratos al precio)", "Minimum liquidity (contracts at price)")}</dt><dd>${esc(th.min_depth_contracts)}</dd>
        <dt>${L("Spread máximo", "Maximum spread")}</dt><dd>${pct(th.max_spread, 0)}</dd>
        <dt>${L("VERDE exige modelo validado", "GREEN requires a validated model")}</dt><dd>${th.require_validated_model_for_green ? L("Sí", "Yes") : "No"}</dd>
        ${th.max_unvalidated_gap != null ? `<dt>${L("Modelo sin validar: diferencia máxima con el mercado", "Unvalidated model: maximum gap with the market")}</dt><dd>${pct(th.max_unvalidated_gap, 0)} (${L("si la supera → ROJO", "if exceeded → RED")})</dd>` : ""}
      </dl>` : `<p class="faint" style="margin:0">${L("Sin datos.", "No data.")}</p>`}
      ${pr ? `<dl class="kv" style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line)">
        <dt>${L("Cuota combinada objetivo", "Target combined odds")}</dt><dd>${esc(pr.target_decimal)} (${L("rango", "range")} ${esc(pr.min_decimal)}–${esc(pr.max_decimal)})</dd>
        <dt>${L("Publicación", "Publication")}</dt><dd>~${esc(pr.publish_hours_before)} ${L("h antes del primer evento", "h before the first event")}</dd>
      </dl>` : ""}
      <p class="faint" style="font-size:12px;margin-bottom:0">${L("Los criterios se cambian en", "The criteria are changed in")} <span class="mono">backend/config.yaml</span> ${L("del repositorio, para que cualquier cambio quede registrado. El semáforo mide la calidad de la evidencia, no la probabilidad de ganar.", "in the repository, so every change is recorded. The traffic light measures the quality of the evidence, not the probability of winning.")}</p>
    </div>

    <p class="faint" style="font-size:11.5px;text-align:center;margin-top:20px">${L("Esta app no ejecuta operaciones ni guarda credenciales de Kalshi.<br>Las probabilidades son estimaciones, no garantías.", "This app does not place trades or store Kalshi credentials.<br>Probabilities are estimates, not guarantees.")}</p>`;
  el.querySelectorAll("#lang button").forEach((b) => b.addEventListener("click", () => setLang(b.dataset.l)));

  el.querySelector("#dark").addEventListener("change", (e) => {
    const t = e.target.checked ? "dark" : "light";
    document.documentElement.dataset.theme = t;
    localStorage.setItem("theme", t);
  });
  el.querySelector("#whistle").addEventListener("change", (e) => {
    setWhistleEnabled(e.target.checked);
    if (e.target.checked) whistle();
  });
  el.querySelector("#whistle-test").addEventListener("click", (e) => {
    e.preventDefault();
    if (!whistleEnabled()) { toast(L("Activa primero el silbato", "Turn on the whistle first")); return; }
    whistle();
  });
  el.querySelector("#reset-gift").addEventListener("click", () => { localStorage.removeItem("revealed_parlay_id"); toast(L("La caja se mostrará de nuevo", "The box will be shown again")); });
  const push = el.querySelector("#push");
  const status = el.querySelector("#push-status");
  push.addEventListener("change", async () => {
    push.disabled = true;
    status.textContent = push.checked ? L("Pidiendo permiso…", "Asking for permission…") : L("Desactivando…", "Turning off…");
    try {
      if (push.checked) { await enablePush(); status.textContent = L("Activadas en este dispositivo", "On for this device"); toast(L("Notificaciones activadas", "Notifications on")); }
      else { await disablePush(); status.textContent = L("Desactivadas", "Off"); toast(L("Notificaciones desactivadas", "Notifications off")); }
    } catch (e) {
      push.checked = !push.checked;
      status.textContent = L("No se pudo: ", "Could not: ") + (e?.message || e);   // se queda escrito, no desaparece
    }
    push.disabled = false;
  });
}
