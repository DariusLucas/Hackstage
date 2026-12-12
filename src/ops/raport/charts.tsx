/**
 * Raport chart kit: hand-drawn SVG so every chart shares one look and one hover.
 *  - one axis per chart, solid hairline grid, 2px lines, ranges as 10-15% washes
 *  - no data = a gap and a hatched "Fără date" strip, never a 0
 *  - hovering any time chart moves a crosshair on every time chart (shared store); drag picks a range
 */
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { formatClock } from "@shared/time";
import type { R3 } from "@shared/engine/raportStats";

export const C = {
  ok: "var(--color-ok)", warn: "var(--color-warn)", crit: "var(--color-crit)",
  accent: "var(--color-neon)", stage: "var(--color-stage)", ink: "var(--color-ink)", ink2: "var(--color-ink-2)", muted: "var(--color-muted)",
  grid: "rgb(170 190 255 / 0.08)", axis: "rgb(170 190 255 / 0.16)",
};
export const MONO = "JetBrains Mono, ui-monospace, monospace";
export const statusColor = (w: number) => w < 5 ? C.ok : w <= 10 ? C.warn : C.crit;

// ------------------------------------------------------------------------------------------------ shared hover

type Hover = { t: number | null; src: string | null };
let hover: Hover = { t: null, src: null };
const subs = new Set<() => void>();
export const setHover = (h: Hover) => { if (h.t === hover.t && h.src === hover.src) return; hover = h; subs.forEach((f) => f()); };
export const useHover = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => hover, () => hover);

// ------------------------------------------------------------------------------------------------ helpers

export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((es) => setW(es[0]!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function segments<T>(vals: (T | null)[]): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let s = -1;
  vals.forEach((v, i) => { if (v !== null && s < 0) s = i; if (v === null && s >= 0) { out.push({ start: s, end: i - 1 }); s = -1; } });
  if (s >= 0) out.push({ start: s, end: vals.length - 1 });
  return out;
}

/** clock ticks at a step that keeps labels >= ~64px apart */
function timeTicks(t0: number, t1: number, px: number): number[] {
  const span = Math.max(1, t1 - t0);
  const step = [15, 30, 60, 120, 180, 240].find((s) => (s / span) * px >= 64) ?? 240;
  const out: number[] = [];
  const first = Math.ceil((18 * 60 + t0) / step) * step - 18 * 60;
  for (let t = first; t <= t1 + 1e-9; t += step) out.push(t);
  return out;
}

/** A hatched no-data fill (45°), defined once per svg */
const Hatch = ({ id }: { id: string }) => (
  <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <rect width="6" height="6" fill="rgb(140 148 179 / 0.04)" />
    <line x1="0" y1="0" x2="0" y2="6" stroke="rgb(140 148 179 / 0.22)" strokeWidth="1.2" />
  </pattern>
);

export function Tip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  const flip = x > width * 0.62;
  return (
    <div role="tooltip" className="pointer-events-none absolute z-20 min-w-[170px] max-w-[360px] whitespace-nowrap rounded-lg border border-line-strong bg-[#0a1020]/95 px-3 py-2 text-[12px] leading-snug shadow-[0_12px_32px_-12px_rgb(0_0_0/0.8)] backdrop-blur"
      style={{ left: x, top: y, transform: `translate(${flip ? "calc(-100% - 14px)" : "14px"}, -50%)` }}>
      {children}
    </div>
  );
}
/** tooltip row: a short line key, the value strong, the label quiet */
export const TipRow = ({ color, value, label, dashed }: { color?: string; value: ReactNode; label: ReactNode; dashed?: boolean }) => (
  <div className="flex items-baseline gap-2 py-[1px]">
    {color && <i className="inline-block w-3 shrink-0 translate-y-[-3px] border-t-2" style={{ borderColor: color, borderTopStyle: dashed ? "dashed" : "solid" }} />}
    <span className="whitespace-nowrap font-mono text-[12.5px] font-semibold text-ink">{value}</span>
    <span className="whitespace-nowrap text-muted">{label}</span>
  </div>
);
export const TipHead = ({ children }: { children: ReactNode }) => <div className="mb-1 font-mono text-[11px] text-muted">{children}</div>;

// ------------------------------------------------------------------------------------------------ time chart

export interface TimeSeries {
  id: string;
  label: string;
  color: string;
  values: (number | null)[];
  band?: (R3 | null)[];
  dashed?: boolean;
  width?: number;
  /** colour the line by wait status (green < 5, yellow 5-10, red > 10) */
  status?: boolean;
  /** band/area wash opacity */
  wash?: number;
}
export interface TimeMarker { t: number; label: string }

export function TimeChart({ id, times, height, yMax, yTicks, yFmt, series, statusBands, markers = [], refLine, now, tip, onSelect, noDataLabel, ariaLabel, compact }: {
  id: string; times: number[]; height: number; yMax: number; yTicks: number[]; yFmt: (v: number) => string;
  series: TimeSeries[]; statusBands?: boolean; markers?: TimeMarker[]; refLine?: { v: number; label: string };
  now?: number; tip: (i: number) => ReactNode; onSelect?: (from: number, to: number) => void; noDataLabel: string; ariaLabel: string; compact?: boolean;
}) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const h = useHover();
  const [drag, setDrag] = useState<{ a: number; b: number } | null>(null);
  const L = compact ? 34 : 46, R = compact ? 8 : 14, T = markers.length ? 16 : 8, B = 22;
  const t0 = times[0] ?? 0, t1 = times.at(-1) ?? t0 + 1;
  const pw = Math.max(10, W - L - R), ph = height - T - B;
  const x = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * pw;
  const y = (v: number) => T + ph * (1 - Math.min(v, yMax) / yMax);
  const idxAt = (px: number) => Math.max(0, Math.min(times.length - 1, Math.round(((px - L) / pw) * (times.length - 1))));
  const gid = `g-${id}`;

  const paths = useMemo(() => series.map((s) => {
    const segs = segments(s.values);
    const line = segs.map(({ start, end }) => times.slice(start, end + 1).map((t, k) => `${k ? "L" : "M"}${x(t).toFixed(1)},${y(s.values[start + k]!).toFixed(1)}`).join("")).join("");
    const band = s.band ? segments(s.band).map(({ start, end }) => {
      const top = times.slice(start, end + 1).map((t, k) => `${x(t).toFixed(1)},${y(s.band![start + k]!.hi).toFixed(1)}`);
      const bot = times.slice(start, end + 1).map((t, k) => `${x(t).toFixed(1)},${y(s.band![start + k]!.lo).toFixed(1)}`).reverse();
      return `M${[...top, ...bot].join("L")}Z`;
    }).join("") : "";
    // single isolated points still need a mark
    const dots = segs.filter((g) => g.start === g.end).map((g) => ({ cx: x(times[g.start]!), cy: y(s.values[g.start]!) }));
    return { line, band, dots };
  }), [series, times, W, height, yMax]); // eslint-disable-line react-hooks/exhaustive-deps

  // stretches where the first series has no data
  const gaps = useMemo(() => {
    const vals = series[0]?.values ?? [];
    const out: { a: number; b: number }[] = [];
    let s = -1;
    vals.forEach((v, i) => { if (v === null && s < 0) s = i; if (v !== null && s >= 0) { out.push({ a: s, b: i }); s = -1; } });
    if (s >= 0) out.push({ a: s, b: vals.length - 1 });
    return out.filter((g) => g.b > g.a);
  }, [series]);

  const hi = h.t !== null && h.t >= t0 && h.t <= t1 ? Math.round((h.t - t0) / Math.max(1e-9, (t1 - t0)) * (times.length - 1)) : null;
  const mine = h.src === id && hi !== null;
  const ticks = timeTicks(t0, t1, pw);

  const onMove = (e: React.PointerEvent) => {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const px = e.clientX - r.left;
    const i = idxAt(px);
    setHover({ t: times[i]!, src: id });
    if (drag) setDrag({ ...drag, b: px });
  };
  const onDown = (e: React.PointerEvent) => {
    if (!onSelect || e.button !== 0) return;
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    (e.currentTarget as SVGElement).setPointerCapture?.(e.pointerId);
    setDrag({ a: e.clientX - r.left, b: e.clientX - r.left });
  };
  const onUp = () => {
    if (drag && onSelect && Math.abs(drag.b - drag.a) > 10) {
      const a = times[idxAt(Math.min(drag.a, drag.b))]!, b = times[idxAt(Math.max(drag.a, drag.b))]!;
      if (b - a >= 5) onSelect(a, b);
    }
    setDrag(null);
  };

  return (
    <div ref={ref} className="relative select-none" style={{ height }}>
      {W > 0 && (
        <svg width={W} height={height} role="img" aria-label={ariaLabel} className={onSelect ? "cursor-crosshair" : undefined}
          onPointerMove={onMove} onPointerLeave={() => { setHover({ t: null, src: null }); }} onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => setDrag(null)}>
          <defs>
            <Hatch id={`${gid}-hatch`} />
            <linearGradient id={`${gid}-st`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={y(0)} y2={y(yMax)}>
              <stop offset="0" stopColor="var(--color-ok)" /><stop offset={Math.min(1, 5 / yMax)} stopColor="var(--color-ok)" />
              <stop offset={Math.min(1, 5 / yMax)} stopColor="var(--color-warn)" /><stop offset={Math.min(1, 10 / yMax)} stopColor="var(--color-warn)" />
              <stop offset={Math.min(1, 10 / yMax)} stopColor="var(--color-crit)" /><stop offset="1" stopColor="var(--color-crit)" />
            </linearGradient>
            <clipPath id={`${gid}-clip`}><rect x={L} y={T - 2} width={pw} height={ph + 4} /></clipPath>
          </defs>
          {statusBands && <g>
            <rect x={L} width={pw} y={y(Math.min(5, yMax))} height={y(0) - y(Math.min(5, yMax))} fill="var(--color-ok)" opacity={0.045} />
            {yMax > 5 && <rect x={L} width={pw} y={y(Math.min(10, yMax))} height={y(5) - y(Math.min(10, yMax))} fill="var(--color-warn)" opacity={0.05} />}
            {yMax > 10 && <rect x={L} width={pw} y={y(yMax)} height={y(10) - y(yMax)} fill="var(--color-crit)" opacity={0.04} />}
          </g>}
          {yTicks.map((v) => <g key={v}>
            <line x1={L} x2={L + pw} y1={y(v)} y2={y(v)} stroke={v === 0 ? C.axis : C.grid} />
            <text x={L - 7} y={y(v) + 3.5} fontSize={10.5} textAnchor="end" fill={C.muted} fontFamily={MONO}>{yFmt(v)}</text>
          </g>)}
          {ticks.map((t) => <text key={t} x={x(t)} y={height - 6} fontSize={10.5} textAnchor="middle" fill={C.muted} fontFamily={MONO}>{formatClock(t)}</text>)}
          {gaps.map((g) => { const a = x(times[g.a]!), b = x(times[g.b]!); return <g key={g.a}>
            <rect x={a} width={Math.max(0, b - a)} y={T} height={ph} fill={`url(#${gid}-hatch)`} />
            {b - a > 74 && <text x={(a + b) / 2} y={T + ph / 2 + 4} fontSize={11} textAnchor="middle" fill={C.muted}>{noDataLabel}</text>}
          </g>; })}
          {refLine && <g>
            <line x1={L} x2={L + pw} y1={y(refLine.v)} y2={y(refLine.v)} stroke={C.ink2} strokeWidth={1.2} strokeDasharray="6 4" opacity={0.6} />
            <text x={L + pw - 4} y={y(refLine.v) - 5} fontSize={10.5} textAnchor="end" fill={C.ink2} fontFamily={MONO}>{refLine.label}</text>
          </g>}
          {now !== undefined && now > t0 && now < t1 && <g>
            <line x1={x(now)} x2={x(now)} y1={T} y2={T + ph} stroke={C.ink2} strokeWidth={1} opacity={0.35} />
          </g>}
          <g clipPath={`url(#${gid}-clip)`}>
            {series.map((s, k) => paths[k]!.band && <path key={`b${s.id}`} d={paths[k]!.band} fill={s.status ? `url(#${gid}-st)` : s.color} opacity={s.wash ?? 0.14} />)}
            {series.map((s, k) => <path key={`l${s.id}`} d={paths[k]!.line} fill="none" stroke={s.status ? `url(#${gid}-st)` : s.color} strokeWidth={s.width ?? 2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? "5 4" : undefined} />)}
            {series.map((s, k) => paths[k]!.dots.map((d) => <circle key={`d${s.id}${d.cx}`} cx={d.cx} cy={d.cy} r={3} fill={s.status ? `url(#${gid}-st)` : s.color} />))}
          </g>
          {markers.map((m, k) => { const mx = x(m.t); if (m.t < t0 || m.t > t1) return null; return <g key={k}>
            <line x1={mx} x2={mx} y1={T - 6} y2={T + ph} stroke={C.ink} strokeWidth={1} opacity={0.16} />
            <path d={`M${mx},${T - 12} l4,4 l-4,4 l-4,-4 z`} fill={C.ink} opacity={0.85}><title>{`${formatClock(m.t)} · ${m.label}`}</title></path>
          </g>; })}
          {hi !== null && <g pointerEvents="none">
            <line x1={x(times[hi]!)} x2={x(times[hi]!)} y1={T} y2={T + ph} stroke={C.ink} strokeWidth={1} opacity={mine ? 0.5 : 0.28} />
            {series.map((s) => { const v = s.values[hi]; return v === null || v === undefined ? null : <circle key={s.id} cx={x(times[hi]!)} cy={y(v)} r={4.5} fill={s.status ? statusColor(v) : s.color} stroke="var(--color-surface)" strokeWidth={2} />; })}
          </g>}
          {drag && Math.abs(drag.b - drag.a) > 2 && <rect x={Math.max(L, Math.min(drag.a, drag.b))} y={T} width={Math.abs(drag.b - drag.a)} height={ph} fill={C.accent} opacity={0.12} stroke={C.accent} strokeOpacity={0.5} />}
        </svg>
      )}
      {mine && hi !== null && !drag && <Tip x={x(times[hi]!)} y={T + ph / 2} width={W}>{tip(hi)}</Tip>}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ columns per hour

export interface Column { key: string; label: string; value: number | null; lo?: number; hi?: number; tip: ReactNode }

export function Columns({ cols, height, color, yFmt, noDataLabel, ariaLabel, highlight }: { cols: Column[]; height: number; color: string; yFmt: (v: number) => string; noDataLabel: string; ariaLabel: string; highlight?: string }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hov, setHov] = useState<number | null>(null);
  const L = 46, R = 8, T = 10, B = 22;
  const pw = Math.max(10, W - L - R), ph = height - T - B;
  const top = niceMax(Math.max(1, ...cols.map((c) => c.hi ?? c.value ?? 0)));
  const y = (v: number) => T + ph * (1 - v / top);
  const slot = pw / Math.max(1, cols.length), bw = Math.min(34, slot * 0.56);
  const ticks = [0, top / 2, top];
  return (
    <div ref={ref} className="relative" style={{ height }}>
      {W > 0 && <svg width={W} height={height} role="img" aria-label={ariaLabel} onPointerLeave={() => setHov(null)}>
        <defs><Hatch id="col-hatch" /></defs>
        {ticks.map((v) => <g key={v}><line x1={L} x2={L + pw} y1={y(v)} y2={y(v)} stroke={v === 0 ? C.axis : C.grid} /><text x={L - 7} y={y(v) + 3.5} fontSize={10.5} textAnchor="end" fill={C.muted} fontFamily={MONO}>{yFmt(v)}</text></g>)}
        {cols.map((c, i) => {
          const cx = L + slot * i + slot / 2;
          const active = hov === i || highlight === c.key;
          return <g key={c.key} onPointerEnter={() => setHov(i)} tabIndex={0} onFocus={() => setHov(i)} onBlur={() => setHov(null)} style={{ outline: "none" }}>
            <rect x={L + slot * i} y={T} width={slot} height={ph} fill="transparent" />
            {hov === i && <rect x={L + slot * i + 2} y={T} width={slot - 4} height={ph} rx={6} fill="rgb(170 190 255 / 0.05)" />}
            {c.value === null ? (
              <rect x={cx - bw / 2} y={T + ph * 0.35} width={bw} height={ph * 0.65} rx={4} fill="url(#col-hatch)" />
            ) : <>
              <path d={colPath(cx - bw / 2, y(c.value), bw, y(0) - y(c.value))} fill={color} opacity={active ? 1 : 0.78} />
              {c.lo !== undefined && c.hi !== undefined && c.hi > c.lo && <g stroke={C.ink} strokeOpacity={0.55} strokeWidth={1.2}>
                <line x1={cx} x2={cx} y1={y(c.hi)} y2={y(c.lo)} /><line x1={cx - 4} x2={cx + 4} y1={y(c.hi)} y2={y(c.hi)} /><line x1={cx - 4} x2={cx + 4} y1={y(c.lo)} y2={y(c.lo)} />
              </g>}
            </>}
            <text x={cx} y={height - 6} fontSize={10.5} textAnchor="middle" fill={active ? C.ink : C.muted} fontFamily={MONO}>{c.label}</text>
          </g>;
        })}
      </svg>}
      {hov !== null && W > 0 && <Tip x={L + slot * hov + slot / 2} y={T + ph / 2} width={W}>{cols[hov]!.value === null ? <><TipHead>{cols[hov]!.label}</TipHead><div className="text-muted">{noDataLabel}</div></> : cols[hov]!.tip}</Tip>}
    </div>
  );
}
/** a column: 4px rounded top, square at the baseline */
const colPath = (x: number, y: number, w: number, h: number) => {
  const r = Math.min(4, h, w / 2);
  if (h <= 0) return "";
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
};
export function niceMax(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const m = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((k) => k * p >= v) ?? 10;
  return m * p;
}

// ------------------------------------------------------------------------------------------------ horizontal bars

export interface HBar { id: string; label: ReactNode; value: number; end: ReactNode; color?: string; tip?: ReactNode; dim?: boolean }

export function HBars({ rows, max, onPick, selected, color }: { rows: HBar[]; max: number; onPick?: (id: string) => void; selected?: string | null; color: string }) {
  const [hov, setHov] = useState<string | null>(null);
  const ref = useRef<HTMLUListElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; w: number } | null>(null);
  return (
    <div className="relative">
      <ul ref={ref} className="space-y-1" onPointerLeave={() => { setHov(null); setPos(null); }}>
        {rows.map((r) => {
          const sel = selected === r.id, dim = (selected && !sel) || r.dim;
          return (
            <li key={r.id}>
              <button type="button" onClick={() => onPick?.(r.id)} disabled={!onPick}
                onPointerMove={(e) => { const box = ref.current!.getBoundingClientRect(); setHov(r.id); setPos({ x: e.clientX - box.left, y: e.clientY - box.top, w: box.width }); }}
                onFocus={(e) => { const box = ref.current!.getBoundingClientRect(), b = e.currentTarget.getBoundingClientRect(); setHov(r.id); setPos({ x: b.left - box.left + b.width * 0.6, y: b.top - box.top + b.height / 2, w: box.width }); }}
                onBlur={() => { setHov(null); setPos(null); }}
                className={`group grid w-full grid-cols-[minmax(92px,34%)_1fr_auto] items-center gap-3 rounded-md px-1.5 py-1 text-left transition-colors ${onPick ? "cursor-pointer hover:bg-surface-3/50" : "cursor-default"} ${sel ? "bg-surface-3/60" : ""}`}
                style={{ opacity: dim ? 0.45 : 1 }}>
                <span className="min-w-0 truncate text-[12.5px] font-medium text-ink-2 group-hover:text-ink">{r.label}</span>
                <span className="relative h-[14px]">
                  <span className="absolute inset-y-0 left-0 rounded-r-[4px]" style={{ width: `${Math.max(1.5, (r.value / Math.max(1e-9, max)) * 100)}%`, background: r.color ?? color, opacity: hov === r.id || sel ? 1 : 0.82 }} />
                </span>
                <span className="min-w-[52px] text-right font-mono text-[12px] text-ink">{r.end}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {hov && pos && rows.find((r) => r.id === hov)?.tip && <Tip x={pos.x} y={pos.y} width={pos.w}>{rows.find((r) => r.id === hov)!.tip}</Tip>}
    </div>
  );
}

/** Legend chip that mirrors the mark: a line key for lines, a swatch for fills */
export const LegendKey = ({ color, label, kind = "line", dashed }: { color: string; label: ReactNode; kind?: "line" | "fill" | "status" | "hatch"; dashed?: boolean }) => (
  <span className="inline-flex items-center gap-1.5 text-[11.5px] text-ink-2">
    {kind === "line" && <i className="inline-block w-4 border-t-2" style={{ borderColor: color, borderTopStyle: dashed ? "dashed" : "solid" }} />}
    {kind === "fill" && <i className="inline-block h-2.5 w-3 rounded-[3px]" style={{ background: color }} />}
    {kind === "status" && <i className="inline-block h-[3px] w-5 rounded-full" style={{ background: "linear-gradient(90deg, var(--color-ok) 0 33%, var(--color-warn) 33% 66%, var(--color-crit) 66%)" }} />}
    {kind === "hatch" && <i className="inline-block h-2.5 w-3 rounded-[3px]" style={{ background: "repeating-linear-gradient(45deg, rgb(140 148 179 / .35) 0 1.2px, transparent 1.2px 4px)" }} />}
    {label}
  </span>
);
