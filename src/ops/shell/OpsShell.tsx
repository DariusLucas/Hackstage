import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { Activity, AlertTriangle, BadgeCheck, CloudRain, Disc3, Menu, Play, QrCode, Radio, WifiOff, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { formatClock } from "@shared/time";
import { LINEUP, VENUES, VENUE_IDS } from "@shared/venue";
import { useVenue } from "@/lib/useVenue";
import { PulseMark } from "@/ui/Logo";
import { createMockWorld } from "../dev/mock";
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
import { EcgLine } from "../kit/EcgLine";
import type { CountFormat } from "../kit/CountUp";

const nav = [
  ["/ops", "LIVE", Radio, "Live"],
  ["/ops/incidente", "INCIDENTE", AlertTriangle, "Incidente"],
  ["/ops/planb", "PLAN B", CloudRain, "Plan B"],
  ["/ops/ab", "A/B", Activity, "Simulare A/B"],
  ["/ops/roata", "ROATĂ", Disc3, "Roata Pulse"],
  ["/ops/raport", "RAPORT", BadgeCheck, "Raport"],
  ["/ops/demo", "DEMO", Play, "Regie demo"],
] as const;

function StatChip({ label, value, format = "int", seriesKey }: { label: string; value: number; format?: CountFormat; seriesKey?: string }) {
  const series = useSeries(seriesKey ?? label, value, 60);
  void series; // keeps shared client ring buffer sampled across ops views
  return (
    <div className="border-l border-line pl-3">
      <Eyebrow>{label}</Eyebrow>
      <div className="mt-0.5 font-mono text-[14px] font-semibold leading-none"><CountUp value={value} format={format} /></div>
    </div>
  );
}

function OpsShellContent({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
  const venue = useVenue();
  const w = pulse.world ?? createMockWorld();
  const [floating, setFloating] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const location = useLocation();
  const [now, setNow] = useState(Date.now());
  const { beat } = useHeartbeat();
  const reduce = useReducedMotion();
  const [hour, minute] = formatClock(w.clock.t).split(":");
  const openCount = w.clusters.filter((c) => c.status !== "resolved").length;

  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  useDemoHotkeys({ demo: pulse.demo, clockT: w.clock.t, format: formatClock, artist: w.nextWave?.artist ?? (LINEUP.find((s) => s.id === "m2")?.artist ?? ""), simFeed: w.feed === "sim", togglePanel: () => setFloating((v) => !v) });

  // keep activeDevices series sampled even while header stays compact
  useSeries("activeDevices", w.stats.activeDevices, 60);

  return (
    <div className="min-h-screen min-w-[1024px] bg-bg text-ink">
      <aside className="fixed inset-y-0 left-0 z-30 flex w-[84px] flex-col items-center border-r border-line bg-surface py-3">
        <Link to="/ops" className="mb-4" aria-label="Pulse Live">
          <motion.span key={beat} animate={reduce ? { scale: 1 } : { scale: [1, 1.08, 1], filter: ["drop-shadow(0 0 0 transparent)", "drop-shadow(0 0 9px var(--color-neon))", "drop-shadow(0 0 0 transparent)"] }} transition={{ duration: .42 }}>
            <PulseMark size={34} />
          </motion.span>
        </Link>
        {nav.map(([to, label, Icon, title]) => (
          <NavLink key={to} to={to} end={to === "/ops"} title={title} className={({ isActive }) => cx("relative mb-1 flex h-[60px] w-full flex-col items-center justify-center gap-1 px-1 text-muted transition hover:bg-surface-2 hover:text-ink", isActive && "bg-surface-3 text-neon")}>
            <div className="relative">
              <Icon size={18} />
              {to === "/ops/incidente" && openCount > 0 && (
                <span className="absolute -right-2.5 -top-1.5 rounded-full bg-surface-2 px-1 font-mono text-[9px] font-semibold leading-[14px] text-warn ring-1 ring-line-strong">{openCount}</span>
              )}
            </div>
            <span className="text-[9px] font-bold tracking-wide">{label}</span>
            {location.pathname === to && (
              <motion.span layoutId="ops-active-rail" className="absolute inset-y-0 left-0 w-[3px] rounded-r bg-neon shadow-[var(--glow-neon)]" transition={{ type: "spring", stiffness: 380, damping: 34, duration: reduce ? 0 : undefined }} />
            )}
          </NavLink>
        ))}
        <button onClick={() => setFloating((v) => !v)} title="Regie demo (D)" aria-label="Deschide regie demo" className={cx("mt-auto rounded-md border p-2 transition-colors", floating ? "border-neon/60 bg-neon/10 text-neon" : "border-line text-muted hover:text-ink")}>
          <Menu size={17} />
        </button>
      </aside>

      <header className="fixed left-[84px] right-0 top-0 z-20 flex h-14 items-center gap-4 border-b border-line bg-bg/95 px-5 backdrop-blur">
        <div className="flex items-center gap-2 leading-tight">
          <div role="radiogroup" aria-label="Layout" className="flex overflow-hidden rounded-md border border-line-strong">
            {VENUE_IDS.map((id) => <button key={id} role="radio" aria-checked={venue === id} onClick={() => pulse.setVenue(id)} className={cx("px-2.5 py-[3px] text-[12px] font-bold transition-colors", venue === id ? "bg-neon text-on-neon" : "text-muted hover:text-ink")}>{VENUES[id].name}</button>)}
          </div>
          <span className="text-[12px] text-muted">{VENUES[venue].tagline.ro}</span>
        </div>

        <div className="ml-auto flex items-center gap-4">
          <div className="flex items-baseline gap-2">
            <div className="font-mono text-[22px] font-semibold leading-none tabular-nums">
              <AnimatedValue>{hour}<motion.span animate={reduce ? { opacity: 1 } : { opacity: beat % 2 ? .35 : 1 }}>:</motion.span>{minute}</AnimatedValue>
            </div>
            <span className="label-mono">×{w.clock.speed}</span>
          </div>

          <span className={cx("flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[.04em]", w.feed === "sim" ? "border-warn/40 bg-warn/10 text-warn" : "border-neon/30 bg-neon/5 text-neon")}>
            {w.feed === "sim" ? <WifiOff size={11} /> : <motion.i key={beat} initial={{ opacity: .35, scale: .7 }} animate={{ opacity: 1, scale: 1 }} className="h-1.5 w-1.5 rounded-full bg-neon" />}
            {w.feed === "sim" ? "SIM" : "LIVE"}
          </span>

          <div className="hidden items-center gap-3 lg:flex">
            <StatChip label="Rapoarte/min" value={w.stats.reportsPerMin} seriesKey="reportsPerMin" />
            <StatChip label="Validat" value={w.stats.validatedPct} format="pct1" seriesKey="validatedPct" />
          </div>

          <button
            type="button"
            onClick={() => setQrOpen((v) => !v)}
            aria-expanded={qrOpen}
            className={cx("inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 font-mono text-[11px] transition-colors", qrOpen ? "border-neon/60 bg-neon/10 text-neon" : "border-line-strong bg-surface text-ink-2 hover:text-ink")}
          >
            <QrCode size={14} />
            <span>QR · {w.stats.humanDevices}</span>
          </button>

          <span className="border-l border-line pl-3 label-mono" title={pulse.aiEnabled ? "Rezumatele sunt scrise de AI" : "Fără cheie AI: rezumatele folosesc șabloane"}>
            {pulse.aiEnabled ? "AI activ" : "Șabloane"}
          </span>
        </div>
      </header>

      <AnimatePresence>
        {qrOpen && (
          <motion.div
            initial={reduce ? false : { opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: reduce ? 0 : 0.16 }}
            className="fixed right-5 top-16 z-50 w-[228px] rounded-xl border border-line-strong bg-surface p-3.5 shadow-2xl"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="label-mono">QR juriu · /p</span>
              <button type="button" onClick={() => setQrOpen(false)} aria-label="Închide QR" className="text-muted hover:text-ink">
                <X size={14} />
              </button>
            </div>
            <div className="rounded-md bg-white p-2.5">
              <QRCodeSVG value={`${pulse.publicUrl}/p`} size={184} className="h-auto w-full" />
            </div>
            <div className="mt-2.5 text-[12.5px] font-semibold leading-tight text-ink">Scanează și intră în demo</div>
            <div className="mt-0.5 font-mono text-[10.5px] text-muted">
              {w.stats.humanDevices} {w.stats.humanDevices === 1 ? "telefon conectat" : "telefoane conectate"}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="ml-[84px] pt-14">
        <div className="px-5 py-3">
          {!pulse.ready || !w ? (
            <div className="flex min-h-[50vh] flex-col items-center justify-center">
              <Eyebrow>Sincronizare date operaționale</Eyebrow>
              <EcgLine />
            </div>
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={location.pathname} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : .22 }}>
                <Routes location={location}>
                  <Route index element={<Live pulse={pulse} />} />
                  <Route path="incidente" element={<Incidents pulse={pulse} />} />
                  <Route path="planb" element={<PlanB pulse={pulse} />} />
                  <Route path="ab" element={<Ab pulse={pulse} />} />
                  <Route path="roata" element={<Wheel pulse={pulse} />} />
                  <Route path="raport" element={<Report pulse={pulse} />} />
                  <Route path="demo" element={<DemoPanel pulse={pulse} />} />
                  <Route path="*" element={<Live pulse={pulse} />} />
                </Routes>
              </motion.div>
            </AnimatePresence>
          )}
          <footer className={location.pathname.replace(/\/$/, "") === "/ops" ? "hidden" : "mt-8 border-t border-line py-3 text-center text-[10px] text-muted"}>
            PULSE OPS · {new Date(now).toLocaleDateString("ro-RO")} · Simte · Decide · Acționează · Închide bucla
          </footer>
        </div>
      </main>

      {floating && location.pathname.startsWith("/ops") && location.pathname !== "/ops/demo" && (
        <div className="fixed bottom-5 right-5 z-50 w-[410px] max-w-[calc(100vw-100px)]">
          <DemoPanel pulse={pulse} close={() => setFloating(false)} />
        </div>
      )}
    </div>
  );
}

export function OpsShell() {
  const pulse = useOpsPulse();
  const w = pulse.world ?? createMockWorld();
  return (
    <HeartbeatProvider reportsPerMin={w.stats.reportsPerMin}>
      <SeriesProvider minute={w.clock.t} series={w.series}>
        <OpsShellContent pulse={pulse} />
      </SeriesProvider>
    </HeartbeatProvider>
  );
}
