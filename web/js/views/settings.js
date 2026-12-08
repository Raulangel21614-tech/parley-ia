import { getSourcesStatus, getSettings, isConfigured, isFixtureMode, NotConfigured } from "../api.js";
import { esc, ago, fmtDateTime, toast, pct } from "../util.js";
import { whistle, whistleEnabled, setWhistleEnabled } from "../whistle.js";
import { pushSupport, currentSubscription, enablePush, disablePush, isIOS, isStandalone } from "../push.js";

function pushStatusText(support, sub) {
  if (!support.ok) return support.reason;
  if (sub) return "Activadas en este dispositivo";
  if (Notification.permission === "denied")
    return isIOS()
      ? "Bloqueadas en el iPhone: Ajustes → Notificaciones → Parley IA → activa «Permitir notificaciones» y vuelve aquí."
      : "Bloqueadas en este navegador: permite las notificaciones para este sitio en sus ajustes.";
  return "Desactivadas · toca el interruptor";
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
    <div class="page-head"><div><div class="eyebrow">Preferencias</div><h1 class="page-title">Configuración</h1></div></div>
    ${err ? `<div class="notice err">${esc(err)}</div>` : ""}

    <div class="section-title">Notificaciones</div>
    <div class="panel">
      <div class="toggle">
        <div><div class="t-label">Avisarme cuando el parley esté listo</div><div class="t-sub" id="push-status">${esc(pushStatusText(support, sub))}</div></div>
        <label class="switch"><input type="checkbox" id="push" ${sub ? "checked" : ""} ${support.ok ? "" : "disabled"}><i></i></label>
      </div>
      <p class="faint" style="font-size:12px;margin-bottom:0">En iPhone las notificaciones web usan el sonido estándar del sistema: iOS no permite elegir un sonido personalizado ni activar la vibración desde una app web. Al tocar la notificación se abre “Parley de hoy”.</p>
    </div>

    <div class="section-title">Apariencia</div>
    <div class="panel">
      <div class="toggle"><div><div class="t-label">Modo oscuro</div></div>
        <label class="switch"><input type="checkbox" id="dark" ${document.documentElement.dataset.theme !== "light" ? "checked" : ""}><i></i></label></div>
      <div class="toggle"><div><div class="t-label">Volver a mostrar la caja de regalo</div><div class="t-sub">La animación aparece una sola vez por parley nuevo</div></div>
        <button class="btn" id="reset-gift" style="padding:8px 12px">Restablecer</button></div>
      <div class="toggle"><div><div class="t-label">Silbato al abrir el parley</div><div class="t-sub">Suena dentro de la app (respeta el modo silencio) · <a href="#" id="whistle-test" style="color:var(--accent)">Probar</a></div></div>
        <label class="switch"><input type="checkbox" id="whistle" ${whistleEnabled() ? "checked" : ""}><i></i></label></div>
      <div class="toggle"><div><div class="t-label">Ver demo de la caja de regalo</div><div class="t-sub">Datos ficticios con franja roja; no se guarda nada</div></div>
        <a class="btn" href="./?fixture=1#/parlay" style="padding:8px 12px;text-decoration:none">Ver demo</a></div>
    </div>

    <div class="section-title">Instalar en iPhone</div>
    <div class="panel">
      ${isStandalone() ? `<p style="margin:0">✓ La app ya está instalada en este dispositivo.</p>` : `
      <ol class="list" style="margin:0">
        <li>Abre esta página en <b>Safari</b>.</li>
        <li>Toca el botón <b>Compartir</b> (cuadrado con flecha hacia arriba).</li>
        <li>Elige <b>Añadir a pantalla de inicio</b> y confirma.</li>
        <li>Abre la app desde el nuevo icono y activa las notificaciones aquí.</li>
      </ol>${!isIOS() ? `<p class="faint" style="font-size:12px;margin-bottom:0">En Android/Chrome: menú ⋮ → Instalar aplicación.</p>` : ""}`}
    </div>

    <div class="section-title">Estado de las fuentes de datos</div>
    <div class="panel">
      ${!isConfigured() && !isFixtureMode() ? `<p class="faint" style="margin:0">Backend no conectado. Rellena <span class="mono">config.js</span> con la URL y la clave pública de Supabase (ver README).</p>` :
        sources?.length ? sources.map((s) => `<div class="src-row"><div><b>${esc(s.label)}</b><div class="faint" style="font-size:11.5px">${esc(s.message || s.last_error || "")}</div></div>
          <div style="text-align:right"><span class="${s.ok ? "pos" : "neg"}">${s.ok ? "OK" : "Con problemas"}</span><div class="faint" style="font-size:11.5px">última actualización ${esc(ago(s.last_success))}</div></div></div>`).join("")
        : `<p class="faint" style="margin:0">Todavía no hay registros de fuentes.</p>`}
    </div>

    <div class="section-title">Criterios del semáforo</div>
    <div class="panel">
      ${th ? `<dl class="kv">
        <dt>VERDE: valor esperado mínimo</dt><dd>${pct(th.green_min_ev)}</dd>
        <dt>AMARILLO: valor esperado mínimo</dt><dd>${pct(th.yellow_min_ev)}</dd>
        <dt>Liquidez mínima (contratos al precio)</dt><dd>${esc(th.min_depth_contracts)}</dd>
        <dt>Spread máximo</dt><dd>${pct(th.max_spread, 0)}</dd>
        <dt>VERDE exige modelo validado</dt><dd>${th.require_validated_model_for_green ? "Sí" : "No"}</dd>
        ${th.max_unvalidated_gap != null ? `<dt>Modelo sin validar: diferencia máxima con el mercado</dt><dd>${pct(th.max_unvalidated_gap, 0)} (si la supera → ROJO)</dd>` : ""}
      </dl>` : `<p class="faint" style="margin:0">Sin datos.</p>`}
      ${pr ? `<dl class="kv" style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line)">
        <dt>Cuota combinada objetivo</dt><dd>${esc(pr.target_decimal)} (rango ${esc(pr.min_decimal)}–${esc(pr.max_decimal)})</dd>
        <dt>Publicación</dt><dd>~${esc(pr.publish_hours_before)} h antes del primer evento</dd>
      </dl>` : ""}
      <p class="faint" style="font-size:12px;margin-bottom:0">Los criterios se cambian en <span class="mono">backend/config.yaml</span> del repositorio, para que cualquier cambio quede registrado. El semáforo mide la calidad de la evidencia, no la probabilidad de ganar.</p>
    </div>

    <p class="faint" style="font-size:11.5px;text-align:center;margin-top:20px">Esta app no ejecuta operaciones ni guarda credenciales de Kalshi.<br>Las probabilidades son estimaciones, no garantías.</p>`;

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
    if (!whistleEnabled()) { toast("Activa primero el silbato"); return; }
    whistle();
  });
  el.querySelector("#reset-gift").addEventListener("click", () => { localStorage.removeItem("revealed_parlay_id"); toast("La caja se mostrará de nuevo"); });
  const push = el.querySelector("#push");
  const status = el.querySelector("#push-status");
  push.addEventListener("change", async () => {
    push.disabled = true;
    status.textContent = push.checked ? "Pidiendo permiso…" : "Desactivando…";
    try {
      if (push.checked) { await enablePush(); status.textContent = "Activadas en este dispositivo"; toast("Notificaciones activadas"); }
      else { await disablePush(); status.textContent = "Desactivadas"; toast("Notificaciones desactivadas"); }
    } catch (e) {
      push.checked = !push.checked;
      status.textContent = "No se pudo: " + (e?.message || e);   // se queda escrito, no desaparece
    }
    push.disabled = false;
  });
}
