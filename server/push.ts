import * as webpush from "web-push";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Lang, PulseQuestion } from "../shared/types";

/** Web Push so questions reach a locked phone with the app closed (Android Chrome). */
const dataDir = resolve(dirname(fileURLToPath(import.meta.url)), "../.data");
const vapidFile = resolve(dataDir, "vapid.json");
const subsFile = resolve(dataDir, "push-subs.json");
const read = <T>(file: string): T | null => { try { return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as T : null; } catch { return null; } };
const write = (file: string, value: unknown) => { try { mkdirSync(dataDir, { recursive: true }); writeFileSync(file, JSON.stringify(value)); } catch (error) { console.warn("push: could not persist", file, error); } };

let vapid = process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
  ? { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY }
  : read<{ publicKey: string; privateKey: string }>(vapidFile);
if (!vapid) { vapid = webpush.generateVAPIDKeys(); write(vapidFile, vapid); }
webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:pulse@example.com", vapid.publicKey, vapid.privateKey);

type Sub = { subscription: webpush.PushSubscription; lang: Lang };
const subs = new Map<string, Sub>(Object.entries(read<Record<string, Sub>>(subsFile) ?? {}));
const save = () => write(subsFile, Object.fromEntries(subs));

export const vapidPublicKey = vapid.publicKey;
export const pushDeviceIds = () => new Set(subs.keys());
export function subscribe(deviceId: string, subscription: webpush.PushSubscription, lang: Lang) { subs.set(deviceId, { subscription, lang }); save(); }
export function unsubscribe(deviceId: string) { if (subs.delete(deviceId)) save(); }
export function setPushLang(deviceId: string, lang: Lang) { const s = subs.get(deviceId); if (s && s.lang !== lang) { s.lang = lang; save(); } }

const titles: Record<Lang, (artist?: string) => string> = {
  ro: (a) => a ? `${a} · set încheiat` : "PULSE · coadă?", en: (a) => a ? `${a} · set ended` : "PULSE · queue?",
  bg: (a) => a ? `${a} · сетът приключи` : "PULSE · опашка?", hu: (a) => a ? `${a} · véget ért a műsor` : "PULSE · sor?",
};
const levels: Record<Lang, { S: string; M: string; L: string }> = {
  ro: { S: "Mică", M: "Medie", L: "Mare" }, en: { S: "Short", M: "Medium", L: "Long" },
  bg: { S: "Малка", M: "Средна", L: "Голяма" }, hu: { S: "Rövid", M: "Közepes", L: "Hosszú" },
};

export async function pushQuestion(deviceId: string, q: PulseQuestion) {
  const entry = subs.get(deviceId); if (!entry) return false;
  const lang = entry.lang;
  const payload = JSON.stringify({ type: "question", questionId: q.id, facilityId: q.facilityId, title: titles[lang](q.triggeredBy?.artist), body: q.text[lang], levels: levels[lang], deviceId });
  try { await webpush.sendNotification(entry.subscription, payload, { TTL: 120, urgency: "high" }); return true; }
  catch (error) { const code = (error as { statusCode?: number }).statusCode; if (code === 404 || code === 410) unsubscribe(deviceId); else console.warn("push failed", code ?? error); return false; }
}
