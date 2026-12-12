/**
 * "People flow" view: the crowd drawn as dots that stream between places, like traffic on a navigation app.
 *
 * Nothing here invents people. Every dot comes from a number the model already has:
 *  - standing dots = people at a stage (the organizer's entry, or the schedule in simulation) and people in line
 *    at a service point (the entry, or the live queue), 1 dot ≈ `perDot` people;
 *  - moving dots = a mass balance of how those numbers change. A line that grows by 10 people a minute while it
 *    serves 6 a minute has 16 people a minute walking to it; a stage that drops from 40 000 to 13 000 in 15 minutes
 *    sends 1 800 people a minute away. Who goes where is matched by distance (a gravity model): people walk to the
 *    nearest places that need them. Routes follow the alleys of the real grounds (shared/map/nav.ts, A* on a grid
 *    traced from the official map), and walking times use that path length. They are not GPS tracks.
 *
 * Privacy: this is an aggregate picture. No phone, bracelet or person is ever drawn; a dot is a share of a count.
 * Waze-style reports never create a headcount, so a place known only from reports pulses in its colour, with no dots.
 */
import type { Facility, FacilityStatus, LineupSlot } from "../types";
import { FACILITIES, STAGES, VENUE_ID } from "../venue";
import { gateOutside, walkDistance } from "../map/nav";
import { STAGE_CROWD, METERS_PER_UNIT, stagePeople } from "./density";
import { STAGE_PREFIX, manualPlaces, readPlace, statusForCrowd, type ManualEntry, type ManualPlace, type PlaceReading } from "./manual";

export type FlowNodeKind = "stage" | "queue" | "gate";

export interface FlowNode {
  /** facility id, or the stage id */
  id: string;
  kind: FlowNodeKind;
  x: number;
  y: number;
  /** people there now: crowd at a stage, people in line at a service point / gate (0 when only reports) */
  people: number;
  /** change of `people` per minute (+ filling, - emptying) */
  ratePerMin: number;
  /** people per minute leaving the line because they were served (queues and gates) */
  servedPerMin: number;
  status: FacilityStatus;
  capacity?: number;
  /** status known only from Waze-style reports: pulse, no dots */
  fromReports?: boolean;
  /** Golden Circle / VIP access, VIP toilets... */
  restricted?: boolean;
}

export type FlowRouteKind = "to_line" | "to_stage" | "enter" | "leave" | "arrive";
export interface FlowEnd { id: string; x: number; y: number }
export interface FlowRoute {
  id: string;
  from: FlowEnd;
  to: FlowEnd;
  kind: FlowRouteKind;
  perMin: number;
  /** walking time along the alleys, minutes */
  walkMin: number;
  /** people on the way right now = perMin x walkMin */
  walking: number;
  /** colour of where they go */
  toStatus: FacilityStatus | "neutral";
}

export interface FlowModel {
  nodes: FlowNode[];
  routes: FlowRoute[];
  /** 1 dot ≈ perDot people (same scale for standing and moving dots) */
  perDot: number;
  standing: number;
  walking: number;
  /** true when no place has a headcount yet (manual mode, nothing entered) */
  empty: boolean;
}

/** walking speed in a festival crowd (estimate) */
export const WALK_M_PER_MIN = 60;
/** how far people are willing to walk for a line before a nearer one wins (map units, ~130 m) */
const GRAVITY_L = 260;
/** routes under this many people per minute are dropped (noise) */
const MIN_PER_MIN = 0.5;
const MAX_ROUTES = 80;
/** rough number of dots on screen: enough to read as a crowd, few enough to stay suggestive and light */
export const TARGET_DOTS = 1200;
const DOT_STEPS = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
export const walkMinutes = (d: number) => (d * METERS_PER_UNIT) / WALK_M_PER_MIN;

/** Where the people of a stage stand (centre of its crowd), so streams start from the crowd, not the stage roof. */
export function crowdCentre(stageId: string, x: number, y: number) {
  const s = STAGE_CROWD[stageId] ?? { dx: 0, dy: 20 };
  return { x: x + s.dx * 0.7, y: y + s.dy * 0.7 };
}

/** The street side of an entrance: people queue up outside and walk in from there. */
export function outsideOf(g: { id?: string; x: number; y: number }) {
  const known = g.id ? gateOutside(g.id) : undefined;
  if (known) return known;
  const cx = 1330, cy = 600, d = Math.hypot(g.x - cx, g.y - cy) || 1;
  return { x: g.x + ((g.x - cx) / d) * 120, y: g.y + ((g.y - cy) / d) * 120 };
}

export function perDotFor(people: number) {
  const raw = people / TARGET_DOTS;
  return DOT_STEPS.find((s) => s >= raw) ?? DOT_STEPS.at(-1)!;
}

// ---------------------------------------------------------------------------------------------- nodes

type LiveFacility = { id: string; waitMin: number; status: FacilityStatus; queue?: number; noData?: boolean };

export interface FlowInput {
  /** festival minute */
  t: number;
  facilities: LiveFacility[];
  lineup: LineupSlot[];
  /** manual data mode readings (ops and phone) */
  manual?: Record<string, PlaceReading>;
  /** manual entries (ops): exact rates from the timeline */
  entries?: ManualEntry[];
  units?: Record<string, number>;
  /** fallback for rates when there are no entries (phone): headcounts seen a little earlier */
  prev?: { t: number; people: Record<string, number> };
}

const throughputOf = (f: Facility, units?: Record<string, number>) => Math.max(1, units?.[f.id] ?? f.servers) * f.serviceRatePerServer;
const RATE_DT = 2;

export function flowNodes(input: FlowInput): FlowNode[] {
  const { t, manual, entries } = input;
  const places = entries ? new Map<string, ManualPlace>(manualPlaces().map((p) => [p.id, p])) : undefined;
  const earlier = (placeId: string): number | undefined => {
    if (entries && places) {
      const p = places.get(placeId); if (!p) return undefined;
      const r = readPlace(p, entries, t - RATE_DT, input.units ?? {});
      return r ? r.mid : 0;
    }
    return undefined;
  };
  const rateFrom = (id: string, placeId: string, now: number, simEarlier?: number) => {
    const e = earlier(placeId);
    if (e !== undefined) return (now - e) / RATE_DT;
    if (simEarlier !== undefined) return (now - simEarlier) / RATE_DT;
    const p = input.prev; if (p && p.people[id] !== undefined && t - p.t >= 0.25) return (now - p.people[id]!) / (t - p.t);
    return 0;
  };
  const out: FlowNode[] = [];
  for (const s of STAGES) {
    let people: number, rate: number, fromReports = false, status: FacilityStatus;
    if (manual) {
      const r = manual[STAGE_PREFIX + s.id];
      if (!r) continue;
      fromReports = r.source === "reports";
      people = fromReports ? 0 : r.mid;
      status = r.status;
      rate = fromReports ? 0 : rateFrom(s.id, STAGE_PREFIX + s.id, people);
    } else {
      people = Math.round(stagePeople(input.lineup, s.id, t));
      rate = rateFrom(s.id, STAGE_PREFIX + s.id, people, stagePeople(input.lineup, s.id, t - RATE_DT));
      status = statusForCrowd(people, s.capacity);
    }
    const c = crowdCentre(s.id, s.x, s.y);
    out.push({ id: s.id, kind: "stage", x: c.x, y: c.y, people, ratePerMin: rate, servedPerMin: 0, status, capacity: s.capacity, fromReports });
  }
  const live = new Map(input.facilities.map((f) => [f.id, f]));
  for (const f of FACILITIES) {
    const st = live.get(f.id);
    const r = manual?.[f.id];
    if (manual ? !r : !st || st.noData) continue;
    const fromReports = r?.source === "reports";
    const tp = throughputOf(f, input.units);
    const people = fromReports ? 0 : r ? r.mid : Math.round(st!.queue ?? st!.waitMin * tp);
    const status = r?.status ?? st!.status;
    const rate = fromReports ? 0 : rateFrom(f.id, f.id, people);
    const served = people > 0 ? Math.min(tp, people + Math.max(0, rate)) : 0;
    const gate = f.kind === "gate" && !f.ticketsAllowed;
    out.push({ id: f.id, kind: gate ? "gate" : "queue", x: f.x, y: f.y, people, ratePerMin: rate, servedPerMin: served, status, fromReports, restricted: !!f.ticketsAllowed });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------- matching

interface Pool { id: string; x: number; y: number; left: number; kind: "stage_leaving" | "served" | "entered" }

/**
 * Mass balance + gravity matching. Arrivals a place needs are taken from the people who are free to move
 * (leaving a stage, just served, just entered), nearest first; what is still missing comes from the crowds
 * standing at the stages (people step out of the crowd to queue). People left over go back to a crowd, or
 * head for the exits when a stage empties.
 */
export function computeFlows(nodes: FlowNode[]): FlowModel {
  const flows = new Map<string, FlowRoute>();
  const statusOf = new Map(nodes.map((n) => [n.id, n.status]));
  const add = (from: FlowEnd, to: FlowEnd, perMin: number, kind: FlowRouteKind, toStatus: FlowRoute["toStatus"]) => {
    if (!(perMin > 0) || from.id === to.id) return;
    const key = `${from.id}>${to.id}`;
    const cur = flows.get(key);
    if (cur) { cur.perMin += perMin; return; }
    const walkMin = walkMinutes(walkDistance(VENUE_ID, from, to));
    flows.set(key, { id: key, from, to, kind, perMin, walkMin, walking: 0, toStatus });
  };
  const end = (n: { id: string; x: number; y: number }): FlowEnd => ({ id: n.id, x: n.x, y: n.y });

  const pools: Pool[] = [];
  for (const n of nodes) {
    if (n.fromReports) continue;
    if (n.kind === "stage" && n.ratePerMin < 0) pools.push({ id: n.id, x: n.x, y: n.y, left: -n.ratePerMin, kind: "stage_leaving" });
    if (n.kind === "queue" && n.servedPerMin > 0) pools.push({ id: n.id, x: n.x, y: n.y, left: n.servedPerMin, kind: "served" });
    if (n.kind === "gate" && n.servedPerMin > 0) pools.push({ id: n.id, x: n.x, y: n.y, left: n.servedPerMin, kind: "entered" });
  }
  const crowds = nodes.filter((n) => n.kind === "stage" && n.people > 0 && !n.fromReports);
  const gates = FACILITIES.filter((f) => f.kind === "gate" && !f.ticketsAllowed);

  // 1) every line and every filling stage needs arrivals
  const sinks = nodes.filter((n) => !n.fromReports).map((n) => ({ n, need: n.kind === "stage" ? Math.max(0, n.ratePerMin) : Math.max(0, n.servedPerMin + n.ratePerMin) })).filter((s) => s.need > 0);
  // gates: people arrive from the street
  for (const s of sinks.filter((x) => x.n.kind === "gate")) add({ id: `out:${s.n.id}`, ...outsideOf(s.n) }, end(s.n), s.need, "arrive", s.n.status);
  const inside = sinks.filter((x) => x.n.kind !== "gate");
  // proportional allocation from free people, capped by what each pool has
  const want = inside.map((s) => {
    const w = pools.map((p) => p.id === s.n.id || (s.n.kind === "stage" && p.kind === "stage_leaving") ? 0 : p.left * Math.exp(-dist(p, s.n) / GRAVITY_L));
    const W = w.reduce((a, b) => a + b, 0);
    return w.map((x) => (W ? (s.need * x) / W : 0));
  });
  const scale = pools.map((p, i) => { const asked = want.reduce((a, row) => a + row[i]!, 0); return asked > p.left ? p.left / asked : 1; });
  inside.forEach((s, j) => {
    let got = 0;
    pools.forEach((p, i) => {
      const a = want[j]![i]! * scale[i]!; if (a <= 0) return;
      got += a;
      add(end(p), end(s.n), a, s.n.kind === "stage" ? "to_stage" : "to_line", s.n.status);
    });
    pools.forEach((p, i) => { p.left -= want[j]![i]! * scale[i]!; });
    // 2) still missing: people step out of the nearest crowds (or come in from the gates when no stage has a crowd)
    let missing = s.need - got;
    if (missing <= 1e-6) return;
    const from = crowds.filter((c) => c.id !== s.n.id);
    const w = from.map((c) => c.people * Math.exp(-dist(c, s.n) / GRAVITY_L));
    const W = w.reduce((a, b) => a + b, 0);
    if (W > 0 && s.n.kind !== "stage") from.forEach((c, i) => add(end(c), end(s.n), (missing * w[i]!) / W, "to_line", s.n.status));
    else {
      const g = [...gates].sort((a, b) => dist(a, s.n) - dist(b, s.n))[0];
      if (g) add(end(g), end(s.n), missing, s.n.kind === "stage" ? "to_stage" : "to_line", s.n.status);
    }
    missing = 0;
  });

  // 3) people left over: back into a crowd, or out through the exits when their stage is emptying
  for (const p of pools) {
    if (p.left <= 1e-6) continue;
    if (p.kind === "stage_leaving") {
      const exitShare = 0.3;
      const gs = [...gates].sort((a, b) => dist(a, p) - dist(b, p));
      if (gs[0]) add(end(p), { id: `out:${gs[0].id}`, ...outsideOf(gs[0]) }, p.left * exitShare, "leave", "neutral");
      const others = STAGES.filter((s) => s.id !== p.id).map((s) => ({ s, c: crowdCentre(s.id, s.x, s.y) }));
      const w = others.map((o) => o.s.capacity * Math.exp(-dist(o.c, p) / 700));
      const W = w.reduce((a, b) => a + b, 0);
      others.forEach((o, i) => add(end(p), { id: o.s.id, ...o.c }, (p.left * (1 - exitShare) * w[i]!) / (W || 1), "to_stage", statusOf.get(o.s.id) ?? "ok"));
    } else {
      const w = crowds.map((c) => c.people * Math.exp(-dist(c, p) / (GRAVITY_L * 2)));
      const W = w.reduce((a, b) => a + b, 0);
      if (W > 0) crowds.forEach((c, i) => add(end(p), end(c), (p.left * w[i]!) / W, "to_stage", c.status));
      // nobody to go back to: they spread out around the place, no stream to draw
    }
  }

  let routes = [...flows.values()].filter((r) => r.perMin >= MIN_PER_MIN);
  routes.sort((a, b) => b.perMin - a.perMin);
  routes = routes.slice(0, MAX_ROUTES);
  for (const r of routes) r.walking = r.perMin * r.walkMin;
  const standing = nodes.reduce((a, n) => a + n.people, 0);
  const walking = routes.reduce((a, r) => a + r.walking, 0);
  return { nodes, routes, perDot: perDotFor(standing + walking), standing: Math.round(standing), walking: Math.round(walking), empty: !nodes.some((n) => n.people > 0) };
}
