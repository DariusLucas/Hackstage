/**
 * Canvas layer for the "people flow" view: standing crowds, queues and streams of walking dots, plus coloured pulses
 * from every place with data. Drawn flat on top of the tilted map through `project()`, like the labels, so the tilted
 * SVG stays a bounded box (see BLEED in FestivalMap) and every dot is crisp at any zoom (canvas sized by devicePixelRatio).
 *
 * Dots walk the real alleys: each stream follows the A* path on the walk grid traced from the official map
 * (shared/map/nav.ts), keeps to its side of the alley (lane offsets bounded by the alley's clearance), and never crosses
 * a building, stall row, stage, fenced area or the sea. Crowds stand only on open ground: stage audiences fill the
 * plaza or field in front of their stage, queues line up along the alley at the counter.
 *
 * Dot count stays suggestive (~1 200 on screen, see TARGET_DOTS): 1 dot ≈ perDot people, shown in the legend.
 * Positions are kept in map units and projected every frame, so pan, zoom and tilt move the dots with the map.
 */
import { useEffect, useRef } from "react";
import type { FacilityStatus, VenueId } from "@shared/types";
import type { FlowModel, FlowNode, FlowRoute } from "@shared/engine/flows";
import { crowdShape } from "@shared/engine/density";
import { STAGES } from "@shared/venue";
import { clearAt, findPath, getNav, kindAt, pointAt, snap, type Nav, type NavPath } from "@shared/map/nav";

type Project = (mx: number, my: number) => { x: number; y: number; k: number };
type Tone = FacilityStatus | "neutral";

interface Spot { x: number; y: number; ph: number }
interface Walker { path: NavPath; s: number; speed: number; lane: number; tone: Tone; wob: number }
interface Pulse { node: FlowNode; ph: number }

const FALLBACK: Record<Tone, string> = { ok: "#00ff00", busy: "#ffd60a", critical: "#ff2d2d", closed: "#777777", neutral: "#e5e7eb" };
const VARS: Partial<Record<Tone, string>> = { ok: "--color-ok", busy: "--color-warn", critical: "--color-crit" };
/** NIBIRU's light ground: the same status colours, a shade deeper so small dots stay readable */
const LIGHT: Record<Tone, string> = { ok: "#12b312", busy: "#e3a600", critical: "#e11d1d", closed: "#6b7280", neutral: "#3b0b34" };
/** hard caps, whatever the numbers: the view must stay light and readable */
const MAX_STANDING = 1500;
const MAX_WALKERS = 750;
/** people per second of screen time are compressed: a 300 m walk takes ~6 s on screen */
const SCREEN_SPEED = 42;
/** where queues point: towards the middle of the grounds */
const HUB = { x: 1330, y: 600 };

const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) / 4294967296; };

/** one more person of a stage audience: inside the crowd shape, and only on open ground (plaza, field, alley) */
function stageSpot(nav: Nav, n: FlowNode): { x: number; y: number } {
  const st = STAGES.find((s) => s.id === n.id);
  const shape = crowdShape(n.id) ?? { dx: 0, dy: 20, sx: 26, sy: 20 };
  const sx0 = st ? st.x : n.x, sy0 = st ? st.y : n.y;
  const fill = Math.min(1, n.people / Math.max(1, n.capacity ?? 1));
  const reach = Math.max(0, Math.min(1, (fill - 0.3) / 0.5));
  const back = shape.back ?? { dx: shape.dx, dy: shape.dy * 1.9, sx: shape.sx, sy: shape.sy * 0.8 };
  const grow = 0.85 + 0.35 * fill;
  for (let i = 0; i < 14; i++) {
    const r = Math.random(), wFront = 0.35 - 0.1 * reach, wMain = 0.65 - 0.25 * reach, total = wFront + wMain + 0.35 * reach;
    let dx: number, dy: number, sx: number, sy: number;
    if (r * total < wFront) { dx = shape.dx; dy = shape.dy * 0.55; sx = shape.sx * 0.5; sy = shape.sy * 0.45; }
    else if (r * total < wFront + wMain) { dx = shape.dx; dy = shape.dy; sx = shape.sx * grow; sy = shape.sy * grow; }
    else { dx = back.dx; dy = back.dy; sx = back.sx; sy = back.sy; }
    const ox = dx + gauss() * sx * 0.5, oy = dy + gauss() * sy * 0.55;
    // the audience stands in front of the stage, never on or behind it
    if (shape.dy !== 0 && (Math.sign(oy) !== Math.sign(shape.dy) || Math.abs(oy) < 16)) continue;
    const x = sx0 + ox, y = sy0 + oy, k = kindAt(nav, x, y);
    if (k === 1 || (k === 2 && Math.random() < 0.25)) return { x, y };
  }
  const c = snap(nav, n, "any");
  return { x: c.x + gauss() * 6, y: c.y + gauss() * 6 };
}

/** queue spots: two abreast along the alley at the counter, the rest bunched around its door */
function queueSpots(nav: Nav, n: FlowNode, count: number): { x: number; y: number }[] {
  const door = snap(nav, n);
  const line = findPath(nav, door, HUB);
  const out: { x: number; y: number }[] = [];
  const along = Math.min(count, Math.floor(Math.min(line.length, 90) / 1.25));
  for (let i = 0; i < along; i++) {
    const p = pointAt(line, 1.5 + Math.floor(i / 2) * 2.5);
    const side = i % 2 ? 1 : -1, w = Math.min(1.3, Math.max(0, clearAt(nav, p.x, p.y) - 1.5));
    out.push({ x: p.x - p.dy * side * w + gauss() * 0.35, y: p.y + p.dx * side * w + gauss() * 0.35 });
  }
  for (let i = along, tries = 0; i < count && tries < count * 12; tries++) {
    const x = door.x + gauss() * 7, y = door.y + gauss() * 7;
    if (kindAt(nav, x, y)) { out.push({ x, y }); i++; }
  }
  return out;
}

/** `zoom` = screen px per map unit: dots grow a little when zoomed in, so a crowd still reads as a crowd. */
export function FlowLayer({ model, project, width, height, dark, zoom, venue }: { model: FlowModel; project: React.MutableRefObject<Project>; width: number; height: number; dark: boolean; zoom: number; venue: VenueId }) {
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const canvas = useRef<HTMLCanvasElement>(null);
  const modelRef = useRef(model);
  modelRef.current = model;
  const standing = useRef(new Map<string, Spot[]>());
  const walkers = useRef<Walker[]>([]);
  const acc = useRef(new Map<string, number>());
  const paths = useRef(new Map<string, NavPath>());
  const pulses = useRef<Pulse[]>([]);
  const navRef = useRef<Nav>(getNav(venue));

  // a new layout: new walk grid, nothing carries over
  useEffect(() => { navRef.current = getNav(venue); standing.current.clear(); walkers.current = []; acc.current.clear(); paths.current.clear(); }, [venue]);

  // standing dots follow the counts: add or remove only the difference, so the crowd does not reshuffle every tick
  useEffect(() => {
    const nav = navRef.current, per = model.perDot;
    const seen = new Set<string>();
    const total = model.nodes.reduce((a, n) => a + Math.round(n.people / per), 0);
    const squeeze = total > MAX_STANDING ? MAX_STANDING / total : 1;
    for (const n of model.nodes) {
      seen.add(n.id);
      const want = Math.round((n.people / per) * squeeze);
      const list = standing.current.get(n.id) ?? [];
      if (n.kind === "stage") {
        // people stand in small bunches (friends, groups), denser towards the stage
        while (list.length < want) {
          const c = stageSpot(nav, n), size = Math.min(want - list.length, 2 + Math.floor(Math.random() * 5));
          for (let k = 0, tries = 0; k < size && tries < size * 4; tries++) {
            const x = c.x + (k ? gauss() * 1.9 : 0), y = c.y + (k ? gauss() * 1.6 : 0);
            if (!kindAt(nav, x, y)) continue;
            list.push({ x, y, ph: Math.random() * Math.PI * 2 }); k++;
          }
        }
        while (list.length > want) list.splice(Math.floor(Math.random() * list.length), 1);
      } else if (list.length !== want) {
        // a queue is an ordered line: rebuild it from the counter outwards
        list.length = 0;
        for (const p of queueSpots(nav, n, want)) list.push({ ...p, ph: Math.random() * Math.PI * 2 });
      }
      standing.current.set(n.id, list);
    }
    for (const id of [...standing.current.keys()]) if (!seen.has(id)) standing.current.delete(id);
    pulses.current = model.nodes.filter((n) => n.kind !== "stage" || n.status !== "ok").map((n) => ({ node: n, ph: hash(n.id) }));
  }, [model]);

  useEffect(() => {
    const el = canvas.current; if (!el) return;
    const ctx = el.getContext("2d"); if (!ctx) return;
    const css = getComputedStyle(document.documentElement);
    const col: Record<Tone, string> = dark
      ? (Object.fromEntries((Object.keys(FALLBACK) as Tone[]).map((k) => [k, (VARS[k] && css.getPropertyValue(VARS[k]!).trim()) || FALLBACK[k]])) as Record<Tone, string>)
      : LIGHT;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let raf = 0, last = performance.now(), t0 = last;
    const pathFor = (r: FlowRoute, budget: { n: number }) => {
      let p = paths.current.get(r.id);
      if (!p && budget.n > 0) { budget.n--; p = findPath(navRef.current, r.from, r.to); paths.current.set(r.id, p); }
      return p;
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const time = (now - t0) / 1000;
      const m = modelRef.current, P = project.current, per = m.perDot, nav = navRef.current;
      const z = Math.max(0.8, Math.min(2.4, Math.sqrt(zoomRef.current / 0.7)));
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // spawn walkers in small groups (friends walk together) so each route carries perMin x walkMin people on the way
      const live = new Set<string>(), budget = { n: 6 };
      for (const r of m.routes) {
        live.add(r.id);
        const path = pathFor(r, budget); if (!path || path.length < 4) continue;
        const target = r.walking / per;
        const tVis = Math.max(3, Math.min(12, path.length / SCREEN_SPEED));
        const half = Math.min(9, 2.2 + Math.sqrt(r.perMin) * 0.5);
        const spawn = (s: number) => {
          const g = Math.random(), size = g < 0.45 ? 1 : g < 0.75 ? 2 : g < 0.92 ? 3 : 4;
          const speed = (path.length / tVis) * (0.82 + Math.random() * 0.36), lane = Math.max(-1, Math.min(1, gauss() * 0.42)) * half;
          for (let k = 0; k < size; k++) walkers.current.push({ path, s: s - k * 1.7, speed, lane: lane + (k % 2 ? 1.3 : -1.3) * Math.min(1, k), tone: r.toStatus, wob: Math.random() * 6.3 });
          return size;
        };
        // a stream seen for the first time is already under way: spread its walkers along the whole path
        if (!acc.current.has(r.id)) {
          const room = Math.max(0, MAX_WALKERS - walkers.current.length), n = Math.min(Math.round(target), Math.round(room * 0.6));
          for (let placed = 0; placed < n;) placed += spawn(Math.random() * path.length);
        }
        let a = (acc.current.get(r.id) ?? Math.random()) + (reduce ? 0 : (target / tVis) * dt);
        while (a >= 1 && walkers.current.length < MAX_WALKERS) a -= spawn(0);
        if (a >= 1) a = 0.999;
        acc.current.set(r.id, a);
      }
      for (const id of [...acc.current.keys()]) if (!live.has(id)) acc.current.delete(id);

      const rim = dark ? "rgba(8,10,20,.78)" : "rgba(255,255,255,.9)";

      // pulses: red / orange / green rings from every place with data (reports-only places too)
      for (const p of pulses.current) {
        const n = p.node, tone: Tone = n.status;
        const period = n.status === "critical" ? 1.3 : n.status === "busy" ? 2 : 3.2;
        const f = ((time / period) + p.ph) % 1;
        const s = P(n.x, n.y);
        const maxR = (n.kind === "stage" ? 60 : 16 + (n.status === "critical" ? 18 : n.status === "busy" ? 11 : 6)) * s.k;
        ctx.beginPath(); ctx.arc(s.x, s.y, 6 * s.k + f * maxR, 0, Math.PI * 2);
        ctx.strokeStyle = col[tone]; ctx.globalAlpha = (1 - f) * (n.status === "ok" ? 0.45 : 0.8); ctx.lineWidth = n.status === "critical" ? 2.4 : 1.6; ctx.stroke();
      }

      // standing crowds and queues: tight dots with a slow sway, a dark rim under each so they read on bright lawns
      for (const n of m.nodes) {
        const list = standing.current.get(n.id); if (!list?.length) continue;
        const r0 = P(n.x, n.y).k, r = Math.max(1.1, 1.25 * r0 * z), rimW = dark ? 1.1 : 0.9;
        const pts: { x: number; y: number }[] = [];
        for (const d of list) {
          const sway = reduce ? 0 : Math.sin(time * 0.9 + d.ph) * 0.45;
          const s = P(d.x + sway, d.y + (reduce ? 0 : Math.cos(time * 0.7 + d.ph) * 0.35));
          if (s.x < -4 || s.y < -4 || s.x > width + 4 || s.y > height + 4) continue;
          pts.push(s);
        }
        ctx.globalAlpha = 0.85; ctx.fillStyle = rim; ctx.beginPath();
        for (const s of pts) { ctx.moveTo(s.x + r + rimW, s.y); ctx.arc(s.x, s.y, r + rimW, 0, Math.PI * 2); }
        ctx.fill();
        ctx.globalAlpha = 0.95; ctx.fillStyle = col[n.status]; ctx.beginPath();
        for (const s of pts) { ctx.moveTo(s.x + r, s.y); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); }
        ctx.fill();
      }

      // walkers: along the alley, on their lane (never wider than the alley), with a short tail; coloured by destination
      const keep: Walker[] = [];
      ctx.lineCap = "round";
      const byTone = new Map<Tone, { hx: number; hy: number; tx: number; ty: number; r: number; fade: number }[]>();
      for (const w of walkers.current) {
        w.s += reduce ? 0 : w.speed * dt;
        if (w.s >= w.path.length) continue;
        keep.push(w);
        if (w.s < 0) continue;
        const p = pointAt(w.path, w.s);
        const room = Math.max(0, clearAt(nav, p.x, p.y) - 1.6);
        const lane = Math.max(-room, Math.min(room, w.lane + (reduce ? 0 : Math.sin(time * 1.7 + w.wob) * 0.35)));
        const hx = p.x - p.dy * lane, hy = p.y + p.dx * lane;
        const a = P(hx, hy);
        if (a.x < -10 || a.y < -10 || a.x > width + 10 || a.y > height + 10) continue;
        const b = P(hx - p.dx * 3.2, hy - p.dy * 3.2);
        const u = w.s / w.path.length;
        const list = byTone.get(w.tone) ?? []; byTone.set(w.tone, list);
        list.push({ hx: a.x, hy: a.y, tx: b.x, ty: b.y, r: Math.max(1.1, 1.4 * a.k * z), fade: Math.min(1, u * 10, (1 - u) * 8) });
      }
      walkers.current = keep;
      for (const [tone, list] of byTone) {
        const c = col[tone];
        ctx.strokeStyle = c;
        for (const d of list) { ctx.globalAlpha = 0.45 * d.fade; ctx.lineWidth = d.r * 1.5; ctx.beginPath(); ctx.moveTo(d.tx, d.ty); ctx.lineTo(d.hx, d.hy); ctx.stroke(); }
        for (const d of list) {
          ctx.globalAlpha = d.fade; ctx.fillStyle = rim;
          ctx.beginPath(); ctx.arc(d.hx, d.hy, d.r + 1.1, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = c; ctx.beginPath(); ctx.arc(d.hx, d.hy, d.r, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [width, height, dark, project]);

  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  return <canvas ref={canvas} data-testid="flow-layer" width={Math.round(width * dpr)} height={Math.round(height * dpr)} className="pointer-events-none absolute inset-0 block h-full w-full" aria-hidden="true"/>;
}
