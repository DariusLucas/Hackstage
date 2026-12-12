import type { Facility, FacilityState, IncidentCluster, Report } from "../types";
import { copy } from "../i18n";
import { waterfill, simulateFix } from "./routing";
import { capacity } from "./queue";
import { waveRate } from "./waves";
import { LINEUP } from "../venue";

const zoneName: Record<string, string> = { north: "Nord", west: "Vest", center: "Centru", east: "Est" };

/** ARCHITECTURE.md: 1 busy; 2 critical (>15 min); 3 critical + trend up + est > 25; 4 safety/access (never auto-assigned here). */
export function severityFor(waitMin: number, trend: FacilityState["trend"] = "flat"): 1 | 2 | 3 {
  if (waitMin > 25 && trend === "up") return 3;
  return waitMin > 15 ? 2 : 1;
}

export function clusterFor(f: Facility, state: FacilityState, reports: Report[], t: number, existing?: IncidentCluster, facilities: Facility[] = [f], states: FacilityState[] = [state]): IncidentCluster | undefined {
  const recent = reports.filter(r => r.facilityId === f.id && t - r.at <= 10);
  const high = recent.filter(r => r.level !== "S").length;
  if (existing && existing.status !== "resolved") {
    existing.reportCount = recent.length;
    existing.humanReportCount = recent.filter(r => r.source === "human").length;
    if (existing.severity < 4) existing.severity = severityFor(state.waitMin, state.trend);
    return existing;
  }
  if (state.status !== "critical" && high < 3) return;

  const peers = facilities.filter(x => x.kind === f.kind);
  const allRouteInput = peers.map(x => {
    const current = states.find(y => y.id === x.id);
    const serviceCapacity = capacity(x, current?.staffBoost ?? 0);
    const forecastWave = Array.from({ length: 15 }, (_, minute) => LINEUP.reduce((total, slot) => total + waveRate(slot, x, facilities, t + minute), 0))
      .reduce((total, rate) => total + rate, 0) / 15;
    return { id: x.id, queue: current?.queue ?? 0, capacity: serviceCapacity, arrivalRate: serviceCapacity * .495 + forecastWave };
  });
  const routeFlow = Math.max(2, allRouteInput.reduce((sum, x) => sum + (x.arrivalRate ?? 0), 0));
  const staffingOptions = Array.from({ length: 4 }, (_, index) => {
    const count = index + 1;
    return { count, deltaMin: simulateFix(allRouteInput, routeFlow, 15, f.kind, { facilityId: f.id, count, perServer: f.serviceRatePerServer }) };
  });
  const targetOptions = staffingOptions.filter(option => option.deltaMin <= -5 && option.deltaMin >= -12);
  const chosenStaffing = [...(targetOptions.length ? targetOptions : staffingOptions.filter(option => option.deltaMin < 0))]
    .sort((a, b) => Math.abs(a.deltaMin + 8) - Math.abs(b.deltaMin + 8))[0] ?? { count: 0, deltaMin: simulateFix(allRouteInput, routeFlow, 15, f.kind) };
  const delta = chosenStaffing.count;
  const staffedRouteInput = allRouteInput.map(item => item.id === f.id
    ? { ...item, capacity: item.capacity + delta * f.serviceRatePerServer }
    : item);
  const redirect = waterfill(staffedRouteInput, routeFlow * .24, 10, 4, f.kind);
  const simulatedDeltaMin = chosenStaffing.deltaMin;
  const trigger = LINEUP.filter(slot => slot.end <= t && t - slot.end <= 25).sort((a, b) => b.end - a.end)[0];
  const zone = zoneName[f.zoneId] ?? f.zoneId;
  const who = f.kind === "toilet" ? `Echipa Sanitar ${zone}` : f.kind === "bar" ? "Bar backup (2 pers.)" : f.kind === "food" ? "Food runner" : "Securitate acces";
  const humanCount = recent.filter(r => r.source === "human").length;
  return {
    id: `cluster-${f.id}-${Math.floor(t)}`, facilityId: f.id, kind: "queue",
    severity: severityFor(state.waitMin, state.trend),
    reportCount: recent.length, humanReportCount: humanCount, openedAt: t, status: "open", afterArtist: trigger?.artist,
    fix: { where: f.short, what: f.kind === "toilet" ? `Deschide ${Math.max(1, delta)} cabine extra` : "Aloc\u0103 echip\u0103 suplimentar\u0103", who,
      staffDelta: delta, redirect: redirect.shares.length ? { ...redirect, shares: redirect.shares.filter(s => s.share > 0) } : undefined,
      simulatedDeltaMin, requiresHumanApproval: false },
    aiSummary: `Dup\u0103 setul ${trigger?.artist ?? "curent"}: ${recent.length} semnale (${humanCount} umane, ${recent.length-humanCount} bot) confirm\u0103 coad\u0103; estimare ${state.waitMin.toFixed(1)} min.`,
  };
}
export function closureText(f: Facility, m: number) { return copy.loop(f.landmark, m); }
