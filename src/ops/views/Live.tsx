import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { Activity, AlertTriangle, ArrowDownRight, ArrowUpRight, BadgeCheck, Beer, Check, CheckCircle2, ChevronDown, Clock3, CloudRain, Disc3, DoorOpen, Download, Gauge, MapPin, Menu, Pause, Play, Radio, Sparkles, Users, WifiOff, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ComposedChart, Area, ReferenceLine, ReferenceArea, usePlotArea } from "recharts";
import { formatClock } from "@shared/time";
import { FACILITIES, LANDMARKS, LINEUP, MAP_H, MAP_W, SEA_Y, STAGES, ZONES } from "@shared/venue";
import type { DemoAction, FacilityState, IncidentCluster, PlanBScenario, TicketType } from "@shared/types";
import { Logo, PulseMark } from "@/ui/Logo";
import { createMockWorld, demoReport } from "../dev/mock";
import { useOpsPulse } from "../data";

import { cx, Card, Eyebrow, AnimatedValue, facilityName, tone } from "../kit/primitives";
import { MapView } from "../map/MapView";
import { IncidentCard } from "./IncidentCard";
import { useSeries, useSeriesPoints } from "../kit/series";
import { StatTile } from "../kit/StatTile";
import { CountUp } from "../kit/CountUp";
import { chartTheme } from "../kit/chartTheme";
import type { LineupSlot, WorldSnapshot } from "@shared/types";
export function Live({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
  const reduce = useReducedMotion(); const w = pulse.world!; const [selected, setSelected] = useState(""); const [heat, setHeat] = useState(true); const [nodes, setNodes] = useState(true); const [labels, setLabels] = useState(true); const [qr, setQr] = useState(true);
  const chosen = w.facilities.find(f => f.id === selected); const meta = FACILITIES.find(f => f.id === selected);
  const chosenCluster = w.clusters.find(c=>c.facilityId===selected);
  const latestFacilityReport = w.recentFeed.find(f=>f.type==="report"&&f.text.includes(meta?.short??"__none__"));
  const sorted = w.clusters.filter(c=>c.status!=="resolved").sort((a,b) => b.severity-a.severity);
  const maxWait = Math.max(...w.facilities.map(f=>f.waitMin));
  const maxWaitPts = useSeriesPoints("maxWait", maxWait, 120);
  const reportPts = useSeriesPoints("reportsPerMin", w.stats.reportsPerMin, 120);
  const maxWaitSeries = useMemo(() => maxWaitPts.map(p => p.value), [maxWaitPts]);
  // no server history for these two counters: show a flat baseline instead of a lone dot until they move
  const flat = (value: number) => Array.from({ length: 30 }, (_, i) => ({ minute: Math.floor(w.clock.t) - 30 + i, value }));
  const medianSeries = useSeries("medianResolveMin", w.stats.medianResolveMin, 60, flat(w.stats.medianResolveMin));
  const questionSeries = useSeries("questionsSentTonight", w.stats.questionsSentTonight, 60, flat(w.stats.questionsSentTonight));
  const t = w.clock.t;
  const chartData = useMemo(() => { const reports = new Map(reportPts.map(p => [p.minute, p.value])); return maxWaitPts.map(p => ({ minute: p.minute, maxWait: p.value, reports: reports.get(p.minute) ?? 0 })); }, [maxWaitPts, reportPts]);
  return <div className="grid h-[calc(100dvh-212px)] grid-rows-[minmax(0,1fr)_172px] gap-3 overflow-hidden">
    <div className="grid min-h-0 grid-cols-12 gap-3">
      <Card className="relative col-span-8 min-h-0 overflow-hidden p-2"><div className="absolute left-4 top-4 z-10 rounded-md bg-bg/80 px-2.5 py-2 backdrop-blur-sm"><Eyebrow>Așteptare, minute</Eyebrow><div className="mt-1.5 flex h-1.5 w-40 overflow-hidden rounded-[1px]">{[0,4,8,14,20].map(n=><i key={n} className="flex-1" style={{background:tone(n)}}/>)}</div><div className="mt-1 flex w-40 justify-between font-mono text-[9.5px] text-muted">{["0","4","8","14","20+"].map(n=><span key={n}>{n}</span>)}</div></div><div className="absolute right-4 top-4 z-10 flex overflow-hidden rounded-md border border-line-strong bg-bg/80 backdrop-blur-sm">{[[heat,setHeat,"căldură"],[nodes,setNodes,"puncte"],[labels,setLabels,"etichete"]].map(([val,set,label])=><button key={String(label)} onClick={()=> (set as (v:boolean)=>void)(!val)} className={cx("border-l border-line-strong px-2.5 py-1 font-mono text-[10.5px] first:border-l-0 transition-colors", val ? "bg-ink/90 text-bg" : "text-muted hover:text-ink")}>{String(label)}</button>)}</div>
        <div className="absolute inset-2 z-0"><MapView facilities={nodes ? w.facilities : []} onPick={setSelected} selected={selected} heat={heat} labels={labels} clusters={w.clusters} festivalMinute={w.clock.t}/></div>
        {qr && <div className="absolute bottom-3 right-3 z-10 w-[150px] 2xl:w-[196px] rounded-md bg-white p-2.5 text-black"><button onClick={()=>setQr(false)} aria-label="Închide QR" className="absolute right-1.5 top-1.5 text-black/40 hover:text-black"><X size={13}/></button><QRCodeSVG value={`${pulse.publicUrl}/p`} size={176} className="h-auto w-full"/><div className="mt-2 text-[13px] font-semibold leading-tight">Scanează și intră în demo</div><div className="mt-0.5 font-mono text-[10.5px] text-black/60">{w.stats.humanDevices} {w.stats.humanDevices === 1 ? "telefon conectat" : "telefoane conectate"}</div></div>}
        {!qr && <button onClick={()=>setQr(true)} className="absolute bottom-4 right-4 rounded-md bg-white px-3 py-1.5 font-mono text-[11px] text-black">cod QR</button>}
      </Card>
      <div className="col-span-4 min-h-0 max-h-full space-y-2 overflow-y-auto pr-1">{chosen && meta ? <Card><div className="flex justify-between"><div><Eyebrow>Detaliu punct</Eyebrow><h2 className="h-section mt-1">{meta.name.ro}</h2></div><button onClick={()=>setSelected("")} className="text-muted"><X size={18}/></button></div><div className="mt-3 flex items-end gap-2"><b className="font-mono text-4xl"><AnimatedValue>{chosen.waitMin.toFixed(1)}</AnimatedValue></b><span className="pb-1 text-sm text-muted">min coadă</span></div><div className="mt-2 h-16"><svg viewBox="0 0 300 60" className="h-full w-full"><polyline points={pulse.history.slice(-30).map((v,i)=>`${i*10},${58-(v.waits[selected] ?? 2)*2}`).join(" ")} fill="none" stroke="var(--color-neon)" strokeWidth="2"/></svg></div><div className="text-xs text-muted">Încredere <CountUp value={chosen.confidence*100} format="pct1"/> · {meta.hasPassiveSensor?"senzor":`semnal crowd · ${chosenCluster?.humanReportCount ?? 0} umane + ${Math.max(0,(chosenCluster?.reportCount ?? 0)-(chosenCluster?.humanReportCount ?? 0))} bot`}</div><div className="mt-3 rounded-md bg-surface-2 p-3 text-xs">Servere <b>{meta.servers + chosen.staffBoost}</b> · suplimentar <b>+{chosen.staffBoost}</b></div><Eyebrow>Raportări recente</Eyebrow><div className="mt-2 text-xs">{latestFacilityReport ? <>{latestFacilityReport.text} · acum {Math.max(0,Math.floor(w.clock.t-latestFacilityReport.at))} min</> : "Nicio raportare recentă"}</div></Card> : sorted.length ? <><div className="flex items-center justify-between"><h2 className="h-section">Clustere active</h2><span className="font-mono text-xs text-muted">{sorted.length} deschise</span></div><AnimatePresence initial={false}>{sorted.map((c,i)=><motion.div key={c.id} initial={reduce?false:{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={{opacity:0,height:0}} transition={{duration:reduce?0:.22}}><IncidentCard c={c} actions={pulse} compact={i>0} onSelect={()=>setSelected(c.facilityId)}/></motion.div>)}</AnimatePresence></> : <Card className="flex min-h-64 flex-col items-center justify-center text-center"><Activity size={26} className="text-neon"/><h2 className="h-section mt-4">Niciun cluster activ</h2><p className="mt-1 text-sm text-muted">Festivalul respiră.</p><div className="mt-4 h-10 w-full"><svg viewBox="0 0 300 40" className="h-full w-full"><path d="M0 20 H300" fill="none" stroke="var(--color-neon)" strokeOpacity=".5"/></svg></div></Card>}</div>
    </div>
    <div className="grid min-h-0 grid-cols-12 gap-3"><Card className="col-span-7 flex min-h-0 flex-col overflow-hidden p-2"><div className="flex items-center justify-between gap-2"><Eyebrow>Pulsul festivalului · ultimele 120 min</Eyebrow><div className="min-w-0 flex-1 overflow-hidden"><motion.div className="flex w-max gap-6 whitespace-nowrap font-mono text-[10px] text-muted" animate={reduce ? undefined : { x: ["0%", "-50%"] }} transition={{ duration: 40, repeat: Infinity, ease: "linear" }}>{[...w.recentFeed.slice(0,6), ...w.recentFeed.slice(0,6)].map((item,index)=><span key={`${item.id}-${index}`}><span className="text-ink-2">{formatClock(item.at)}</span> {item.text}</span>)}</motion.div></div></div><FestivalPulseChart data={chartData} t={t} lineup={w.lineup ?? LINEUP} nextWave={w.nextWave}/></Card><div className="col-span-5 grid grid-cols-3 gap-2"><StatTile label="Așteptare max" value={maxWait} format="min" series={maxWaitSeries} delta={w.facilities.length + " puncte"}/><StatTile label="Timp median rezolvare" value={w.stats.medianResolveMin} format="min" series={medianSeries} delta={w.clusters.filter(c=>c.status==="resolved").length + " rezolvate"}/><StatTile label="Întrebări trimise" value={w.stats.questionsSentTonight} series={questionSeries} delta="în seara asta"/></div></div>
  </div>;
}

const WAVE_MIN = 25;
const HEAT = { crit: 15, warn: 8 };
type PulsePoint = { minute: number; maxWait: number; reports: number };

/** Heat gradient in plot pixel space, so colour follows the value on the left axis (not the area's own bounding box). */
function HeatDefs({ yMax }: { yMax: number }) {
  const area = usePlotArea();
  if (!area) return null;
  const y1 = area.y, y2 = area.y + area.height;
  const at = (v: number) => Math.min(1, Math.max(0, 1 - v / yMax));
  const stops = (alpha: number) => <>
    <stop offset="0" stopColor="var(--color-crit)" stopOpacity={alpha}/>
    <stop offset={at(HEAT.crit)} stopColor="var(--color-crit)" stopOpacity={alpha}/>
    <stop offset={at((HEAT.crit + HEAT.warn) / 2)} stopColor="var(--color-hot)" stopOpacity={alpha * .8}/>
    <stop offset={at(HEAT.warn)} stopColor="var(--color-warn)" stopOpacity={alpha * .65}/>
    <stop offset="1" stopColor="var(--color-neon)" stopOpacity={alpha * .12}/>
  </>;
  return <defs>
    <linearGradient id="wait-heat" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={y1} y2={y2}>{stops(.62)}</linearGradient>
    <linearGradient id="wait-heat-stroke" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={y1} y2={y2}>{stops(1)}</linearGradient>
  </defs>;
}

function FestivalPulseChart({ data, t, lineup, nextWave }: { data: PulsePoint[]; t: number; lineup: LineupSlot[]; nextWave: WorldSnapshot["nextWave"] }) {
  const dataMax = data.reduce((m, p) => Math.max(m, p.maxWait), 0);
  const yMax = Math.max(20, Math.ceil(dataMax / 5) * 5);
  const reportsMax = Math.max(6, Math.ceil(data.reduce((m, p) => Math.max(m, p.reports), 0) / 2) * 2);
  const x0 = Math.floor(t) - 100, x1 = Math.floor(t) + 20;
  const ends = lineup.filter(slot => slot.end >= x0 && slot.end <= x1).sort((a, b) => a.end - b.end);
  const justEnded = lineup.filter(slot => slot.end <= t && t - slot.end <= WAVE_MIN).sort((a, b) => b.end - a.end)[0];
  const upcoming = !justEnded && nextWave && nextWave.inMin > 0 ? { from: t + nextWave.inMin, artist: nextWave.artist } : undefined;
  const wave = justEnded ? { from: justEnded.end, to: Math.min(x1, justEnded.end + WAVE_MIN), live: true } : upcoming ? { from: upcoming.from, to: Math.min(x1, upcoming.from + WAVE_MIN), live: false } : undefined;
  // stack labels of set ends that fall close together so artist names stay readable
  const labelRows = ends.map(() => 0); for (let i = 1; i < ends.length; i++) labelRows[i] = ends[i]!.end - ends[i - 1]!.end < 24 ? (labelRows[i - 1]! + 1) % 3 : 0;
  const ticks = Array.from({ length: 5 }, (_, i) => Math.ceil((x0 + 4) / 30) * 30 + i * 30).filter(v => v >= x0 && v <= x1);
  const labelProps = { fill: "var(--color-ink-2)", fontSize: 9, fontFamily: "var(--font-mono)" };
  return <div className="min-h-0 w-full flex-1"><ResponsiveContainer width="100%" height="100%">
    <ComposedChart data={data} margin={{ top: 14, right: 2, bottom: 0, left: 0 }}>
      <HeatDefs yMax={yMax}/>
      <CartesianGrid {...chartTheme.grid}/>
      <XAxis type="number" dataKey="minute" domain={[x0, x1]} ticks={ticks} tickFormatter={(v: number) => formatClock(v)} tick={{ ...chartTheme.tick, fontSize: 9 }} axisLine={false} tickLine={false} allowDataOverflow/>
      <YAxis yAxisId="wait" domain={[0, yMax]} ticks={Array.from({ length: yMax / 5 + 1 }, (_, i) => i * 5)} tickFormatter={(v: number) => `${v}\u00a0min`} tick={{ ...chartTheme.tick, fontSize: 9 }} axisLine={false} tickLine={false} width={54}/>
      <YAxis yAxisId="reports" orientation="right" domain={[0, reportsMax]} allowDecimals={false} tickCount={4} tickFormatter={(v: number) => `${v}/min`} tick={{ ...chartTheme.tick, fontSize: 9, fill: "var(--color-info)" }} axisLine={false} tickLine={false} width={40}/>
      <Tooltip contentStyle={chartTheme.tooltip.contentStyle} labelFormatter={(v) => formatClock(Number(v))} formatter={(value, name) => name === "maxWait" ? [`${Number(value).toFixed(1)} min`, "Așteptare max"] : [`${value}/min`, "Rapoarte"]}/>
      {wave && <ReferenceArea yAxisId="wait" x1={wave.from} x2={wave.to} fill="var(--color-neon)" fillOpacity={wave.live ? .12 : .05} stroke="var(--color-neon)" strokeOpacity={wave.live ? .35 : .15} strokeDasharray="2 3" label={{ value: wave.live ? "VAL ACTIV" : "VAL ESTIMAT", position: "insideBottom", ...labelProps, fill: "var(--color-neon)", fontWeight: 700 }}/>}
      <Area yAxisId="wait" dataKey="maxWait" type="monotone" stroke="url(#wait-heat-stroke)" strokeWidth={1.6} fill="url(#wait-heat)" baseValue={0} isAnimationActive={false}/>
      <Line yAxisId="reports" dataKey="reports" type="monotone" stroke="var(--color-info)" strokeWidth={1.5} dot={false} isAnimationActive={false}/>
      {ends.map((slot, i) => <ReferenceLine key={slot.id} yAxisId="wait" x={slot.end} stroke="var(--color-info)" strokeOpacity={.7} strokeDasharray="3 3" label={{ value: slot.artist, position: "insideTopRight", angle: 0, dy: labelRows[i] * 10, ...labelProps }}/>)}
      <ReferenceLine yAxisId="wait" x={Math.floor(t)} stroke="var(--color-neon)" strokeWidth={1}/>
    </ComposedChart>
  </ResponsiveContainer></div>;
}