/**
 * Waze-style reports: anyone (participant or staff) can say, on their own initiative, "there's a queue here" or
 * "something's wrong here". Nobody is ever asked to report.
 *
 * A participant report counts as correct ("confirmed") when, within CONFIRM_WINDOW festival minutes:
 *   - the place's own estimate (organizer data or the simulation) is in the same band (a little slack at the edges), or
 *   - (queues) another phone reported the same thing at the same place, or a staff member did (any kind), or
 *   - an organizer pressed "Confirm" on it.
 * Every REPORTS_PER_SPIN confirmed reports unlock one spin of the reward wheel.
 */
import type { QueueLevel, VenueId } from "../types";
import { manualPlaces, statusForWaitMin, type PlaceReading } from "./manual";

export type QueueKind = "queue_s" | "queue_m" | "queue_l";
export type IssueKind = "closed" | "broken" | "packed" | "help";
export type ReportKind = QueueKind | IssueKind;
export const QUEUE_KINDS: QueueKind[] = ["queue_s", "queue_m", "queue_l"];
export const ISSUE_KINDS: IssueKind[] = ["closed", "broken", "packed", "help"];
export const REPORT_KINDS: ReportKind[] = [...QUEUE_KINDS, ...ISSUE_KINDS];

export type ReportStatus = "pending" | "confirmed" | "unconfirmed" | "dismissed";
export type ConfirmedBy = "estimate" | "others" | "staff";

export interface CrowdReport {
  id: string;
  venueId: VenueId;
  deviceId: string;
  /** made by an organizer from /ops */
  staff: boolean;
  /** "push": an answer to a "can you confirm?" notification, not a tap on the Report button */
  via?: "button" | "push";
  /** manual place id: facility id or `stage:<id>` */
  placeId: string;
  kind: ReportKind;
  /** festival minute */
  t: number;
  status: ReportStatus;
  confirmedBy?: ConfirmedBy;
  confirmedAt?: number;
}

export interface CrowdReportState {
  reports: CrowdReport[];
  /** participant device -> confirmed reports so far */
  confirmed: Record<string, number>;
  /** participant device -> spins already used from report rewards (kept on disk, so a restart can't lose an earned spin) */
  spun?: Record<string, number>;
}

/** Spins earned from confirmed reports that the participant hasn't used yet. */
export const unusedReportSpins = (state: CrowdReportState, deviceId: string) =>
  Math.max(0, Math.floor((state.confirmed[deviceId] ?? 0) / REPORTS_PER_SPIN) - (state.spun?.[deviceId] ?? 0));

/**
 * Dots filled on the "x/3 to a spin" counters. Every screen uses this, so the Report sheet and the home card always agree:
 * a full row only while the spin those reports earned is still waiting to be used.
 */
export const spinDots = (mine: Pick<MyReports, "toward" | "confirmed"> | undefined, spinsAvailable: number) =>
  !mine ? 0 : mine.toward === 0 && mine.confirmed > 0 && spinsAvailable > 0 ? REPORTS_PER_SPIN : mine.toward;

/** What the app itself thinks about a place right now. */
export interface PlaceEstimate { band: QueueLevel; waitMin?: number }

export const CONFIRM_WINDOW = 15;
/** Same phone, same place: one report per this many festival minutes. */
export const SAME_PLACE_MIN = 10;
/** Same phone, any place: at least this many real seconds between reports. */
export const COOLDOWN_SEC = 20;
export const REPORTS_PER_SPIN = 3;
/** Reports are kept for the whole evening (the Raport needs them), up to MAX_REPORTS. */
const KEEP_MIN = 24 * 60;
export const MAX_REPORTS = 20000;

export const createCrowdReports = (): CrowdReportState => ({ reports: [], confirmed: {} });
export const levelOfKind = (k: ReportKind): QueueLevel | undefined => k === "queue_s" ? "S" : k === "queue_m" ? "M" : k === "queue_l" ? "L" : undefined;
export const kindOfLevel = (l: QueueLevel): QueueKind => l === "S" ? "queue_s" : l === "M" ? "queue_m" : "queue_l";
export const isQueueKind = (k: ReportKind): k is QueueKind => (QUEUE_KINDS as string[]).includes(k);
/** Wait in minutes a queue report stands for (used where a place has no other data). */
/** Waits stay within 0-20 min (Mihai's rule); Golden Circle / VIP lines are capped at ~5 min in withReports. */
export const KIND_MINUTES: Record<QueueKind, number> = { queue_s: 3, queue_m: 10, queue_l: 18 };
export const bandForWait = (w: number): QueueLevel => w < 5 ? "S" : w <= 15 ? "M" : "L";

/** Does the place's estimate agree with a queue report? Allows 2 min of slack at the band edges. */
export function agrees(level: QueueLevel, e: PlaceEstimate): boolean {
  if (e.band === level) return true;
  if (e.waitMin === undefined) return false;
  const w = e.waitMin;
  return level === "S" ? w < 7 : level === "M" ? w >= 3 && w <= 17 : w > 13;
}

export type ReportError = "too_soon" | "same_place" | "unknown_place";

export function canReport(state: CrowdReportState, deviceId: string, placeId: string, t: number, venueId: VenueId): ReportError | null {
  const recent = state.reports.find((r) => r.venueId === venueId && r.deviceId === deviceId && r.placeId === placeId && r.status !== "dismissed" && t - r.t < SAME_PLACE_MIN && t >= r.t);
  return recent ? "same_place" : null;
}

export function addReport(state: CrowdReportState, r: Omit<CrowdReport, "status">): CrowdReport {
  const report: CrowdReport = { ...r, status: r.staff ? "confirmed" : "pending", confirmedBy: r.staff ? "staff" : undefined, confirmedAt: r.staff ? r.t : undefined };
  state.reports.push(report);
  return report;
}

/** Queue reports confirm each other; a problem (closed, broken, crowded, help) needs a staff report or an organizer's check. */
const matches = (a: CrowdReport, b: CrowdReport) => (b.staff || isQueueKind(a.kind)) && a.placeId === b.placeId && a.venueId === b.venueId && a.kind === b.kind && Math.abs(a.t - b.t) <= CONFIRM_WINDOW && b.status !== "dismissed" && b.status !== "unconfirmed" && (b.staff || b.deviceId !== a.deviceId);

/**
 * Re-checks pending reports. Returns spins newly earned per device.
 * `estimate` gives the app's own view of a place now (undefined = no data there).
 */
export function evaluate(state: CrowdReportState, t: number, venueId: VenueId, estimate: (placeId: string) => PlaceEstimate | undefined): Record<string, number> {
  const spins: Record<string, number> = {};
  state.reports = state.reports.filter((r) => t - r.t < KEEP_MIN || r.t > t);
  if (state.reports.length > MAX_REPORTS) state.reports = state.reports.slice(-MAX_REPORTS);
  for (const r of state.reports) {
    if (r.status !== "pending" || r.venueId !== venueId) continue;
    const level = levelOfKind(r.kind);
    const e = level && t - r.t <= CONFIRM_WINDOW && t >= r.t - 1 ? estimate(r.placeId) : undefined;
    let by: ConfirmedBy | undefined;
    const other = state.reports.find((o) => o !== r && matches(r, o));
    if (other) by = other.staff ? "staff" : "others";
    else if (level && e && agrees(level, e)) by = "estimate";
    if (by) {
      r.status = "confirmed"; r.confirmedBy = by; r.confirmedAt = t;
      Object.assign(spins, credit(state, r, spins));
    } else if (t - r.t > CONFIRM_WINDOW) r.status = "unconfirmed";
  }
  return spins;
}

function credit(state: CrowdReportState, r: CrowdReport, spins: Record<string, number>): Record<string, number> {
  if (r.staff) return spins;
  const n = (state.confirmed[r.deviceId] ?? 0) + 1;
  state.confirmed[r.deviceId] = n;
  if (n % REPORTS_PER_SPIN === 0) spins[r.deviceId] = (spins[r.deviceId] ?? 0) + 1;
  return spins;
}

/** Organizer pressed Confirm (or Dismiss) on a report. Returns spins earned (0 or 1). */
export function review(state: CrowdReportState, id: string, ok: boolean, t: number): { deviceId: string; spins: number } | null {
  const r = state.reports.find((x) => x.id === id);
  if (!r || r.staff) return null;
  if (!ok) {
    if (r.status === "confirmed") return null; // a credited report stays credited
    r.status = "dismissed";
    return { deviceId: r.deviceId, spins: 0 };
  }
  if (r.status === "confirmed") return null;
  r.status = "confirmed"; r.confirmedBy = "staff"; r.confirmedAt = t;
  const s = credit(state, r, {});
  return { deviceId: r.deviceId, spins: s[r.deviceId] ?? 0 };
}

/** Wait (min) from recent queue reports at a place, for places nobody entered data for. Staff count double. */
export function reportedWait(state: CrowdReportState, placeId: string, t: number, venueId: VenueId): number | undefined {
  let sum = 0, weight = 0;
  for (const r of state.reports) {
    if (r.venueId !== venueId || r.placeId !== placeId || !isQueueKind(r.kind) || r.status === "dismissed" || r.status === "unconfirmed" || t - r.t > (r.status === "confirmed" ? 2 * CONFIRM_WINDOW : CONFIRM_WINDOW) || r.t > t) continue;
    const w = r.staff ? 2 : 1;
    sum += KIND_MINUTES[r.kind] * w; weight += w;
  }
  return weight ? sum / weight : undefined;
}

export interface MyReports {
  confirmed: number;
  /** confirmed reports toward the next spin, 0..REPORTS_PER_SPIN-1 */
  toward: number;
  pending: number;
  recent: Pick<CrowdReport, "id" | "placeId" | "kind" | "t" | "status">[];
}

export function myReports(state: CrowdReportState, deviceId: string, venueId: VenueId): MyReports {
  const mine = state.reports.filter((r) => r.deviceId === deviceId && r.venueId === venueId);
  const confirmed = state.confirmed[deviceId] ?? 0;
  return { confirmed, toward: confirmed % REPORTS_PER_SPIN, pending: mine.filter((r) => r.status === "pending").length, recent: mine.slice(-5).reverse().map(({ id, placeId, kind, t, status }) => ({ id, placeId, kind, t, status })) };
}

/** What the ops dashboard gets: the last reports at this venue, newest first. Device ids are never sent. */
export interface OpsReport extends Omit<CrowdReport, "deviceId" | "venueId"> { reporterConfirmed: number }
export function opsReports(state: CrowdReportState, venueId: VenueId, limit = 40): OpsReport[] {
  return state.reports.filter((r) => r.venueId === venueId).slice(-limit).reverse().map(({ deviceId, venueId: _v, ...r }) => ({ ...r, reporterConfirmed: r.staff ? 0 : state.confirmed[deviceId] ?? 0 }));
}

/**
 * Manual mode: places the organizer has no data for get an estimate from recent queue reports, marked
 * source "reports" so the UI can say where it comes from. Places with entered data are never changed.
 */
export function withReports(places: Record<string, PlaceReading>, state: CrowdReportState, t: number, venueId: VenueId): Record<string, PlaceReading> {
  let out = places;
  for (const p of manualPlaces()) {
    if (places[p.id]) continue;
    if (p.measure !== "queue") {
      // a stage: show what people reported and how many, never a crowd size
      const rs = state.reports.filter((r) => r.venueId === venueId && r.placeId === p.id && (r.kind === "packed" || r.kind === "help") && r.status !== "dismissed" && r.status !== "unconfirmed" && r.t <= t && t - r.t <= (r.status === "confirmed" ? 2 * CONFIRM_WINDOW : CONFIRM_WINDOW));
      if (!rs.length) continue;
      if (out === places) out = { ...places };
      out[p.id] = { placeId: p.id, measure: "crowd", min: 0, max: 0, mid: 0, status: "critical", source: "reports", trend: "flat", lastT: Math.max(...rs.map((r) => r.t)), upcoming: false, reports: new Set(rs.map((r) => r.deviceId)).size, reported: rs.some((r) => r.kind === "help") ? "help" : "packed", confirmed: rs.some((r) => r.status === "confirmed") };
      continue;
    }
    const raw = reportedWait(state, p.id, t, venueId);
    if (raw === undefined) continue;
    const w = p.group === "access" ? Math.min(5, raw) : Math.min(20, raw);
    if (out === places) out = { ...places };
    const qs = state.reports.filter((r) => r.venueId === venueId && r.placeId === p.id && isQueueKind(r.kind) && r.status !== "dismissed" && r.status !== "unconfirmed" && r.t <= t && t - r.t <= 2 * CONFIRM_WINDOW);
    const people = new Set(qs.map((r) => r.deviceId)).size;
    const counts: Record<string, number> = {}; for (const r of qs) counts[r.kind] = (counts[r.kind] ?? 0) + 1;
    const reported = (Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "queue_m") as ReportKind;
    const lastT = Math.max(...state.reports.filter((r) => r.placeId === p.id && r.venueId === venueId && r.t <= t).map((r) => r.t));
    // no headcount: only the wait implied by the reports, and how many people reported
    out[p.id] = { placeId: p.id, measure: "queue", min: 0, max: 0, mid: 0, reports: Math.max(1, people), reported, confirmed: qs.some((r) => r.status === "confirmed"), wait: { lo: w, mid: w, hi: w }, status: statusForWaitMin(w), source: "reports", trend: "flat", lastT, upcoming: false };
  }
  return out;
}

/**
 * Ops aggregate: how many different people said the same thing about the same place in the last `windowMin`
 * festival minutes, from the Report button and from push confirmations. Highest count first.
 */
export interface ReportGroup { placeId: string; kind: ReportKind; people: number; viaButton: number; viaPush: number; staff: number; confirmed: boolean; lastT: number; /** phone reports still waiting for a check */ pending: number }
export function aggregate(state: CrowdReportState, venueId: VenueId, t: number, windowMin = 30): ReportGroup[] {
  const groups = new Map<string, { g: ReportGroup; who: Set<string> }>();
  for (const r of state.reports) {
    if (r.venueId !== venueId || r.status === "dismissed" || t - r.t > windowMin || r.t > t + 1) continue;
    const key = `${r.placeId}|${r.kind}`;
    const x = groups.get(key) ?? { g: { placeId: r.placeId, kind: r.kind, people: 0, viaButton: 0, viaPush: 0, staff: 0, confirmed: false, lastT: r.t, pending: 0 }, who: new Set<string>() };
    groups.set(key, x);
    x.g.lastT = Math.max(x.g.lastT, r.t);
    if (r.status === "confirmed") x.g.confirmed = true;
    if (r.status === "pending" && !r.staff) x.g.pending++;
    if (x.who.has(r.deviceId)) continue;
    x.who.add(r.deviceId);
    x.g.people++;
    if (r.staff) x.g.staff++; else if (r.via === "push") x.g.viaPush++; else x.g.viaButton++;
  }
  return [...groups.values()].map((x) => x.g).sort((a, b) => b.people - a.people || b.lastT - a.lastT);
}

/** Organizer confirms (or dismisses) every pending report in one group at once. Returns spins earned per device. */
export function reviewGroup(state: CrowdReportState, venueId: VenueId, placeId: string, kind: ReportKind, ok: boolean, t: number, windowMin = 30): Record<string, number> {
  const spins: Record<string, number> = {};
  for (const r of state.reports) {
    if (r.venueId !== venueId || r.placeId !== placeId || r.kind !== kind || r.status !== "pending" || r.staff || t - r.t > windowMin) continue;
    const res = review(state, r.id, ok, t);
    if (res?.spins) spins[res.deviceId] = (spins[res.deviceId] ?? 0) + res.spins;
  }
  return spins;
}

/** Every report at this venue for the Raport. Device ids are replaced by a number that only means "same phone" inside this list. */
export function raportRows(state: CrowdReportState, venueId: VenueId): import("./raportStats").RaportReportRow[] {
  const phones = new Map<string, number>();
  return state.reports.filter((r) => r.venueId === venueId).map((r) => {
    let phone = phones.get(r.deviceId);
    if (phone === undefined) { phone = phones.size; phones.set(r.deviceId, phone); }
    return { phone, staff: r.staff, placeId: r.placeId, kind: r.kind, t: r.t, status: r.status, by: r.confirmedBy };
  });
}
