/**
 * Opt-in location sharing, aggregated.
 *
 * Phones that opted in report where they are; the organizer only ever gets counts per grid cell, per named place and
 * per zone. Cells with fewer than K phones are dropped before anything leaves the engine, and no position history is
 * kept: each phone has one current spot, deleted the moment sharing is turned off.
 *
 * Cells are ~8 × 8 m. K = 10 phones in 64 m² is about 0.5 people/m² at the assumed opt-in rate, so the cells that
 * disappear are exactly the quiet ones: the privacy rule costs no detail where it matters (crowded spots).
 *
 * For the demo the crowd that shares is simulated from the schedule and the live queues (OPT_IN_RATE of the people
 * at each stage front, queue and point of interest), and real phones that opt in are added on top with a simulated
 * walk on the grounds (the demo is not run in Costinești, so a real GPS fix would land outside the map).
 */
import type { DensityCell, DensityHotspot, FacilityState, LineupSlot, LocationDensity, ZoneDensity } from "../types";
import { FACILITIES, POIS, SITE_VIEW, STAGES, VENUE_ID, ZONES } from "../venue";
import { gaussian, mulberry32 } from "./rng";

/** map units per cell side (16 units ≈ 8 m) */
export const DENSITY_CELL = 16;
export const DENSITY_K = 10;
export const OPT_IN_RATE = 0.3;
/** Estimate: the official map frame (2000 units) spans about 1 km of the Costinești grounds. */
export const METERS_PER_UNIT = 0.5;
const CELL_M2 = (DENSITY_CELL * METERS_PER_UNIT) ** 2;
/** people walking around between stages, bars and shops (estimate) */
const ROAMING = 22000;
/**
 * People per m² for levels 1..4. Crowd-safety practice treats ~2 /m² as a full standing crowd, 4+ /m² as dense,
 * and 5+ /m² as dangerous (Fruin levels of service; UK Green Guide).
 */
export const PPM_LEVELS = [0.5, 1.5, 3, 4.5];
/** average people per m² over a whole zone, levels 1..4 */
const ZONE_PPM_LEVELS = [0.1, 0.3, 0.7, 1.4];

export interface SharedSpot { x: number; y: number; tx: number; ty: number }

const COLS = Math.ceil(SITE_VIEW.w / DENSITY_CELL);
const ROWS = Math.ceil(SITE_VIEW.h / DENSITY_CELL);

/** People at a stage right now, from the schedule: ramps up during a set, drains after it. */
export function stagePeople(lineup: LineupSlot[], stageId: string, t: number): number {
  const sets = lineup.filter((s) => s.stageId === stageId).sort((a, b) => a.start - b.start);
  const now = sets.find((s) => s.start <= t && t < s.end);
  if (now) return now.expectedCrowd * Math.min(1, (t - now.start) / 15 + 0.55);
  const next = sets.find((s) => s.start > t);
  const last = [...sets].reverse().find((s) => s.end <= t);
  let people = 0;
  if (next && next.start - t <= 30) people = Math.max(people, next.expectedCrowd * (0.5 - (next.start - t) / 75));
  if (last && t - last.end < 15) people = Math.max(people, last.expectedCrowd * (1 - (t - last.end) / 15) * 0.6);
  return Math.max(0, people);
}

export function zoneAt(x: number, y: number): string | undefined {
  return ZONES.find((z) => x >= z.rect.x && x < z.rect.x + z.rect.w && y >= z.rect.y && y < z.rect.y + z.rect.h)?.id;
}

const levelOf = (value: number, steps: number[]) => { const i = steps.findIndex((s) => value < s); return (i === -1 ? 4 : i) as 0 | 1 | 2 | 3 | 4; };

/** Adds `mass` people around (x, y) with a gaussian spread (sx, sy), keeping the total mass. */
function splat(grid: Float64Array, x: number, y: number, mass: number, sx: number, sy = sx) {
  if (mass <= 0) return;
  const cx = (x - SITE_VIEW.x) / DENSITY_CELL, cy = (y - SITE_VIEW.y) / DENSITY_CELL;
  const rx = Math.ceil((sx * 3) / DENSITY_CELL), ry = Math.ceil((sy * 3) / DENSITY_CELL);
  const c0 = Math.max(0, Math.floor(cx) - rx), c1 = Math.min(COLS - 1, Math.floor(cx) + rx);
  const r0 = Math.max(0, Math.floor(cy) - ry), r1 = Math.min(ROWS - 1, Math.floor(cy) + ry);
  let total = 0;
  const weights: number[] = [];
  for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) {
    const dx = (col + 0.5 - cx) * DENSITY_CELL, dy = (row + 0.5 - cy) * DENSITY_CELL;
    const w = Math.exp(-(dx * dx) / (2 * sx * sx) - (dy * dy) / (2 * sy * sy));
    weights.push(w); total += w;
  }
  if (!total) return;
  let i = 0;
  for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) grid[row * COLS + col]! += (mass * weights[i++]!) / total;
}

const TARGETS = () => [...STAGES.map((s) => ({ x: s.x, y: s.y })), ...FACILITIES.filter((f) => !f.ticketsAllowed).map((f) => ({ x: f.x, y: f.y })), ...POIS.map((p) => ({ x: p.x, y: p.y }))];
const inSite = (p: { x: number; y: number }) => p.x >= SITE_VIEW.x && p.x < SITE_VIEW.x + SITE_VIEW.w && p.y >= SITE_VIEW.y && p.y < SITE_VIEW.y + SITE_VIEW.h;

/** A real phone that just opted in: start near its zone and walk between places on the grounds. */
export function newSpot(zoneId: string, rng: () => number): SharedSpot {
  const z = ZONES.find((x) => x.id === zoneId) ?? ZONES[0]!;
  const targets = TARGETS().filter((p) => zoneAt(p.x, p.y) === z.id);
  const start = targets.length ? targets[Math.floor(rng() * targets.length)]! : { x: z.rect.x + z.rect.w / 2, y: z.rect.y + z.rect.h / 2 };
  const all = TARGETS(), next = all[Math.floor(rng() * all.length)]!;
  return { x: start.x, y: start.y, tx: next.x, ty: next.y };
}

export function moveSpot(spot: SharedSpot, rng: () => number, step = 4) {
  const dx = spot.tx - spot.x, dy = spot.ty - spot.y, d = Math.hypot(dx, dy);
  if (d <= step) {
    spot.x = spot.tx; spot.y = spot.ty;
    if (rng() < 0.15) { const all = TARGETS(), next = all[Math.floor(rng() * all.length)]!; spot.tx = next.x; spot.ty = next.y; }
    return;
  }
  spot.x += (dx / d) * step; spot.y += (dy / d) * step;
}

/** Where the audience stands relative to the stage marker, and how far it spreads (map units). */
export type Spread = { dx: number; dy: number; sx: number; sy: number };
export const STAGE_CROWD: Record<string, Spread & { back?: Spread }> = {
  // back of the main field reaches the Lidl partner area (map D, ~1119,501)
  main: { dx: 0, dy: -110, sx: 150, sy: 95, back: { dx: 50, dy: -240, sx: 150, sy: 85 } },
  second: { dx: 0, dy: 60, sx: 80, sy: 55 },
  third: { dx: 0, dy: -55, sx: 70, sy: 40 },
  fool: { dx: 0, dy: 14, sx: 12, sy: 9 },
};
/** NIBIRU nights use the same grounds with other stage ids: the Arena is "main", Berăria Nibiru is "third". */
const NIBIRU_CROWD: typeof STAGE_CROWD = {
  // the Arena audience fills the palm plaza in front of it, up to the hedged lawns
  main: { dx: 0, dy: -70, sx: 75, sy: 45, back: { dx: 0, dy: -140, sx: 80, sy: 30 } },
  second: STAGE_CROWD.second!,
  // the Berăria beer garden around the building
  third: { dx: 0, dy: 0, sx: 34, sy: 38 },
  fool: STAGE_CROWD.fool!,
};
/** Where a stage's audience stands, for the active layout. */
export const crowdShape = (stageId: string): (Spread & { back?: Spread }) | undefined => (VENUE_ID === "nibiru" ? NIBIRU_CROWD : STAGE_CROWD)[stageId];
const HOTSPOT_RADIUS = { stage: 170, gate: 22, other: 16 } as const;

export function computeDensity(input: { t: number; seed: number; lineup: LineupSlot[]; facilities: FacilityState[]; spots: Iterable<SharedSpot>; prev?: LocationDensity; /** manual data mode: people per stage from the organizer, no roaming crowd, no noise */ manualStages?: Record<string, number> }): LocationDensity {
  const manual = input.manualStages;
  const grid = new Float64Array(COLS * ROWS);
  // simulated crowd that shares, as OPT_IN_RATE of the people at each place
  for (const s of STAGES) {
    const shape = crowdShape(s.id) ?? { dx: 0, dy: 20, sx: 26, sy: 20 };
    const m = (manual ? manual[s.id] ?? 0 : stagePeople(input.lineup, s.id, input.t)) * OPT_IN_RATE;
    // packed front rows close to the stage, a looser crowd behind; the fuller the stage, the further back it reaches
    // (a headliner on the main stage fills the field up to the Lidl area behind it)
    const fill = Math.min(1, m / OPT_IN_RATE / Math.max(1, s.capacity));
    const reach = Math.max(0, Math.min(1, (fill - 0.3) / 0.5));
    const back = shape.back ?? { dx: shape.dx, dy: shape.dy * 1.9, sx: shape.sx, sy: shape.sy * 0.8 };
    const grow = 0.85 + 0.35 * fill;
    splat(grid, s.x + shape.dx, s.y + shape.dy * 0.55, m * (0.35 - 0.1 * reach), shape.sx * 0.5, shape.sy * 0.45);
    splat(grid, s.x + shape.dx, s.y + shape.dy, m * (0.65 - 0.25 * reach), shape.sx * grow, shape.sy * grow);
    if (reach > 0) splat(grid, s.x + back.dx, s.y + back.dy, m * 0.35 * reach, back.sx, back.sy);
  }
  for (const st of input.facilities) { const f = FACILITIES.find((x) => x.id === st.id); if (f && st.queue > 0) splat(grid, f.x, f.y + 6, st.queue * OPT_IN_RATE * 1.6, 7, 9); }
  if (!manual) { const roaming = roamingLayer(); for (let i = 0; i < grid.length; i++) grid[i]! += roaming[i]!; }
  // stable within a festival minute, so the map breathes instead of flickering
  const rng = mulberry32(input.seed * 7919 + Math.floor(input.t));
  for (let i = 0; i < grid.length; i++) grid[i] = grid[i]! > 0.5 ? Math.max(0, Math.round(grid[i]! * (manual ? 1 : 1 + 0.06 * gaussian(rng)))) : 0;
  // real phones that opted in
  let realDevices = 0;
  for (const spot of input.spots) {
    const col = Math.floor((spot.x - SITE_VIEW.x) / DENSITY_CELL), row = Math.floor((spot.y - SITE_VIEW.y) / DENSITY_CELL);
    if (col < 0 || row < 0 || col >= COLS || row >= ROWS) continue;
    grid[row * COLS + col]! += 1; realDevices++;
  }

  const ppmOf = (n: number) => Math.round((n / OPT_IN_RATE / CELL_M2) * 10) / 10;
  const cells: DensityCell[] = [];
  const zoneSum = new Map<string, number>(ZONES.map((z) => [z.id, 0]));
  let sharing = 0, hiddenCells = 0;
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
    const n = grid[row * COLS + col]!;
    if (!n) continue;
    sharing += n;
    const x = SITE_VIEW.x + col * DENSITY_CELL, y = SITE_VIEW.y + row * DENSITY_CELL;
    const zone = zoneAt(x + DENSITY_CELL / 2, y + DENSITY_CELL / 2);
    if (zone) zoneSum.set(zone, zoneSum.get(zone)! + n);
    if (n < DENSITY_K) { hiddenCells++; continue; }
    const ppm = ppmOf(n);
    cells.push({ x, y, n, ppm, level: levelOf(ppm, PPM_LEVELS) });
  }

  const zones: ZoneDensity[] = ZONES.map((z) => {
    const n = zoneSum.get(z.id) ?? 0, suppressed = n < DENSITY_K, estimated = suppressed ? 0 : Math.round(n / OPT_IN_RATE);
    const before = input.prev?.zones.find((x) => x.zoneId === z.id);
    const trend = !before || before.suppressed || suppressed ? "flat" : estimated > before.estimated * 1.03 ? "up" : estimated < before.estimated * 0.97 ? "down" : before.trend;
    return { zoneId: z.id, sharing: suppressed ? 0 : n, estimated, level: suppressed ? 0 : levelOf(estimated / ownedAreaM2(z.id), ZONE_PPM_LEVELS), trend, suppressed };
  });

  // named places: only cells that passed the k rule count, so a place never reveals a hidden cell
  const places = [
    ...STAGES.map((s) => { const sh = crowdShape(s.id); return { id: s.id, kind: "stage" as const, name: s.name, x: s.x + (sh?.dx ?? 0), y: s.y + (sh?.dy ?? 20), mx: s.x, my: s.y, r: s.id === "main" ? HOTSPOT_RADIUS.stage * 1.6 : HOTSPOT_RADIUS.stage * 0.6 }; }),
    ...FACILITIES.map((f) => ({ id: f.id, kind: f.kind, name: f.short, x: f.x, y: f.y, mx: f.x, my: f.y, r: f.kind === "gate" ? HOTSPOT_RADIUS.gate : HOTSPOT_RADIUS.other })),
  ];
  const hotspots: DensityHotspot[] = [];
  for (const p of places) {
    let n = 0, peak = 0;
    for (const c of cells) { if (Math.hypot(c.x + DENSITY_CELL / 2 - p.x, c.y + DENSITY_CELL / 2 - p.y) > p.r) continue; n += c.n; peak = Math.max(peak, c.ppm); }
    if (n < DENSITY_K) continue;
    // manual mode: a stage shows the organizer's own number, not a count of heat-map cells
    const estimated = manual && p.kind === "stage" && manual[p.id] !== undefined ? Math.round(manual[p.id]! / 10) * 10 : Math.round(n / OPT_IN_RATE / 10) * 10;
    const before = input.prev?.hotspots?.find((h) => h.id === p.id);
    const trend = !before ? "flat" : estimated > before.estimated * 1.04 ? "up" : estimated < before.estimated * 0.96 ? "down" : before.trend;
    hotspots.push({ id: p.id, kind: p.kind, name: p.name, x: p.mx, y: p.my, estimated, peakPpm: peak, level: levelOf(peak, PPM_LEVELS), trend });
  }
  hotspots.sort((a, b) => b.peakPpm - a.peakPpm || b.estimated - a.estimated);

  return { at: input.t, cellSize: DENSITY_CELL, k: DENSITY_K, optInRate: OPT_IN_RATE, metersPerUnit: METERS_PER_UNIT, sharing, realDevices, estimatedPeople: Math.round(sharing / OPT_IN_RATE), cells, hiddenCells, zones, hotspots };
}

/** People walking between places: depends only on the layout, so it is built once per venue. */
let roamingCache: { key: string; grid: Float64Array } | undefined;
function roamingLayer(): Float64Array {
  const key = POIS.map((p) => p.id).join("|") + FACILITIES.length;
  if (roamingCache?.key === key) return roamingCache.grid;
  const grid = new Float64Array(COLS * ROWS);
  const spots = TARGETS().filter(inSite);
  for (const p of spots) {
    splat(grid, p.x, p.y, (ROAMING * 0.55 * OPT_IN_RATE) / Math.max(1, spots.length), 10);
    splat(grid, p.x, p.y, (ROAMING * 0.45 * OPT_IN_RATE) / Math.max(1, spots.length), 34);
  }
  roamingCache = { key, grid };
  return grid;
}

const areaCache = new Map<string, number>();
function ownedAreaM2(zoneId: string): number {
  const key = `${ZONES.map((z) => `${z.id}:${z.rect.x},${z.rect.y},${z.rect.w},${z.rect.h}`).join("|")}#${zoneId}`;
  const hit = areaCache.get(key); if (hit) return hit;
  let cells = 0;
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) if (zoneAt(SITE_VIEW.x + (col + 0.5) * DENSITY_CELL, SITE_VIEW.y + (row + 0.5) * DENSITY_CELL) === zoneId) cells++;
  const area = Math.max(1, cells * CELL_M2);
  areaCache.set(key, area); return area;
}
