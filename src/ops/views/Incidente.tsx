import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatClock } from "@shared/time";
import { FACILITIES } from "@shared/venue";
import type { IncidentCluster } from "@shared/types";
import { useOpsPulse } from "../data";
import { Card, Eyebrow, facilityName, tone, calmTone } from "../kit/primitives";
import { IncidentCard } from "./IncidentCard";
import { StatTile } from "../kit/StatTile";
import { chartTheme } from "../kit/chartTheme";
import { singleLineYTick } from "../kit/YTick";
import { useSeries } from "../kit/series";
import { SignalSankey } from "../kit/SignalSankey";

const kindRo: Record<string, string> = { queue: "Coadă", access: "Acces", safety: "Siguranță", cleanliness: "Curățenie" };
const statusRo: Record<string, string> = { open: "Deschis", assigned: "Alocat", resolved: "Rezolvat" };
const severityColor = (s: number) => `var(--color-${s >= 4 ? "crit" : s === 3 ? "hot" : s === 2 ? "warn" : "ok-2"})`;
// Status tag: a coloured square + mono text. Colour lives on the marker only, so a table of tags stays readable.
const Pill = ({ children, color = "var(--color-ink-2)" }: { children: ReactNode; color?: string }) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-[10.5px] uppercase tracking-[.03em] text-ink-2"><i className="inline-block h-[7px] w-[7px] rounded-[1px]" style={{ background: color }}/>{children}</span>;


export function Incidents({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
  const [filter, setFilter] = useState("toate");
  const [active, setActive] = useState<IncidentCluster | null>(null);
  const reduce = useReducedMotion();
  const world = pulse.world!;
  const all = world.clusters;
  const list = all.filter(c => filter === "toate" || (filter === "deschise" ? c.status !== "resolved" : filter === "rezolvate" ? c.status === "resolved" : c.kind === filter));
  const open = all.filter(c => c.status !== "resolved").length;
  const resolved = all.length - open;
  const median = world.stats.medianResolveMin;
  const facilityData = useMemo(() => FACILITIES.map(f => ({ name: f.short, count: all.filter(c => c.facilityId === f.id).length, wait: world.facilities.find(x => x.id === f.id)?.waitMin ?? 0 })).filter(x => x.count).sort((a,b)=>b.count-a.count||b.wait-a.wait).slice(0, 7), [all, world.facilities]);
  const duration=(c:IncidentCluster)=>c.status==="resolved"?Math.max(0,(c.resolvedAt??c.openedAt)-c.openedAt):Math.max(0,world.clock.t-c.openedAt);
  const buckets = [{ range: "0–5", value: all.filter(c => duration(c) <= 5).length }, { range: "6–10", value: all.filter(c => duration(c) > 5 && duration(c) <= 10).length }, { range: "11–20", value: all.filter(c => duration(c) > 10 && duration(c) <= 20).length }, { range: "20+", value: all.filter(c => duration(c) > 20).length }];







  const openSeries = useSeries("openClusters", open, 120), resolvedSeries = useSeries("incidente.resolved", resolved, 120), medianSeries = useSeries("incidente.median", median, 120), loopSeries = useSeries("incidente.loops", world.stats.loopsClosed, 120);
  const real = (s: number[]) => s.length >= 3 ? s : [];
  const filters = ["toate", "deschise", "rezolvate", "queue", "access", "safety"];
  return <div className="space-y-3">
    <header className="flex items-end justify-between"><div><Eyebrow>Centru de control · {all.length} semnale grupate</Eyebrow><h1 className="display mt-1 text-[34px] leading-none">Incidente</h1></div><div className="flex overflow-hidden rounded-md border border-line-strong">{filters.map(f=><button key={f} onClick={()=>setFilter(f)} className={`border-l border-line-strong px-3 py-1.5 font-mono text-[11px] lowercase transition-colors first:border-l-0 ${filter===f?"bg-ink text-bg":"text-muted hover:text-ink"}`}>{f==="toate"?"Toate":f==="deschise"?"Deschise":f==="rezolvate"?"Rezolvate":kindRo[f]}</button>)}</div></header>
    <div className="grid grid-cols-4 gap-3">{([["Deschise",open,"incidente active",openSeries],["Rezolvate",resolved,"închise în buclă",resolvedSeries],["Median rezolvare",median,"minute până la fix",medianSeries],["Bucle închise",world.stats.loopsClosed,"confirmări returnate",loopSeries]] as [string,number,string,number[]][]).map(([label,value,delta,s])=><StatTile key={label} label={label} value={value} format={label==="Median rezolvare"?"min":"int"} delta={delta} series={real(s)}/>)}</div>
    <div className="grid grid-cols-12 gap-3">
      <Card className="col-span-4 h-[230px] p-3"><Eyebrow>Incidente per punct · culoare = așteptare</Eyebrow><div className="mt-2 h-[190px]">{facilityData.length?<ResponsiveContainer width="100%" height="100%"><BarChart data={facilityData} layout="vertical" margin={{left:0,right:0,top:2,bottom:0}}><CartesianGrid {...chartTheme.grid}/><XAxis type="number" hide/><YAxis yAxisId="n" orientation="right" type="category" dataKey="name" width={30} interval={0} tickLine={false} axisLine={false} tick={(p:{x?:string|number;y?:string|number;payload?:{value?:unknown}})=><text x={Number(p.x)+6} y={Number(p.y)} dy={4} fill="var(--color-ink)" fontSize={11} fontWeight={700} fontFamily="var(--font-mono)">{facilityData.find(d=>d.name===p.payload?.value)?.count??""}</text>}/><YAxis type="category" dataKey="name" width={92} interval={0} tickLine={false} axisLine={false} tick={singleLineYTick}/><Tooltip contentStyle={chartTheme.tooltip.contentStyle} formatter={(v,_n,item)=>[`${v} · așteptare ${(item.payload as {wait:number}).wait.toFixed(0)} min`,"Incidente"]}/><Bar dataKey="count" name="Incidente" radius={[0,2,2,0]} barSize={12}>{facilityData.map(d=><Cell key={d.name} fill={calmTone(d.wait)}/>)}</Bar></BarChart></ResponsiveContainer>:<Empty text="Punctele respiră. Niciun incident încă."/>}</div></Card>
      <Card className="col-span-3 h-[230px] p-3"><Eyebrow>Timp până la rezolvare · minute</Eyebrow><div className="mt-2 h-[190px]"><ResponsiveContainer width="100%" height="100%"><BarChart data={buckets} margin={{left:-22,right:6,top:8,bottom:0}}><CartesianGrid {...chartTheme.grid}/><XAxis dataKey="range" tick={chartTheme.tick}/><YAxis allowDecimals={false} tick={chartTheme.tick}/><Tooltip contentStyle={chartTheme.tooltip.contentStyle}/><Bar dataKey="value" name="Incidente" fill="var(--color-ink-2)" fillOpacity={0.55} radius={[2,2,0,0]} barSize={28}/></BarChart></ResponsiveContainer></div></Card>
      <Card className="col-span-5 h-[230px] p-3"><div className="flex items-center justify-between"><Eyebrow>Fluxul semnalelor</Eyebrow><span className="text-[9px] text-muted">estimare client · mix surse și izolate repartizate</span></div><div className="mt-1"><SignalSankey world={world} height={172}/></div></Card>
    </div>
    <div className="grid grid-cols-12 gap-3">
      <Card className="col-span-9 min-h-[310px] overflow-hidden p-0"><div className="flex items-center justify-between border-b border-line px-4 py-3"><div><Eyebrow>Registru complet</Eyebrow><div className="mt-0.5 text-xs text-muted">{list.length} înregistrări · activitățile recente primele</div></div></div><div className="overflow-x-auto"><table className="w-full text-left text-[11px]"><thead className="label-mono"><tr>{["", "Severitate", "Punct", "Tip", "Raportări", "Deschis", "Echipă", "Rezolvare", "Status", "Tendință"].map((x,i)=><th key={i} className="px-2.5 py-2.5">{x}</th>)}</tr></thead><tbody><AnimatePresence initial={false}>{list.map((c,i)=><motion.tr key={c.id} layout initial={reduce?false:{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={{opacity:0,height:0}} transition={{duration:reduce?0:.2,delay:reduce?0:Math.min(i*.025,.2)}} onClick={()=>setActive(c)} className="group cursor-pointer border-t border-line transition-colors hover:bg-surface-2"><td className="w-1 p-0"><div className="h-10 w-1" style={{background:severityColor(c.severity)}}/></td><td className="px-2.5 py-1.5"><Pill color={severityColor(c.severity)}>S{c.severity} · {c.severity===4?"Critic":c.severity===3?"Ridicat":c.severity===2?"Mediu":"Scăzut"}</Pill></td><td className="px-2.5 font-bold">{facilityName(c.facilityId)}</td><td className="px-2.5"><Pill>{kindRo[c.kind]}</Pill></td><td className="px-2.5 font-mono">{c.humanReportCount} uman · {Math.max(0,c.reportCount-c.humanReportCount)} bot</td><td className="px-2.5 font-mono">{formatClock(c.openedAt)}</td><td className="px-2.5">{c.assignedTo??"—"}</td><td className="px-2.5 font-mono">{c.status==="resolved"?`${Math.max(1,Math.round((c.resolvedAt??c.openedAt)-c.openedAt))} min`:"—"}</td><td className="px-2.5"><Pill color={c.status==="resolved"?"var(--color-neon)":c.status==="assigned"?"var(--color-info)":"var(--color-warn)"}>{statusRo[c.status]}</Pill></td><td className="px-2.5"><svg className="h-7 w-16 opacity-50 group-hover:opacity-100" viewBox="0 0 64 24"><polyline points={pulse.history.slice(-12).map((p,j)=>`${j*5.8},${22-(p.waits[c.facilityId]??0)}`).join(" ")} fill="none" stroke="var(--color-ink-2)" strokeWidth="1.25"/></svg></td></motion.tr>)}</AnimatePresence></tbody></table>{!list.length&&<Empty text="Niciun incident în filtrul ales."/>}</div></Card>
      <aside className="col-span-3">{active?<div className="sticky top-3"><button className="mb-2 text-xs text-muted" onClick={()=>setActive(null)}>Închide ×</button><IncidentCard c={active} actions={pulse}/></div>:<Card className="flex min-h-[310px] flex-col justify-center"><Eyebrow>Detaliu incident</Eyebrow><h2 className="h-section mt-1.5 text-lg">Alege un rând</h2><p className="mt-2 text-xs leading-5 text-muted">Click pe un rând din registru.</p><dl className="mt-5 grid grid-cols-2 gap-y-1 border-t border-line pt-3 font-mono text-[11px]"><dt className="text-muted">raportări grupate</dt><dd className="text-right text-ink">{all.reduce((n,c)=>n+c.reportCount,0)}</dd><dt className="text-muted">confirmări umane</dt><dd className="text-right text-ink">{all.reduce((n,c)=>n+c.humanReportCount,0)}</dd></dl></Card>}</aside>
    </div>
  </div>;
}
function Empty({text}:{text:string}){return <div className="flex h-full min-h-20 items-center justify-center text-center text-xs text-muted">{text}</div>}
