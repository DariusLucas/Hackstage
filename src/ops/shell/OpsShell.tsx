import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { Activity, AlertTriangle, BadgeCheck, CloudRain, Disc3, Menu, Play, QrCode, Radio, WifiOff, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { formatClock } from "@shared/time";
import { LINEUP, VENUES, VENUE_IDS } from "@shared/venue";
import type { VenueId } from "@shared/types";
import { NumberTicker } from "@/components/magicui/number-ticker";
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
import { EcgLine } from "../kit/EcgLine";
import { locale, useOpsLang, useT, type OpsDict } from "../i18n";
import { bootAssistant, changeLang } from "../assist/store";
import { AssistantButton, AssistantOverlays, ModeBadge, useAssistantHotkey } from "../assist/ui";

const navFor = (t: OpsDict["nav"]) => [
  ["/ops", t.live, Radio, t.live],
  ["/ops/incidente", t.incidents, AlertTriangle, t.incidents],
  ["/ops/planb", t.planb, CloudRain, t.planb],
  ["/ops/ab", t.ab, Activity, t.abTitle],
  ["/ops/roata", t.wheel, Disc3, t.wheelTitle],
  ["/ops/raport", t.report, BadgeCheck, t.report],
  ["/ops/demo", t.demo, Play, t.demoTitle],
] as const;

/** RO / EN switch for the ops dashboard (phones keep their own four languages). */
function LangSwitch({ compact = false }: { compact?: boolean }) {
  const lang = useOpsLang();
  const t = useT().shell;
  return (
    <div role="radiogroup" aria-label={t.language} className="flex rounded-lg border border-line-strong bg-surface/60 p-0.5">
      {(["ro", "en"] as const).map((l) => (
        <button key={l} role="radio" aria-checked={lang === l} onClick={() => changeLang(l)} className={cx("rounded-md font-mono font-semibold uppercase transition-colors", compact ? "px-1.5 py-1 text-[10.5px]" : "px-2 py-1 text-[11px]", lang === l ? "bg-surface-3 text-ink" : "text-muted hover:text-ink")}>{l}</button>
      ))}
    </div>
  );
}

const spring = { type: "spring", stiffness: 420, damping: 36 } as const;

function StatChip({ label, value, decimals = 0, suffix = "", seriesKey }: { label: string; value: number; decimals?: number; suffix?: string; seriesKey?: string }) {
  const series = useSeries(seriesKey ?? label, value, 60);
  void series; // keeps shared client ring buffer sampled across ops views
  return (
    <div className="border-l border-line pl-3">
      <Eyebrow>{label}</Eyebrow>
      <div className="mt-0.5 font-mono text-[15px] font-semibold leading-none"><NumberTicker value={value} decimalPlaces={decimals} />{suffix}</div>
    </div>
  );
}

/** Beach, Please! / NIBIRU switch with a sliding pill. */
function VenueSwitch({ venue, onPick, compact = false }: { venue: VenueId; onPick: (id: VenueId) => void; compact?: boolean }) {
  return (
    <div role="radiogroup" aria-label={useT().shell.layout} className="relative flex rounded-lg border border-line-strong bg-surface/60 p-0.5">
      {VENUE_IDS.map((id) => {
        const on = venue === id;
        return (
          <button key={id} role="radio" aria-checked={on} onClick={() => onPick(id)} className={cx("relative z-0 whitespace-nowrap rounded-md font-semibold transition-colors", compact ? "px-1.5 py-1 text-[11px]" : "px-3 py-1 text-[12.5px]", on ? "text-on-neon" : "text-ink-2 hover:text-ink")}>
            {on && <motion.span layoutId={compact ? "venue-pill-m" : "venue-pill"} transition={spring} className="absolute inset-0 -z-10 rounded-md bg-neon shadow-[0_0_18px_-6px_var(--color-neon)]" />}
            {VENUES[id].name}
          </button>
        );
      })}
    </div>
  );
}

function OpsShellContent({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
  const venue = useVenue();
  const T = useT();
  const lang = useOpsLang();
  const nav = navFor(T.nav);
  const w = pulse.world ?? createMockWorld();
  const [floating, setFloating] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const location = useLocation();
  const [now, setNow] = useState(Date.now());
  const { beat } = useHeartbeat();
  const reduce = useReducedMotion();
  const [hour, minute] = formatClock(w.clock.t).split(":");
  const openCount = w.clusters.filter((c) => c.status !== "resolved").length;
  const path = location.pathname.replace(/\/$/, "") || "/ops";
  const isActive = (to: string) => (to === "/ops" ? path === "/ops" : path.startsWith(to));

  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  useEffect(() => { bootAssistant(); }, []);
  const onLive = path === "/ops";
  useAssistantHotkey(onLive);
  useDemoHotkeys({ demo: pulse.demo, clockT: w.clock.t, format: formatClock, artist: w.nextWave?.artist ?? (LINEUP.find((s) => s.id === "m2")?.artist ?? ""), simFeed: w.feed === "sim", togglePanel: () => setFloating((v) => !v) });

  // keep activeDevices series sampled even while header stays compact
  useSeries("activeDevices", w.stats.activeDevices, 60);

  const mark = (
    <motion.span key={beat} className="block" animate={reduce ? { scale: 1 } : { scale: [1, 1.08, 1], filter: ["drop-shadow(0 0 0 transparent)", "drop-shadow(0 0 9px var(--color-neon))", "drop-shadow(0 0 0 transparent)"] }} transition={{ duration: .42 }}>
      <PulseMark size={30} />
    </motion.span>
  );
  const incidentBadge = (to: string) => to === "/ops/incidente" && openCount > 0 && (
    <span className="absolute -right-2.5 -top-1.5 rounded-full bg-warn px-1 font-mono text-[9px] font-bold leading-[14px] text-bg">{openCount}</span>
  );
  const clock = (
    <div className="flex items-baseline gap-1.5">
      <div className="font-display text-[22px] leading-none tracking-wide tabular-nums sm:text-[26px] lg:text-[30px]">
        <AnimatedValue>{hour}<motion.span animate={reduce ? { opacity: 1 } : { opacity: beat % 2 ? .35 : 1 }}>:</motion.span>{minute}</AnimatedValue>
      </div>
      <span className="label-mono hidden sm:inline">×{w.clock.speed}</span>
    </div>
  );
  const feedChip = (
    <span className={cx("flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold", w.feed === "sim" ? "border-warn/40 bg-warn/10 text-warn" : "border-neon/30 bg-neon/5 text-neon")}>
      {w.feed === "sim" ? <WifiOff size={11} /> : <motion.i key={beat} initial={{ opacity: .35, scale: .7 }} animate={{ opacity: 1, scale: 1 }} className="h-1.5 w-1.5 rounded-full bg-neon" />}
      {w.feed === "sim" ? "Sim" : "Live"}
    </span>
  );
  const qrButton = (
    <button
      type="button"
      onClick={() => setQrOpen((v) => !v)}
      aria-expanded={qrOpen}
      aria-label={T.shell.qrLabel}
      className={cx("inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 font-mono text-[11px] transition-colors", qrOpen ? "border-neon/60 bg-neon/10 text-neon" : "border-line-strong bg-surface/60 text-ink-2 hover:text-ink")}
    >
      <QrCode size={14} />
      <span>{w.stats.humanDevices}</span>
    </button>
  );

  return (
    <div className="relative min-h-screen bg-bg text-ink">
      <div className="night-haze" aria-hidden />

      {/* desktop rail */}
      <aside className="glass fixed inset-y-0 left-0 z-30 hidden w-[88px] flex-col items-center border-r border-line py-3 lg:flex">
        <Link to="/ops" className="mb-5 mt-1" aria-label="Pulse Live">{mark}</Link>
        <nav className="flex w-full flex-col items-center gap-1 px-2">
          {nav.map(([to, label, Icon, title]) => {
            const active = isActive(to);
            return (
              <NavLink key={to} to={to} end={to === "/ops"} title={title} className={cx("relative flex h-[58px] w-full flex-col items-center justify-center gap-1 rounded-xl text-muted transition-colors hover:text-ink", active && "text-neon")}>
                {active && <motion.span layoutId="ops-rail-pill" transition={reduce ? { duration: 0 } : spring} className="absolute inset-0 -z-10 rounded-xl bg-neon/[.07] ring-1 ring-neon/30" />}
                <div className="relative"><Icon size={18} />{incidentBadge(to)}</div>
                <span className="text-[10.5px] font-semibold">{label}</span>
              </NavLink>
            );
          })}
        </nav>
        <button onClick={() => setFloating((v) => !v)} title={T.shell.demoKey} aria-label={T.shell.openDemo} className={cx("mt-auto rounded-lg border p-2 transition-colors", floating ? "border-neon/60 bg-neon/10 text-neon" : "border-line text-muted hover:text-ink")}>
          <Menu size={17} />
        </button>
      </aside>

      {/* top bar */}
      <header className="glass fixed left-0 right-0 top-0 z-20 flex h-14 items-center gap-2 border-b sm:gap-3 border-line px-3 lg:left-[88px] lg:gap-4 lg:px-5">
        <Link to="/ops" className="lg:hidden" aria-label="Pulse Live">{mark}</Link>
        <div className="hidden items-center gap-3 lg:flex">
          <VenueSwitch venue={venue} onPick={(id) => pulse.setVenue(id)} />
          <span className="hidden text-[12.5px] text-muted 2xl:inline">{VENUES[venue].tagline[lang]}</span>
          <LangSwitch />
        </div>
        <div className="lg:hidden" title={VENUES[venue].name}><VenueSwitch compact venue={venue} onPick={(id) => pulse.setVenue(id)} /></div>
        <div className="lg:hidden"><LangSwitch compact /></div>

        <div className="ml-auto flex items-center gap-2.5 lg:gap-4">
          {clock}
          <span className="hidden sm:inline-flex">{feedChip}</span>
          <i aria-label={w.feed === "sim" ? "Sim" : "Live"} className={cx("h-2 w-2 rounded-full sm:hidden", w.feed === "sim" ? "bg-warn" : "bg-neon animate-live")} />
          <div className="hidden items-center gap-3 xl:flex">
            <StatChip label={T.shell.reportsPerMin} value={w.stats.reportsPerMin} seriesKey="reportsPerMin" />
            <StatChip label={T.shell.validated} value={w.stats.validatedPct} decimals={1} suffix="%" seriesKey="validatedPct" />
          </div>
          {qrButton}
          <span className="hidden lg:inline-flex"><ModeBadge pulse={pulse} /></span>
          <AssistantButton onLive={onLive} />
          <button onClick={() => setFloating((v) => !v)} aria-label={T.shell.openDemo} className={cx("rounded-lg border p-1.5 lg:hidden", floating ? "border-neon/60 bg-neon/10 text-neon" : "border-line text-muted")}>
            <Menu size={16} />
          </button>
        </div>
      </header>

      <AnimatePresence>
        {qrOpen && (
          <motion.div
            initial={reduce ? false : { opacity: 0, y: -8, scale: 0.96, rotateX: -12 }}
            animate={{ opacity: 1, y: 0, scale: 1, rotateX: 0 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={reduce ? { duration: 0 } : spring}
            style={{ transformPerspective: 800, transformOrigin: "top right" }}
            className="fixed right-3 top-16 z-50 w-[236px] rounded-2xl border border-line-strong bg-surface p-3.5 shadow-2xl lg:right-5"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="label-mono">{T.shell.phones}</span>
              <button type="button" onClick={() => setQrOpen(false)} aria-label={T.shell.qrClose} className="text-muted hover:text-ink">
                <X size={14} />
              </button>
            </div>
            <div className="rounded-lg bg-white p-2.5">
              <QRCodeSVG value={`${pulse.publicUrl}/p`} size={184} className="h-auto w-full" />
            </div>
            <div className="mt-2.5 text-[13px] font-semibold leading-tight text-ink">{T.shell.scan}</div>
            <div className="mt-0.5 text-[11.5px] text-muted">
              {T.shell.phonesConnected(w.stats.humanDevices)}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="relative z-[1] pb-[calc(84px+env(safe-area-inset-bottom))] pt-14 lg:ml-[88px] lg:pb-0">
        <div className="px-3 py-3 lg:px-5">
          {!pulse.ready || !w ? (
            <div className="flex min-h-[50vh] flex-col items-center justify-center">
              <Eyebrow>{T.shell.syncing}</Eyebrow>
              <EcgLine />
            </div>
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={location.pathname} initial={reduce ? false : { opacity: 0, y: 10, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={reduce ? undefined : { opacity: 0, filter: "blur(4px)" }} transition={{ duration: reduce ? 0 : .26, ease: [0.16, 1, 0.3, 1] }}>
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
          <footer className={path === "/ops" ? "hidden" : "mt-8 border-t border-line py-3 text-center text-[11px] text-muted"}>
            {T.shell.footer(new Date(now).toLocaleDateString(locale(lang)))}
          </footer>
        </div>
      </main>

      {/* phone & tablet tab bar */}
      <nav aria-label={T.nav.sections} className="glass fixed inset-x-0 bottom-0 z-30 border-t border-line pb-[env(safe-area-inset-bottom)] lg:hidden">
        <div className="grid grid-cols-7">
          {nav.map(([to, label, Icon, title]) => {
            const active = isActive(to);
            return (
              <NavLink key={to} to={to} end={to === "/ops"} aria-label={title} className={cx("relative flex h-[64px] flex-col items-center justify-center gap-1 text-muted", active && "text-neon")}>
                {active && <motion.span layoutId="ops-tab-pill" transition={reduce ? { duration: 0 } : spring} className="absolute inset-x-1.5 inset-y-2 -z-10 rounded-xl bg-neon/[.08] ring-1 ring-neon/25" />}
                <div className="relative"><Icon size={19} />{incidentBadge(to)}</div>
                <span className="text-[10px] font-semibold leading-none">{label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>

      <AssistantOverlays pulse={pulse} onLive={onLive} />

      <AnimatePresence>
        {floating && location.pathname.startsWith("/ops") && location.pathname !== "/ops/demo" && (
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 24, scale: .97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16 }}
            transition={reduce ? { duration: 0 } : spring}
            className="fixed inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-50 max-h-[70dvh] overflow-y-auto lg:inset-x-auto lg:bottom-5 lg:right-5 lg:w-[410px]"
          >
            <DemoPanel pulse={pulse} close={() => setFloating(false)} />
          </motion.div>
        )}
      </AnimatePresence>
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
