/**
 * Opt-in location sharing, aggregated.
 *
 * Phones that opted in report where they are; the organizer only ever gets counts per grid cell and per zone.
 * Cells with fewer than K phones are dropped before anything leaves the engine, and no position history is kept:
 * each phone has one current spot, deleted the moment sharing is turned off.
 *
 * For the demo the crowd that shares is simulated from the schedule and the live queues (OPT_IN_RATE of the people
 * at each stage, queue and point of interest), and real phones that opt in are added on top with a simulated walk
 * on the grounds (the demo is not run in Costinești, so a real GPS fix would land outside the map).
 */
import type { DensityCell, FacilityState, LineupSlot, LocationDensity, ZoneDensity } from "../types";
import { FACILITIES, POIS, SITE_VIEW, STAGES, ZONES } from "../venue";
import { gaussian, mulberry32 } from "./rng";

export const DENSITY_CELL = 40;
export const DENSITY_K = 10;
export const OPT_IN_RATE = 0.3;
/** people walking around between stages, bars and shops (estimate) */
const ROAMING = 22000;
/** estimated people per cell for levels 1..4 */
const CELL_LEVELS = [20, 80, 220, 480];
/** estimated people per map unit² for zone levels 1..4 */
const ZONE_LEVELS = [0.008, 0.03, 0.08, 0.16];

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

const levelOf = (value: number, steps: number[]) => (steps.findIndex((s) => value < s) === -1 ? 4 : steps.findIndex((s) => value < s)) as 0 | 1 | 2 | 3 | 4;

/** Adds `mass` people around (x, y) with a gaussian spread, keeping the total mass. */
function splat(grid: Float64Array, x: number, y: number, mass: number, sigma: number) {
  if (mass <= 0) return;
  const cx = (x - SITE_VIEW.x) / DENSITY_CELL, cy = (y - SITE_VIEW.y) / DENSITY_CELL, r = Math.ceil((sigma * 3) / DENSITY_CELL);
  const c0 = Math.max(0, Math.floor(cx) - r), c1 = Math.min(COLS - 1, Math.floor(cx) + r);
  const r0 = Math.max(0, Math.floor(cy) - r), r1 = Math.min(ROWS - 1, Math.floor(cy) + r);
  let total = 0;
  const weights: number[] = [];
  for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) {
    const dx = (col + 0.5 - cx) * DENSITY_CELL, dy = (row + 0.5 - cy) * DENSITY_CELL;
    const w = Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma));
    weights.push(w); total += w;
  }
  if (!total) return;
  let i = 0;
  for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) grid[row * COLS + col]! += (mass * weights[i++]!) / total;
}

const TARGETS = () => [...STAGES.map((s) => ({ x: s.x, y: s.y })), ...FACILITIES.filter((f) => !f.ticketsAllowed).map((f) => ({ x: f.x, y: f.y })), ...POIS.map((p) => ({ x: p.x, y: p.y }))];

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

export function computeDensity(input: { t: number; seed: number; lineup: LineupSlot[]; facilities: FacilityState[]; spots: Iterable<SharedSpot>; prev?: LocationDensity }): LocationDensity {
  const grid = new Float64Array(COLS * ROWS);
  // simulated crowd that shares, as OPT_IN_RATE of the people at each place
  for (const s of STAGES) splat(grid, s.x, s.y + 40, stagePeople(input.lineup, s.id, input.t) * OPT_IN_RATE, s.id === "main" ? 85 : 55);
  for (const st of input.facilities) { const f = FACILITIES.find((x) => x.id === st.id); if (f && st.queue > 0) splat(grid, f.x, f.y, st.queue * OPT_IN_RATE, 22); }
  const spots = TARGETS().filter((p) => p.x >= SITE_VIEW.x && p.x < SITE_VIEW.x + SITE_VIEW.w && p.y >= SITE_VIEW.y && p.y < SITE_VIEW.y + SITE_VIEW.h);
  for (const p of spots) splat(grid, p.x, p.y, (ROAMING * OPT_IN_RATE) / Math.max(1, spots.length), 38);
  // stable within a festival minute, so the map breathes instead of flickering
  const rng = mulberry32(input.seed * 7919 + Math.floor(input.t));
  for (let i = 0; i < grid.length; i++) if (grid[i]! > 0.5) grid[i] = Math.max(0, Math.round(grid[i]! * (1 + 0.07 * gaussian(rng))));
    else grid[i] = 0;
  // real phones that opted in
  let realDevices = 0;
  for (const spot of input.spots) {
    const col = Math.floor((spot.x - SITE_VIEW.x) / DENSITY_CELL), row = Math.floor((spot.y - SITE_VIEW.y) / DENSITY_CELL);
    if (col < 0 || row < 0 || col >= COLS || row >= ROWS) continue;
    grid[row * COLS + col]! += 1; realDevices++;
  }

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
    cells.push({ x, y, n, level: levelOf(n / OPT_IN_RATE, CELL_LEVELS) });
  }
  const zones: ZoneDensity[] = ZONES.map((z) => {
    const n = zoneSum.get(z.id) ?? 0, suppressed = n < DENSITY_K, estimated = suppressed ? 0 : Math.round(n / OPT_IN_RATE);
    // overlapping rects: the zone checked first owns the overlap, so use the area it really owns
    const area = ownedArea(z.id);
    const before = input.prev?.zones.find((x) => x.zoneId === z.id);
    const trend = !before || before.suppressed || suppressed ? "flat" : estimated > before.estimated * 1.03 ? "up" : estimated < before.estimated * 0.97 ? "down" : before.trend;
    return { zoneId: z.id, sharing: suppressed ? 0 : n, estimated, level: suppressed ? 0 : levelOf(estimated / area, ZONE_LEVELS), trend, suppressed };
  });
  return { at: input.t, cellSize: DENSITY_CELL, k: DENSITY_K, optInRate: OPT_IN_RATE, sharing, realDevices, estimatedPeople: Math.round(sharing / OPT_IN_RATE), cells, hiddenCells, zones };
}

const areaCache = new Map<string, number>();
function ownedArea(zoneId: string): number {
  const key = `${ZONES.map((z) => `${z.id}:${z.rect.x},${z.rect.y},${z.rect.w},${z.rect.h}`).join("|")}#${zoneId}`;
  const hit = areaCache.get(key); if (hit) return hit;
  let cells = 0;
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) if (zoneAt(SITE_VIEW.x + (col + 0.5) * DENSITY_CELL, SITE_VIEW.y + (row + 0.5) * DENSITY_CELL) === zoneId) cells++;
  const area = Math.max(1, cells * DENSITY_CELL * DENSITY_CELL);
  areaCache.set(key, area); return area;
}
