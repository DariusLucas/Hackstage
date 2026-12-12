import { useEffect, useRef, useState } from "react";
import type { AbRun, CodeLookupResult, CodeRedeemResult, DemoAction, IncidentCluster, IssuedCode, PlanBResult, PostEventReport, RedirectPreview, WheelConfig, WorldSnapshot } from "@shared/types";
import type { VenueId } from "@shared/types";
import { DEMO_START_T, FACILITIES, LINEUP, VENUE_ID, setVenue } from "@shared/venue";
import { generateWheelToken, normalizeCodeLength, normalizeCodeToken, sanitizeCodePrefix } from "@shared/engine/wheel";
import type { OpsPulse } from "@/lib/useOpsPulse";

const l = (ro: string, en = ro) => ({ ro, en, bg: ro, hu: ro });
const wheel: WheelConfig = {
  prizes: [
    ["fast_lane", "Fast Lane 1 zi", 4, 60, 5, 15, 3], ["nibiru", "Intrare gratuită NIBIRU", 3, 40, 15, 10, 2],
    ["disc5", "Reducere 5% ediția viitoare", 1, 100, 20, 5, 1], ["drink", "Băutură partener −50%", 20, 400, 3, 120, 34],
    ["stickers", "Sticker pack Pulse", 30, 1000, 1, 300, 68], ["badge", "Badge digital „Legendă”", 42, 999999, 0, 999999, 150],
  ].map(([id, name, weight, stock, unitCostLei, dailyCap, wonToday]) => ({ id: String(id), name: l(String(name)), weight: Number(weight), stock: Number(stock), unitCostLei: Number(unitCostLei), dailyCap: Number(dailyCap), wonToday: Number(wonToday), isFallback: id === "badge", partner: id === "nibiru" ? "NIBIRU" : undefined })),
  dailyBudgetLei: 600, spentTodayLei: 284, spinsPerDayCap: 2, thresholds: [5, 10] as [number, number], enabled: true,
  codePrefix: "PLS", codeLength: 4, maxCodesTotal: 0, codeGenerationEnabled: true,
};
const planB: PlanBResult = {
  id: "pb-demo", scenario: { kind: "artist_delay", slotId: "m4", delayMin: 20 }, createdAt: 0,
  affected: [{ ticket: "GA", count: 25840 }, { ticket: "GA_PLUS", count: 4200 }, { ticket: "GOLDEN", count: 6460 }, { ticket: "VIP", count: 1900 }, { ticket: "UVIP", count: 600 }, { ticket: "UVIP_GOLDEN", count: 300 }, { ticket: "CAMPING", count: 3800 }],
  messages: (["GA", "GA_PLUS", "GOLDEN", "VIP", "UVIP", "UVIP_GOLDEN", "CAMPING"] as const).flatMap(ticket => (["ro", "en", "bg", "hu"] as const).map(lang => ({ ticket, lang, critical: false, approved: true, text: lang === "ro" ? "Lil Uzi Vert urcă pe scenă cu 20 min mai târziu. Între timp, urmărește Pulse pentru cozi mici." : "Lil Uzi Vert începe cu 20 de minute mai târziu. Urmărește Pulse pentru rute rapide." }))),
  compensations: [{ id: "voucher", label: "Voucher băutură 10 lei", unitCostLei: 10, redemptionRate: .35, eligibleCount: 8360, totalLei: 29260, enabled: true }, { id: "fastlane", label: "Fast Lane bar 1h", unitCostLei: 2, redemptionRate: .5, eligibleCount: 38000, totalLei: 38000, enabled: false }, { id: "merch", label: "Reducere merch 15%", unitCostLei: 6, redemptionRate: .12, eligibleCount: 38000, totalLei: 27360, enabled: false }],
  totalCostLei: 29260, movedTriggers: [{ slotId: "m4", oldEnd: 335, newEnd: 355 }], status: "draft",
};
const ab: AbRun = {
  id: "ab-demo", kind: "toilet", facilityIds: ["wc_food", "wc_berarie", "wc_arena", "wc_vip"],
  frames: Array.from({ length: 32 }, (_, i) => { const t = i / 31; const naive = { wc_food: 7 + 4 * t, wc_berarie: 19 + 8 * Math.min(t * 1.3, 1), wc_arena: 4 + 23 * Math.max(0, (t - .2) / .8), wc_vip: 9 + 3 * t }; const pulse = { wc_food: 8 + 2 * t, wc_berarie: 19 - 8 * t, wc_arena: 4 + 7 * t, wc_vip: 9 + 2 * t }; return { t: i, naive, pulse, naiveMax: Math.max(...Object.values(naive)), pulseMax: Math.max(...Object.values(pulse)) }; }),
  summary: { naivePeakMin: 27, pulsePeakMin: 11, naiveNewQueueAt: "wc_arena", pulseNewQueue: false },
};
const report: PostEventReport = {
  topProblems: FACILITIES.slice(0, 10).map((f, i) => ({ rank: i + 1, facilityId: f.id, pattern: "după setul Swae Lee (Beach, Please! Stage), 20:15–20:40", peakWaitMin: [27, 24, 21, 19, 17, 15, 14, 12, 10, 9][i]!, criticalMinutes: 44 - i * 3, topTicket: "GA" as const, peakAt: 140 + i * 9, fromT: 135, toT: 160, afterArtist: "Swae Lee", stageName: "Beach, Please! Stage" })),
  heat: FACILITIES.map((f, r) => ({ facilityId: f.id, buckets: Array.from({ length: 28 }, (_, c) => c >= 18 ? -1 : Math.max(1, Math.round(3 + 22 * Math.max(0, Math.sin((c / 17) * Math.PI) * (1 - r / 18)) + Math.sin(c * 2 + r) * 4))) })), bucketStartT: 0, bucketMin: 15,
  narrative: "Punctul cu cea mai mare presiune a fost WC Berărie, cu un vârf de 27 minute (după setul Swae Lee (Beach, Please! Stage), 20:15–20:40). Au fost închise 203 bucle, iar timpul median de rezolvare a fost 6 minute.",
  totals: { reports: 842, validatedReports: 766, questionsSent: 218, loopsClosed: 203, medianResolveMin: 6 },
};
export const createMockWorld = (): WorldSnapshot => ({
  venueId: VENUE_ID,
  clock: { t: DEMO_START_T, speed: 3, paused: false }, feed: "live",
  facilities: FACILITIES.map((f, i) => { const waitMin = [4, 6, 8, 3, 7, 19, 3, 9, 12, 5, 8, 4, 10][i] ?? 4; return { id: f.id, queue: Math.round(waitMin * f.servers * f.serviceRatePerServer), waitMin, trend: i === 5 ? "up" : i % 3 ? "flat" : "down", confidence: f.hasPassiveSensor ? .91 : .82, status: waitMin > 15 ? "critical" : waitMin >= 5 ? "busy" : "ok", staffBoost: 0 } as const; }),
  clusters: [],
  recentFeed: ["14 persoane au confirmat coada la WC Berărie", "Senzorii estimează 19 min la WC Berărie", "Valul Swae Lee s-a încheiat · întrebări trimise"].map((text, i) => ({ id: `feed-${i}`, at: 124 - i, type: "report" as const, text })),
  lineup: LINEUP, nextWave: { slotId: "m2", artist: LINEUP.find(s => s.id === "m2")?.artist ?? "", stageId: "main", inMin: 4 }, stats: { activeDevices: 1284, humanDevices: 12, reportsPerMin: 38, validatedPct: 91, questionsSentTonight: 218, medianResolveMin: 6, loopsClosed: 17 }, wheel, wheelCodes: [], planB, ab,
});

export const demoReport = report;
export function useMockOpsPulse(): OpsPulse {
  const [world, setWorld] = useState<WorldSnapshot>(createMockWorld);
  const worldRef = useRef(world);
  worldRef.current = world;
  const [history, setHistory] = useState<{ t: number; waits: Record<string, number> }[]>(() => Array.from({ length: 30 }, (_, i) => ({ t: DEMO_START_T - 30 + i, waits: Object.fromEntries(FACILITIES.map((f, j) => [f.id, 4 + (j * 3 + i) % 18])) })));
  useEffect(() => {
    let ticks = 0;
    const timer = window.setInterval(() => {
      ticks += 1;
      setWorld(w => {
        if (w.clock.paused) return w;
        const t = w.clock.t + w.clock.speed / 60;
        const facilities = w.facilities.map((f, i) => ({ ...f, waitMin: Math.max(1, Math.round((f.waitMin + Math.sin(t / 9 + i) * .22) * 10) / 10) }));
        const recentFeed = ticks % 4 === 0 ? [{ id: `stream-${ticks}`, at: t, type: "report" as const, text: ticks % 8 === 0 ? "Raport nou la WC Berărie · nivel Mare" : "Semnal pasiv actualizat · cozile se stabilizează" }, ...w.recentFeed].slice(0, 40) : w.recentFeed;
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
      const cluster: IncidentCluster = { id: "cl-wc-rink", facilityId: "wc_berarie", kind: "queue", severity: 3, reportCount: 23, humanReportCount: 14, openedAt: w.clock.t, status: "open", afterArtist: "Swae Lee" };
      return { ...w, nextWave: { ...w.nextWave!, inMin: 0 }, clusters: [cluster], recentFeed: [{ id: `end-${Date.now()}`, at: w.clock.t, type: "system", text: "Setul Swae Lee s-a terminat · val pornit" }, ...w.recentFeed] };
    }
    if (a.type === "fire_question") return { ...w, stats: { ...w.stats, questionsSentTonight: w.stats.questionsSentTonight + w.stats.humanDevices }, recentFeed: [{ id: `question-${Date.now()}`, at: w.clock.t, type: "question", text: "Întrebare trimisă celor 12 jurați · WC Berărie" }, ...w.recentFeed] };
    return w;
  });
  const updateWheel: OpsPulse["updateWheel"] = (p) => setWorld((w) => {
    const { prizes, codePrefix, codeLength, ...settings } = p;
    return {
      ...w,
      wheel: {
        ...w.wheel,
        ...settings,
        ...(codePrefix !== undefined ? { codePrefix: sanitizeCodePrefix(codePrefix) } : {}),
        ...(codeLength !== undefined ? { codeLength: normalizeCodeLength(codeLength) } : {}),
        prizes: prizes ? w.wheel.prizes.map(prize => ({ ...prize, ...prizes.find(x => x.id === prize.id) })) : w.wheel.prizes,
      },
    };
  });
  const findCode = (codes: IssuedCode[], raw: string) => {
    const norm = normalizeCodeToken(raw);
    return norm ? codes.find(c => normalizeCodeToken(c.token) === norm) : undefined;
  };
  const lookupCode: OpsPulse["lookupCode"] = async (token): Promise<CodeLookupResult> => {
    const hit = findCode(worldRef.current.wheelCodes ?? [], token);
    if (!hit) return { status: "invalid" };
    if (hit.revoked) return { status: "revoked", code: hit };
    if (hit.redeemedAt !== undefined) return { status: "redeemed", code: hit };
    return { status: "valid", code: hit };
  };
  const redeemCode: OpsPulse["redeemCode"] = async (token): Promise<CodeRedeemResult> => {
    const cur = worldRef.current;
    const hit = findCode(cur.wheelCodes ?? [], token);
    if (!hit) return { ok: false, status: "invalid" };
    if (hit.revoked) return { ok: false, status: "revoked", code: hit };
    if (hit.redeemedAt !== undefined) return { ok: false, status: "already_redeemed", code: hit };
    const updated: IssuedCode = { ...hit, redeemedAt: cur.clock.t };
    setWorld(w => ({ ...w, wheelCodes: (w.wheelCodes ?? []).map(c => c.token === hit.token ? updated : c) }));
    return { ok: true, status: "redeemed_now", code: updated };
  };
  const revokeCode: OpsPulse["revokeCode"] = async (token) => {
    const cur = worldRef.current;
    const hit = findCode(cur.wheelCodes ?? [], token);
    if (!hit || hit.revoked || hit.redeemedAt !== undefined) return { ok: false, code: hit };
    const updated: IssuedCode = { ...hit, revoked: true };
    setWorld(w => {
      const prize = w.wheel.prizes.find(p => p.id === hit.prizeId);
      const restore = prize && !prize.isFallback;
      return {
        ...w,
        wheelCodes: (w.wheelCodes ?? []).map(c => c.token === hit.token ? updated : c),
        wheel: {
          ...w.wheel,
          spentTodayLei: restore ? Math.max(0, w.wheel.spentTodayLei - prize.unitCostLei) : w.wheel.spentTodayLei,
          prizes: w.wheel.prizes.map(p => p.id !== hit.prizeId ? p : { ...p, wonToday: Math.max(0, p.wonToday - 1), stock: p.isFallback ? p.stock : p.stock + 1 }),
        },
      };
    });
    return { ok: true, code: updated };
  };
  const issueCode: OpsPulse["issueCode"] = async (prizeId) => {
    const cur = worldRef.current;
    if (cur.wheel.codeGenerationEnabled === false) return { ok: false, reason: "codes_paused" };
    const codes = cur.wheelCodes ?? [];
    const activeCount = codes.filter(c => !c.revoked).length;
    if ((cur.wheel.maxCodesTotal ?? 0) > 0 && activeCount >= cur.wheel.maxCodesTotal!) return { ok: false, reason: "codes_exhausted" };
    const prize = cur.wheel.prizes.find(p => p.id === prizeId);
    if (!prize) return { ok: false, reason: "unknown_prize" };
    if (!prize.isFallback && prize.stock <= 0) return { ok: false, reason: "out_of_stock" };
    const token = generateWheelToken(cur.wheel, Math.random, new Set(codes.map(c => c.token)));
    const issued: IssuedCode = { token, prizeId: prize.id, prizeName: prize.name, source: "manual", issuedAt: cur.clock.t };
    setWorld(w => ({
      ...w,
      wheelCodes: [issued, ...(w.wheelCodes ?? [])].slice(0, 500),
      wheel: {
        ...w.wheel,
        spentTodayLei: w.wheel.spentTodayLei + (prize.isFallback ? 0 : prize.unitCostLei),
        prizes: w.wheel.prizes.map(p => p.id !== prize.id ? p : { ...p, wonToday: p.wonToday + 1, stock: p.isFallback ? p.stock : Math.max(0, p.stock - 1) }),
      },
    }));
    return { ok: true, code: issued };
  };
  return {
    ready: true, feed: world.feed, connected: world.feed === "live", world, history, publicUrl: window.location.origin, aiEnabled: true,
    aiModel: undefined as string | undefined,
    assign: (id: string, team: string) => setWorld(w => ({ ...w, clusters: w.clusters.map(c => c.id === id ? { ...c, status: "assigned", assignedTo: team } : c) })),
    resolve: (id: string) => setWorld(w => ({ ...w, clusters: w.clusters.map(c => c.id === id ? { ...c, status: "resolved", resolvedAt: w.clock.t } : c), stats: { ...w.stats, loopsClosed: w.stats.loopsClosed + 9 }, recentFeed: [{ id: `resolved-${Date.now()}`, at: w.clock.t, type: "resolved", text: "WC Berărie rezolvat în 6 minute · 9 bucle închise" }, ...w.recentFeed] })),
    previewRedirect: async (facilityId: string): Promise<RedirectPreview | null> => ({ facilityId, kind: "toilet", waitMin: 19, phones: 12, nearby: [{ facilityId: "wc_food", waitMin: 6 }, { facilityId: "wc_arena", waitMin: 4 }], plan: { kind: "toilet", shares: [{ facilityId: "wc_arena", share: .62, projectedWaitMin: 8 }, { facilityId: "wc_food", share: .38, projectedWaitMin: 7 }], notifyCount: 380, spreadBeforeMin: 15, spreadAfterMin: 2 } }),
    sendRedirect: async (facilityId: string) => { setWorld(w => ({ ...w, clusters: w.clusters.map(c => c.facilityId === facilityId ? { ...c, redirectedAt: w.clock.t } : c) })); return { ok: true, phones: 12 }; },
    runPlanB: (scenario: PlanBResult["scenario"]) => setWorld(w => ({ ...w, planB: { ...w.planB!, scenario, status: "draft" } })),
    togglePlanBComp: (id: string, enabled: boolean) => setWorld(w => { const compensations = w.planB!.compensations.map(c => c.id === id ? { ...c, enabled } : c); return { ...w, planB: { ...w.planB!, compensations, totalCostLei: compensations.filter(c => c.enabled).reduce((sum, c) => sum + c.totalLei, 0) } }; }),
    approvePlanBMessage: (index: number) => setWorld(w => ({ ...w, planB: { ...w.planB!, messages: w.planB!.messages.map((m, i) => i === index ? { ...m, approved: true } : m) } })),
    sendPlanB: () => setWorld(w => ({ ...w, planB: { ...w.planB!, status: "sent" }, recentFeed: [{ id: `planb-${Date.now()}`, at: w.clock.t, type: "planb", text: "Plan B trimis · notificările au fost expediate" }, ...w.recentFeed] })),
    updateWheel, lookupCode, redeemCode, revokeCode, issueCode, runAb: (_kind: "toilet" | "bar" | "gate") => {}, demo, setVenue: (id: VenueId) => { if (setVenue(id)) setWorld(createMockWorld()); }, report: async () => report,
    manual: { add: async () => ({ ok: false, error: "offline" }), remove: () => {}, reset: () => {}, event: async (): Promise<{ ok: boolean; count?: number; groupId?: string; error?: string }> => ({ ok: false, error: "offline" }), setMode: () => {}, importData: async (): Promise<{ ok: boolean; count?: number }> => ({ ok: false }) },
  };
}


