/**
 * Raport (/ops/raport): every number on the page, worked out from the organizer's own entries, the event buttons
 * they pressed and the crowd reports. Plain arithmetic only, no scores.
 *
 * Rules (Mihai, 2026-12-12):
 *   - a minute with no data is "no data" (null), never 0;
 *   - people stay ranges (lo / mid / hi), waits too;
 *   - participant reports count as data only from REPORT_DATA_MIN_PHONES different phones per place; staff reports and
 *     organizer confirmations count at once.
 */
import { ZONES } from "../venue";
import { HEADLINER_SET_MIN, manualPlaces, readPlace, type EventKind, type EventSize, type ManualEntry, type ManualPlace, type PlaceGroup } from "./manual";
import { agrees, bandForWait, levelOfKind, type ConfirmedBy, type ReportKind, type ReportStatus } from "./crowdReports";

/** festival minutes between samples */
export const STEP = 1;
/** minutes per column in the wait grid */
export const BUCKET = 15;
export const RED_MIN = 10;
export const GREEN_MAX = 5;
/** participant reports count as data from this many different phones at one place (same as the privacy rule) */
export const REPORT_DATA_MIN_PHONES = 10;

export interface R3 { lo: number; mid: number; hi: number }
export interface Range { from: number; to: number }

export interface PlaceSeries {
  place: ManualPlace;
  /** queue places: wait in minutes per sample; null = no data */
  wait: (R3 | null)[];
  /** people (in line, or present at a stage) per sample; null = no data */
  people: (R3 | null)[];
}

export interface RaportEvent {
  groupId: string;
  kind: EventKind | "headliner_ended";
  size: EventSize;
  anchorId: string;
  t: number;
}

export interface EventImpact extends RaportEvent {
  /** queue places the button moved */
  places: { id: string; name: string; peak: number; peakT: number }[];
  worst?: { id: string; name: string; peak: number; peakT: number };
  /** first minute after the worst peak with the wait under 5 min; null = not yet (or no data after) */
  backUnder5: number | null;
}

export interface PlaceStat {
  id: string;
  name: string;
  group: PlaceGroup;
  zoneId: string;
  measure: "queue" | "crowd";
  /** minutes with data in range */
  dataMin: number;
  peakWait?: R3 & { t: number };
  avgWait?: number;
  redMin: number;
  peakPeople?: R3 & { t: number };
  avgPeople?: number;
  /** wait per BUCKET-minute column: average of the minutes with data, null = none */
  buckets: (R3 | null)[];
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const avg3 = (xs: R3[]): R3 => ({ lo: xs.reduce((a, x) => a + x.lo, 0) / xs.length, mid: xs.reduce((a, x) => a + x.mid, 0) / xs.length, hi: xs.reduce((a, x) => a + x.hi, 0) / xs.length });
const sum3 = (xs: R3[]): R3 => ({ lo: xs.reduce((a, x) => a + x.lo, 0), mid: xs.reduce((a, x) => a + x.mid, 0), hi: xs.reduce((a, x) => a + x.hi, 0) });
export const hourOf = (t: number) => Math.floor((18 * 60 + t) / 60) % 24;
/** festival minute where the clock hour containing t starts */
export const hourStart = (t: number) => Math.floor((18 * 60 + t) / 60) * 60 - 18 * 60;

// ------------------------------------------------------------------------------------------------ base series

export interface RaportBase {
  /** whole evening with data: first entry .. max(now, last entry) */
  t0: number;
  t1: number;
  now: number;
  times: number[];
  series: PlaceSeries[];
  events: RaportEvent[];
  /** places the venue has (with or without data) */
  placeCount: number;
  /** button group -> places it wrote entries for */
  touched: Map<string, Set<string>>;
}

/** Samples every place minute by minute over the evening. Entries must already be this venue's. */
export function raportBase(entries: ManualEntry[], units: Record<string, number>, now: number): RaportBase | null {
  const places = manualPlaces();
  if (!entries.length) return null;
  const t0 = Math.floor(Math.min(...entries.map((e) => e.t)));
  const t1 = Math.max(t0 + STEP, Math.ceil(Math.max(now, ...entries.map((e) => e.t))));
  const times: number[] = [];
  for (let t = t0; t <= t1 + 1e-9; t += STEP) times.push(t);
  const byPlace = new Map<string, ManualEntry[]>();
  for (const e of entries) (byPlace.get(e.placeId) ?? byPlace.set(e.placeId, []).get(e.placeId)!).push(e);
  const series: PlaceSeries[] = [];
  for (const p of places) {
    const mine = byPlace.get(p.id);
    if (!mine) continue;
    const wait: (R3 | null)[] = [], people: (R3 | null)[] = [];
    for (const t of times) {
      const r = readPlace(p, mine, t, units);
      people.push(r ? { lo: r.min, mid: (r.min + r.max) / 2, hi: r.max } : null);
      wait.push(r?.wait ? { lo: r.wait.lo, mid: r.wait.mid, hi: r.wait.hi } : null);
    }
    series.push({ place: p, wait, people });
  }
  const touched = new Map<string, Set<string>>();
  for (const e of entries) if (e.groupId) (touched.get(e.groupId) ?? touched.set(e.groupId, new Set()).get(e.groupId)!).add(e.placeId);
  return { t0, t1, now, times, series, events: eventsOf(entries), placeCount: places.length, touched };
}

/** Button presses (one per group), plus the moment a headliner's set ends by itself. */
export function eventsOf(entries: ManualEntry[]): RaportEvent[] {
  const groups = new Map<string, ManualEntry[]>();
  for (const e of entries) if (e.source === "button" && e.groupId) (groups.get(e.groupId) ?? groups.set(e.groupId, []).get(e.groupId)!).push(e);
  const out: RaportEvent[] = [];
  for (const [groupId, all] of groups) {
    const [kind, size, anchorId] = (all[0]!.groupLabel ?? "").split("|") as [EventKind, EventSize, string];
    if (!kind || !anchorId) continue;
    const t = Math.min(...all.map((e) => e.t));
    out.push({ groupId, kind, size, anchorId, t });
    if (kind === "headliner_start") out.push({ groupId, kind: "headliner_ended", size, anchorId, t: t + HEADLINER_SET_MIN });
  }
  return out.sort((a, b) => a.t - b.t);
}

// ------------------------------------------------------------------------------------------------ organizers

export interface OrganizerStats {
  range: Range;
  /** indexes into base.times inside the range */
  idx: number[];
  places: PlaceStat[];
  longest?: { id: string; name: string; wait: R3; t: number };
  busiest?: { id: string; name: string; people: R3; t: number };
  /** queue places that went over 10 min / queue places with data */
  red: { n: number; of: number };
  /** average wait over every queue place and minute with data */
  avgWait?: number;
  coverage: { withData: number; of: number };
  /** longest wait anywhere, per minute in range */
  maxWait: ({ wait: R3; id: string } | null)[];
  stages: { id: string; name: string; capacity: number; people: (R3 | null)[]; peak?: R3 & { t: number } }[];
  /** per type: average and longest wait per minute */
  byGroup: { group: PlaceGroup; places: number; avg: (number | null)[]; max: (number | null)[]; peak?: { v: number; t: number }; mean?: number }[];
  bucketStarts: number[];
  events: EventImpact[];
}

const QUEUE_GROUP_ORDER: PlaceGroup[] = ["toilet", "food", "bar", "shop", "topup", "gate", "access"];

export function organizerStats(base: RaportBase, range: Range): OrganizerStats {
  const idx = base.times.map((t, i) => [t, i] as const).filter(([t]) => t >= range.from - 1e-9 && t <= range.to + 1e-9).map(([, i]) => i);
  const bucketStarts: number[] = [];
  for (let t = range.from; t <= range.to; t += BUCKET) bucketStarts.push(t);
  const places: PlaceStat[] = [];
  let waitSum = 0, waitN = 0;
  for (const s of base.series) {
    const p = s.place;
    const st: PlaceStat = { id: p.id, name: p.name, group: p.group, zoneId: p.zoneId, measure: p.measure, dataMin: 0, redMin: 0, buckets: bucketStarts.map(() => null) };
    const bucketVals: R3[][] = bucketStarts.map(() => []);
    let pSum = 0, pN = 0, wSum = 0, wN = 0;
    for (const i of idx) {
      const t = base.times[i]!, pe = s.people[i], w = s.wait[i];
      if (pe) {
        st.dataMin += STEP; pSum += pe.mid; pN++;
        if (!st.peakPeople || pe.mid > st.peakPeople.mid) st.peakPeople = { ...pe, t };
      }
      if (w) {
        wSum += w.mid; wN++;
        if (!st.peakWait || w.mid > st.peakWait.mid) st.peakWait = { ...w, t };
        if (w.mid > RED_MIN) st.redMin += STEP;
        const b = Math.min(bucketStarts.length - 1, Math.floor((t - range.from) / BUCKET));
        if (b >= 0) bucketVals[b]!.push(w);
      }
    }
    if (pN) st.avgPeople = pSum / pN;
    if (wN) { st.avgWait = wSum / wN; waitSum += wSum; waitN += wN; }
    st.buckets = bucketVals.map((v) => v.length ? avg3(v) : null);
    if (st.dataMin > 0) places.push(st);
  }
  const queues = places.filter((p) => p.measure === "queue" && p.peakWait);
  const longestP = [...queues].sort((a, b) => b.peakWait!.mid - a.peakWait!.mid)[0];
  const maxWait = idx.map((i) => {
    let best: { wait: R3; id: string } | null = null;
    for (const s of base.series) { const w = s.wait[i]; if (w && (!best || w.mid > best.wait.mid)) best = { wait: w, id: s.place.id }; }
    return best;
  });
  const stages = base.series.filter((s) => s.place.measure === "crowd").map((s) => {
    const people = idx.map((i) => s.people[i] ?? null);
    let peak: (R3 & { t: number }) | undefined;
    idx.forEach((i, k) => { const v = people[k]; if (v && (!peak || v.mid > peak.mid)) peak = { ...v, t: base.times[i]! }; });
    return { id: s.place.id, name: s.place.name, capacity: s.place.capacity ?? s.place.cap, people, peak };
  }).filter((s) => s.peak);
  const busiestS = [...stages].sort((a, b) => b.peak!.mid - a.peak!.mid)[0];
  const byGroup = QUEUE_GROUP_ORDER.map((group) => {
    const ss = base.series.filter((s) => s.place.group === group);
    const avg: (number | null)[] = [], max: (number | null)[] = [];
    let peak: { v: number; t: number } | undefined, sum = 0, n = 0;
    for (const i of idx) {
      const ws = ss.map((s) => s.wait[i]).filter((w): w is R3 => !!w).map((w) => w.mid);
      if (!ws.length) { avg.push(null); max.push(null); continue; }
      const a = ws.reduce((x, y) => x + y, 0) / ws.length, m = Math.max(...ws);
      avg.push(a); max.push(m); sum += a; n++;
      if (!peak || m > peak.v) peak = { v: m, t: base.times[i]! };
    }
    return { group, places: ss.length, avg, max, peak, mean: n ? sum / n : undefined };
  }).filter((g) => g.peak);
  return {
    range, idx, places,
    longest: longestP ? { id: longestP.id, name: longestP.name, wait: longestP.peakWait!, t: longestP.peakWait!.t } : undefined,
    busiest: busiestS ? { id: busiestS.id, name: busiestS.name, people: busiestS.peak!, t: busiestS.peak!.t } : undefined,
    red: { n: queues.filter((q) => q.peakWait!.mid > RED_MIN).length, of: queues.length },
    avgWait: waitN ? waitSum / waitN : undefined,
    coverage: { withData: places.length, of: base.placeCount },
    maxWait, stages, byGroup, bucketStarts,
    events: eventImpacts(base, range),
  };
}

/** What each button press did: the queue places it moved, the worst peak, and when that place was back under 5 min. */
export function eventImpacts(base: RaportBase, range: Range): EventImpact[] {
  const out: EventImpact[] = [];
  for (const ev of base.events) {
    if (ev.t < range.from - 1e-9 || ev.t > range.to + 1e-9) continue;
    if (ev.kind === "headliner_start") continue; // its crowd effect shows when the set ends
    // the window the button's forecast covers: from the press (or the set's end) for ~45 min
    const from = ev.t, to = ev.t + 45;
    const places: EventImpact["places"] = [];
    for (const s of base.series) {
      if (s.place.measure !== "queue") continue;
      // only places this button wrote entries for
      if (!base.touched.get(ev.groupId)?.has(s.place.id)) continue;
      let peak = -1, peakT = from;
      base.times.forEach((t, i) => { const w = s.wait[i]; if (t >= from && t <= to && w && w.mid > peak) { peak = w.mid; peakT = t; } });
      if (peak >= 0) places.push({ id: s.place.id, name: s.place.name, peak: r1(peak), peakT });
    }
    places.sort((a, b) => b.peak - a.peak);
    const worst = places[0];
    let backUnder5: number | null = null;
    if (worst) {
      const s = base.series.find((x) => x.place.id === worst.id)!;
      for (let i = 0; i < base.times.length; i++) { const t = base.times[i]!, w = s.wait[i]; if (t > worst.peakT && w && w.mid < GREEN_MAX) { backUnder5 = t; break; } }
      if (worst.peak < GREEN_MAX) backUnder5 = worst.peakT;
    }
    out.push({ ...ev, places, worst, backUnder5 });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ partners

export interface Partner { id: string; name: string; placeIds: string[]; kind: "brand" | "bar" }

/** Brands with their own place on the site. Lidl = the store and the Lidl bar. */
export function partnersFor(): Partner[] {
  const ids = new Set(manualPlaces().map((p) => p.id));
  const brands: Partner[] = [
    { id: "lidl", name: "Lidl", placeIds: ["shop_lidl", "bar_lidl"], kind: "brand" },
    { id: "kfc", name: "KFC", placeIds: ["food_kfc"], kind: "brand" },
    { id: "tacobell", name: "Taco Bell", placeIds: ["food_tacobell"], kind: "brand" },
    { id: "dominos", name: "Domino's", placeIds: ["food_dominos"], kind: "brand" },
    { id: "pizzamafia", name: "Pizza Mafia", placeIds: ["food_pizzamafia"], kind: "brand" },
    { id: "lamici", name: "La Mici", placeIds: ["food_lamici"], kind: "brand" },
    { id: "shaorma", name: "Shaormeria Băneasa", placeIds: ["food_shaorma"], kind: "brand" },
  ];
  const bars: Partner[] = manualPlaces().filter((p) => p.group === "bar" && p.id !== "bar_lidl").map((p) => ({ id: p.id, name: p.name, placeIds: [p.id], kind: "bar" }));
  return [...brands, ...bars].map((p) => ({ ...p, placeIds: p.placeIds.filter((id) => ids.has(id)) })).filter((p) => p.placeIds.length);
}

export interface HourRow {
  /** festival minute where the hour starts */
  t: number;
  hour: number;
  /** people in line at the partner: average over minutes with data */
  people: R3 | null;
  wait: number | null;
  dataMin: number;
  /** people in the partner's area (stages + lines there), average over minutes with data */
  area: { total: number; stages: number; lines: number } | null;
}

export interface PartnerStats {
  partner: Partner;
  zoneId: string;
  hasData: boolean;
  /** summed people in line per minute (null = none of its places has data) */
  people: (R3 | null)[];
  /** per place wait per minute */
  waits: { id: string; name: string; wait: (R3 | null)[] }[];
  /** festival-wide average wait per minute */
  festivalAvg: (number | null)[];
  peak?: R3 & { t: number };
  avgWait?: number;
  maxWait?: { v: number; t: number; name: string };
  busiestHour?: HourRow;
  hours: HourRow[];
  compare: { here?: number; area?: number; festival?: number };
  /** hours with traffic in the area and a short line here (wait under 5), most traffic first */
  promoHours: HourRow[];
}

export function partnerStats(base: RaportBase, partner: Partner, range: Range): PartnerStats {
  const idx = base.times.map((t, i) => [t, i] as const).filter(([t]) => t >= range.from - 1e-9 && t <= range.to + 1e-9).map(([, i]) => i);
  const mine = base.series.filter((s) => partner.placeIds.includes(s.place.id));
  const zoneId = manualPlaces().find((p) => p.id === partner.placeIds[0])?.zoneId ?? "";
  const people = idx.map((i) => { const v = mine.map((s) => s.people[i]).filter((x): x is R3 => !!x); return v.length ? sum3(v) : null; });
  const waits = partner.placeIds.map((id) => { const s = mine.find((x) => x.place.id === id); return { id, name: s?.place.name ?? manualPlaces().find((p) => p.id === id)?.name ?? id, wait: idx.map((i) => s?.wait[i] ?? null) }; });
  const queueSeries = base.series.filter((s) => s.place.measure === "queue");
  const festivalAvg = idx.map((i) => { const v = queueSeries.map((s) => s.wait[i]).filter((x): x is R3 => !!x); return v.length ? v.reduce((a, x) => a + x.mid, 0) / v.length : null; });
  let peak: (R3 & { t: number }) | undefined;
  people.forEach((v, k) => { if (v && (!peak || v.mid > peak.mid)) peak = { ...v, t: base.times[idx[k]!]! }; });
  const meanWait = (ss: PlaceSeries[]) => { let s = 0, n = 0; for (const x of ss) for (const i of idx) { const w = x.wait[i]; if (w) { s += w.mid; n++; } } return n ? s / n : undefined; };
  let maxWait: PartnerStats["maxWait"];
  for (const s of mine) idx.forEach((i) => { const w = s.wait[i]; if (w && (!maxWait || w.mid > maxWait.v)) maxWait = { v: w.mid, t: base.times[i]!, name: s.place.name }; });
  // hours
  const areaSeries = base.series.filter((s) => s.place.zoneId === zoneId);
  const hours: HourRow[] = [];
  for (let h = hourStart(range.from); h <= range.to; h += 60) {
    const hi = idx.filter((i) => base.times[i]! >= h && base.times[i]! < h + 60 && base.times[i]! >= range.from && base.times[i]! <= range.to);
    const pv: R3[] = [], wv: number[] = [];
    const av: { total: number; stages: number; lines: number }[] = [];
    for (const i of hi) {
      const ps = mine.map((s) => s.people[i]).filter((x): x is R3 => !!x);
      if (ps.length) pv.push(sum3(ps));
      for (const s of mine) { const w = s.wait[i]; if (w) wv.push(w.mid); }
      let stages = 0, lines = 0, any = false;
      for (const s of areaSeries) { const p = s.people[i]; if (!p) continue; any = true; if (s.place.measure === "crowd") stages += p.mid; else lines += p.mid; }
      if (any) av.push({ total: stages + lines, stages, lines });
    }
    hours.push({
      t: h, hour: hourOf(h), dataMin: pv.length * STEP,
      people: pv.length ? avg3(pv) : null,
      wait: wv.length ? wv.reduce((a, x) => a + x, 0) / wv.length : null,
      area: av.length ? { total: av.reduce((a, x) => a + x.total, 0) / av.length, stages: av.reduce((a, x) => a + x.stages, 0) / av.length, lines: av.reduce((a, x) => a + x.lines, 0) / av.length } : null,
    });
  }
  const busiestHour = [...hours].filter((h) => h.people).sort((a, b) => b.people!.mid - a.people!.mid)[0];
  const areaOthers = queueSeries.filter((s) => s.place.zoneId === zoneId && !partner.placeIds.includes(s.place.id));
  const promoHours = hours.filter((h) => h.area && h.wait !== null && h.wait < GREEN_MAX).sort((a, b) => b.area!.total - a.area!.total).slice(0, 3);
  return {
    partner, zoneId, hasData: mine.length > 0 && people.some(Boolean), people, waits, festivalAvg, peak,
    avgWait: meanWait(mine), maxWait, busiestHour, hours,
    compare: { here: meanWait(mine), area: meanWait(areaOthers), festival: meanWait(queueSeries) },
    promoHours,
  };
}

export interface StandSpot { zoneId: string; points: number; perPoint: number; traffic: number | null }
/** Areas ranked by people waiting at food, bars and the shop per service point there (average over minutes with data). */
export function standSpots(base: RaportBase, range: Range): StandSpot[] {
  const idx = base.times.map((t, i) => [t, i] as const).filter(([t]) => t >= range.from - 1e-9 && t <= range.to + 1e-9).map(([, i]) => i);
  const service = (g: PlaceGroup) => g === "food" || g === "bar" || g === "shop";
  return ZONES.map((z) => {
    const points = manualPlaces().filter((p) => p.zoneId === z.id && service(p.group)).length;
    const ss = base.series.filter((s) => s.place.zoneId === z.id && service(s.place.group));
    const all = base.series.filter((s) => s.place.zoneId === z.id);
    let sum = 0, n = 0, tSum = 0, tN = 0;
    for (const i of idx) {
      const v = ss.map((s) => s.people[i]).filter((x): x is R3 => !!x);
      if (v.length) { sum += v.reduce((a, x) => a + x.mid, 0); n++; }
      const a = all.map((s) => s.people[i]).filter((x): x is R3 => !!x);
      if (a.length) { tSum += a.reduce((x, y) => x + y.mid, 0); tN++; }
    }
    return { zoneId: z.id, points, perPoint: n && points ? sum / n / points : 0, traffic: tN ? tSum / tN : null };
  }).filter((z) => z.perPoint > 0).sort((a, b) => b.perPoint - a.perPoint);
}

// ------------------------------------------------------------------------------------------------ reports

/** One crowd report as /ops gets it for the Raport: no device id, only a per-snapshot phone number. */
export interface RaportReportRow { phone: number; staff: boolean; placeId: string; kind: ReportKind; t: number; status: ReportStatus; by?: ConfirmedBy }

export interface ReportPlace { placeId: string; phones: number; staff: number; confirmedByOrganizer: number; total: number; kinds: Partial<Record<ReportKind, number>>; top: ReportKind; counts: boolean; lastT: number }
export interface ReportStats {
  total: number;
  phones: number;
  staff: number;
  confirmed: number;
  /** participant queue reports made where the organizer had data at that minute, and how many agreed with it */
  queueReports: number;
  matchedData: number;
  byKind: { kind: ReportKind; total: number; confirmed: number }[];
  places: ReportPlace[];
}

/** `waitAt` gives the organizer's wait (min) at a place and minute, undefined when there was no data. */
export function reportStats(rows: RaportReportRow[], range?: Range, waitAt?: (placeId: string, t: number) => number | undefined): ReportStats {
  const rs = rows.filter((r) => r.status !== "dismissed" && (!range || (r.t >= range.from - 1e-9 && r.t <= range.to + 1e-9)));
  const kinds = new Map<ReportKind, { total: number; confirmed: number }>();
  const byPlace = new Map<string, { phones: Set<number>; staff: number; org: number; total: number; kinds: Partial<Record<ReportKind, number>>; lastT: number }>();
  for (const r of rs) {
    const k = kinds.get(r.kind) ?? { total: 0, confirmed: 0 }; kinds.set(r.kind, k); k.total++; if (r.status === "confirmed") k.confirmed++;
    const p = byPlace.get(r.placeId) ?? { phones: new Set<number>(), staff: 0, org: 0, total: 0, kinds: {}, lastT: r.t }; byPlace.set(r.placeId, p);
    p.total++; p.lastT = Math.max(p.lastT, r.t); p.kinds[r.kind] = (p.kinds[r.kind] ?? 0) + 1;
    if (r.staff) p.staff++; else { p.phones.add(r.phone); if (r.status === "confirmed" && r.by === "staff") p.org++; }
  }
  const participant = rs.filter((r) => !r.staff);
  const checked = participant.flatMap((r) => { const level = levelOfKind(r.kind), w = level ? waitAt?.(r.placeId, r.t) : undefined; return level && w !== undefined ? [agrees(level, { band: bandForWait(w), waitMin: w })] : []; });
  const places: ReportPlace[] = [...byPlace.entries()].map(([placeId, p]) => {
    const top = (Object.entries(p.kinds).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "queue_m") as ReportKind;
    return { placeId, phones: p.phones.size, staff: p.staff, confirmedByOrganizer: p.org, total: p.total, kinds: p.kinds, top, counts: p.phones.size >= REPORT_DATA_MIN_PHONES || p.staff > 0 || p.org > 0, lastT: p.lastT };
  }).sort((a, b) => Number(b.counts) - Number(a.counts) || b.phones - a.phones || b.total - a.total);
  return {
    total: rs.length,
    phones: new Set(participant.map((r) => r.phone)).size,
    staff: rs.filter((r) => r.staff).length,
    confirmed: rs.filter((r) => r.status === "confirmed").length,
    queueReports: checked.length,
    matchedData: checked.filter(Boolean).length,
    byKind: [...kinds.entries()].map(([kind, v]) => ({ kind, ...v })).sort((a, b) => b.total - a.total),
    places,
  };
}
