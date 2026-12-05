import { getPushPublicKey, subscribePush } from "@/lib/apiClient";
import { registerServiceWorker } from "./register";

export type PushResult = "subscribed" | "denied" | "unsupported" | "server_unavailable";

export function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

/** Asks permission (must be called from a user gesture) and registers the subscription with the server. */
export async function enablePush(nickname: string): Promise<PushResult> {
  if (typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator)) {
    return "unsupported";
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "denied";

  const publicKey = await getPushPublicKey();
  if (!publicKey) return "server_unavailable";

  const reg = (await registerServiceWorker()) ?? (await navigator.serviceWorker.ready);
  if (!reg?.pushManager) return "unsupported";
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
    });
  }
  const ok = await subscribePush(nickname, sub.toJSON());
  return ok ? "subscribed" : "server_unavailable";
}

export async function currentPushState(): Promise<"on" | "off" | "denied" | "unsupported"> {
  if (typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator)) {
    return "unsupported";
  }
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "off";
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    return sub ? "on" : "off";
  } catch {
    return "off";
  }
}
