import { useEffect, useState } from "react";
import type { AbRun, DemoAction, IncidentCluster, PlanBResult, PostEventReport, WorldSnapshot } from "@shared/types";
import { DEMO_START_T, FACILITIES, LINEUP } from "@shared/venue";

const l = (ro: string, en = ro) => ({ ro, en, bg: ro, hu: ro });
const wheel = {
  prizes: [
    ["fast_lane", "Fast Lane 1 zi", 4, 60, 5, 15, 3], ["nibiru", "Intrare gratuită NIBIRU", 3, 40, 15, 10, 2],
    ["disc5", "Reducere 5% ediția viitoare", 1, 100, 20, 5, 1], ["drink", "Băutură partener −50%", 20, 400, 3, 120, 34],
    ["stickers", "Sticker pack Pulse", 30, 1000, 1, 300, 68], ["badge", "Badge digital „Legendă”", 42, 999999, 0, 999999, 150],
  ].map(([id, name, weight, stock, unitCostLei, dailyCap, wonToday]) => ({ id: String(id), name: l(String(name)), weight: Number(weight), stock: Number(stock), unitCostLei: Number(unitCostLei), dailyCap: Number(dailyCap), wonToday: Number(wonToday), isFallback: id === "badge", partner: id === "nibiru" ? "NIBIRU" : undefined })),
  dailyBudgetLei: 600, spentTodayLei: 284, spinsPerDayCap: 2, thresholds: [5, 10] as [number, number], enabled: true,
};
const planB: PlanBResult = {
  id: "pb-demo", scenario: { kind: "artist_delay", slotId: "m4", delayMin: 20 }, createdAt: 0,
  affected: [{ ticket: "GA", count: 25840 }, { ticket: "GOLDEN", count: 6460 }, { ticket: "VIP", count: 1900 }, { ticket: "CAMPING", count: 3800 }],
  messages: (["GA", "GOLDEN", "VIP", "CAMPING"] as const).flatMap(ticket => (["ro", "en", "bg", "hu"] as const).map(lang => ({ ticket, lang, critical: false, approved: true, text: lang === "ro" ? "NOVA KRASH urcă pe scenă cu 20 min mai târziu. Între timp, urmărește Pulse pentru cozi mici." : "NOVA KRASH începe cu 20 de minute mai târziu. Urmărește Pulse pentru rute rapide." }))),
  compensations: [{ id: "voucher", label: "Voucher băutură 10 lei", unitCostLei: 10, redemptionRate: .35, eligibleCount: 8360, totalLei: 29260, enabled: true }, { id: "fastlane", label: "Fast Lane bar 1h", unitCostLei: 2, redemptionRate: .5, eligibleCount: 38000, totalLei: 38000, enabled: false }, { id: "merch", label: "Reducere merch 15%", unitCostLei: 6, redemptionRate: .12, eligibleCount: 38000, totalLei: 27360, enabled: false }],
  totalCostLei: 29260, movedTriggers: [{ slotId: "m4", oldEnd: 335, newEnd: 355 }], status: "draft",
};
const ab: AbRun = {
  id: "ab-demo", kind: "toilet", facilityIds: ["wc_lidl", "wc_rink", "wc_beach", "wc_ring"],
  frames: Array.from({ length: 32 }, (_, i) => { const t = i / 31; const naive = { wc_lidl: 7 + 4 * t, wc_rink: 19 + 8 * Math.min(t * 1.3, 1), wc_beach: 4 + 23 * Math.max(0, (t - .2) / .8), wc_ring: 9 + 3 * t }; const pulse = { wc_lidl: 8 + 2 * t, wc_rink: 19 - 8 * t, wc_beach: 4 + 7 * t, wc_ring: 9 + 2 * t }; return { t: i, naive, pulse, naiveMax: Math.max(...Object.values(naive)), pulseMax: Math.max(...Object.values(pulse)) }; }),
  summary: { naivePeakMin: 27, pulsePeakMin: 11, naiveNewQueueAt: "wc_beach", pulseNewQueue: false },
};
const report: PostEventReport = {
  topProblems: FACILITIES.slice(0, 10).map((f, i) => ({ rank: i + 1, facilityId: f.id, pattern: "după fiecare set de pe Scena Mare, 20:00–23:30", peakWaitMin: [27, 24, 21, 19, 17, 15, 14, 12, 10, 9][i], criticalMinutes: 44 - i * 3, topTicket: "GA", recommendation: i < 2 ? "+4 cabine la WC Patinoar" : "redistribuie personalul în vârf" })),
  heat: FACILITIES.map((f, r) => ({ facilityId: f.id, buckets: Array.from({ length: 28 }, (_, c) => c >= 18 ? -1 : Math.max(1, Math.round(3 + 22 * Math.max(0, Math.sin((c / 17) * Math.PI) * (1 - r / 18)) + Math.sin(c * 2 + r) * 4))) })), bucketStartT: 0, bucketMin: 15,
  narrative: "Valurile de după seturile de pe Scena Mare au concentrat presiunea la WC Patinoar și Poartă C. Redistribuirea proporțională a redus vârful estimat și a evitat mutarea cozii spre plajă.\n\nÎntrebările trimise după set au validat semnalul pasiv în sub două minute. Recomandarea pentru ediția următoare: patru cabine suplimentare la WC Patinoar și o echipă mobilă înainte de headliner.",
  totals: { reports: 842, validatedReports: 766, questionsSent: 218, loopsClosed: 203, medianResolveMin: 6 },
};
export const createMockWorld = (): WorldSnapshot => ({
  clock: { t: DEMO_START_T, speed: 10, paused: false }, feed: "live",
  facilities: FACILITIES.map((f, i) => { const waitMin = [4, 6, 8, 3, 7, 19, 3, 9, 12, 5, 8, 4, 10][i] ?? 4; return { id: f.id, queue: Math.round(waitMin * f.servers * f.serviceRatePerServer), waitMin, trend: i === 5 ? "up" : i % 3 ? "flat" : "down", confidence: f.hasPassiveSensor ? .91 : .82, status: waitMin > 15 ? "critical" : waitMin >= 5 ? "busy" : "ok", staffBoost: 0 } as const; }),
  clusters: [],
  recentFeed: ["14 persoane au confirmat coada la WC Patinoar", "Senzorii estimează 19 min la WC Patinoar", "Valul Lil Dunăre s-a încheiat · întrebări trimise"].map((text, i) => ({ id: `feed-${i}`, at: 124 - i, type: "report" as const, text })),
  lineup: LINEUP, nextWave: { slotId: "m2", artist: "Lil Dunăre", stageId: "main", inMin: 4 }, stats: { activeDevices: 1284, humanDevices: 12, reportsPerMin: 38, validatedPct: 91, questionsSentTonight: 218, medianResolveMin: 6, loopsClosed: 17 }, wheel, planB, ab,
});

export const demoReport = report;
export function useMockOpsPulse() {
  const [world, setWorld] = useState<WorldSnapshot>(createMockWorld);
  const [history, setHistory] = useState<{ t: number; waits: Record<string, number> }[]>(() => Array.from({ length: 30 }, (_, i) => ({ t: DEMO_START_T - 30 + i, waits: Object.fromEntries(FACILITIES.map((f, j) => [f.id, 4 + (j * 3 + i) % 18])) })));
  useEffect(() => {
    let ticks = 0;
    const timer = window.setInterval(() => {
      ticks += 1;
      setWorld(w => {
        if (w.clock.paused) return w;
        const t = w.clock.t + w.clock.speed / 60;
        const facilities = w.facilities.map((f, i) => ({ ...f, waitMin: Math.max(1, Math.round((f.waitMin + Math.sin(t / 9 + i) * .22) * 10) / 10) }));
        const recentFeed = ticks % 4 === 0 ? [{ id: `stream-${ticks}`, at: t, type: "report" as const, text: ticks % 8 === 0 ? "Raport nou la WC Patinoar · nivel Mare" : "Semnal pasiv actualizat · cozile se stabilizează" }, ...w.recentFeed].slice(0, 40) : w.recentFeed;
        return { ...w, clock: { ...w.clock, t }, facilities, recentFeed, stats: { ...w.stats, reportsPerMin: 36 + ticks % 7 } };
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => { setHistory(h => [...h.slice(-119), { t: world.clock.t, waits: Object.fromEntries(world.facilities.map(f => [f.id, f.waitMin])) }]); }, [world.clock.t]);
  const demo = (a: DemoAction) => setWorld(w => {
    if (a.type === "wifi_down") return { ...w, feed: a.down ? "sim" : "live" };
    if (a.type === "set_speed") return { ...w, clock: { ...w.clock, speed: a.speed } };
    if (a.type === "pause") return { ...w, clock: { ...w.clock, paused: a.paused } };
    if (a.type === "jump") return { ...w, clock: { ...w.clock, t: a.t } };
    if (a.type === "reset") return createMockWorld();
    if (a.type === "end_set_now") {
      const cluster: IncidentCluster = { id: "cl-wc-rink", facilityId: "wc_rink", kind: "queue", severity: 3, reportCount: 23, humanReportCount: 14, openedAt: w.clock.t, status: "open", afterArtist: "Lil Dunăre", aiSummary: "Val post-set: 23 raportări (14 umane) confirmă coadă mare; senzorii estimează 19 min.", fix: { where: "WC Patinoar", what: "Deschide 2 cabine extra", who: "Echipa Sanitar B (2 pers.)", staffDelta: 2, redirect: { kind: "toilet", shares: [{ facilityId: "wc_beach", share: .62, projectedWaitMin: 8 }, { facilityId: "wc_lidl", share: .38, projectedWaitMin: 6 }], notifyCount: 380, spreadBeforeMin: 14, spreadAfterMin: 2 }, simulatedDeltaMin: -9, requiresHumanApproval: true } };
      return { ...w, nextWave: { ...w.nextWave!, inMin: 0 }, clusters: [cluster], recentFeed: [{ id: `end-${Date.now()}`, at: w.clock.t, type: "system", text: "Setul Lil Dunăre s-a terminat · val pornit" }, ...w.recentFeed] };
    }
    if (a.type === "fire_question") return { ...w, stats: { ...w.stats, questionsSentTonight: w.stats.questionsSentTonight + w.stats.humanDevices }, recentFeed: [{ id: `question-${Date.now()}`, at: w.clock.t, type: "question", text: "Întrebare trimisă celor 12 jurați · WC Patinoar" }, ...w.recentFeed] };
    return w;
  });
  const updateWheel = (p: Partial<{ dailyBudgetLei: number; spinsPerDayCap: number; enabled: boolean; prizes: { id: string; weight: number; stock: number; unitCostLei: number; dailyCap: number }[] }>) => setWorld(w => ({ ...w, wheel: { ...w.wheel, ...p, prizes: p.prizes ? w.wheel.prizes.map(prize => ({ ...prize, ...p.prizes!.find(x => x.id === prize.id) })) : w.wheel.prizes } }));
  return {
    ready: true, feed: world.feed, connected: world.feed === "live", world, history, publicUrl: window.location.origin, aiEnabled: true,
    assign: (id: string, team: string) => setWorld(w => ({ ...w, clusters: w.clusters.map(c => c.id === id ? { ...c, status: "assigned", assignedTo: team } : c) })),
    resolve: (id: string) => setWorld(w => ({ ...w, clusters: w.clusters.map(c => c.id === id ? { ...c, status: "resolved", resolvedAt: w.clock.t } : c), stats: { ...w.stats, loopsClosed: w.stats.loopsClosed + 9 }, recentFeed: [{ id: `resolved-${Date.now()}`, at: w.clock.t, type: "resolved", text: "WC Patinoar rezolvat în 6 minute · 9 bucle închise" }, ...w.recentFeed] })),
    approveFix: (id: string) => setWorld(w => ({ ...w, facilities: w.facilities.map(f => f.id === w.clusters.find(c => c.id === id)?.facilityId ? { ...f, staffBoost: f.staffBoost + 2, waitMin: Math.max(1, f.waitMin - 9) } : f) })),
    runPlanB: (scenario: PlanBResult["scenario"]) => setWorld(w => ({ ...w, planB: { ...w.planB!, scenario, status: "draft" } })),
    togglePlanBComp: (id: string, enabled: boolean) => setWorld(w => { const compensations = w.planB!.compensations.map(c => c.id === id ? { ...c, enabled } : c); return { ...w, planB: { ...w.planB!, compensations, totalCostLei: compensations.filter(c => c.enabled).reduce((sum, c) => sum + c.totalLei, 0) } }; }),
    approvePlanBMessage: (index: number) => setWorld(w => ({ ...w, planB: { ...w.planB!, messages: w.planB!.messages.map((m, i) => i === index ? { ...m, approved: true } : m) } })),
    sendPlanB: () => setWorld(w => ({ ...w, planB: { ...w.planB!, status: "sent" }, recentFeed: [{ id: `planb-${Date.now()}`, at: w.clock.t, type: "planb", text: "Plan B trimis · notificările au fost expediate" }, ...w.recentFeed] })),
    updateWheel, runAb: (_kind: "toilet" | "bar" | "gate") => {}, demo, report: async () => report,
  };
}


