// Suscripción Web Push. En iPhone solo funciona con la PWA instalada en la pantalla de inicio (iOS 16.4+).
import { pushSubscribe, pushUnsubscribe, isConfigured } from "./api.js";
import { L } from "./i18n.js";

export const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export function pushSupport() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return { ok: false, reason: isIOS() && !isStandalone()
      ? L("En iPhone, primero añade la app a la pantalla de inicio (Compartir → Añadir a pantalla de inicio) y ábrela desde el icono.", "On iPhone, first add the app to the Home Screen (Share → Add to Home Screen) and open it from the icon.")
      : L("Este navegador no admite notificaciones push.", "This browser does not support push notifications.") };
  }
  if (!isConfigured()) return { ok: false, reason: L("El servidor todavía no está configurado.", "The server is not configured yet.") };
  if (!window.APP_CONFIG?.VAPID_PUBLIC_KEY) return { ok: false, reason: L("Falta la clave pública VAPID en config.js.", "The VAPID public key is missing in config.js.") };
  return { ok: true };
}

function b64ToBytes(b64) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function currentSubscription() {
  if (!("serviceWorker" in navigator)) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

export async function enablePush() {
  const s = pushSupport();
  if (!s.ok) throw new Error(s.reason);
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error(L("Permiso de notificaciones denegado. Puedes activarlo en Ajustes del iPhone → Notificaciones.", "Notification permission denied. You can turn it on in iPhone Settings → Notifications."));
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ||
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(window.APP_CONFIG.VAPID_PUBLIC_KEY) }));
  await pushSubscribe(sub);
  return sub;
}

export async function disablePush() {
  const sub = await currentSubscription();
  if (!sub) return;
  try { await pushUnsubscribe(sub.endpoint); } catch (e) { console.warn(e); }
  await sub.unsubscribe();
}
