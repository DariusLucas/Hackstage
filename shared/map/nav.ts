/**
 * Walkable grid of the real grounds and shortest walking paths on it (A*), so crowd dots walk the alleys of the
 * official map and go around buildings, stalls, stages, fenced areas and the sea instead of through them.
 *
 * The base grid is traced from the official NIBIRU 2026 map (shared/map/trace.ts, 4 units ≈ 2 m per cell):
 * 1 = alley / plaza, 2 = lawn, 3 = under trees, 0 = blocked. Each layout then adds what differs on its nights
 * (Beach, Please!: main stage, fenced VIP area, the park as the open main field; NIBIRU: planet sculptures).
 */
import type { VenueId } from "../types";
import { WALK } from "./trace";

export type Pt = { x: number; y: number };

export interface Nav {
  venue: VenueId;
  x0: number; y0: number; cell: number; cols: number; rows: number;
  /** 0 blocked, 1 alley, 2 lawn, 3 trees */
  kind: Uint8Array;
  /** step cost multiplier per cell (0 = blocked) */
  cost: Float32Array;
  /** distance to the nearest blocked cell, in cells */
  clear: Float32Array;
  /** 1 = part of the main connected walking area (pockets cut off by fences or buildings are 0) */
  main: Uint8Array;
}

/** Where people come from outside the fence to each public gate (level crossing on the NW side, Henri Coandă street SE). */
export const GATE_APPROACH: Record<string, Pt[]> = {
  gate_nw: [{ x: 744, y: 262 }, { x: 778, y: 246 }, { x: 812, y: 230 }, { x: 836, y: 244 }],
  gate_se: [{ x: 1790, y: 1026 }, { x: 1782, y: 975 }, { x: 1766, y: 934 }, { x: 1744, y: 918 }],
};
/** the street end of a gate's approach */
export const gateOutside = (gateId: string): Pt | undefined => GATE_APPROACH[gateId]?.[0];

type Shape = { kind: number; poly?: [number, number][]; circle?: [number, number, number]; line?: [number, number][]; width?: number };
/** Layout differences painted onto the traced grid (map units). */
const OVERRIDES: Record<VenueId, Shape[]> = {
  beach_please: [
    // the park is the main stage field on festival nights: open ground
    { kind: 1, poly: [[806, 548], [1212, 548], [1220, 760], [1210, 956], [806, 956]] },
    // Beach, Please! Stage (A): stage block and its wings
    { kind: 0, poly: [[842, 806], [940, 782], [1116, 782], [1190, 806], [1182, 878], [1100, 926], [956, 926], [848, 878]] },
    // VIP area: fenced, entered only at its gate on the east side (928, 600)
    { kind: 0, line: [[810, 560], [924, 560], [924, 590]], width: 4 },
    { kind: 0, line: [[924, 612], [924, 758], [810, 758]], width: 4 },
    // Golden Circle pens: fenced on the crowd side, open at the stage sides
    { kind: 0, line: [[893, 684], [1016, 684]], width: 3 },
    { kind: 0, line: [[1040, 684], [1163, 684]], width: 3 },
  ],
  nibiru: [
    // planet sculptures and the carousel in the park
    { kind: 0, circle: [942, 648, 38] }, { kind: 0, circle: [1100, 615, 36] }, { kind: 0, circle: [1185, 632, 32] },
    { kind: 0, circle: [1135, 680, 28] }, { kind: 0, circle: [970, 745, 24] }, { kind: 0, circle: [1055, 780, 38] },
    { kind: 0, circle: [1185, 720, 20] }, { kind: 0, circle: [1053, 603, 14] }, { kind: 0, circle: [950, 880, 50] },
  ],
};
/** step cost per cell kind: alleys are preferred, people cut across lawns only when it saves a lot */
const KIND_COST = [0, 1, 3.2, 6];
const FIELD_COST = 1.15;

function decode(): Uint8Array {
  const out = new Uint8Array(WALK.cols * WALK.rows);
  let i = 0;
  for (const run of WALK.rle.split(".")) {
    const v = +run[0]!, n = parseInt(run.slice(1), 36);
    out.fill(v, i, i + n); i += n;
  }
  return out;
}

function paint(nav: Nav, s: Shape) {
  const { x0, y0, cell, cols, rows, kind } = nav;
  const setCell = (c: number, r: number) => { if (c >= 0 && r >= 0 && c < cols && r < rows) kind[r * cols + c] = s.kind; };
  if (s.poly) {
    const p = s.poly;
    for (let r = 0; r < rows; r++) {
      const y = y0 + (r + 0.5) * cell;
      const xs: number[] = [];
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const [xi, yi] = p[i]!, [xj, yj] = p[j]!;
        if ((yi > y) !== (yj > y)) xs.push(xi + ((y - yi) / (yj - yi)) * (xj - xi));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.ceil((xs[k]! - x0) / cell - 0.5), c1 = Math.floor((xs[k + 1]! - x0) / cell - 0.5);
        for (let c = c0; c <= c1; c++) {
          // the field override opens lawn and paths, but keeps the traced trees and buildings of the park edge
          if (s.kind === 1 && (kind[r * cols + c] === 0 || kind[r * cols + c] === 3)) continue;
          setCell(c, r);
        }
      }
    }
  }
  if (s.circle) {
    const [cx, cy, rad] = s.circle;
    for (let r = Math.floor((cy - rad - y0) / cell); r <= Math.ceil((cy + rad - y0) / cell); r++)
      for (let c = Math.floor((cx - rad - x0) / cell); c <= Math.ceil((cx + rad - x0) / cell); c++)
        if (Math.hypot(x0 + (c + 0.5) * cell - cx, y0 + (r + 0.5) * cell - cy) <= rad) setCell(c, r);
  }
  if (s.line) {
    const w = s.width ?? cell;
    for (let i = 0; i + 1 < s.line.length; i++) {
      const [ax, ay] = s.line[i]!, [bx, by] = s.line[i + 1]!;
      const n = Math.ceil(Math.hypot(bx - ax, by - ay) / (cell / 2));
      for (let k = 0; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n, y = ay + ((by - ay) * k) / n;
        for (let dy = -w / 2; dy <= w / 2; dy += cell / 2) for (let dx = -w / 2; dx <= w / 2; dx += cell / 2)
          setCell(Math.floor((x + dx - x0) / cell), Math.floor((y + dy - y0) / cell));
      }
    }
  }
}

const cache = new Map<VenueId, Nav>();
export function getNav(venue: VenueId): Nav {
  const hit = cache.get(venue); if (hit) return hit;
  const { x0, y0, cell, cols, rows } = WALK;
  const nav: Nav = { venue, x0, y0, cell, cols, rows, kind: decode(), cost: new Float32Array(cols * rows), clear: new Float32Array(cols * rows), main: new Uint8Array(cols * rows) };
  for (const s of OVERRIDES[venue]) paint(nav, s);
  // gate approaches from the street
  for (const pts of Object.values(GATE_APPROACH)) paint(nav, { kind: 1, line: pts.map((p) => [p.x, p.y]), width: 14 });
  const field = venue === "beach_please" ? OVERRIDES.beach_please[0]!.poly! : null;
  const inField = (x: number, y: number) => !!field && x > 806 && x < 1220 && y > 548 && y < 956;
  for (let i = 0; i < nav.kind.length; i++) {
    const k = nav.kind[i]!;
    const x = x0 + ((i % cols) + 0.5) * cell, y = y0 + (Math.floor(i / cols) + 0.5) * cell;
    nav.cost[i] = k === 1 && inField(x, y) ? FIELD_COST : KIND_COST[k]!;
  }
  // clearance: two-pass chamfer distance to the nearest blocked cell
  const D = nav.clear, INF = 1e6;
  for (let i = 0; i < D.length; i++) D[i] = nav.kind[i] ? INF : 0;
  const pass = (r: number, c: number, dr: number, dc: number, w: number) => {
    const rr = r + dr, cc = c + dc;
    const v = rr < 0 || cc < 0 || rr >= rows || cc >= cols ? 0 : D[rr * cols + cc]!;
    if (v + w < D[r * cols + c]!) D[r * cols + c] = v + w;
  };
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { pass(r, c, -1, 0, 1); pass(r, c, 0, -1, 1); pass(r, c, -1, -1, 1.414); pass(r, c, -1, 1, 1.414); }
  for (let r = rows - 1; r >= 0; r--) for (let c = cols - 1; c >= 0; c--) { pass(r, c, 1, 0, 1); pass(r, c, 0, 1, 1); pass(r, c, 1, 1, 1.414); pass(r, c, 1, -1, 1.414); }
  // main walking area = largest 8-connected component
  const comp = new Int32Array(nav.kind.length).fill(-1); let best = -1, bestN = 0;
  for (let s0 = 0, id = 0; s0 < comp.length; s0++) {
    if (!nav.kind[s0] || comp[s0] !== -1) continue;
    const stack = [s0]; comp[s0] = id; let n = 0;
    while (stack.length) {
      const i = stack.pop()!; n++;
      const c = i % cols, r = (i - c) / cols;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr, cc = c + dc; if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue;
        const j = rr * cols + cc; if (nav.kind[j] && comp[j] === -1) { comp[j] = id; stack.push(j); }
      }
    }
    if (n > bestN) { bestN = n; best = id; }
    id++;
  }
  for (let i = 0; i < comp.length; i++) nav.main[i] = comp[i] === best ? 1 : 0;
  cache.set(venue, nav);
  return nav;
}

export const cellOf = (nav: Nav, x: number, y: number) => {
  const c = Math.floor((x - nav.x0) / nav.cell), r = Math.floor((y - nav.y0) / nav.cell);
  return c < 0 || r < 0 || c >= nav.cols || r >= nav.rows ? -1 : r * nav.cols + c;
};
export const kindAt = (nav: Nav, x: number, y: number) => { const i = cellOf(nav, x, y); return i < 0 ? 0 : nav.kind[i]!; };
/** clearance at a point, map units */
export const clearAt = (nav: Nav, x: number, y: number) => { const i = cellOf(nav, x, y); return i < 0 ? 0 : nav.clear[i]! * nav.cell; };
const centre = (nav: Nav, i: number): Pt => ({ x: nav.x0 + ((i % nav.cols) + 0.5) * nav.cell, y: nav.y0 + (Math.floor(i / nav.cols) + 0.5) * nav.cell });

/** nearest walkable cell to a point (places drawn on a building get their door on the alley next to it) */
export function snap(nav: Nav, p: Pt, prefer: "alley" | "any" = "alley"): Pt {
  const i0 = cellOf(nav, p.x, p.y);
  const ok = (i: number) => nav.main[i] === 1 && (prefer === "alley" ? nav.kind[i] === 1 : nav.kind[i]! > 0);
  if (i0 >= 0 && ok(i0)) return p;
  const c0 = i0 >= 0 ? i0 % nav.cols : Math.max(0, Math.min(nav.cols - 1, Math.floor((p.x - nav.x0) / nav.cell)));
  const r0 = i0 >= 0 ? Math.floor(i0 / nav.cols) : Math.max(0, Math.min(nav.rows - 1, Math.floor((p.y - nav.y0) / nav.cell)));
  for (let rad = 1; rad < 40; rad++) {
    let best = -1, bd = Infinity;
    for (let r = r0 - rad; r <= r0 + rad; r++) for (let c = c0 - rad; c <= c0 + rad; c++) {
      if (r < 0 || c < 0 || r >= nav.rows || c >= nav.cols) continue;
      if (Math.max(Math.abs(r - r0), Math.abs(c - c0)) !== rad) continue;
      const i = r * nav.cols + c; if (!ok(i)) continue;
      const q = centre(nav, i), d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bd) { bd = d; best = i; }
    }
    if (best >= 0) return centre(nav, best);
  }
  return prefer === "alley" ? snap(nav, p, "any") : p;
}

// ------------------------------------------------------------------------------------------------ A*

class Heap {
  ids: number[] = []; pr: number[] = [];
  get size() { return this.ids.length; }
  push(id: number, p: number) {
    const a = this.ids, q = this.pr; let i = a.length; a.push(id); q.push(p);
    while (i > 0) { const j = (i - 1) >> 1; if (q[j]! <= p) break; a[i] = a[j]!; q[i] = q[j]!; i = j; }
    a[i] = id; q[i] = p;
  }
  pop(): number {
    const a = this.ids, q = this.pr, top = a[0]!, id = a.pop()!, p = q.pop()!;
    const n = a.length; if (!n) return top;
    let i = 0;
    for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && q[c + 1]! < q[c]!) c++; if (q[c]! >= p) break; a[i] = a[c]!; q[i] = q[c]!; i = c; }
    a[i] = id; q[i] = p; return top;
  }
}

function astar(nav: Nav, s: number, t: number): number[] | null {
  const { cols, cost, clear } = nav, N = cost.length;
  const g = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
  const tc = t % cols, tr = Math.floor(t / cols);
  const h = (i: number) => { const dc = Math.abs((i % cols) - tc), dr = Math.abs(Math.floor(i / cols) - tr); return Math.max(dc, dr) + 0.414 * Math.min(dc, dr); };
  const heap = new Heap(); g[s] = 0; heap.push(s, h(s));
  const DC = [1, -1, 0, 0, 1, 1, -1, -1], DR = [0, 0, 1, -1, 1, -1, 1, -1], DL = [1, 1, 1, 1, 1.414, 1.414, 1.414, 1.414];
  while (heap.size) {
    const i = heap.pop(); if (closed[i]) continue; closed[i] = 1;
    if (i === t) break;
    const c = i % cols, r = (i - c) / cols;
    for (let k = 0; k < 8; k++) {
      const cc = c + DC[k]!, rr = r + DR[k]!; if (cc < 0 || rr < 0 || cc >= cols || rr >= nav.rows) continue;
      const j = rr * cols + cc; const w = cost[j]!; if (!w || closed[j]) continue;
      // diagonal steps may not cut a blocked corner
      if (k >= 4 && (!cost[r * cols + cc] || !cost[rr * cols + c])) continue;
      // keep to the middle of alleys: cells hugging a wall cost a little more
      const cl = clear[j]!, edge = cl < 3 ? (3 - cl) * 0.35 : 0;
      const ng = g[i]! + DL[k]! * (w + edge);
      if (ng < g[j]!) { g[j] = ng; from[j] = i; heap.push(j, ng + h(j)); }
    }
  }
  if (from[t] === -1 && s !== t) return null;
  const out: number[] = []; for (let i = t; i !== -1; i = from[i]!) out.push(i);
  return out.reverse();
}

/** line of sight on cells no costlier than `maxCost` and away from walls */
function sight(nav: Nav, a: Pt, b: Pt, maxCost: number) {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (nav.cell / 2));
  for (let k = 1; k < n; k++) {
    const i = cellOf(nav, a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n);
    if (i < 0 || !nav.cost[i] || nav.cost[i]! > maxCost + 1e-6 || nav.clear[i]! < 1) return false;
  }
  return true;
}

function segmentsClear(nav: Nav, pts: Pt[]) {
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k]!, b = pts[k + 1]!, n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (nav.cell / 3));
    for (let j = 1; j < n; j++) if (!kindAt(nav, a.x + ((b.x - a.x) * j) / n, a.y + ((b.y - a.y) * j) / n)) return false;
  }
  return true;
}

export interface NavPath { pts: Float32Array; cum: Float32Array; length: number; ok: boolean }

const pathCache = new Map<string, NavPath>();
/** Walking path between two map points, as a smooth polyline (map units). Cached per layout and endpoints. */
export function findPath(nav: Nav, a: Pt, b: Pt): NavPath {
  const key = `${nav.venue}|${a.x.toFixed(0)},${a.y.toFixed(0)}|${b.x.toFixed(0)},${b.y.toFixed(0)}`;
  const hit = pathCache.get(key); if (hit) return hit;
  const sa = snap(nav, a), sb = snap(nav, b);
  const cells = astar(nav, cellOf(nav, sa.x, sa.y), cellOf(nav, sb.x, sb.y));
  let pts: Pt[];
  if (!cells) pts = [a, b];
  else {
    const raw = cells.map((i) => centre(nav, i)); raw[0] = sa; raw[raw.length - 1] = sb;
    // string pulling: straight runs along alleys, turns only where the alley turns
    const simple: Pt[] = [raw[0]!];
    let i = 0;
    while (i < raw.length - 1) {
      let j = raw.length - 1;
      const ci = nav.cost[cellOf(nav, raw[i]!.x, raw[i]!.y)] || 1;
      while (j > i + 1) {
        const cj = nav.cost[cellOf(nav, raw[j]!.x, raw[j]!.y)] || 1;
        if (sight(nav, raw[i]!, raw[j]!, Math.max(ci, cj))) break;
        j--;
      }
      simple.push(raw[j]!); i = j;
    }
    // Chaikin rounding of the corners, kept only where the rounded corner stays walkable
    pts = simple;
    for (let it = 0; it < 2; it++) {
      const next: Pt[] = [pts[0]!];
      for (let k = 0; k < pts.length - 1; k++) {
        const p = pts[k]!, q = pts[k + 1]!;
        const A = { x: p.x * 0.75 + q.x * 0.25, y: p.y * 0.75 + q.y * 0.25 }, B = { x: p.x * 0.25 + q.x * 0.75, y: p.y * 0.25 + q.y * 0.75 };
        if (k > 0) next.push(kindAt(nav, A.x, A.y) ? A : p);
        if (k < pts.length - 2) next.push(kindAt(nav, B.x, B.y) ? B : q);
      }
      next.push(pts.at(-1)!);
      pts = next;
    }
    if (!segmentsClear(nav, pts)) pts = segmentsClear(nav, simple) ? simple : raw;
  }
  const flat = new Float32Array(pts.length * 2), cum = new Float32Array(pts.length);
  pts.forEach((p, k) => { flat[2 * k] = p.x; flat[2 * k + 1] = p.y; if (k) cum[k] = cum[k - 1]! + Math.hypot(p.x - pts[k - 1]!.x, p.y - pts[k - 1]!.y); });
  const res: NavPath = { pts: flat, cum, length: cum[cum.length - 1] ?? 0, ok: !!cells };
  pathCache.set(key, res);
  return res;
}

/** point and unit direction at arc length `s` along a path */
export function pointAt(p: NavPath, s: number): { x: number; y: number; dx: number; dy: number } {
  const { pts, cum } = p, n = cum.length;
  if (n < 2) return { x: pts[0] ?? 0, y: pts[1] ?? 0, dx: 1, dy: 0 };
  s = Math.max(0, Math.min(p.length, s));
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m]! <= s) lo = m; else hi = m; }
  const seg = cum[hi]! - cum[lo]! || 1, u = (s - cum[lo]!) / seg;
  const ax = pts[2 * lo]!, ay = pts[2 * lo + 1]!, bx = pts[2 * hi]!, by = pts[2 * hi + 1]!;
  const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1;
  return { x: ax + dx * u, y: ay + dy * u, dx: dx / d, dy: dy / d };
}

/** walking distance between two points, map units (straight line x 1.3 when no path exists) */
export function walkDistance(venue: VenueId, a: Pt, b: Pt): number {
  const p = findPath(getNav(venue), a, b);
  return p.ok ? p.length : Math.hypot(b.x - a.x, b.y - a.y) * 1.3;
}
