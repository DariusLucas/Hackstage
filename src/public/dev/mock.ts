import { uuid } from "@/lib/uuid";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FACILITIES, LINEUP, VENUE_ID, setVenue } from "@shared/venue";
import { shouldAwardSpin, wheelOdds, wheelProgress } from "@shared/engine/wheel";
import type { VenueId, WheelConfig } from "@shared/types";
import type { DeviceProfile, Lang, LoopClosure, Prize, PublicState, QueueLevel, SpinResult } from "@shared/types";
import type { PublicPulse } from "@/lib/usePublicPulse";

const prizeList: Prize[] = [
  { id: "fast_lane", name: { ro: "Fast Lane · 1 zi", en: "Fast Lane · 1 day", bg: "Fast Lane · 1 ден", hu: "Fast Lane · 1 nap" }, weight: 4 },
  { id: "nibiru", name: { ro: "Intrare gratuită NIBIRU", en: "Free NIBIRU entry", bg: "Безплатен вход за NIBIRU", hu: "Ingyenes NIBIRU-belépő" }, weight: 3 },
  { id: "disc5", name: { ro: "Reducere 5%", en: "5% discount", bg: "5% отстъпка", hu: "5% kedvezmény" }, weight: 1 },
  { id: "drink", name: { ro: "Băutură partener · −50%", en: "Partner drink · 50% off", bg: "Напитка от партньор · −50%", hu: "Partnerital · −50%" }, weight: 20 },
  { id: "stickers", name: { ro: "Sticker pack Pulse", en: "Pulse sticker pack", bg: "Стикери Pulse", hu: "Pulse matricacsomag" }, weight: 30 },
  { id: "badge", name: { ro: "Badge digital Legendă", en: "Legend digital badge", bg: "Дигитална значка Легенда", hu: "Legenda digitális jelvény" }, weight: 42 },
].map((p, index) => {
  const inventory = [
    { stock: 60, unitCostLei: 5, dailyCap: 15 }, { stock: 40, unitCostLei: 15, dailyCap: 10 },
    { stock: 100, unitCostLei: 20, dailyCap: 5 }, { stock: 400, unitCostLei: 3, dailyCap: 120 },
    { stock: 1000, unitCostLei: 1, dailyCap: 300 }, { stock: 999999, unitCostLei: 0, dailyCap: 999999, isFallback: true },
  ][index];
  return { ...p, ...inventory, wonToday: 0 };
});

const defaultProfile = (): DeviceProfile => {
  const saved = localStorage.getItem("pulse.profile");
  try { if (saved) return { ...JSON.parse(saved), deviceId: localStorage.getItem("pulse.deviceId") || uuid() }; } catch { /* start with a clean demo profile */ }
  return { deviceId: localStorage.getItem("pulse.deviceId") || uuid(), lang: "ro", ticket: "GA", zoneId: "center", consentOps: false, consentMarketing: false, validatedReports: 0, totalReports: 0, spinsAvailable: 0, spinsUsedToday: 0, questionsToday: 0, reputation: "nou", prizes: [] };
};
const mockWheelConfig: WheelConfig = {
  dailyBudgetLei: 600,
  spentTodayLei: 0,
  spinsPerDayCap: 2,
  thresholds: [5, 10],
  enabled: true,
  codePrefix: "PLS",
  codeLength: 4,
  maxCodesTotal: 0,
  codeGenerationEnabled: true,
  prizes: prizeList,
};
const facilityWaits = [4, 7, 11, 3, 18, 9, 5, 6, 2, 8, 12, 4];
const sampleState = (me: DeviceProfile): PublicState => ({
  clock: { t: 125 },
  facilities: FACILITIES.map((f, i) => ({ id: f.id, waitMin: facilityWaits[i] ?? 6, status: (facilityWaits[i] ?? 6) < 5 ? "ok" : (facilityWaits[i] ?? 6) > 15 ? "critical" : "busy", trend: i % 3 === 0 ? "down" : i % 3 === 1 ? "up" : "flat" })),
  nextWave: { slotId: "m2", artist: "Swae Lee", stageId: "main", inMin: 10 }, lineup: LINEUP, socialProof: { wc_berarie: 41, wc_food: 24, wc_arena: 18 }, me,
  wheelOdds: wheelOdds(mockWheelConfig).prizes.map((x) => ({ prizeId: x.prize.id, name: x.prize.name, pct: x.probability * 100, available: x.probability > 0, remaining: x.prize.isFallback ? null : Math.max(0, Math.min(x.prize.stock, x.prize.dailyCap - x.prize.wonToday)) })),
  wheelMeta: { enabled: mockWheelConfig.enabled, thresholds: [...mockWheelConfig.thresholds] as [number, number], spinsPerDayCap: mockWheelConfig.spinsPerDayCap, codePrefix: "PLS", codeGenerationEnabled: true, maxCodesTotal: 0, codesIssued: me.prizes.length, codesRemaining: null },
  location: { sharing: !!me.consentLocation, zoneId: me.consentLocation ? "center" : undefined, zoneSharing: me.consentLocation ? 2140 : undefined, zoneSuppressed: false, total: 12850 },
  notices: [{ id: "notice-1", text: { ro: "Lil Uzi Vert întârzie 20 min. Barurile din zona ta au cozi mici.", en: "Lil Uzi Vert is 20 min late. Nearby bars have short lines.", bg: "Lil Uzi Vert закъснява с 20 мин. Близките барове са с малки опашки.", hu: "A Lil Uzi Vert 20 percet késik. A közeli bároknál rövid a sor." }, critical: true, at: Date.now() }],
});

export function useMockPublicPulse(): PublicPulse {
  const [me, setMe] = useState<DeviceProfile>(defaultProfile);
  const [state, setState] = useState<PublicState>(() => sampleState(defaultProfile()));
  const [question, setQuestion] = useState<PublicPulse["question"]>(null);
  const [closures, setClosures] = useState<LoopClosure[]>([]);
  const [recommendations, setRecommendations] = useState<PublicPulse["recommendations"]>([]);
  const [outboxCount, setOutboxCount] = useState(() => {
    try { return (JSON.parse(localStorage.getItem("pulse.outbox") || "[]") as unknown[]).length; } catch { return 0; }
  });
  const [lastAck, setLastAck] = useState<PublicPulse["lastAck"]>(null);
  const [connected, setConnected] = useState(navigator.onLine);

  useEffect(() => {
    localStorage.setItem("pulse.deviceId", me.deviceId);
    localStorage.setItem("pulse.profile", JSON.stringify(me));
    setState(sampleState(me));
  }, [me]);
  useEffect(() => {
    const online = () => { setConnected(true); setOutboxCount(0); localStorage.removeItem("pulse.outbox"); };
    const offline = () => setConnected(false);
    window.addEventListener("online", online); window.addEventListener("offline", offline);
    return () => { window.removeEventListener("online", online); window.removeEventListener("offline", offline); };
  }, []);
  useEffect(() => {
    if (!me.consentOps) return;
    const show = () => setQuestion({ id: `q-${Date.now()}`, facilityId: "wc_berarie", text: { ro: "Setul Swae Lee s-a terminat. E coadă mare la baia de lângă Berăria Nibiru?", en: "Swae Lee's set is over. Is there a long line at the toilets by Berăria Nibiru?", bg: "Сетът на Swae Lee приключи. Има ли голяма опашка при тоалетните до Berăria Nibiru?", hu: "Véget ért Swae Lee műsora. Hosszú a sor a Berăria Nibiru melletti mosdóknál?" }, ask: { ro: "E coadă la baia de lângă Berăria Nibiru?", en: "Is there a queue at the toilets by Berăria Nibiru?", bg: "Има ли опашка при тоалетните до Berăria Nibiru?", hu: "Van sor a Berăria Nibiru melletti mosdóknál?" }, triggeredBy: { slotId: "m2", artist: "Swae Lee" }, createdAt: Date.now(), expiresAt: Date.now() + 15000 });
    const delay = new URLSearchParams(location.search).has("demo") ? 900 : 4000;
    const timer = window.setTimeout(show, delay);
    return () => clearTimeout(timer);
  }, [me.consentOps]);

  const [venueId, setVenueId] = useState<VenueId>(VENUE_ID);
  const chooseVenue: PublicPulse["chooseVenue"] = useCallback((id) => { setVenue(id); setVenueId(id); setState(sampleState(me)); }, [me]);
  const updateProfile: PublicPulse["updateProfile"] = useCallback((p) => setMe((current) => ({ ...current, ...p })), []);
  const dismissQuestion = useCallback(() => setQuestion(null), []);
  const report: PublicPulse["report"] = useCallback((facilityId, level, questionId) => {
    void questionId;
    const nextValidated = me.validatedReports + 1;
    const unlocked = shouldAwardSpin(nextValidated, me.spinsUsedToday, me.spinsAvailable, mockWheelConfig);
    const prog = wheelProgress(nextValidated, me.spinsUsedToday, me.spinsAvailable + (unlocked ? 1 : 0), mockWheelConfig);
    setMe((current) => {
      const validated = current.validatedReports + 1;
      const earn = shouldAwardSpin(validated, current.spinsUsedToday, current.spinsAvailable, mockWheelConfig);
      return { ...current, totalReports: current.totalReports + 1, validatedReports: validated, spinsAvailable: current.spinsAvailable + (earn ? 1 : 0) };
    });
    setLastAck((previous) => ({
      reportId: `r-${Date.now()}`,
      validated: true,
      confirmations: (previous?.confirmations ?? 41) + 1,
      progress: { validated: nextValidated, nextSpinAt: prog.nextSpinAt },
      spinUnlocked: unlocked,
    }));
    if (!connected) {
      let queued: unknown[] = [];
      try { queued = JSON.parse(localStorage.getItem("pulse.outbox") || "[]") as unknown[]; } catch { /* replace malformed demo outbox */ }
      queued.push({ facilityId, level, questionId, clientAt: Date.now() });
      localStorage.setItem("pulse.outbox", JSON.stringify(queued));
      setOutboxCount(queued.length);
    }
    const facility = FACILITIES.find((f) => f.id === facilityId);
    window.setTimeout(() => setClosures((items) => [{
      id: `loop-${Date.now()}`, deviceId: me.deviceId, facilityId,
      clusterId: `cluster-${facilityId}`, minutesToResolve: 6,
      text: {
        ro: `Ai raportat coada ${facility?.landmark.ro ?? ""} — rezolvată în 6 minute.`,
        en: `You reported the line ${facility?.landmark.en ?? ""} — resolved in 6 minutes.`,
        bg: `Съобщи за опашката ${facility?.landmark.bg ?? ""} — решена за 6 минути.`,
        hu: `Jelezted a sort ${facility?.landmark.hu ?? ""} — 6 perc alatt megoldottuk.`,
      },
    }, ...items]), 8000);
    void level;
  }, [me, connected]);

  const spin = useCallback(async () => {
    const prize = prizeList[Math.floor(Math.random() * prizeList.length)];
    const result: SpinResult = { prizeId: prize.id, token: `PLS-${Math.random().toString(36).slice(2, 6).toUpperCase()}`, at: Date.now() };
    setMe((current) => ({ ...current, spinsAvailable: Math.max(0, current.spinsAvailable - 1), spinsUsedToday: current.spinsUsedToday + 1, prizes: [result, ...current.prizes] }));
    return { ok: true as const, result, prize };
  }, []);
  const feed = "sim" as const;
  const value = useMemo<PublicPulse>(() => ({ ready: true, feed, connected, state, question, dismissQuestion, report, lastAck, closures, recommendations, notices: state.notices, outboxCount, spin, updateProfile, onboarded: me.consentOps, venueId, liveVenueId: null, chooseVenue, here: () => {} }), [venueId, chooseVenue, state, question, dismissQuestion, report, lastAck, closures, recommendations, outboxCount, spin, updateProfile, me, feed, connected]);
  return value;
}

export const mockPrizes = prizeList;
export const levelLabel = (level: QueueLevel, lang: Lang) => ({ S: { ro: "Mică", en: "Short", bg: "Малка", hu: "Rövid" }, M: { ro: "Medie", en: "Medium", bg: "Средна", hu: "Közepes" }, L: { ro: "Mare", en: "Long", bg: "Голяма", hu: "Hosszú" } }[level][lang]);
