import { getDeviceId } from "./device";
import type { Lang } from "@shared/types";

const b64ToBytes = (b64: string) => {
  const raw = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** Subscribe this phone to Web Push (idempotent). Needs notification permission + HTTPS (or localhost). */
export async function enablePush(lang: Lang): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== "granted") return false;
  try {
    const registration = await navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready);
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      const { publicKey } = await (await fetch("/api/push/key")).json() as { publicKey: string };
      subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) });
    }
    const res = await fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deviceId: getDeviceId(), lang, subscription: subscription.toJSON() }) });
    return res.ok;
  } catch (error) { console.warn("push subscribe failed", error); return false; }
}
