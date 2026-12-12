import type { Facility, LineupSlot } from "../types";
import { STAGES } from "../venue";
// Only a small part of an artist's booked crowd reaches any one facility
// cohort during the post-set pulse. This keeps arrivals below venue service
// capacity while preserving a visible, short-lived wave.
const shares: Record<string, number> = { toilet: .16, bar: .20, food: .10, gate: 0 };
const FACILITY_COHORT_SHARE = .08;
export function waveShape(tau: number): number { return tau < 0 || tau > 25 ? 0 : tau * Math.exp(-tau / 4) / 16; }
export function waveRate(slot: LineupSlot, f: Facility, facilities: Facility[], t: number, capLargeCrowd = true): number {
  // Ticket-restricted places (VIP toilets, Golden Circle gates) only see their own guests, not the post-set crowd.
  const stage = STAGES.find(s => s.id === slot.stageId); if (!stage || f.kind === "gate" || f.ticketsAllowed) return 0;
  const peers = facilities.filter(x => x.kind === f.kind && !x.ticketsAllowed); const weight = (x: Facility) => 1 / (Math.hypot(stage.x - x.x, stage.y - x.y) + 80) ** 1.5;
  const sum = peers.reduce((n, x) => n + weight(x), 0);
  const crowdFactor = capLargeCrowd ? Math.min(1, 20000 / Math.max(1, slot.expectedCrowd)) : 1;
  return slot.expectedCrowd * crowdFactor * FACILITY_COHORT_SHARE * (shares[f.kind] ?? 0) * weight(f) / Math.max(sum, 1e-9) * waveShape(t - slot.end);
}
export function nextWave(lineup: LineupSlot[], t: number) { return lineup.filter(s => s.end - t >= -25).sort((a,b) => a.end-b.end)[0]; }
