import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { Activity, AlertTriangle, ArrowDownRight, ArrowUpRight, BadgeCheck, Beer, Check, CheckCircle2, ChevronDown, Clock3, CloudRain, Disc3, DoorOpen, Download, Gauge, MapPin, Menu, Pause, Play, Radio, Sparkles, Users, WifiOff, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatClock } from "@shared/time";
import { FACILITIES, LANDMARKS, LINEUP, MAP_H, MAP_W, SEA_Y, STAGES, ZONES } from "@shared/venue";
import type { DemoAction, FacilityState, IncidentCluster, PlanBScenario, TicketType } from "@shared/types";
import { Logo, PulseMark } from "@/ui/Logo";
import { createMockWorld, demoReport } from "../dev/mock";
import { useOpsPulse } from "../data";

import { cx, heatGradient, tone, facilityName } from "../kit/primitives";
import { lazy, Suspense } from "react";
const RealMap = lazy(() => import("./RealMap").then((module) => ({ default: module.RealMap })));
export function SchematicMapView({ facilities, onPick, selected, heat = true, labels = true, compact = false }: { facilities: FacilityState[]; onPick?: (id: string) => void; selected?: string; heat?: boolean; labels?: boolean; compact?: boolean }) {
  const reduce = useReducedMotion();
  const states = Object.fromEntries(facilities.map(f => [f.id, f]));
  return <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className="block h-full w-full rounded-md bg-bg-deep" role="img" aria-label="Harta live a festivalului">
    <defs><radialGradient id="sand"><stop stopColor="var(--color-navy)" stopOpacity=".78"/><stop offset="1" stopColor="var(--color-bg-deep)"/></radialGradient><radialGradient id="heat-ok"><stop stopColor="var(--color-ok)" stopOpacity=".48"/><stop offset="1" stopColor="var(--color-ok)" stopOpacity="0"/></radialGradient><radialGradient id="heat-ok-2"><stop stopColor="var(--color-ok-2)" stopOpacity=".48"/><stop offset="1" stopColor="var(--color-ok-2)" stopOpacity="0"/></radialGradient><radialGradient id="heat-warn"><stop stopColor="var(--color-warn)" stopOpacity=".48"/><stop offset="1" stopColor="var(--color-warn)" stopOpacity="0"/></radialGradient><radialGradient id="heat-hot"><stop stopColor="var(--color-hot)" stopOpacity=".48"/><stop offset="1" stopColor="var(--color-hot)" stopOpacity="0"/></radialGradient><radialGradient id="heat-crit"><stop stopColor="var(--color-crit)" stopOpacity=".48"/><stop offset="1" stopColor="var(--color-crit)" stopOpacity="0"/></radialGradient></defs>
    <rect width="1000" height="640" fill="url(#sand)" />
    <rect y={SEA_Y} width="1000" height="50" fill="var(--color-navy-2)" />
    {[600, 615, 630].map(y => <path key={y} d={`M0 ${y} Q140 ${y - 9} 280 ${y} T560 ${y} T840 ${y} T1120 ${y}`} fill="none" stroke="var(--color-info)" strokeOpacity=".16" />)}
    {!compact && <text x="500" y="623" textAnchor="middle" fill="var(--color-muted)" fontSize="12" letterSpacing="3">MAREA NEAGRĂ</text>}
    {!compact && ZONES.map(z => <g key={z.id}><rect x={z.rect.x + 5} y={z.rect.y + 5} width={z.rect.w - 10} height={z.rect.h - 10} fill="none" stroke="var(--color-line-strong)" strokeDasharray="5 8" />{labels && <text x={z.rect.x + 17} y={z.rect.y + 25} fill="var(--color-muted)" fontSize="11" letterSpacing="2">{z.name.ro.toUpperCase()}</text>}</g>)}
    {heat && facilities.map(f => { const meta = FACILITIES.find(x => x.id === f.id)!; return f.waitMin > 3 && <circle key={`h${f.id}`} cx={meta.x} cy={meta.y} r={40 + f.waitMin * 4} fill={heatGradient(f.waitMin)} style={{ mixBlendMode: "screen" }} />; })}
    {STAGES.map(s => { const playing = s.id === "main"; return <g key={s.id}><rect x={s.x - 55} y={s.y - 14} width="110" height="28" rx="7" fill="var(--color-surface-2)" stroke={playing ? "var(--color-neon)" : "var(--color-line-strong)"}/><text x={s.x} y={s.y + 5} fill="var(--color-ink)" fontSize="13" fontWeight="700" textAnchor="middle">{s.name}</text>{playing && [0, 1, 2].map((n) => <rect key={n} x={s.x + 42 + n * 4} y={s.y - 9 - (n % 2) * 3} width="2" height={5 + (n % 2) * 4} fill="var(--color-neon)" />)}</g>; })}
    {LANDMARKS.map(item => <g key={item.id}><rect x={item.x - 4} y={item.y - 10} width="8" height="8" rx="2" fill="var(--color-info)"/><text x={item.x + 8} y={item.y - 3} fill="var(--color-ink-2)" fontSize="11">{item.label.ro}</text></g>)}
    {FACILITIES.map(meta => { const f = states[meta.id]; if (!f) return null; const r = Math.max(8, Math.min(34, 8 + Math.sqrt(f.queue) * .9)); return <g key={f.id} onClick={() => onPick?.(f.id)} className={onPick ? "cursor-pointer" : ""}>
      {f.status !== "ok" && !reduce && <circle cx={meta.x} cy={meta.y} r={r + 4} fill="none" stroke={tone(f.waitMin)} strokeWidth="2" opacity=".8"><animate attributeName="r" values={`${r + 2};${r + 18}`} dur={f.status === "critical" ? "1.2s" : "2.4s"} repeatCount="indefinite"/><animate attributeName="opacity" values=".8;0" dur="2.4s" repeatCount="indefinite"/></circle>}
      <circle cx={meta.x} cy={meta.y} r={r} fill={f.status === "closed" ? "var(--color-surface-3)" : tone(f.waitMin)} fillOpacity=".95" stroke={f.status === "closed" ? "var(--color-crit)" : selected === f.id ? "var(--color-neon)" : "var(--color-bg)"} strokeWidth={selected === f.id ? 4 : 2}/>
      {f.status === "closed" && <g stroke="var(--color-crit)" strokeWidth="3" strokeLinecap="round"><path d={`M${meta.x-4} ${meta.y-4} l8 8`}/><path d={`M${meta.x+4} ${meta.y-4} l-8 8`}/></g>}
      {labels && <text x={meta.x} y={meta.y + r + 14} textAnchor="middle" fill="var(--color-ink-2)" stroke="var(--color-bg)" strokeWidth="3" paintOrder="stroke" fontSize="11" fontWeight="700">{meta.short}</text>}
      <title>{meta.name.ro} · {f.status === "closed" ? "ÎNCHISĂ · " : ""}{f.waitMin.toFixed(1)} min · nivel de încredere</title>
    </g>; })}
  </svg>;
}

type MapMode = "real" | "schema";
function initialMode(): MapMode {
  const override = new URLSearchParams(window.location.search).get("map");
  if (override === "real" || override === "schema") return override;
  try { const saved = localStorage.getItem("pulse.map.mode"); return saved === "schema" ? "schema" : "real"; } catch { return "real"; }
}
export function MapView({ facilities, onPick, selected, heat = true, labels = true, compact = false, clusters = [], festivalMinute = 0 }: { facilities: FacilityState[]; onPick?: (id: string) => void; selected?: string; heat?: boolean; labels?: boolean; compact?: boolean; clusters?: import("@shared/types").IncidentCluster[]; festivalMinute?: number }) {
  const [mode, setMode] = useState<MapMode>(initialMode);
  const reduce = useReducedMotion();
  const maxWait = Math.max(0, ...facilities.map((facility) => facility.waitMin));
  useEffect(() => { try { localStorage.setItem("pulse.map.mode", mode); } catch { /* Storage can be disabled. */ } }, [mode]);
  return <div className="relative h-full w-full">
    {mode === "real" ? <Suspense fallback={<div className="absolute inset-0 animate-pulse bg-bg-deep"/>}><RealMap facilities={facilities} selected={selected} onPick={onPick} maxWait={maxWait} clusters={clusters} festivalMinute={festivalMinute} onFailure={() => setMode("schema")}/></Suspense> : <div className="absolute inset-0"><SchematicMapView facilities={facilities} onPick={onPick} selected={selected} heat={heat} labels={labels} compact={compact}/>{!reduce && <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full"><path d="M500 545 Q500 400 500 320" fill="none" stroke="var(--color-neon)" strokeDasharray="3 12" strokeOpacity=".45"/><circle r="4" fill="var(--color-neon)" opacity=".8"><animateMotion dur="3s" repeatCount="indefinite" path="M500 545 Q500 400 500 320"/></circle><circle cx="500" cy="545" r="18" fill="none" stroke="var(--color-neon)" opacity=".45"><animate attributeName="r" values="10;75" dur="3.2s" repeatCount="indefinite"/><animate attributeName="opacity" values=".6;0" dur="3.2s" repeatCount="indefinite"/></circle></svg>}</div>}
    <button onClick={() => setMode((value) => value === "real" ? "schema" : "real")} className="absolute right-3 top-12 z-30 flex overflow-hidden rounded-md border border-line-strong bg-bg/80 font-mono text-[10.5px] backdrop-blur-sm"><span className={cx("px-2.5 py-1 transition-colors", mode === "real" ? "bg-ink/90 text-bg" : "text-muted")}>hartă</span><span className={cx("border-l border-line-strong px-2.5 py-1 transition-colors", mode === "schema" ? "bg-ink/90 text-bg" : "text-muted")}>schemă</span></button>
  </div>;
}
