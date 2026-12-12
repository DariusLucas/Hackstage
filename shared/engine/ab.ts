import type { AbRun, Facility, FacilityKind, LineupSlot } from "../types";
import { FACILITIES, LINEUP, STAGES } from "../venue";
import { capacity } from "./queue";
import { waveRate } from "./waves";
import { naiveRoute, waterfill } from "./routing";

const DT = 0.25;
const HORIZON = 40;
const COMPLIANCE = 0.4;
const NOTIFIED_FRAC = 0.6;

type SimState = { queues: Map<string, number>; policyShares: Map<string, number>; redirectUntil: number };

function newState(facilities: Facility[], starts: Record<string, number>): SimState {
  const queues = new Map(facilities.map(f => [f.id, starts[f.id] ?? 0]));
  return { queues, policyShares: new Map(), redirectUntil: -Infinity };
}

function runAb(kind: FacilityKind): AbRun {
  const stage = STAGES.find(s => s.id === "main")!;
  const slot: LineupSlot = { id: "m4", stageId: stage.id, artist: LINEUP.find(s => s.id === "m4")?.artist ?? "Headliner", start: 0, end: 0, expectedCrowd: 38000, headliner: true };
  const all = FACILITIES.filter(f => f.kind === kind);
  const facilities = kind === "toilet"
    ? ["wc_berarie", "wc_food", "wc_arena"].map(id => FACILITIES.find(f => f.id === id)!)
    : [...all].sort((a,b) => Math.hypot(a.x-stage.x,a.y-stage.y)-Math.hypot(b.x-stage.x,b.y-stage.y)).slice(0,3);
  const capacityFactor:Record<string,number> = kind === "toilet" ? {wc_berarie:4.1,wc_food:4.1,wc_arena:.5} : {};
  const simCapacity=(f:Facility)=>capacity(f)*(capacityFactor[f.id]??1);
  const startWaits: Record<string, number> = kind === "toilet" ? { wc_berarie: 10, wc_food: 8, wc_arena: 1 } : {};
  const starts = Object.fromEntries(facilities.map(f => [f.id, (startWaits[f.id] ?? 2) * simCapacity(f)]));
  const naive = newState(facilities, starts), pulse = newState(facilities, starts);
  const frames: AbRun["frames"] = [];
  let naiveNewQueueAt: string | undefined;
  let pulseNewQueue = false;
  let lastPulseSend = -Infinity;
  for (let t = 0; t <= HORIZON + 1e-8; t += DT) {
    const rawWave = facilities.map(f => waveRate(slot, f, all, t, false));
    const waveTotal = rawWave.reduce((sum,n)=>sum+n,0);
    const scenarioSplit:Record<string,number> = kind === "toilet" ? {wc_berarie:.45,wc_food:.45,wc_arena:.10} : {};
    const natural = new Map(facilities.map((f,i) => [f.id, waveTotal*(scenarioSplit[f.id] ?? (rawWave[i]??0)/Math.max(waveTotal,1e-9))]));
    const flow = [...natural.values()].reduce((sum, n) => sum + n, 0) * COMPLIANCE * NOTIFIED_FRAC;
    if (Math.abs(t - Math.round(t)) < 1e-8) {
      const currentNaive = Object.fromEntries(facilities.map(f => [f.id, naive.queues.get(f.id)! / simCapacity(f)]));
      const currentPulse = Object.fromEntries(facilities.map(f => [f.id, pulse.queues.get(f.id)! / simCapacity(f)]));
      const nmax = Math.max(...Object.values(currentNaive)), pmax = Math.max(...Object.values(currentPulse));
      frames.push({ t, naive: currentNaive, pulse: currentPulse, naiveMax: nmax, pulseMax: pmax });
      if (!naiveNewQueueAt) {
        const newq = facilities.find(f => (startWaits[f.id] ?? 2) < 5 && currentNaive[f.id]! > 15);
        if (newq) naiveNewQueueAt = newq.id;
      }
      if (facilities.some(f => (startWaits[f.id] ?? 2) < 5 && currentPulse[f.id]! > 15)) pulseNewQueue = true;
    }
    if (Math.abs(t - Math.round(t)) < 1e-8 && t % 5 === 0 && t < HORIZON) {
      const route = naiveRoute(facilities.map(f => ({ id:f.id, queue:naive.queues.get(f.id)!, capacity:simCapacity(f) })), flow, 10);
      const target = route.shares[0]?.facilityId;
      if (target) { naive.policyShares = new Map([[target, 1]]); naive.redirectUntil = t + 10; }
    }
    if (Math.abs(t % 2) < 1e-8 && t < HORIZON && t - lastPulseSend >= 2) {
      const route = waterfill(facilities.map(f => ({ id:f.id, queue:pulse.queues.get(f.id)!, capacity:simCapacity(f) })), flow, 10, 4, kind);
      if (!route.skippedReason && route.shares.length) {
        pulse.policyShares = new Map(route.shares.map(s => [s.facilityId, s.share]));
        pulse.redirectUntil = t + 10;
        lastPulseSend = t;
      }
    }
    for (const f of facilities) {
      const base = simCapacity(f) * 0.55;
      const wave = natural.get(f.id)!;
      const naiveActive = t < naive.redirectUntil;
      const pulseActive = t < pulse.redirectUntil;
      const naiveShare = naiveActive ? (naive.policyShares.get(f.id) ?? 0) : 0;
      const pulseShare = pulseActive ? (pulse.policyShares.get(f.id) ?? 0) : 0;
      const naiveFlow = [...natural.values()].reduce((sum, n) => sum + n, 0) * NOTIFIED_FRAC;
      const naiveWave = naiveActive ? wave * (1 - NOTIFIED_FRAC) + naiveFlow * naiveShare : wave;
      const pulseWave = pulseActive ? wave * (1 - COMPLIANCE * NOTIFIED_FRAC) + flow * pulseShare : wave;
      naive.queues.set(f.id, Math.max(0,naive.queues.get(f.id)!+(base+naiveWave-simCapacity(f))*DT));
      pulse.queues.set(f.id, Math.max(0,pulse.queues.get(f.id)!+(base+pulseWave-simCapacity(f))*DT));
    }
  }
  const max = (key: "naiveMax" | "pulseMax") => Math.max(...frames.map(frame => frame[key]));
  return { id: `ab-${kind}-${Date.now()}`, kind, facilityIds: facilities.map(f => f.id), frames, summary: { naivePeakMin:max("naiveMax"), pulsePeakMin:max("pulseMax"), naiveNewQueueAt, pulseNewQueue } };
}

export { runAb };
