/**
 * Canvas layer for the "people flow" view: standing crowds and streams of dots between places, plus coloured
 * pulses from every place with data. Drawn flat on top of the tilted map through `project()`, like the labels,
 * so the tilted SVG stays a bounded box (see BLEED in FestivalMap) and thousands of dots cost one canvas.
 *
 * Positions are kept in map units and projected every frame, so pan, zoom and tilt move the dots with the map.
 */
import { useEffect, useRef } from "react";
import type { FacilityStatus } from "@shared/types";
import type { FlowModel, FlowNode, FlowRoute } from "@shared/engine/flows";
import { STAGE_CROWD } from "@shared/engine/density";
import { STAGES } from "@shared/venue";

type Project = (mx: number, my: number) => { x: number; y: number; k: number };
type Tone = FacilityStatus | "neutral";

interface Standing { ox: number; oy: number; ph: number }
interface Walker { route: FlowRoute; u: number; lane: number; speed: number; bend: number }
interface Pulse { node: FlowNode; ph: number }

const FALLBACK: Record<Tone, string> = { ok: "#00ff00", busy: "#ffd60a", critical: "#ff2d2d", closed: "#777777", neutral: "#e5e7eb" };
const VARS: Partial<Record<Tone, string>> = { ok: "--color-ok", busy: "--color-warn", critical: "--color-crit" };
/** NIBIRU's light ground: the same status colours, a shade deeper so small dots stay readable */
const LIGHT: Record<Tone, string> = { ok: "#12b312", busy: "#e3a600", critical: "#e11d1d", closed: "#6b7280", neutral: "#3b0b34" };

const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) / 4294967296; };

/** Where one more person of this crowd stands, relative to the node (same shapes as the heat map). */
function standSpot(n: FlowNode): { ox: number; oy: number } {
  if (n.kind !== "stage") return { ox: gauss() * 5.5, oy: 5 + gauss() * 7 };
  const st = STAGES.find((s) => s.id === n.id);
  const shape = STAGE_CROWD[n.id] ?? { dx: 0, dy: 20, sx: 26, sy: 20 };
  // node x/y is the crowd centre (stage + 0.7 * offset): work from the stage itself
  const sx0 = st ? st.x - n.x : 0, sy0 = st ? st.y - n.y : 0;
  const fill = Math.min(1, n.people / Math.max(1, n.capacity ?? 1));
  const reach = Math.max(0, Math.min(1, (fill - 0.3) / 0.5));
  const back = shape.back ?? { dx: shape.dx, dy: shape.dy * 1.9, sx: shape.sx, sy: shape.sy * 0.8 };
  const grow = 0.85 + 0.35 * fill;
  const r = Math.random(), wFront = 0.35 - 0.1 * reach, wMain = 0.65 - 0.25 * reach;
  const total = wFront + wMain + 0.35 * reach;
  let dx: number, dy: number, sx: number, sy: number;
  if (r * total < wFront) { dx = shape.dx; dy = shape.dy * 0.55; sx = shape.sx * 0.5; sy = shape.sy * 0.45; }
  else if (r * total < wFront + wMain) { dx = shape.dx; dy = shape.dy; sx = shape.sx * grow; sy = shape.sy * grow; }
  else { dx = back.dx; dy = back.dy; sx = back.sx; sy = back.sy; }
  // the audience stands in front of the stage, never on or behind it
  for (let i = 0; i < 6; i++) {
    const ox = dx + gauss() * sx * 0.7, oy = dy + gauss() * sy * 0.7;
    if (Math.sign(oy) === Math.sign(shape.dy) && Math.abs(oy) > 18) return { ox: sx0 + ox, oy: sy0 + oy };
  }
  return { ox: sx0 + dx, oy: sy0 + dy };
}

/** point on the curved walking line at u (0..1), with the dot's lane offset (wide in the middle, tight at the ends) */
function along(w: Walker, u: number) {
  const { from: a, to: b } = w.route;
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;
  const cx = (a.x + b.x) / 2 + nx * w.bend, cy = (a.y + b.y) / 2 + ny * w.bend;
  const i = 1 - u, x = i * i * a.x + 2 * i * u * cx + u * u * b.x, y = i * i * a.y + 2 * i * u * cy + u * u * b.y;
  const width = (4 + Math.min(22, Math.sqrt(w.route.perMin) * 0.9)) * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u))), 0.6);
  return { x: x + nx * w.lane * width, y: y + ny * w.lane * width };
}

/** `zoom` = screen px per map unit: dots grow a little when zoomed in, so a crowd still reads as a crowd. */
export function FlowLayer({ model, project, width, height, dark, zoom }: { model: FlowModel; project: React.MutableRefObject<Project>; width: number; height: number; dark: boolean; zoom: number }) {
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const canvas = useRef<HTMLCanvasElement>(null);
  const modelRef = useRef(model);
  modelRef.current = model;
  const standing = useRef(new Map<string, Standing[]>());
  const walkers = useRef<Walker[]>([]);
  const acc = useRef(new Map<string, number>());
  const pulses = useRef<Pulse[]>([]);

  // standing dots follow the counts: add or remove only the difference, so the crowd does not reshuffle every tick
  useEffect(() => {
    const per = model.perDot;
    const seen = new Set<string>();
    for (const n of model.nodes) {
      seen.add(n.id);
      const want = Math.round(n.people / per);
      const list = standing.current.get(n.id) ?? [];
      while (list.length < want) list.push({ ...standSpot(n), ph: Math.random() * Math.PI * 2 });
      while (list.length > want) list.splice(Math.floor(Math.random() * list.length), 1);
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
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const time = (now - t0) / 1000;
      const m = modelRef.current, P = project.current, per = m.perDot, z = Math.max(0.8, Math.min(2.4, Math.sqrt(zoomRef.current / 0.7)));
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // spawn walkers so each route carries perMin x walkMin people on the way (dots = people / perDot)
      const live = new Set<string>();
      for (const r of m.routes) {
        live.add(r.id);
        const target = r.walking / per;
        const tVis = Math.max(2.5, Math.min(9, r.walkMin * 2.2));
        let a = (acc.current.get(r.id) ?? Math.random()) + (reduce ? 0 : (target / tVis) * dt);
        while (a >= 1) { a -= 1; walkers.current.push({ route: r, u: 0, lane: Math.max(-1, Math.min(1, gauss() * 0.45)), speed: (1 / tVis) * (0.85 + Math.random() * 0.3), bend: (hash(r.id) - 0.5) * Math.min(160, Math.hypot(r.to.x - r.from.x, r.to.y - r.from.y) * 0.35) }); }
        acc.current.set(r.id, a);
      }
      for (const id of [...acc.current.keys()]) if (!live.has(id)) acc.current.delete(id);

      const rim = dark ? "rgba(8,10,20,.75)" : "rgba(255,255,255,.85)";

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

      // standing crowds: dots with a slow sway (a dark rim under each, so they read on the bright lawns)
      for (const n of m.nodes) {
        const list = standing.current.get(n.id); if (!list?.length) continue;
        const base = P(n.x, n.y), r = Math.max(1, 1.2 * base.k * z);
        const pts: { x: number; y: number }[] = [];
        for (const d of list) {
          const sway = reduce ? 0 : Math.sin(time * 0.9 + d.ph) * 1.2;
          const s = P(n.x + d.ox + sway, n.y + d.oy + Math.cos(time * 0.7 + d.ph) * (reduce ? 0 : 0.8));
          if (s.x < -4 || s.y < -4 || s.x > width + 4 || s.y > height + 4) continue;
          pts.push(s);
        }
        ctx.globalAlpha = 0.8; ctx.fillStyle = rim; ctx.beginPath();
        for (const s of pts) { ctx.moveTo(s.x + r + 0.9, s.y); ctx.arc(s.x, s.y, r + 0.9, 0, Math.PI * 2); }
        ctx.fill();
        ctx.globalAlpha = 0.95; ctx.fillStyle = col[n.status]; ctx.beginPath();
        for (const s of pts) { ctx.moveTo(s.x + r, s.y); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); }
        ctx.fill();
      }

      // walkers: a head and a short tail, coloured by where they are going
      const keep: Walker[] = [];
      ctx.lineCap = "round";
      for (const w of walkers.current) {
        w.u += reduce ? 0 : w.speed * dt;
        if (w.u >= 1) continue;
        keep.push(w);
        const h = along(w, w.u), tl = along(w, Math.max(0, w.u - 0.045));
        const a = P(h.x, h.y), b = P(tl.x, tl.y);
        if (a.x < -10 || a.y < -10 || a.x > width + 10 || a.y > height + 10) continue;
        const c = col[w.route.toStatus];
        const fade = Math.min(1, w.u * 8, (1 - w.u) * 6);
        ctx.globalAlpha = 0.5 * fade; ctx.strokeStyle = c; ctx.lineWidth = 2.4 * a.k * z;
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(a.x, a.y); ctx.stroke();
        ctx.globalAlpha = fade; ctx.fillStyle = rim;
        ctx.beginPath(); ctx.arc(a.x, a.y, 2.1 * a.k * z + 1, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = c;
        ctx.beginPath(); ctx.arc(a.x, a.y, 2.1 * a.k * z, 0, Math.PI * 2); ctx.fill();
      }
      walkers.current = keep.length > 6000 ? keep.slice(-6000) : keep;
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [width, height, dark, project]);

  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  return <canvas ref={canvas} data-testid="flow-layer" width={Math.round(width * dpr)} height={Math.round(height * dpr)} className="pointer-events-none absolute inset-0 block h-full w-full" aria-hidden="true"/>;
}
