import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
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

import { cx, Eyebrow, AnimatedValue } from "../kit/primitives";
import { Live } from "../views/Live";
import { Incidents } from "../views/Incidente";
import { PlanB } from "../views/PlanB";
import { Ab } from "../views/Ab";
import { Wheel } from "../views/Roata";
import { Report } from "../views/Raport";
import { DemoPanel } from "../views/Demo";
import { useDemoHotkeys } from "../kit/demoHotkeys";
import { HeartbeatProvider, useHeartbeat } from "../kit/heartbeat";
import { SeriesProvider, useSeries } from "../kit/series";
import { CountUp } from "../kit/CountUp";
import { Sparkline } from "../kit/Sparkline";
import { EcgLine, type EcgEvent } from "../kit/EcgLine";
import type { CountFormat } from "../kit/CountUp";
const nav = [
  ["/ops", "LIVE", Radio], ["/ops/incidente", "INCIDENTE", AlertTriangle], ["/ops/planb", "PLAN B", CloudRain],
  ["/ops/ab", "SIMULARE A/B", Activity], ["/ops/roata", "ROATA", Disc3], ["/ops/raport", "RAPORT", BadgeCheck], ["/ops/demo", "DEMO", Play],
] as const;
function StatChip({ label, value, format = "int", seriesKey }: { label: string; value: number; format?: CountFormat; seriesKey?: string }) {
 const series = useSeries(seriesKey ?? label, value, 60);
 void series; // still sampled so other views share the series; the header stays numbers-only
 return <div className="border-l border-line pl-3"><Eyebrow>{label}</Eyebrow><div className="mt-0.5 font-mono text-[15px] font-semibold leading-none"><CountUp value={value} format={format}/></div></div>;
}
function OpsShellContent({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
 const w=pulse.world ?? createMockWorld(); const [floating,setFloating]=useState(false); const location=useLocation(); const [now,setNow]=useState(Date.now()); const current=nav.find(x=>x[0]===location.pathname)?.[1]??"LIVE"; const { beat }=useHeartbeat(); const reduce=useReducedMotion(); const [hour,minute]=formatClock(w.clock.t).split(":");
 useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(id)},[]);
 useDemoHotkeys({demo:pulse.demo,clockT:w.clock.t,format:formatClock,artist:w.nextWave?.artist??"Lil Dunăre",simFeed:w.feed==="sim",togglePanel:()=>setFloating(v=>!v)});
 const ecgEvents=useMemo<EcgEvent[]>(()=>w.recentFeed.filter(i=>i.type==="report").map(i=>({id:i.id,level:(/Raport ([SML])/.exec(i.text)?.[1]??"M") as EcgEvent["level"]})),[w.recentFeed]);
 const ribbonStart=Math.floor((w.clock.t-30)/30)*30; const ribbonSpan=180; const ribbonX=(t:number)=>Math.max(0,Math.min(100,(t-ribbonStart)/ribbonSpan*100)); const nextWaveInMin=Math.max(0,Math.ceil(w.nextWave?.inMin??0)); const ribbonTicks=Array.from({length:7},(_,i)=>ribbonStart+i*30);
 return <div className="min-h-screen min-w-[1280px] bg-bg text-ink"><aside className="fixed inset-y-0 left-0 z-30 flex w-[72px] flex-col items-center border-r border-line bg-surface py-3"><Link to="/ops" className="mb-5"><motion.span key={beat} animate={reduce?{scale:1}:{scale:[1,1.08,1],filter:["drop-shadow(0 0 0 transparent)","drop-shadow(0 0 9px var(--color-neon))","drop-shadow(0 0 0 transparent)"]}} transition={{duration:.42}}><PulseMark size={36}/></motion.span></Link>{nav.map(([to,label,Icon])=><NavLink key={to} to={to} end={to==="/ops"} className={({isActive})=>cx("relative mb-1 flex h-[62px] w-full flex-col items-center justify-center gap-1 text-muted transition hover:bg-surface-2",isActive&&"bg-surface-3 text-neon")}><Icon size={18}/><span className="text-[9px] font-bold tracking-wide">{label}</span>{location.pathname===to&&<motion.span layoutId="ops-active-rail" className="absolute inset-y-0 left-0 w-[3px] rounded-r bg-neon shadow-[var(--glow-neon)]" transition={{type:"spring",stiffness:380,damping:34,duration:reduce?0:undefined}}/>}</NavLink>)}<button onClick={()=>setFloating(true)} className="mt-auto rounded-md border border-line p-2 text-muted"><Menu size={17}/></button></aside>
  <header className="fixed left-[72px] right-0 top-0 z-20 flex h-16 items-center gap-5 border-b border-line bg-bg/95 px-5 backdrop-blur"><div className="leading-tight"><div className="text-[13px] font-semibold text-ink">Plaja Pulse <span className="font-normal text-muted">· Costinești · Ziua 2</span></div><div className="label-mono mt-0.5">ops / {current.toLowerCase()}</div></div><div className="ml-auto flex items-center gap-4"><div className="font-mono text-[28px] font-semibold leading-none tabular-nums"><AnimatedValue>{hour}<motion.span animate={reduce?{opacity:1}:{opacity:beat%2?.35:1}}>:</motion.span>{minute}</AnimatedValue></div><span className="label-mono">×{w.clock.speed}</span><span className={cx("flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[.04em]",w.feed==="sim"?"text-warn":"text-neon")}>{w.feed==="sim"?<WifiOff size={12}/>:<motion.i key={beat} initial={{opacity:.35,scale:.7}} animate={{opacity:1,scale:1}} className="h-2 w-2 rounded-full bg-neon"/>}{w.feed==="sim"?"SIM · FEED SIMULAT":"LIVE"}</span><div className="hidden items-center gap-3 xl:flex"><StatChip label="Dispozitive" value={w.stats.activeDevices} seriesKey="activeDevices"/><StatChip label="Jurați" value={w.stats.humanDevices}/><StatChip label="Rapoarte/min" value={w.stats.reportsPerMin} seriesKey="reportsPerMin"/><StatChip label="Validat" value={w.stats.validatedPct} format="pct1" seriesKey="validatedPct"/><StatChip label="Bucle" value={w.stats.loopsClosed}/></div><span className="border-l border-line pl-3 label-mono" title={pulse.aiEnabled?"Rezumatele sunt scrise de AI":"Fără cheie AI: rezumatele folosesc șabloane"}>{pulse.aiEnabled?"AI · activ":"AI · șabloane"}</span></div></header>
  <div data-testid="heartbeat-strip" className="fixed left-[72px] right-0 top-16 z-10 h-[26px] border-b border-line bg-surface px-4 opacity-[.92]"><EcgLine height={25} reportsPerMin={w.stats.reportsPerMin} maxWait={Math.max(...w.facilities.map(f=>f.waitMin))} events={ecgEvents}/></div>
  <div className="fixed left-[72px] right-0 top-[90px] z-10 h-[78px] border-b border-line bg-surface px-3 py-1"><div className="relative h-[68px] overflow-hidden"><div className="absolute inset-y-0 left-[100px] right-0">
    <div className="absolute inset-x-0 top-0 h-3">{ribbonTicks.map((t,i)=><span key={t} className="absolute whitespace-nowrap font-mono text-[9px] leading-none text-muted" style={{left:ribbonX(t)+"%",transform:i===0?"translateX(0)":i===ribbonTicks.length-1?"translateX(-100%)":"translateX(-50%)"}}>{formatClock(t)}</span>)}</div>
    <span className="absolute top-[11px] z-[2] -translate-x-1/2 rounded bg-neon px-1 font-mono text-[8px] font-bold leading-[10px] text-on-neon" style={{left:ribbonX(w.clock.t)+"%"}}>{formatClock(w.clock.t)}</span>
    <div className="absolute inset-x-0 top-[20px] flex flex-col gap-px">{STAGES.map(stage=><div key={stage.id} className="relative flex h-[14px] items-center"><span className="absolute -left-[100px] w-[92px] truncate pr-2 text-right text-[9px] font-bold uppercase tracking-wide text-muted">{stage.name}</span><div className="relative h-full flex-1 border-l border-line">{ribbonTicks.map(t=><i key={t} className="absolute inset-y-0 w-px bg-line" style={{left:ribbonX(t)+"%"}}/>)}<div className="absolute inset-y-0 w-px bg-neon shadow-[var(--glow-neon)]" style={{left:ribbonX(w.clock.t)+"%"}}/>{(w.lineup??LINEUP).filter(slot=>slot.stageId===stage.id&&slot.end>ribbonStart&&slot.start<ribbonStart+ribbonSpan).map(slot=>{const moved=w.planB?.movedTriggers.find(x=>x.slotId===slot.id);const baseEnd=moved?.oldEnd??slot.end;const left=ribbonX(slot.start);const right=ribbonX(Math.min(baseEnd,ribbonStart+ribbonSpan));const width=Math.max(1,right-left);const wave=w.nextWave?.slotId===slot.id;return <div key={slot.id}><div title={slot.artist} className={cx("absolute inset-y-0 flex min-w-0 items-center overflow-hidden rounded-sm border border-line px-1 text-[9px] leading-none",wave?"border-neon bg-neon/15 text-ink shadow-[var(--glow-neon)]":"bg-surface-2 text-ink-2",slot.start<=w.clock.t&&slot.end>w.clock.t&&"text-ink")} style={{left:left+"%",width:width+"%"}}><span className="truncate">{slot.artist}</span></div>{wave&&<span className="absolute z-[2] whitespace-nowrap rounded bg-neon px-1 py-[2px] text-[7px] font-extrabold leading-none text-on-neon" style={{left:(left+width)+"%",top:"-9px",transform:"translateX(-100%)"}}>{w.nextWave?.inMin!==undefined&&w.nextWave.inMin<=0?"VAL ÎN DESFĂȘURARE":"VAL ÎN "+nextWaveInMin+" MIN"}</span>}{moved&&moved.newEnd>moved.oldEnd&&<span title="Plan B shift" className="absolute inset-y-0 z-[1]" style={{left:ribbonX(moved.oldEnd)+"%",width:Math.max(.5,ribbonX(moved.newEnd)-ribbonX(moved.oldEnd))+"%",backgroundImage:"repeating-linear-gradient(135deg,var(--color-warn) 0,var(--color-warn) 3px,transparent 3px,transparent 7px)"}}/>}</div>})}</div></div>)}</div>
  </div></div></div>
  <main className="ml-[72px] pt-[168px]"><div className="px-5 py-4">{!pulse.ready || !w ? <div className="flex min-h-[50vh] flex-col items-center justify-center"><Eyebrow>Sincronizare date operaționale</Eyebrow><EcgLine/></div> : <AnimatePresence mode="wait" initial={false}><motion.div key={location.pathname} initial={reduce?false:{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={{opacity:0}} transition={{duration:reduce?0:.22}}><Routes location={location}><Route index element={<Live pulse={pulse}/>}/><Route path="incidente" element={<Incidents pulse={pulse}/>}/><Route path="planb" element={<PlanB pulse={pulse}/>}/><Route path="ab" element={<Ab pulse={pulse}/>}/><Route path="roata" element={<Wheel pulse={pulse}/>}/><Route path="raport" element={<Report pulse={pulse}/>}/><Route path="demo" element={<DemoPanel pulse={pulse}/>}/><Route path="*" element={<Live pulse={pulse}/>}/></Routes></motion.div></AnimatePresence>}<footer className={location.pathname.replace(/\/$/,"")==="/ops"?"hidden":"mt-8 border-t border-line py-3 text-center text-[10px] text-muted"}>PULSE OPS · {new Date(now).toLocaleDateString("ro-RO")} · Simte · Decide · Acționează · Închide bucla</footer></div></main>
  {floating&&location.pathname.startsWith("/ops")&&location.pathname!=="/ops/demo"&&<div className="fixed bottom-5 right-5 z-50 w-[410px] max-w-[calc(100vw-100px)]"><DemoPanel pulse={pulse} close={()=>setFloating(false)}/></div>}</div>;
}
export function OpsShell() {
 const pulse=useOpsPulse(); const w=pulse.world ?? createMockWorld();
 return <HeartbeatProvider reportsPerMin={w.stats.reportsPerMin}><SeriesProvider minute={w.clock.t} series={w.series}><OpsShellContent pulse={pulse}/></SeriesProvider></HeartbeatProvider>;
}
