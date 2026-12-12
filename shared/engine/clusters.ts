import type { Facility, FacilityState, IncidentCluster, LineupSlot, Report } from "../types";
import { copy } from "../i18n";
import { LINEUP } from "../venue";

/** ARCHITECTURE.md: 1 busy; 2 critical (>15 min); 3 critical + trend up + est > 25; 4 safety/access (never auto-assigned here). */
export function severityFor(waitMin: number, trend: FacilityState["trend"] = "flat"): 1 | 2 | 3 {
  if (waitMin > 25 && trend === "up") return 3;
  return waitMin > 15 ? 2 : 1;
}

/** The set whose end most likely triggered a wave at time t (ended in the last 25 fest-min). */
export function triggerSlot(t: number, lineup: LineupSlot[] = LINEUP): LineupSlot | undefined {
  return lineup.filter(slot => slot.end <= t && t - slot.end <= 25).sort((a, b) => b.end - a.end)[0];
}

/**
 * Opens or updates the incident for one place. An incident records what is happening; it carries no proposed fix:
 * organizers decide what to do. Reports made before `since` (the last time this place was resolved) are ignored,
 * so a resolved incident does not reopen on the same old reports.
 */
export function clusterFor(f: Facility, state: FacilityState, reports: Report[], t: number, existing?: IncidentCluster, since = -Infinity, lineup: LineupSlot[] = LINEUP): IncidentCluster | undefined {
  const recent = reports.filter(r => r.facilityId === f.id && t - r.at <= 10 && r.at > since);
  const high = recent.filter(r => r.level !== "S").length;
  if (existing && existing.status !== "resolved") {
    existing.reportCount = recent.length;
    existing.humanReportCount = recent.filter(r => r.source === "human").length;
    if (existing.severity < 4) existing.severity = severityFor(state.waitMin, state.trend);
    return existing;
  }
  if (state.status !== "critical" && high < 3) return;
  const trigger = triggerSlot(t, lineup);
  return {
    id: `cluster-${f.id}-${Math.floor(t)}`, facilityId: f.id, kind: "queue",
    severity: severityFor(state.waitMin, state.trend),
    reportCount: recent.length, humanReportCount: recent.filter(r => r.source === "human").length,
    openedAt: t, status: "open", afterArtist: trigger?.artist,
  };
}
export function closureText(f: Facility, m: number) { return copy.loop(f.landmark, m); }
