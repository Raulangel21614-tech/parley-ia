// Suscripción Web Push. En iPhone solo funciona con la PWA instalada en la pantalla de inicio (iOS 16.4+).
import { pushSubscribe, pushUnsubscribe, isConfigured } from "./api.js";

export const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export function pushSupport() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return { ok: false, reason: isIOS() && !isStandalone()
      ? "En iPhone, primero añade la app a la pantalla de inicio (Compartir → Añadir a pantalla de inicio) y ábrela desde el icono."
      : "Este navegador no admite notificaciones push." };
  }
  if (!isConfigured()) return { ok: false, reason: "El servidor todavía no está configurado." };
  if (!window.APP_CONFIG?.VAPID_PUBLIC_KEY) return { ok: false, reason: "Falta la clave pública VAPID en config.js." };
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
  if (perm !== "granted") throw new Error("Permiso de notificaciones denegado. Puedes activarlo en Ajustes del iPhone → Notificaciones.");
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
