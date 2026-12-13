/**
 * Manual data mode (MVP): every number the dashboard shows comes from what the organizer typed, or from an event
 * button the organizer pressed. Nothing is generated in the background.
 *
 * A place has a timeline of entries (festival minute -> people range). Between two entries the value moves in a
 * straight line, after the last one it holds, before the first one there is no data.
 *
 * Service points (toilets, bars, food, Lidl, top-ups, gates) take "people waiting in line" and turn it into a wait:
 *   wait = people in line / (open units x people served per unit per minute)
 * Stages take "people present" and feed the crowd heat map.
 */
import type { Facility, FacilityStatus, VenueId } from "../types";
import { FACILITIES, STAGES, VENUE_ID, VENUES } from "../venue";

export type PlaceMeasure = "queue" | "crowd";
export type ManualSource = "typed" | "button";
export type EventKind = "set_ended" | "gates_open" | "headliner_start";
export type EventSize = "small" | "medium" | "big";

export interface ManualEntry {
  id: string;
  venueId: VenueId;
  /** facility id, or `stage:<stageId>` */
  placeId: string;
  min: number;
  max: number;
  /** festival minute */
  t: number;
  source: ManualSource;
  /** entries added by one button press share a group, so they can be removed together */
  groupId?: string;
  groupLabel?: string;
}

export interface PlaceReading {
  placeId: string;
  measure: PlaceMeasure;
  min: number;
  max: number;
  mid: number;
  /** queue places only, minutes */
  wait?: { lo: number; mid: number; hi: number };
  status: FacilityStatus;
  /** what the value at this minute is built from ("reports" = only Waze-style reports, no entered data) */
  source: ManualSource | "mixed" | "reports";
  trend: "up" | "down" | "flat";
  /** minute of the last entry at or before now */
  lastT: number;
  /** source "reports": how many people reported (there is no headcount then) */
  reports?: number;
  /** source "reports": what most people reported, and whether staff/data/others confirmed it */
  reported?: import("./crowdReports").ReportKind;
  confirmed?: boolean;
  /** a later entry exists (e.g. a button forecast still playing out) */
  upcoming: boolean;
}

export interface ManualState {
  on: boolean;
  entries: ManualEntry[];
  /** open units (cabins, tills, lanes) the organizer changed, per venue and place */
  units: Partial<Record<VenueId, Record<string, number>>>;
}

export interface ManualView {
  on: boolean;
  entries: ManualEntry[];
  places: Record<string, PlaceReading>;
  units: Record<string, number>;
}

export const MAX_ENTRIES = 2000;
export const STAGE_PREFIX = "stage:";
export const createManualState = (): ManualState => ({ on: true, entries: [], units: {} });

// ---------------------------------------------------------------------------------------------- places

export interface ManualPlace {
  id: string;
  name: string;
  group: PlaceGroup;
  measure: PlaceMeasure;
  x: number;
  y: number;
  zoneId: string;
  /** largest value the form accepts */
  cap: number;
  chips: [number, number][];
  facility?: Facility;
  capacity?: number;
}
export type PlaceGroup = "stage" | "gate" | "access" | "toilet" | "bar" | "food" | "shop" | "topup";
export const GROUP_ORDER: PlaceGroup[] = ["stage", "gate", "access", "toilet", "food", "shop", "bar", "topup"];

/**
 * Realistic ceiling (Mihai, 2026-12-12): even in the worst red case a festival line is about 20 min,
 * Golden Circle / VIP at most ~5 min. A place never takes more people in line than it serves in that time.
 */
export const MAX_WAIT_MIN = 20;
export const ACCESS_MAX_WAIT_MIN = 5;
export const maxWaitFor = (group: PlaceGroup) => group === "access" ? ACCESS_MAX_WAIT_MIN : MAX_WAIT_MIN;
const nice = (x: number) => x >= 200 ? Math.round(x / 50) * 50 : x >= 50 ? Math.round(x / 10) * 10 : Math.round(x / 5) * 5;
/** quick-pick ranges as shares of the place's ceiling: calm, short, medium, long, worst */
function queueChips(cap: number): [number, number][] {
  const steps = [0, 0.15, 0.35, 0.6, 0.85, 1].map((k) => k === 1 ? cap : nice(cap * k));
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < steps.length; i++) if (steps[i + 1]! > steps[i]!) out.push([steps[i]!, steps[i + 1]!]);
  return out;
}

export const groupOf = (f: Facility): PlaceGroup => f.kind === "gate" ? (f.ticketsAllowed ? "access" : "gate") : f.kind as PlaceGroup;

function stageChips(capacity: number): [number, number][] {
  const steps = [0.05, 0.15, 0.35, 0.6, 0.85, 1].map((k) => Math.round((capacity * k) / 500) * 500 || Math.round(capacity * k));
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < steps.length; i++) if (steps[i + 1]! > steps[i]!) out.push([steps[i]!, steps[i + 1]!]);
  return out;
}

/** Every place the organizer can enter data for, in the current venue. Parking and Fast Lane are left out. */
export function manualPlaces(venueId?: VenueId): ManualPlace[] {
  const layout = venueId ? VENUES[venueId] : { stages: STAGES, facilities: FACILITIES };
  const stages = layout.stages.map((s): ManualPlace => ({ id: STAGE_PREFIX + s.id, name: s.name, group: "stage", measure: "crowd", x: s.x, y: s.y, zoneId: s.zoneId, cap: Math.round(s.capacity * 1.2), chips: stageChips(s.capacity), capacity: s.capacity }));
  const facilities = layout.facilities.map((f): ManualPlace => { const g = groupOf(f) as Exclude<PlaceGroup, "stage">; const cap = Math.floor(f.servers * f.serviceRatePerServer * maxWaitFor(g)); return { id: f.id, name: f.short, group: g, measure: "queue", x: f.x, y: f.y, zoneId: f.zoneId, cap, chips: queueChips(cap), facility: f }; });
  return [...stages, ...facilities];
}
/** A place at the live venue, or at the given one (a participant can report from the other event's map). */
export const placeById = (id: string, venueId?: VenueId) => manualPlaces(venueId).find((p) => p.id === id);

// ---------------------------------------------------------------------------------------------- input

/**
 * Reads what people type: "200-500", "200 - 500", "1000", "1 000", "1.000", "1,000", "1k-5k", "2,5k", "200–500".
 * Returns null when it is not a count or a range of counts.
 */
export function parseCount(raw: string): number | null {
  let s = raw.trim().toLowerCase().replace(/\s+/g, "");
  if (!s) return null;
  let mult = 1;
  if (s.endsWith("k")) { mult = 1000; s = s.slice(0, -1); }
  if (mult === 1) {
    // thousands separators: 1.000 / 1,000 / 12.500
    if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, "");
  } else s = s.replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s) * mult;
  return Number.isFinite(n) ? Math.round(n) : null;
}

export function parseRange(raw: string): { min: number; max: number } | null {
  const parts = raw.split(/\s*(?:-|–|—|\.\.|to|pana la|până la)\s*/i).filter((x) => x.trim() !== "");
  if (raw.trim().startsWith("-")) return null;
  if (parts.length === 1) { const n = parseCount(parts[0]!); return n === null ? null : { min: n, max: n }; }
  if (parts.length !== 2) return null;
  const a = parseCount(parts[0]!), b = parseCount(parts[1]!);
  if (a === null || b === null) return null;
  return { min: Math.min(a, b), max: Math.max(a, b) };
}

export type EntryError = "unknown_place" | "not_a_number" | "negative" | "min_over_max" | "too_many" | "bad_time" | "full";
export interface EntryInput { placeId: string; min: number; max: number; t: number }

export function validateEntry(input: EntryInput, opts: { now: number; count: number }): EntryError | null {
  const place = placeById(input.placeId);
  if (!place) return "unknown_place";
  if (!Number.isFinite(input.min) || !Number.isFinite(input.max)) return "not_a_number";
  if (input.min < 0 || input.max < 0) return "negative";
  if (input.min > input.max) return "min_over_max";
  if (input.max > place.cap) return "too_many";
  if (!Number.isFinite(input.t) || input.t < 0 || input.t > 720) return "bad_time";
  if (opts.count >= MAX_ENTRIES) return "full";
  return null;
}

// ---------------------------------------------------------------------------------------------- maths

export function unitsFor(place: ManualPlace, units: Record<string, number>): number {
  return Math.max(1, units[place.id] ?? place.facility?.servers ?? 1);
}
/** people served per minute */
export function throughput(place: ManualPlace, units: Record<string, number>): number {
  return unitsFor(place, units) * (place.facility?.serviceRatePerServer ?? 1);
}
/** colours for a 0-20 min world: green under 5, yellow 5-10, red over 10 (worst ~20) */
export const statusForWaitMin = (w: number): FacilityStatus => w < 5 ? "ok" : w <= 10 ? "busy" : "critical";
/** stage fullness thresholds (share of capacity) mapped to the same three colours */
export const statusForCrowd = (people: number, capacity: number): FacilityStatus => people / capacity < 0.6 ? "ok" : people / capacity <= 0.9 ? "busy" : "critical";

/** Value of one place at minute t from its entries, or undefined when there is no data yet. */
export function valueAt(entries: ManualEntry[], t: number): { min: number; max: number; source: ManualSource | "mixed"; lastT: number; upcoming: boolean } | undefined {
  if (!entries.length) return undefined;
  const sorted = [...entries].sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));
  // same minute twice: the one entered last wins
  const before = sorted.filter((e) => e.t <= t), after = sorted.filter((e) => e.t > t);
  const prev = before.at(-1), next = after[0];
  if (!prev) return undefined;
  if (!next || next.t === prev.t) return { min: prev.min, max: prev.max, source: prev.source, lastT: prev.t, upcoming: !!next };
  const k = (t - prev.t) / (next.t - prev.t);
  return { min: Math.round(prev.min + (next.min - prev.min) * k), max: Math.round(prev.max + (next.max - prev.max) * k), source: prev.source === next.source ? prev.source : "mixed", lastT: prev.t, upcoming: true };
}

export function readPlace(place: ManualPlace, entries: ManualEntry[], t: number, units: Record<string, number>): PlaceReading | undefined {
  const mine = entries.filter((e) => e.placeId === place.id);
  const v = valueAt(mine, t);
  if (!v) return undefined;
  const mid = Math.round((v.min + v.max) / 2);
  const earlier = valueAt(mine, t - 10);
  const prevMid = earlier ? (earlier.min + earlier.max) / 2 : mid;
  const trend = mid > prevMid * 1.08 + 2 ? "up" : mid < prevMid * 0.92 - 2 ? "down" : "flat";
  if (place.measure === "crowd") return { placeId: place.id, measure: "crowd", min: v.min, max: v.max, mid, status: statusForCrowd(mid, place.capacity ?? 1), source: v.source, trend, lastT: v.lastT, upcoming: v.upcoming };
  const rate = throughput(place, units);
  // never more people in line than the place serves in MAX_WAIT_MIN (also keeps older saved scenarios realistic)
  const ceil = Math.floor(rate * maxWaitFor(place.group));
  if (v.max > ceil) { v.min = Math.min(v.min, ceil); v.max = ceil; }
  const midQ = Math.round((v.min + v.max) / 2);
  const round = (x: number) => Math.round(x * 10) / 10;
  const wait = { lo: round(v.min / rate), mid: round(midQ / rate), hi: round(v.max / rate) };
  return { placeId: place.id, measure: "queue", min: v.min, max: v.max, mid: midQ, wait, status: statusForWaitMin(wait.mid), source: v.source, trend, lastT: v.lastT, upcoming: v.upcoming };
}

export function readAll(state: ManualState, t: number, venueId: VenueId = VENUE_ID): Record<string, PlaceReading> {
  const entries = state.entries.filter((e) => e.venueId === venueId);
  const units = state.units[venueId] ?? {};
  const out: Record<string, PlaceReading> = {};
  for (const p of manualPlaces()) { const r = readPlace(p, entries, t, units); if (r) out[p.id] = r; }
  return out;
}

export function manualView(state: ManualState, t: number, venueId: VenueId = VENUE_ID): ManualView {
  return { on: state.on, entries: state.entries.filter((e) => e.venueId === venueId), places: readAll(state, t, venueId), units: { ...(state.units[venueId] ?? {}) } };
}

/** "~50 min" style middle, rounded the way people say it. */
export const roundWait = (w: number) => w < 1 ? 0 : w < 10 ? Math.round(w) : Math.round(w / 5) * 5;

// ---------------------------------------------------------------------------------------------- alternatives

export interface Alternative { from: string; to: string; toWait: number; fromWait: number; walkMin: number; room: number }
/** metres per map unit (estimate, same as the heat map) and walking speed at a festival */
const M_PER_UNIT = 0.5, WALK_M_PER_MIN = 60;

/**
 * A better place of the same kind for someone stuck at `fromId`: it must save at least 5 min including the walk, and
 * still have room before it turns yellow, so a pop-up never builds the next queue.
 */
export function alternativeFor(fromId: string, places: Record<string, PlaceReading>, units: Record<string, number>, sentTo: Record<string, number> = {}): Alternative | undefined {
  const from = placeById(fromId), r = places[fromId];
  if (!from?.facility || !r?.wait || r.status === "ok") return undefined;
  let best: Alternative | undefined;
  for (const p of manualPlaces()) {
    if (p.id === fromId || !p.facility || p.facility.kind !== from.facility.kind || groupOf(p.facility) !== groupOf(from.facility) || p.facility.ticketsAllowed) continue;
    const pr = places[p.id];
    if (!pr?.wait) continue; // no data there: we do not send people blind
    const walkMin = Math.hypot(p.x - from.x, p.y - from.y) * M_PER_UNIT / WALK_M_PER_MIN;
    const room = Math.floor(5 * throughput(p, units) - pr.mid - (sentTo[p.id] ?? 0));
    if (room <= 0 || pr.wait.mid + walkMin + 5 > r.wait.mid) continue;
    const alt = { from: fromId, to: p.id, toWait: pr.wait.mid, fromWait: r.wait.mid, walkMin: Math.round(walkMin), room };
    if (!best || alt.toWait + alt.walkMin < best.toWait + best.walkMin) best = alt;
  }
  return best;
}

// ---------------------------------------------------------------------------------------------- event buttons

export const EVENT_PEOPLE: Record<EventKind, Record<EventSize, [number, number]>> = {
  set_ended: { small: [2000, 5000], medium: [5000, 15000], big: [20000, 40000] },
  gates_open: { small: [1000, 3000], medium: [3000, 8000], big: [8000, 15000] },
  headliner_start: { small: [2000, 5000], medium: [5000, 15000], big: [20000, 40000] },
};
/** Estimates: share of the people the event moves who end up in each kind of line at its peak, split over the nearest N places. */
// tuned so Big peaks at ~12-20 min at the nearest toilets, Medium ~5-10 (yellow), Small stays green
const SET_ENDED_SHARE: { group: PlaceGroup; share: number; nearest: number }[] = [
  { group: "toilet", share: 0.009, nearest: 3 },
  { group: "bar", share: 0.008, nearest: 3 },
  { group: "food", share: 0.004, nearest: 2 },
  { group: "shop", share: 0.003, nearest: 1 },
  { group: "topup", share: 0.002, nearest: 1 },
];
/** minutes after the press -> share of the peak (queues build, peak, drain) */
const QUEUE_SHAPE: Record<EventKind, [number, number][]> = {
  set_ended: [[0, 0], [5, 0.6], [10, 1], [20, 0.45], [35, 0]],
  gates_open: [[0, 0], [5, 0.6], [15, 1], [30, 0.5], [45, 0]],
  headliner_start: [[0, 0], [3, 0.7], [5, 1], [15, 0.4], [25, 0]],
};

/** Headliner buttons: how full the stage gets (share of its capacity, min-max). Big = packed to the back. */
export const HEADLINER_FILL: Record<EventSize, [number, number]> = { small: [0.25, 0.4], medium: [0.5, 0.7], big: [0.85, 1] };
/** how long a headliner plays before its crowd spreads out (minutes) */
export const HEADLINER_SET_MIN = 60;

export interface EventInput { kind: EventKind; size: EventSize; anchorId: string; t: number }

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const near = (anchor: { x: number; y: number }, group: PlaceGroup, n: number) => manualPlaces().filter((p) => p.group === group && (group === "access" || !p.facility?.ticketsAllowed)).sort((a, b) => dist(a, anchor) - dist(b, anchor)).slice(0, n);

/** Entries one button press adds. They are forecasts on top of what each place shows now, and end back at that value. */
export function eventEntries(input: EventInput, state: ManualState, ids: () => string, venueId: VenueId = VENUE_ID): ManualEntry[] {
  const anchor = placeById(input.anchorId);
  if (!anchor) return [];
  const [pMin, pMax] = EVENT_PEOPLE[input.kind][input.size];
  const groupId = ids();
  const now = readAll(state, input.t, venueId);
  const out: ManualEntry[] = [];
  const add = (placeId: string, t: number, min: number, max: number, label: string) => out.push({ id: ids(), venueId, placeId, min: Math.max(0, Math.round(min)), max: Math.max(0, Math.round(max)), t: Math.round(t * 10) / 10, source: "button", groupId, groupLabel: label });
  const label = `${input.kind}|${input.size}|${input.anchorId}`;
  const wave = (place: ManualPlace, peakMin: number, peakMax: number, t0 = input.t, shape = QUEUE_SHAPE[input.kind]) => {
    const base = now[place.id], b0 = base?.min ?? 0, b1 = base?.max ?? 0;
    const cap = place.cap;
    for (const [dt, k] of shape) add(place.id, t0 + dt, Math.min(cap, b0 + peakMin * k), Math.min(cap, b1 + peakMax * k), label);
  };
  /** the crowd leaves the stage: it thins to a third in 15 min and lines build at the nearest toilets, bars, food, Lidl, top-up */
  const setEnds = (t: number, c0: number, c1: number) => {
    add(anchor.id, t, c0, c1, label);
    add(anchor.id, t + 15, c0 / 3, c1 / 3, label);
    for (const s of SET_ENDED_SHARE) {
      const places = near(anchor, s.group, s.nearest);
      for (const p of places) wave(p, (pMin * s.share) / places.length, (pMax * s.share) / places.length, t, QUEUE_SHAPE.set_ended);
    }
  };

  if (input.kind === "set_ended" && anchor.group === "stage") {
    const cur = now[anchor.id];
    setEnds(input.t, Math.min(anchor.cap, cur?.min ?? pMin * 1.3), Math.min(anchor.cap, cur?.max ?? pMax * 1.3));
  } else if (input.kind === "headliner_start" && anchor.group === "stage") {
    const cur = now[anchor.id];
    const cap = anchor.capacity ?? anchor.cap, [f0, f1] = HEADLINER_FILL[input.size];
    const full0 = Math.min(anchor.cap, Math.max(cur?.min ?? 0, cap * f0)), full1 = Math.min(anchor.cap, Math.max(cur?.max ?? 0, cap * f1));
    // the crowd that is already there (or ~a third of the full crowd) at the press, packed 20 min later
    add(anchor.id, input.t, Math.min(full0, cur?.min ?? full0 * 0.35), Math.min(full1, cur?.max ?? full1 * 0.35), label);
    add(anchor.id, input.t + 20, full0, full1, label);
    for (const p of near(anchor, "access", 2)) if (dist(p, anchor) < 400) wave(p, pMin * 0.002, pMax * 0.002);
    // the set plays out and ends by itself: the full crowd spreads to toilets, bars and food (Mihai: ~1 h after it starts)
    setEnds(input.t + HEADLINER_SET_MIN, full0, full1);
  } else if (input.kind === "gates_open" && (anchor.group === "gate" || anchor.group === "access")) {
    wave(anchor, pMin * 0.1, pMax * 0.1);
    // the Golden Circle / VIP accesses fill a little too (short lines, Mihai: at most ~5 min)
    if (anchor.group === "gate") for (const p of manualPlaces().filter((x) => x.group === "access")) wave(p, pMin * 0.006, pMax * 0.006);
  } else return [];
  return out;
}


// ---------------------------------------------------------------------------------------------- presumed cause

export interface PresumedCause { kind: EventKind | "headliner_ended" | "typed"; size?: EventSize; anchorId?: string; at: number }

/** Why a place looks the way it does at minute t: the button press behind its current values (or "typed" when only the organizer's own numbers explain it). A presumption from the inputs, not a fact. */
export function presumedCause(placeId: string, entries: ManualEntry[], t: number, venueId: VenueId = VENUE_ID): PresumedCause | null {
  const mine = entries.filter((e) => e.venueId === venueId && e.placeId === placeId && e.t <= t + 0.01);
  if (!mine.length) return null;
  const groups = new Map<string, ManualEntry[]>();
  for (const e of entries) if (e.venueId === venueId && e.groupId && e.source === "button") (groups.get(e.groupId) ?? groups.set(e.groupId, []).get(e.groupId)!).push(e);
  let best: { c: PresumedCause; start: number } | null = null;
  for (const all of groups.values()) {
    const here = all.filter((e) => e.placeId === placeId);
    if (!here.length) continue;
    const s = Math.min(...here.map((e) => e.t)), end = Math.max(...here.map((e) => e.t));
    if (t < s - 0.01 || t > end + 0.01) continue;
    const [kind, size, anchorId] = (all[0]!.groupLabel ?? "").split("|") as [EventKind, EventSize, string];
    const press = Math.min(...all.map((e) => e.t));
    const ended = kind === "headliner_start" && (placeId === anchorId ? t >= press + HEADLINER_SET_MIN - 0.01 : s >= press + HEADLINER_SET_MIN - 0.01);
    const c: PresumedCause = ended ? { kind: "headliner_ended", size, anchorId, at: press + HEADLINER_SET_MIN } : { kind, size, anchorId, at: press };
    if (!best || s >= best.start) best = { c, start: s };
  }
  if (best) return best.c;
  const lastTyped = mine.filter((e) => e.source === "typed").sort((a, b) => b.t - a.t)[0];
  return lastTyped ? { kind: "typed", at: lastTyped.t } : null;
}
