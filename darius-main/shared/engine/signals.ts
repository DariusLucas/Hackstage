import type { QueueLevel, Report } from "../types";
export const levelMinutes: Record<QueueLevel, number> = { S: 2.5, M: 10, L: 20 };
export const bandForWait = (n: number): QueueLevel => n < 5 ? "S" : n <= 15 ? "M" : "L";
export function validateReport(level: QueueLevel, passiveWait: number, recent: Report[], now: number, deviceId?: string, facilityId?: string, demoLenient = true, realNowMin = now, human = true, hasSensor = true): { validated: boolean; spam: boolean } {
  const spam = !!deviceId && !!facilityId && recent.some(r => r.deviceId === deviceId && r.facilityId === facilityId && realNowMin - (r.receivedAtRealMin ?? r.at) < 3);
  if (spam) return { validated: false, spam: true };
  const idx = (l: QueueLevel) => ["S","M","L"].indexOf(l);
  // Corroboration: >= 2 OTHER distinct devices in the last 10 fest-min agree on this band, and that band
  // is itself within +-1 band of the facility's current estimate (a wrong-band burst cannot validate itself).
  const corroborators = new Set(recent.filter(r => r.facilityId === facilityId && now - r.at <= 10 && r.level === level && r.validated && r.deviceId !== deviceId).map(r => r.deviceId));
  const consensus = corroborators.size >= 2 && Math.abs(idx(level) - idx(bandForWait(passiveWait))) <= 1;
  const diff = Math.abs(["S","M","L"].indexOf(level) - ["S","M","L"].indexOf(bandForWait(passiveWait)));
  // DEMO_LENIENT only applies to human reports; bots always go through the strict rule.
  return { validated: (demoLenient && human) || diff === 0 || (hasSensor && diff <= 1) || consensus, spam: false };
}
