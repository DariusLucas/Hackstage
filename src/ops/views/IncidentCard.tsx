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

import { cx, Card, Eyebrow, Btn, facilityName, sev, AnimatedValue } from "../kit/primitives";
import { severityFor } from "@shared/engine/clusters";
import { CountUp } from "../kit/CountUp";
import { RadialGauge } from "../kit/RadialGauge";
import { FlashBox } from "../kit/FlashBox";
import { Sparkline } from "../kit/Sparkline";
export function IncidentCard({ c, actions, compact = false, onSelect }: { c: IncidentCluster; actions: ReturnType<typeof useOpsPulse>; compact?: boolean; onSelect?: () => void }) {
  const [team, setTeam] = useState(c.fix.who);
  const now = actions.world?.clock.t ?? c.openedAt;
  const age = Math.max(0, Math.floor(now - c.openedAt));
  const resolved = c.status === "resolved";
  const delta = Math.round(c.fix.simulatedDeltaMin);
  const deltaLabel = Math.abs(delta) < 1 ? "\u22480 min" : (delta > 0 ? "+" : "") + delta + " min";
  const redirect = c.fix.redirect?.shares.filter(s => s.facilityId !== c.facilityId && s.share > 0) ?? [];
  // ONE number everywhere: the facility estimate from the snapshot (same value the map uses); severity + label follow it live.
  const facility = actions.world?.facilities.find(f => f.id === c.facilityId);
  const wait = facility?.waitMin ?? 0;
  const severity = c.severity >= 4 ? 4 : severityFor(wait, facility?.trend);
  const summary = (c.aiSummary || "").replace(/estimare\s+\d+(?:[.,]\d+)?\s*min/i, `estimare ${wait.toFixed(1)} min`);
  const waitSeries = actions.history.slice(-24).map(point => point.waits[c.facilityId] ?? 0);
  if (compact) return <Card className="p-3"><div className="flex items-center justify-between gap-2"><button onClick={onSelect} className="text-left text-xs font-bold hover:text-neon">{facilityName(c.facilityId)}</button><span className="font-mono text-[10px] text-muted">deschis acum {age} min</span></div><div className="mt-1 flex items-center justify-between"><span className="text-[10px] text-muted">S{severity} &middot; {sev[severity]}{c.afterArtist ? " · după " + c.afterArtist : ""}</span><span className={cx("font-mono text-xs font-bold",delta<0?"text-neon":delta>0?"text-crit":"text-muted")}>{deltaLabel}</span></div></Card>;
  return <FlashBox when={`${c.status}:${c.fix.simulatedDeltaMin}`} critical={severity === 4}><Card className={cx(severity === 4 ? "shadow-[var(--glow-crit)]" : "")}>
    <div className="flex items-start justify-between gap-3">
      <div>
        <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[.04em]"><span className={cx("inline-block h-2 w-2 rounded-[2px]", severity >= 3 ? "bg-crit" : severity === 2 ? "bg-hot" : "bg-warn")}/><span className={severity >= 3 ? "text-crit" : severity === 2 ? "text-hot" : "text-warn"}>S{severity} {sev[severity].toLowerCase()}</span><span className="text-muted">· {c.status === "assigned" ? "alocat" : resolved ? "rezolvat" : "deschis"} de {age} min</span></div>
        <h3 className="mt-1.5 text-[20px] font-semibold leading-tight">{facilityName(c.facilityId)}{c.afterArtist && <span className="ml-2 text-[13px] font-normal text-muted">după {c.afterArtist}</span>}</h3>
      </div>
      <div className="text-right"><div className="font-mono text-[26px] font-semibold leading-none" style={{ color: wait >= 15 ? "var(--color-crit)" : wait >= 8 ? "var(--color-warn)" : "var(--color-ink)" }}>{wait.toFixed(1)}<span className="ml-1 text-[12px] font-normal text-muted">min</span></div><div className="label-mono mt-1">așteptare acum</div></div>
    </div>
    <p className="mt-3 border-l border-line-strong pl-3 text-[13px] leading-relaxed text-ink-2">{summary || "Semnale: " + c.reportCount + " (" + c.humanReportCount + " umane)."}</p>
    <div className="mt-4 border-t border-line pt-3">
      <div className="flex items-baseline justify-between"><Eyebrow>Propunere</Eyebrow><span className="font-mono text-[11px] text-muted">efect simulat la vârf <b className={cx("ml-1 text-[15px]", delta < 0 ? "text-neon" : delta > 0 ? "text-crit" : "text-ink-2")}>{deltaLabel}</b></span></div>
      <p className="mt-1.5 text-[14px] font-semibold leading-snug">{c.fix.what}</p>
      <p className="mt-0.5 text-[12px] text-muted">{c.fix.who} · {c.fix.where}</p>
      {!!redirect.length && <p className="mt-2 font-mono text-[11px] text-ink-2">redirecționare&nbsp; {redirect.map((s, i) => <span key={s.facilityId}>{i > 0 && <span className="text-muted"> / </span>}{facilityName(s.facilityId)} <b className="text-ink">{Math.round(s.share * 100)}%</b></span>)}</p>}
    </div>
    <div className="mt-3"><Sparkline className="w-full" data={waitSeries} height={28} color={wait >= 15 ? "var(--color-crit)" : wait >= 8 ? "var(--color-warn)" : "var(--color-ink-2)"}/></div><div className="mt-3 flex flex-wrap items-center gap-2"><Btn disabled={resolved} onClick={() => actions.approveFix(c.id)}><Check size={14}/>{c.status === "assigned" ? "Aprobat" : "Aprobă propunerea"}</Btn><select value={team} onChange={e => setTeam(e.target.value)} className="h-9 rounded-md border border-line-strong bg-surface-2 px-2 text-xs"><option>{c.fix.who}</option><option>Echipa Sanitar Nord</option><option>Echipa Sanitar Vest</option><option>Echipa Sanitar Centru</option><option>Echipa Sanitar Est</option></select><Btn secondary disabled={resolved} onClick={() => actions.assign(c.id, team)}>Alocă echipă</Btn><Btn secondary disabled={resolved} onClick={() => actions.resolve(c.id)}>Rezolvat</Btn></div>
    <div className="mt-3 flex items-center gap-2 text-[10px] text-muted"><span className="h-2 w-2 rounded-full bg-warn"/>deschis <span className="h-px flex-1 bg-line"/><span className={cx("h-2 w-2 rounded-full", c.status === "open" ? "bg-line-strong" : "bg-info")}/>alocat <span className="h-px flex-1 bg-line"/><span className={cx("h-2 w-2 rounded-full", resolved ? "bg-neon" : "bg-line-strong")}/>rezolvat</div>
    {resolved && <div className="mt-2 text-xs font-bold text-neon">rezolvat în {Math.max(1,Math.round((c.resolvedAt??now)-c.openedAt))} min &middot; {c.reportCount} semnale confirmate</div>}
  </Card></FlashBox>;
}
