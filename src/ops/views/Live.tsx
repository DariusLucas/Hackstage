import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Activity, ArrowLeft, Calendar, ChevronDown, LineChart as LineChartIcon, X } from "lucide-react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, usePlotArea } from "recharts";
import { formatClock } from "@shared/time";
import { FACILITIES, LINEUP, STAGES } from "@shared/venue";
import type { LineupSlot, WorldSnapshot } from "@shared/types";
import { useOpsPulse } from "../data";
import { cx, Card, Eyebrow, AnimatedValue, tone } from "../kit/primitives";
import { MapView, type MapMode } from "../map/MapView";
import { IncidentCard } from "./IncidentCard";
import { useSeries, useSeriesPoints } from "../kit/series";
import { CountUp } from "../kit/CountUp";
import { EcgLine, type EcgEvent } from "../kit/EcgLine";
import { chartTheme } from "../kit/chartTheme";

function initialMapMode(search: string): MapMode {
  const override = new URLSearchParams(search).get("map");
  if (override === "real" || override === "schema") return override;
  try {
    return localStorage.getItem("pulse.map.mode") === "schema" ? "schema" : "real";
  } catch {
    return "real";
  }
}

export function Live({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
  const reduce = useReducedMotion();
  const location = useLocation();
  const w = pulse.world!;

  const [detailFacilityId, setDetailFacilityId] = useState("");
  const [expandedClusterId, setExpandedClusterId] = useState("");
  const [mapMode, setMapMode] = useState<MapMode>(() => initialMapMode(location.search));
  const [heat, setHeat] = useState(true);
  const [showLandmarks, setShowLandmarks] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [showChart, setShowChart] = useState(true);

  const handlePick = useCallback((id: string) => setDetailFacilityId((prev) => (prev === id ? "" : id)), []);

  useEffect(() => {
    const override = new URLSearchParams(location.search).get("map");
    if (override === "real" || override === "schema") setMapMode(override);
  }, [location.search]);

  const sorted = useMemo(() => {
    const waitOf = (id: string) => w.facilities.find((f) => f.id === id)?.waitMin ?? 0;
    return w.clusters
      .filter((c) => c.status !== "resolved")
      .sort((a, b) => b.severity - a.severity || waitOf(b.facilityId) - waitOf(a.facilityId));
  }, [w.clusters, w.facilities]);
  const activeClusterId = sorted.some((c) => c.id === expandedClusterId) ? expandedClusterId : (sorted[0]?.id ?? "");
  const activeCluster = sorted.find((c) => c.id === activeClusterId);
  const mapSelectedId = detailFacilityId || activeCluster?.facilityId || "";

  const chosen = w.facilities.find((f) => f.id === detailFacilityId);
  const meta = FACILITIES.find((f) => f.id === detailFacilityId);
  const chosenCluster = w.clusters.find((c) => c.facilityId === detailFacilityId);
  const latestFacilityReport = w.recentFeed.find((f) => f.type === "report" && f.text.includes(meta?.short ?? "__none__"));

  const maxWait = Math.max(...w.facilities.map((f) => f.waitMin));
  const maxWaitPts = useSeriesPoints("maxWait", maxWait, 120);
  const reportPts = useSeriesPoints("reportsPerMin", w.stats.reportsPerMin, 120);
  // keep shared series sampled for other views
  const flat = (value: number) => Array.from({ length: 30 }, (_, i) => ({ minute: Math.floor(w.clock.t) - 30 + i, value }));
  useSeries("medianResolveMin", w.stats.medianResolveMin, 60, flat(w.stats.medianResolveMin));
  useSeries("questionsSentTonight", w.stats.questionsSentTonight, 60, flat(w.stats.questionsSentTonight));

  const t = w.clock.t;
  const chartData = useMemo(() => {
    const reports = new Map(reportPts.map((p) => [p.minute, p.value]));
    return maxWaitPts.map((p) => ({ minute: p.minute, maxWait: p.value, reports: reports.get(p.minute) ?? 0 }));
  }, [maxWaitPts, reportPts]);

  const ecgEvents = useMemo<EcgEvent[]>(
    () => w.recentFeed.filter((i) => i.type === "report").map((i) => ({ id: i.id, level: (/Raport ([SML])/.exec(i.text)?.[1] ?? "M") as EcgEvent["level"] })),
    [w.recentFeed],
  );

  // stage schedule ribbon math (visible only when operator toggles "Program")
  const ribbonStart = Math.floor((w.clock.t - 30) / 30) * 30;
  const ribbonSpan = 180;
  const ribbonX = (min: number) => Math.max(0, Math.min(100, ((min - ribbonStart) / ribbonSpan) * 100));
  const nextWaveInMin = Math.max(0, Math.ceil(w.nextWave?.inMin ?? 0));
  const ribbonTicks = Array.from({ length: 7 }, (_, i) => ribbonStart + i * 30);

  return (
    <div className="flex h-[calc(100dvh-80px)] flex-col gap-2.5 overflow-hidden">
      {/* Slim Live Telemetry & View Strip */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-4 rounded-lg border border-line bg-surface px-3">
        <div className="flex min-w-0 items-center gap-3">
          {w.nextWave ? (
            <span className={cx("inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[11px] font-medium", w.nextWave.inMin <= 0 ? "border-neon/50 bg-neon/10 text-neon" : "border-line bg-surface-2 text-ink-2")}>
              <span className={cx("h-1.5 w-1.5 rounded-full", w.nextWave.inMin <= 0 ? "bg-neon" : "bg-info")} />
              <span className="truncate font-semibold text-ink">{w.nextWave.artist}</span>
              <span className="text-muted">·</span>
              <span>{w.nextWave.inMin <= 0 ? "val activ" : `val în ${Math.ceil(w.nextWave.inMin)} min`}</span>
            </span>
          ) : (
            <span className="font-mono text-[11px] text-muted">Program activ</span>
          )}
          <div data-testid="heartbeat-strip" className="hidden w-[180px] items-center md:flex">
            <EcgLine height={22} label={true} reportsPerMin={w.stats.reportsPerMin} maxWait={maxWait} events={ecgEvents} />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-4">
          <dl className="hidden items-center gap-4 font-mono text-[11px] lg:flex">
            <div className="flex items-baseline gap-1.5">
              <dt className="text-muted">Max</dt>
              <dd className={cx("font-semibold tabular-nums", maxWait >= 15 ? "text-crit" : maxWait >= 8 ? "text-warn" : "text-ink")}>
                {maxWait.toFixed(1)} min
              </dd>
            </div>
            <div className="flex items-baseline gap-1.5 border-l border-line pl-4">
              <dt className="text-muted">Mediană</dt>
              <dd className="font-semibold tabular-nums text-ink">{w.stats.medianResolveMin.toFixed(1)} min</dd>
            </div>
            <div className="flex items-baseline gap-1.5 border-l border-line pl-4">
              <dt className="text-muted">Întrebări</dt>
              <dd className="font-semibold tabular-nums text-ink">{w.stats.questionsSentTonight}</dd>
            </div>
            <div className="flex items-baseline gap-1.5 border-l border-line pl-4">
              <dt className="text-muted">Bucle</dt>
              <dd className="font-semibold tabular-nums text-neon">{w.stats.loopsClosed}</dd>
            </div>
          </dl>

          <div className="flex items-center gap-1.5 border-l border-line pl-3">
            <button
              type="button"
              onClick={() => setShowSchedule((v) => !v)}
              aria-expanded={showSchedule}
              className={cx("inline-flex h-7 items-center gap-1.5 rounded-md border px-2 font-mono text-[10.5px] transition-colors", showSchedule ? "border-neon/50 bg-neon/10 text-neon" : "border-line bg-surface-2 text-muted hover:text-ink")}
            >
              <Calendar size={12} />
              <span>Program</span>
              <ChevronDown size={12} className={cx("transition-transform", showSchedule && "rotate-180")} />
            </button>
            <button
              type="button"
              onClick={() => setShowChart((v) => !v)}
              aria-expanded={showChart}
              className={cx("inline-flex h-7 items-center gap-1.5 rounded-md border px-2 font-mono text-[10.5px] transition-colors", showChart ? "border-line-strong bg-surface-3 text-ink" : "border-line bg-surface-2 text-muted hover:text-ink")}
            >
              <LineChartIcon size={12} />
              <span>Puls 120m</span>
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible 3-Stage Lineup Schedule Drawer */}
      <AnimatePresence initial={false}>
        {showSchedule && (
          <motion.div
            initial={reduce ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: reduce ? 0 : 0.18 }}
            className="shrink-0 overflow-hidden"
          >
            <Card className="px-3 py-2">
              <div className="relative h-[68px] overflow-hidden">
                <div className="absolute inset-y-0 left-[96px] right-0">
                  <div className="absolute inset-x-0 top-0 h-3">
                    {ribbonTicks.map((tick, i) => (
                      <span
                        key={tick}
                        className="absolute whitespace-nowrap font-mono text-[9px] leading-none text-muted"
                        style={{ left: ribbonX(tick) + "%", transform: i === 0 ? "translateX(0)" : i === ribbonTicks.length - 1 ? "translateX(-100%)" : "translateX(-50%)" }}
                      >
                        {formatClock(tick)}
                      </span>
                    ))}
                  </div>
                  <span
                    className="absolute top-[11px] z-[2] -translate-x-1/2 rounded bg-neon px-1 font-mono text-[8px] font-bold leading-[10px] text-on-neon"
                    style={{ left: ribbonX(w.clock.t) + "%" }}
                  >
                    {formatClock(w.clock.t)}
                  </span>
                  <div className="absolute inset-x-0 top-[20px] flex flex-col gap-px">
                    {STAGES.map((stage) => (
                      <div key={stage.id} className="relative flex h-[14px] items-center">
                        <span className="absolute -left-[96px] w-[88px] truncate pr-2 text-right text-[9px] font-bold uppercase tracking-wide text-muted">
                          {stage.name}
                        </span>
                        <div className="relative h-full flex-1 border-l border-line">
                          {ribbonTicks.map((tick) => <i key={tick} className="absolute inset-y-0 w-px bg-line" style={{ left: ribbonX(tick) + "%" }} />)}
                          <div className="absolute inset-y-0 w-px bg-neon shadow-[var(--glow-neon)]" style={{ left: ribbonX(w.clock.t) + "%" }} />
                          {(w.lineup ?? LINEUP)
                            .filter((slot) => slot.stageId === stage.id && slot.end > ribbonStart && slot.start < ribbonStart + ribbonSpan)
                            .map((slot) => {
                              const moved = w.planB?.movedTriggers.find((x) => x.slotId === slot.id);
                              const baseEnd = moved?.oldEnd ?? slot.end;
                              const left = ribbonX(slot.start);
                              const right = ribbonX(Math.min(baseEnd, ribbonStart + ribbonSpan));
                              const width = Math.max(1, right - left);
                              const wave = w.nextWave?.slotId === slot.id;
                              return (
                                <div key={slot.id}>
                                  <div
                                    title={slot.artist}
                                    className={cx("absolute inset-y-0 flex min-w-0 items-center overflow-hidden rounded-sm border border-line px-1 text-[9px] leading-none", wave ? "border-neon bg-neon/15 text-ink" : "bg-surface-2 text-ink-2", slot.start <= w.clock.t && slot.end > w.clock.t && "text-ink")}
                                    style={{ left: left + "%", width: width + "%" }}
                                  >
                                    <span className="truncate">{slot.artist}</span>
                                  </div>
                                  {wave && (
                                    <span className="absolute z-[2] whitespace-nowrap rounded bg-neon px-1 py-[2px] text-[7px] font-extrabold leading-none text-on-neon" style={{ left: left + width + "%", top: "-9px", transform: "translateX(-100%)" }}>
                                      {w.nextWave?.inMin !== undefined && w.nextWave.inMin <= 0 ? "VAL ÎN DESFĂȘURARE" : `VAL ÎN ${nextWaveInMin} MIN`}
                                    </span>
                                  )}
                                  {moved && moved.newEnd > moved.oldEnd && (
                                    <span title="Plan B shift" className="absolute inset-y-0 z-[1]" style={{ left: ribbonX(moved.oldEnd) + "%", width: Math.max(.5, ribbonX(moved.newEnd) - ribbonX(moved.oldEnd)) + "%", backgroundImage: "repeating-linear-gradient(135deg,var(--color-warn) 0,var(--color-warn) 3px,transparent 3px,transparent 7px)" }} />
                                  )}
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Split: Hero Map + Scannable Active Clusters */}
      <div className="grid min-h-0 flex-1 grid-cols-12 gap-3">
        <Card className="relative col-span-8 min-h-0 overflow-hidden p-0">
          <div className="absolute inset-0 z-0">
            <MapView
              facilities={w.facilities}
              onPick={handlePick}
              selected={mapSelectedId}
              heat={heat}
              labels={true}
              showLandmarks={showLandmarks}
              clusters={w.clusters}
              festivalMinute={w.clock.t}
              mode={mapMode}
              onModeChange={setMapMode}
            />
          </div>

          {/* Unified Top-Right Dark Frosted Map Toolbar */}
          <div className="absolute right-3 top-3 z-20 flex items-center gap-1.5">
            <div className="flex overflow-hidden rounded-md border border-line-strong bg-bg/85 font-mono text-[10.5px] backdrop-blur-md">
              <button
                type="button"
                onClick={() => setMapMode("real")}
                className={cx("px-2.5 py-1 transition-colors", mapMode === "real" ? "bg-surface-3 font-semibold text-ink" : "text-muted hover:text-ink")}
              >
                Hartă
              </button>
              <button
                type="button"
                onClick={() => setMapMode("schema")}
                className={cx("border-l border-line-strong px-2.5 py-1 transition-colors", mapMode === "schema" ? "bg-surface-3 font-semibold text-ink" : "text-muted hover:text-ink")}
              >
                Schemă
              </button>
            </div>

            <div className="flex overflow-hidden rounded-md border border-line-strong bg-bg/85 font-mono text-[10.5px] backdrop-blur-md">
              <button
                type="button"
                onClick={() => setHeat((v) => !v)}
                className={cx("flex items-center gap-1.5 px-2.5 py-1 transition-colors", heat ? "bg-surface-3 text-ink" : "text-muted hover:text-ink")}
              >
                <span className={cx("h-1.5 w-1.5 rounded-full", heat ? "bg-neon" : "bg-line-strong")} />
                Căldură
              </button>
              <button
                type="button"
                onClick={() => setShowLandmarks((v) => !v)}
                className={cx("flex items-center gap-1.5 border-l border-line-strong px-2.5 py-1 transition-colors", showLandmarks ? "bg-surface-3 text-ink" : "text-muted hover:text-ink")}
              >
                <span className={cx("h-1.5 w-1.5 rounded-full", showLandmarks ? "bg-info" : "bg-line-strong")} />
                Repere
              </button>
            </div>
          </div>

          {/* Quiet Bottom-Left Wait Scale Legend */}
          <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex h-7 items-center gap-2.5 rounded-md border border-line bg-bg/80 px-2.5 backdrop-blur-sm">
            <div className="flex h-1.5 w-24 overflow-hidden rounded-[1px]">
              {[0, 4, 8, 14, 20].map((n) => <i key={n} className="flex-1" style={{ background: tone(n) }} />)}
            </div>
            <span className="font-mono text-[10px] text-muted">0–20+ min</span>
          </div>
        </Card>

        <div className="col-span-4 flex min-h-0 flex-col gap-2 overflow-y-auto pr-0.5">
          {chosen && meta ? (
            <div className="space-y-2">
              <Card className="p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <button type="button" onClick={() => setDetailFacilityId("")} className="inline-flex items-center gap-1 font-mono text-[11px] text-muted hover:text-ink">
                    <ArrowLeft size={13} />
                    Clustere active
                  </button>
                  <button type="button" onClick={() => setDetailFacilityId("")} aria-label="Închide detaliu" className="text-muted hover:text-ink">
                    <X size={16} />
                  </button>
                </div>
                <div className="mt-2.5 flex items-baseline justify-between gap-2">
                  <h2 className="text-[18px] font-semibold leading-tight text-ink">{meta.name.ro}</h2>
                  <div className="shrink-0 font-mono text-[24px] font-semibold leading-none tabular-nums">
                    <AnimatedValue>{chosen.waitMin.toFixed(1)}</AnimatedValue>
                    <span className="ml-1 text-[11px] font-normal text-muted">min</span>
                  </div>
                </div>
                <div className="mt-2 h-14">
                  <svg viewBox="0 0 300 60" className="h-full w-full">
                    <polyline points={pulse.history.slice(-30).map((v, i) => `${i * 10},${58 - (v.waits[detailFacilityId] ?? 2) * 2}`).join(" ")} fill="none" stroke="var(--color-neon)" strokeWidth="2" />
                  </svg>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 font-mono text-[11px] text-muted">
                  <span>Încredere <CountUp value={chosen.confidence * 100} format="pct1" /></span>
                  <span>{meta.hasPassiveSensor ? "senzor pasiv" : `${chosenCluster?.humanReportCount ?? 0} umane + ${Math.max(0, (chosenCluster?.reportCount ?? 0) - (chosenCluster?.humanReportCount ?? 0))} bot`}</span>
                </div>
                <div className="mt-2 rounded-md bg-surface-2 px-3 py-2 text-xs text-ink-2">
                  Servere <b className="text-ink">{meta.servers + chosen.staffBoost}</b> · suplimentar <b className="text-neon">+{chosen.staffBoost}</b>
                </div>
                <div className="mt-2 text-[11.5px] text-muted">
                  {latestFacilityReport ? `${latestFacilityReport.text} · acum ${Math.max(0, Math.floor(w.clock.t - latestFacilityReport.at))} min` : "Nicio raportare recentă"}
                </div>
              </Card>
              {chosenCluster && chosenCluster.status !== "resolved" && (
                <IncidentCard c={chosenCluster} actions={pulse} />
              )}
            </div>
          ) : sorted.length ? (
            <>
              <div className="flex shrink-0 items-center justify-between px-0.5">
                <h2 className="h-section">Clustere active</h2>
                <span className="rounded-md border border-line bg-surface px-2 py-0.5 font-mono text-[11px] text-muted">
                  {sorted.length} deschise
                </span>
              </div>
              <AnimatePresence initial={false}>
                {sorted.map((c) => {
                  const isExpanded = c.id === activeClusterId;
                  return (
                    <motion.div
                      key={c.id}
                      initial={reduce ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: reduce ? 0 : .18 }}
                    >
                      <IncidentCard
                        c={c}
                        actions={pulse}
                        compact={!isExpanded}
                        onSelect={() => setExpandedClusterId(c.id)}
                      />
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </>
          ) : (
            <Card className="flex min-h-64 flex-col items-center justify-center text-center">
              <Activity size={24} className="text-neon" />
              <h2 className="h-section mt-3">Niciun cluster activ</h2>
              <p className="mt-1 text-sm text-muted">Festivalul respiră.</p>
              <div className="mt-4 h-10 w-full">
                <svg viewBox="0 0 300 40" className="h-full w-full">
                  <path d="M0 20 H300" fill="none" stroke="var(--color-neon)" strokeOpacity=".45" />
                </svg>
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Collapsible Full-Width Festival Pulse 120m Chart */}
      {showChart && (
        <Card className="flex h-[128px] shrink-0 flex-col overflow-hidden p-2.5">
          <div className="mb-1 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Eyebrow>Pulsul festivalului · ultimele 120 min</Eyebrow>
              <div className="flex items-center gap-3 font-mono text-[10px] text-muted">
                <span className="flex items-center gap-1"><i className="h-1.5 w-3 rounded-sm bg-warn" />Așteptare max</span>
                <span className="flex items-center gap-1"><i className="h-0.5 w-3 bg-info" />Rapoarte/min</span>
              </div>
            </div>
            <button type="button" onClick={() => setShowChart(false)} aria-label="Ascunde grafic" className="text-muted hover:text-ink">
              <X size={14} />
            </button>
          </div>
          <FestivalPulseChart data={chartData} t={t} lineup={w.lineup ?? LINEUP} nextWave={w.nextWave} />
        </Card>
      )}
    </div>
  );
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
    <stop offset="0" stopColor="var(--color-crit)" stopOpacity={alpha} />
    <stop offset={at(HEAT.crit)} stopColor="var(--color-crit)" stopOpacity={alpha} />
    <stop offset={at((HEAT.crit + HEAT.warn) / 2)} stopColor="var(--color-hot)" stopOpacity={alpha * .8} />
    <stop offset={at(HEAT.warn)} stopColor="var(--color-warn)" stopOpacity={alpha * .65} />
    <stop offset="1" stopColor="var(--color-neon)" stopOpacity={alpha * .12} />
  </>;
  return <defs>
    <linearGradient id="wait-heat" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={y1} y2={y2}>{stops(.55)}</linearGradient>
    <linearGradient id="wait-heat-stroke" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={y1} y2={y2}>{stops(1)}</linearGradient>
  </defs>;
}

const shortLabel = (name: string) => name.length > 12 ? `${name.slice(0, 11).trimEnd()}…` : name;

function FestivalPulseChart({ data, t, lineup, nextWave }: { data: PulsePoint[]; t: number; lineup: LineupSlot[]; nextWave: WorldSnapshot["nextWave"] }) {
  const dataMax = data.reduce((m, p) => Math.max(m, p.maxWait), 0);
  const yMax = Math.max(20, Math.ceil(dataMax / 5) * 5);
  const reportsMax = Math.max(6, Math.ceil(data.reduce((m, p) => Math.max(m, p.reports), 0) / 2) * 2);
  const x0 = Math.floor(t) - 100, x1 = Math.floor(t) + 20;
  const ends = lineup.filter((slot) => slot.end >= x0 && slot.end <= x1).sort((a, b) => a.end - b.end);
  const visibleEnds: LineupSlot[] = [];
  for (const slot of ends) {
    const prev = visibleEnds.at(-1);
    if (!prev || slot.end - prev.end >= 25) visibleEnds.push(slot);
  }
  const justEnded = lineup.filter((slot) => slot.end <= t && t - slot.end <= WAVE_MIN).sort((a, b) => b.end - a.end)[0];
  const upcoming = !justEnded && nextWave && nextWave.inMin > 0 ? { from: t + nextWave.inMin, artist: nextWave.artist } : undefined;
  const wave = justEnded ? { from: justEnded.end, to: Math.min(x1, justEnded.end + WAVE_MIN), live: true } : upcoming ? { from: upcoming.from, to: Math.min(x1, upcoming.from + WAVE_MIN), live: false } : undefined;
  const ticks = Array.from({ length: 5 }, (_, i) => Math.ceil((x0 + 4) / 30) * 30 + i * 30).filter((v) => v >= x0 && v <= x1);
  const labelProps = { fill: "var(--color-muted)", fontSize: 9, fontFamily: "var(--font-mono)" };
  return (
    <div className="min-h-0 w-full flex-1">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 12, right: 2, bottom: 0, left: 0 }}>
          <HeatDefs yMax={yMax} />
          <CartesianGrid {...chartTheme.grid} />
          <XAxis type="number" dataKey="minute" domain={[x0, x1]} ticks={ticks} tickFormatter={(v: number) => formatClock(v)} tick={{ ...chartTheme.tick, fontSize: 9 }} axisLine={false} tickLine={false} allowDataOverflow />
          <YAxis yAxisId="wait" domain={[0, yMax]} ticks={Array.from({ length: yMax / 5 + 1 }, (_, i) => i * 5)} tickFormatter={(v: number) => `${v}\u00a0min`} tick={{ ...chartTheme.tick, fontSize: 9 }} axisLine={false} tickLine={false} width={52} />
          <YAxis yAxisId="reports" orientation="right" domain={[0, reportsMax]} allowDecimals={false} tickCount={4} tickFormatter={(v: number) => `${v}/min`} tick={{ ...chartTheme.tick, fontSize: 9, fill: "var(--color-info)" }} axisLine={false} tickLine={false} width={38} />
          <Tooltip contentStyle={chartTheme.tooltip.contentStyle} labelFormatter={(v) => formatClock(Number(v))} formatter={(value, name) => name === "maxWait" ? [`${Number(value).toFixed(1)} min`, "Așteptare max"] : [`${value}/min`, "Rapoarte"]} />
          {wave && <ReferenceArea yAxisId="wait" x1={wave.from} x2={wave.to} fill="var(--color-neon)" fillOpacity={wave.live ? .10 : .04} stroke="var(--color-neon)" strokeOpacity={wave.live ? .32 : .15} strokeDasharray="2 3" label={{ value: wave.live ? "VAL ACTIV" : "VAL ESTIMAT", position: "insideBottom", ...labelProps, fill: "var(--color-neon)", fontWeight: 700 }} />}
          <Area yAxisId="wait" dataKey="maxWait" type="monotone" stroke="url(#wait-heat-stroke)" strokeWidth={1.6} fill="url(#wait-heat)" baseValue={0} isAnimationActive={false} />
          <Line yAxisId="reports" dataKey="reports" type="monotone" stroke="var(--color-info)" strokeWidth={1.5} dot={false} isAnimationActive={false} />
          {visibleEnds.map((slot, i) => <ReferenceLine key={slot.id} yAxisId="wait" x={slot.end} stroke="var(--color-info)" strokeOpacity={.55} strokeDasharray="3 3" label={{ value: shortLabel(slot.artist), position: "insideTopRight", angle: 0, dy: (i % 2) * 11, ...labelProps }} />)}
          <ReferenceLine yAxisId="wait" x={Math.floor(t)} stroke="var(--color-neon)" strokeWidth={1} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}