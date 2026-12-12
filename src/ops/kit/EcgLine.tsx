import { useEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";
import { useHeartbeat } from "./heartbeat";

export type EcgEvent = { id: string; level: "S" | "M" | "L" };
type Spike = { n0: number; amp: number; kind: "beat" | "report" };

const SPEED = 110; // px / s the trace scrolls left
const REPORT_AMP = { S: 0.34, M: 0.62, L: 0.95 } as const;

const cssColor = (name: string, fallback: string) => (typeof document === "undefined" ? fallback : getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback);

/** Normalised lead value (-1..1, positive = up) `age` columns after a heartbeat began. */
function beatShape(age: number): number {
  if (age < 0 || age > 44) return 0;
  const bump = (center: number, width: number, height: number) => height * Math.exp(-((age - center) ** 2) / (2 * width * width));
  return bump(6, 2.6, 0.14) - bump(14, 0.9, 0.2) + bump(17, 1.1, 1) - bump(20.5, 1.2, 0.34) + bump(33, 3.6, 0.22);
}
/** Sharp, narrow spike for an incoming report. */
function reportShape(age: number): number {
  if (age < 0 || age > 12) return 0;
  if (age < 3) return age / 3;
  return age < 9 ? 1 - ((age - 3) / 6) * 1.25 : -0.25 * (1 - (age - 9) / 3);
}

export function EcgLine({ reportsPerMin = 0, maxWait = 0, className = "", height = 28, label = true, events }: { reportsPerMin?: number; maxWait?: number; className?: string; height?: number; label?: boolean; events?: EcgEvent[] }) {
  const { bpm, beat } = useHeartbeat(reportsPerMin);
  const reduce = useReducedMotion();
  const color = maxWait > 15 ? cssColor("--color-crit", "#ff2d2d") : maxWait > 8 ? cssColor("--color-warn", "#ffd60a") : cssColor("--color-neon", "#00ff00");
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const spikes = useRef<Spike[]>([]);
  const column = useRef(0);
  const seen = useRef<Set<string> | null>(null);
  const colorRef = useRef(color);
  colorRef.current = color;
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;

  // heartbeat spike (driven by the shared heartbeat so it lines up with the logo + live dot)
  useEffect(() => { if (!reduce) spikes.current.push({ n0: column.current, amp: 1, kind: "beat" }); }, [beat, reduce]);

  // report spikes: the first batch is history and does not spike
  useEffect(() => {
    if (!events) return;
    if (!seen.current) { seen.current = new Set(events.map((e) => e.id)); return; }
    for (const e of events) {
      if (seen.current.has(e.id)) continue;
      seen.current.add(e.id);
      if (seen.current.size > 400) seen.current = new Set(events.map((x) => x.id));
      if (!reduce) spikes.current.push({ n0: column.current + 1, amp: REPORT_AMP[e.level], kind: "report" });
    }
  }, [events, reduce]);

  useEffect(() => {
    const el = canvas.current, box = wrap.current;
    if (!el || !box) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    let raf = 0, last = 0, carry = 0, w = 0;
    let values = new Float32Array(0);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      const rect = box.getBoundingClientRect();
      w = Math.max(40, Math.floor(rect.width));
      el.width = w * dpr; el.height = height * dpr; el.style.width = w + "px"; el.style.height = height + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const next = new Float32Array(w);
      next.set(values.subarray(Math.max(0, values.length - w)), Math.max(0, w - values.length));
      values = next;
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(box);
    const valueAt = (n: number) => {
      let v = 0;
      for (const s of spikes.current) v += (s.kind === "beat" ? beatShape(n - s.n0) : reportShape(n - s.n0)) * s.amp;
      return v + Math.sin(n * 0.37) * 0.015;
    };
    // pre-roll a full trace of past beats so the strip looks continuous from the first frame
    const spacing = Math.max(48, Math.round(SPEED * 60 / bpmRef.current));
    spikes.current = [];
    for (let n0 = w - 24; n0 > -44; n0 -= spacing) spikes.current.push({ n0, amp: 1, kind: "beat" });
    for (let x = 0; x < w; x++) values[x] = valueAt(x);
    column.current = w - 1;
    const draw = () => {
      ctx.clearRect(0, 0, w, height);
      const mid = height * 0.58, amp = height * 0.52, c = colorRef.current;
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, "rgba(255,255,255,0)"); grad.addColorStop(0.18, c); grad.addColorStop(1, c);
      ctx.strokeStyle = grad; ctx.lineWidth = 1.5; ctx.lineJoin = "round"; ctx.shadowColor = c; ctx.shadowBlur = 4;
      ctx.beginPath();
      for (let x = 0; x < values.length; x++) { const y = mid - values[x]! * amp; if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke();
      ctx.shadowBlur = 0; ctx.fillStyle = c;
      ctx.beginPath(); ctx.arc(values.length - 2, mid - (values[values.length - 1] ?? 0) * amp, 2.2, 0, Math.PI * 2); ctx.fill();
    };
    if (reduce) {
      for (let i = 0; i < w; i++) values[i] = beatShape(i - w * 0.6) * 0.9 + beatShape(i - w * 0.2) * 0.9;
      draw();
      return () => ro.disconnect();
    }
    const frame = (now: number) => {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      carry += dt * SPEED;
      const steps = Math.floor(carry);
      carry -= steps;
      if (steps > 0) {
        const keep = Math.max(0, values.length - steps);
        values.copyWithin(0, values.length - keep);
        for (let i = 0; i < steps; i++) { column.current++; values[keep + i] = valueAt(column.current); }
        const horizon = column.current - 60;
        spikes.current = spikes.current.filter((s) => s.n0 > horizon);
      }
      draw();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [height, reduce]);

  return <div className={`flex items-center gap-3 ${className}`} style={{ height }}>
    <div ref={wrap} className="min-w-0 flex-1" style={{ height }}><canvas ref={canvas} aria-hidden="true" className="block" style={{ height }} /></div>
    {label && <span className="shrink-0 font-mono text-[10px] font-bold tracking-wider text-neon">PULS · {Math.round(bpm)} BPM</span>}
  </div>;
}
