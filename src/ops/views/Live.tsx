import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, Calendar, CheckCircle2, ChevronDown, ChevronsLeft, MoveRight, Sparkles, TrendingDown, TrendingUp, X } from "lucide-react";
import { formatClock } from "@shared/time";
import { FACILITIES, LINEUP, STAGES, ZONES } from "@shared/venue";
import type { IncidentCluster, LocationDensity } from "@shared/types";
import { CROWD_LEVELS, DENSITY_COLORS } from "@/ui/map/crowd";
import { severityFor } from "@shared/engine/clusters";
import { useOpsPulse } from "../data";
import { cx, Card, AnimatedValue, tone, facilityName } from "../kit/primitives";
import { MapView } from "../map/MapView";
import { IncidentCard } from "./IncidentCard";
import { useSeries, useSeriesPoints } from "../kit/series";
import { CountUp } from "../kit/CountUp";
import { useOpsLang, useT } from "../i18n";
import { setDocked, setOpen, useAssistant } from "../assist/store";
import { AssistantPanel, BriefingView, ModeBadge } from "../assist/ui";

/** A queue needs the organizer once people wait 5+ minutes (the phone app's "Medie") or the engine rates it serious. */
const ATTENTION_WAIT = 5;

/**
 * Live: what needs handling right now, on the map and in one list.
 * Calm by design: the list keeps its order (oldest problem first, new ones join at the bottom),
 * waits are whole minutes, and queues that are back under control fold away instead of crowding the list.
 */
export function Live({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
  const reduce = useReducedMotion();
  const w = pulse.world!;
  const t = useT().live;
  const ta = useT().assist;
  const ti = useT().incident;
  const lang = useOpsLang();
  const assistant = useAssistant();

  const [detailFacilityId, setDetailFacilityId] = useState("");
  const [expandedClusterId, setExpandedClusterId] = useState("");
  const [heat, setHeat] = useState(true);
  const [showDensity, setShowDensity] = useState(true);
  const [showSchedule, setShowSchedule] = useState(false);
  const [showQuiet, setShowQuiet] = useState(false);

  // a place chip in the assistant opens that place here
  useEffect(() => { const id = assistant.focus?.id; if (id && FACILITIES.some((f) => f.id === id)) setDetailFacilityId(id); }, [assistant.focus?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const handlePick = useCallback((id: string) => setDetailFacilityId((prev) => (prev === id ? "" : id)), []);

  const waitOf = useCallback((id: string) => w.facilities.find((f) => f.id === id)?.waitMin ?? 0, [w.facilities]);
  const needsAttention = useCallback((c: IncidentCluster) => {
    const f = w.facilities.find((x) => x.id === c.facilityId);
    const wait = f?.waitMin ?? 0;
    return c.severity >= 3 || wait >= ATTENTION_WAIT || severityFor(wait, f?.trend) >= 2;
  }, [w.facilities]);
  const open = useMemo(() => w.clusters.filter((c) => c.status !== "resolved"), [w.clusters]);
  // stable order: oldest first, so a new problem never pushes the one you are handling out of place
  const attention = useMemo(() => open.filter(needsAttention).sort((a, b) => a.openedAt - b.openedAt), [open, needsAttention]);
  const quiet = useMemo(() => open.filter((c) => !needsAttention(c)).sort((a, b) => a.openedAt - b.openedAt), [open, needsAttention]);
  // long queues the crowd hasn't reported yet (no open cluster) still need the organizer
  const uncovered = useMemo(() => w.facilities.filter((f) => f.waitMin >= ATTENTION_WAIT && !open.some((c) => c.facilityId === f.id)).sort((a, b) => b.waitMin - a.waitMin), [w.facilities, open]);
  const attentionCount = attention.length + uncovered.length;
  const activeClusterId = attention.some((c) => c.id === expandedClusterId) ? expandedClusterId : (attention[0]?.id ?? "");
  const activeCluster = attention.find((c) => c.id === activeClusterId);
  const mapSelectedId = detailFacilityId || activeCluster?.facilityId || "";

  const chosen = w.facilities.find((f) => f.id === detailFacilityId);
  const meta = FACILITIES.find((f) => f.id === detailFacilityId);
  const chosenCluster = w.clusters.find((c) => c.facilityId === detailFacilityId && c.status !== "resolved") ?? w.clusters.find((c) => c.facilityId === detailFacilityId);
  const latestFacilityReport = w.recentFeed.find((f) => f.type === "report" && f.text.includes(meta?.short ?? "__none__"));

  const longest = w.facilities.reduce((m, f) => (f.waitMin > m.waitMin ? f : m), w.facilities[0]);
  const maxWait = longest?.waitMin ?? 0;
  // keep shared series sampled for the other views (Raport, header) even though Live shows no charts
  useSeriesPoints("maxWait", maxWait, 120);
  useSeriesPoints("reportsPerMin", w.stats.reportsPerMin, 120);
  const flat = (value: number) => Array.from({ length: 30 }, (_, i) => ({ minute: Math.floor(w.clock.t) - 30 + i, value }));
  useSeries("medianResolveMin", w.stats.medianResolveMin, 60, flat(w.stats.medianResolveMin));
  useSeries("questionsSentTonight", w.stats.questionsSentTonight, 60, flat(w.stats.questionsSentTonight));

  // stage schedule ribbon math (visible only when the operator opens "Program")
  const ribbonStart = Math.floor((w.clock.t - 30) / 30) * 30;
  const ribbonSpan = 180;
  const ribbonX = (min: number) => Math.max(0, Math.min(100, ((min - ribbonStart) / ribbonSpan) * 100));
  const nextWaveInMin = Math.max(0, Math.ceil(w.nextWave?.inMin ?? 0));
  const ribbonTicks = Array.from({ length: 7 }, (_, i) => ribbonStart + i * 30);

  const wave = w.nextWave;
  const waveText = !wave ? t.noSet : wave.inMin <= 0 ? t.setEnded(wave.artist) : t.setEnds(wave.artist, Math.ceil(wave.inMin));
  const feedLine = (txt: string) => { const m = txt.match(/^Raport (\w) la (.+)$/); return m ? t.report(m[1]!, m[2]!) : txt; };

  return (
    <div className="lg:flex lg:h-[calc(100dvh-80px)] lg:gap-3">
    <div className="flex min-w-0 flex-1 flex-col gap-3 lg:h-full lg:overflow-hidden">
      {/* Summary: four plain answers an organizer needs at a glance */}
      <div className="grid shrink-0 grid-cols-3 gap-2 lg:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))_auto]">
        <Readout label={t.mainStage} className="col-span-3 lg:col-span-1">
          <span className="flex min-w-0 items-center gap-2 text-[15px] font-semibold leading-snug">
            <i className={cx("h-2 w-2 shrink-0 rounded-full", wave && wave.inMin <= 0 ? "bg-neon animate-live" : "bg-info")} />
            <span className="min-w-0 lg:truncate">{waveText}</span>
          </span>
        </Readout>
        <Readout label={t.attention}>
          <span className={cx("font-display text-[30px] leading-none", attentionCount ? "text-warn" : "text-neon")}>{attentionCount}</span>
          <span className="ml-1.5 text-[12px] text-muted">{t.queue(attentionCount)}</span>
        </Readout>
        <Readout label={t.longest}>
          <span className="font-display text-[30px] leading-none" style={{ color: maxWait >= 15 ? "var(--color-crit)" : maxWait >= 8 ? "var(--color-warn)" : undefined }}>{Math.round(maxWait)}</span>
          <span className="ml-1 text-[12px] text-muted">min{longest && maxWait >= 1 ? `, ${facilityName(longest.id)}` : ""}</span>
        </Readout>
        <Readout label={t.resolvedTonight}>
          <span className="font-display text-[30px] leading-none text-neon"><CountUp value={w.stats.loopsClosed} /></span>
          <span className="ml-1.5 text-[12px] text-muted">{w.stats.medianResolveMin ? t.inAbout(Math.round(w.stats.medianResolveMin)) : ""}</span>
        </Readout>
        <button
          type="button"
          onClick={() => setShowSchedule((v) => !v)}
          aria-expanded={showSchedule}
          className={cx("panel col-span-3 inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2 text-[13px] font-semibold transition-colors lg:col-span-1", showSchedule ? "border-neon/50 text-neon" : "border-line text-ink-2 hover:text-ink")}
        >
          <Calendar size={15} />
          {t.schedule}
          <ChevronDown size={14} className={cx("transition-transform", showSchedule && "rotate-180")} />
        </button>
      </div>

      <AnimatePresence initial={false}>
        {showSchedule && (
          <motion.div
            initial={reduce ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: reduce ? 0 : 0.18 }}
            className="shrink-0 overflow-x-auto overflow-y-hidden"
          >
            <div className="min-w-[640px]">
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
                                      {w.nextWave?.inMin !== undefined && w.nextWave.inMin <= 0 ? t.waveRunning : t.waveIn(nextWaveInMin)}
                                    </span>
                                  )}
                                  {moved && moved.newEnd > moved.oldEnd && (
                                    <span title={t.planBShift} className="absolute inset-y-0 z-[1]" style={{ left: ribbonX(moved.oldEnd) + "%", width: Math.max(.5, ribbonX(moved.newEnd) - ribbonX(moved.oldEnd)) + "%", backgroundImage: "repeating-linear-gradient(135deg,var(--color-warn) 0,var(--color-warn) 3px,transparent 3px,transparent 7px)" }} />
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
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid min-h-0 flex-1 grid-cols-12 gap-3">
        <Card className="map-frame relative col-span-12 h-[64vh] min-h-[380px] overflow-hidden p-0 lg:col-span-8 lg:h-auto lg:min-h-0">
          <div className="absolute inset-0 z-0">
            <MapView facilities={w.facilities} onPick={handlePick} selected={mapSelectedId} heat={heat} labels={true} clusters={w.clusters} festivalMinute={w.clock.t} redirects={w.redirects} highlight={assistant.highlight} density={showDensity ? w.density : undefined} />
          </div>
          <div className="absolute right-3 top-3 z-20 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setHeat((v) => !v)}
              className={cx("flex items-center gap-1.5 rounded-lg border border-line-strong bg-bg/85 px-2.5 py-1 text-[12px] backdrop-blur-md transition-colors", heat ? "text-ink" : "text-muted hover:text-ink")}
            >
              <span className={cx("h-1.5 w-1.5 rounded-full", heat ? "bg-neon" : "bg-line-strong")} />
              {t.queuesOnMap}
            </button>
            {w.density && <button
              type="button"
              data-testid="density-toggle"
              onClick={() => setShowDensity((v) => !v)}
              className={cx("flex items-center gap-1.5 rounded-lg border border-line-strong bg-bg/85 px-2.5 py-1 text-[12px] backdrop-blur-md transition-colors", showDensity ? "text-ink" : "text-muted hover:text-ink")}
            >
              <span className={cx("h-1.5 w-1.5 rounded-full", showDensity ? "bg-neon" : "bg-line-strong")} />
              {DT[lang].toggle}
            </button>}
          </div>
          <div className="pointer-events-none absolute left-3 top-3 z-10 flex h-7 items-center gap-2.5 rounded-lg border border-line bg-bg/80 px-2.5 backdrop-blur-sm">
            <div className="flex h-1.5 w-24 overflow-hidden rounded-[1px]">
              {[0, 4, 8, 14, 20].map((n) => <i key={n} className="flex-1" style={{ background: tone(n) }} />)}
            </div>
            <span className="text-[11px] text-muted">{t.legend}</span>
          </div>
        </Card>

        {/* on phones the list comes before the map: what needs handling first */}
        <div className="order-first col-span-12 flex min-h-0 flex-col gap-2 pr-0.5 lg:order-none lg:col-span-4 lg:overflow-y-auto">
          {chosen && meta ? (
            <div className="space-y-2">
              <Card className="p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <button type="button" onClick={() => setDetailFacilityId("")} className="inline-flex items-center gap-1 font-mono text-[11px] text-muted hover:text-ink">
                    <ArrowLeft size={13} />
                    {t.back}
                  </button>
                  <button type="button" onClick={() => setDetailFacilityId("")} aria-label={t.closeDetail} className="text-muted hover:text-ink">
                    <X size={16} />
                  </button>
                </div>
                <div className="mt-2.5 flex items-baseline justify-between gap-2">
                  <h2 className="text-[18px] font-semibold leading-tight text-ink">{meta.name[lang]}</h2>
                  <div className="shrink-0 font-mono text-[24px] font-semibold leading-none tabular-nums">
                    <AnimatedValue>{Math.round(chosen.waitMin)}</AnimatedValue>
                    <span className="ml-1 text-[11px] font-normal text-muted">min</span>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 font-mono text-[11px] text-muted">
                  <span>{t.confidence} <CountUp value={chosen.confidence * 100} format="pct1" /></span>
                  <span>{meta.hasPassiveSensor ? t.sensor : t.humansBots(chosenCluster?.humanReportCount ?? 0, Math.max(0, (chosenCluster?.reportCount ?? 0) - (chosenCluster?.humanReportCount ?? 0)))}</span>
                </div>
                <div className="mt-2 rounded-md bg-surface-2 px-3 py-2 text-xs text-ink-2">
                  {t.servers} <b className="text-ink">{meta.servers + chosen.staffBoost}</b>{chosen.staffBoost > 0 && <> · {t.extra} <b className="text-neon">+{chosen.staffBoost}</b></>}
                </div>
                <div className="mt-2 text-[11.5px] text-muted">
                  {latestFacilityReport ? t.lastReport(feedLine(latestFacilityReport.text), Math.max(0, Math.floor(w.clock.t - latestFacilityReport.at))) : t.noReport}
                </div>
              </Card>
              {chosenCluster && chosenCluster.status !== "resolved" && (
                <IncidentCard c={chosenCluster} actions={pulse} />
              )}
            </div>
          ) : (
            <>
              {/* phones and tablets: the assistant's briefing is the first card */}
              <Card className="p-3.5 lg:hidden">
                <div className="mb-2 flex items-center gap-2">
                  <Sparkles size={14} className="text-neon" />
                  <span className="text-[13px] font-semibold">{ta.name}</span>
                  <ModeBadge pulse={pulse} />
                </div>
                <BriefingView briefing={assistant.briefings[lang]} world={w} compact max={2} />
                <button type="button" onClick={() => setOpen(true)} className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-line-strong px-3 py-1.5 text-[12.5px] font-semibold text-ink-2 hover:text-ink">
                  <Sparkles size={13} />{ta.ask}
                </button>
              </Card>
              <div className="flex shrink-0 items-baseline justify-between px-0.5">
                <h2 className="h-section">{t.attention}</h2>
                <span className="text-[12px] text-muted">{t.oldestFirst}</span>
              </div>
              {attention.length > 0 && (
                <AnimatePresence initial={false}>
                  {attention.map((c) => (
                    <motion.div
                      key={c.id}
                      layout={reduce ? false : "position"}
                      initial={reduce ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: reduce ? 0 : .3 }}
                    >
                      <IncidentCard c={c} actions={pulse} compact={c.id !== activeClusterId} onSelect={() => setExpandedClusterId(c.id)} />
                    </motion.div>
                  ))}
                </AnimatePresence>
              )}
              {uncovered.map((f) => (
                <button key={f.id} type="button" onClick={() => setDetailFacilityId(f.id)} className="panel flex w-full items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 text-left transition hover:border-line-strong">
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold">{facilityName(f.id)}</span>
                    <span className="block text-[11.5px] text-muted">{t.estimatedNoReports}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[13px] font-semibold" style={{ color: f.waitMin >= 15 ? "var(--color-crit)" : "var(--color-warn)" }}>{Math.round(f.waitMin)} min</span>
                </button>
              ))}
              {!attentionCount && (
                <Card className="flex flex-col items-center justify-center py-8 text-center">
                  <CheckCircle2 size={24} className="text-neon" />
                  <p className="mt-3 text-[15px] font-semibold">{t.allClear}</p>
                  <p className="mt-1 text-[13px] text-muted">{t.allUnder(ATTENTION_WAIT)}</p>
                </Card>
              )}

              {quiet.length > 0 && (
                <div className="panel mt-1 rounded-xl border border-line">
                  <button type="button" onClick={() => setShowQuiet((v) => !v)} aria-expanded={showQuiet} className="flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left">
                    <span>
                      <span className="block text-[13.5px] font-semibold">{t.underControl(quiet.length)}</span>
                      <span className="block text-[12px] text-muted">{t.underControlHint(ATTENTION_WAIT)}</span>
                    </span>
                    <ChevronDown size={16} className={cx("shrink-0 text-muted transition-transform", showQuiet && "rotate-180")} />
                  </button>
                  {showQuiet && (
                    <ul className="border-t border-line">
                      {quiet.map((c) => (
                        <li key={c.id} className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-2 last:border-b-0">
                          <button type="button" onClick={() => setDetailFacilityId(c.facilityId)} className="min-w-0 text-left">
                            <span className="block truncate text-[13px] font-medium">{facilityName(c.facilityId)}</span>
                            <span className="block text-[11.5px] text-muted">{t.nowAbout(Math.round(waitOf(c.facilityId)), formatClock(c.openedAt))}</span>
                          </button>
                          <button type="button" onClick={() => pulse.resolve(c.id)} className="shrink-0 rounded-lg border border-line-strong px-2.5 py-1 text-[12px] text-ink-2 transition-colors hover:border-neon/60 hover:text-neon">
                            {ti.resolve}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </>
          )}
          {showDensity && w.density && <DensityPanel d={w.density} onPick={handlePick} lang={lang} />}
        </div>
      </div>
    </div>
    {/* desktop: the assistant docked on the right, collapsible */}
    {assistant.docked ? (
      <aside className="panel hidden w-[360px] shrink-0 overflow-hidden rounded-xl border border-line lg:flex lg:flex-col">
        <AssistantPanel pulse={pulse} variant="dock" />
      </aside>
    ) : (
      <button type="button" onClick={() => setDocked(true)} title={ta.open} className="panel hidden w-9 shrink-0 flex-col items-center gap-2 rounded-xl border border-line py-3 text-muted transition-colors hover:text-neon lg:flex">
        <ChevronsLeft size={15} />
        <Sparkles size={15} />
        <span className="text-[11px] font-semibold [writing-mode:vertical-rl]">{ta.expand}</span>
      </button>
    )}
    </div>
  );
}

function Readout({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cx("panel min-w-0 rounded-xl border border-line px-3.5 py-2.5", className)}>
      <div className="text-[12px] leading-tight text-muted lg:truncate">{label}</div>
      <div className="mt-1 flex min-w-0 flex-wrap items-baseline">{children}</div>
    </div>
  );
}

/**
 * Crowd from opt-in phone locations: the busiest named places (people and people/m²) and totals per zone.
 * Cells and places with fewer than k phones show no number; nothing here identifies a person or a route.
 */
const DT = {
  ro: { toggle: "Aglomerație", title: "Aglomerație din locații partajate", people: "oameni", phones: "telefoane", busiest: "Cele mai aglomerate locuri", zones: "Pe zone", under: "sub {k} tel.",
    note: (d: LocationDensity) => `Celule de ~${Math.round(d.cellSize * d.metersPerUnit)}×${Math.round(d.cellSize * d.metersPerUnit)} m. Doar telefoanele care au ales să partajeze, estimat la ${Math.round(d.optInRate * 100)}% din public; celulele sub ${d.k} telefoane nu apar. Fără puncte, nume sau trasee. 4+ pers/m² = mulțime densă, 5+ = periculos.${d.realDevices ? ` ${d.realDevices} ${d.realDevices === 1 ? "telefon real" : "telefoane reale"}, restul simulat.` : " Mulțime simulată pentru demo."}`, unit: "pers/m²" },
  en: { toggle: "Crowding", title: "Crowding from shared locations", people: "people", phones: "phones", busiest: "Busiest places", zones: "By zone", under: "under {k} phones",
    note: (d: LocationDensity) => `Cells of ~${Math.round(d.cellSize * d.metersPerUnit)}×${Math.round(d.cellSize * d.metersPerUnit)} m. Only phones that chose to share, estimated at ${Math.round(d.optInRate * 100)}% of the crowd; cells under ${d.k} phones are hidden. No dots, names or routes. 4+ people/m² = dense crowd, 5+ = dangerous.${d.realDevices ? ` ${d.realDevices} real ${d.realDevices === 1 ? "phone" : "phones"}, the rest simulated.` : " Simulated crowd for the demo."}`, unit: "people/m²" },
} as const;

function DensityPanel({ d, onPick, lang }: { d: LocationDensity; onPick: (facilityId: string) => void; lang: "ro" | "en" }) {
  const [open, setOpen] = useState(true);
  const L = DT[lang];
  const loc = lang === "en" ? "en-GB" : "ro-RO";
  const fmt = (n: number) => n.toLocaleString(loc);
  const trendIcon = (t: "up" | "down" | "flat") => t === "up" ? TrendingUp : t === "down" ? TrendingDown : MoveRight;
  const hot = d.hotspots.slice(0, 8);
  return (
    <div data-testid="density-panel" className="panel shrink-0 rounded-xl border border-line">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left">
        <span>
          <span className="block text-[13px] font-semibold text-ink">{L.title}</span>
          <span className="block font-mono text-[11px] text-muted">~{fmt(d.estimatedPeople)} {L.people} · {fmt(d.sharing)} {L.phones}</span>
        </span>
        <ChevronDown size={14} className={cx("shrink-0 text-muted transition-transform", open && "rotate-180")} />
      </button>
      {open && <div className="border-t border-line px-3.5 pb-3 pt-2.5">
        <div className="flex h-1.5 overflow-hidden rounded-[1px]">{DENSITY_COLORS.slice(1).map((c) => <i key={c} className="flex-1" style={{ background: c }} />)}</div>
        <div className="mt-0.5 flex justify-between font-mono text-[9.5px] text-muted"><span>{lang === "en" ? "0.5" : "0,5"}</span><span>{lang === "en" ? "1.5" : "1,5"}</span><span>3</span><span>{lang === "en" ? "4.5" : "4,5"}+ {L.unit}</span></div>
        <p className="mb-1 mt-2.5 text-[10.5px] font-semibold uppercase tracking-wide text-muted">{L.busiest}</p>
        <ul className="space-y-0.5">
          {hot.map((h) => {
            const Trend = trendIcon(h.trend);
            const clickable = h.kind !== "stage";
            return <li key={h.id}>
              <button type="button" disabled={!clickable} onClick={() => clickable && onPick(h.id)} className={cx("flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-[12px]", clickable && "hover:bg-surface-2")}>
                <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: DENSITY_COLORS[h.level] }} />
                <span className="min-w-0 flex-1 truncate text-ink">{h.name}</span>
                <span className="shrink-0 font-mono text-[11.5px] text-ink-2">~{fmt(h.estimated)}</span>
                <span className="w-[62px] shrink-0 text-right font-mono text-[11.5px] font-semibold" style={{ color: DENSITY_COLORS[h.level] }}>{h.peakPpm.toLocaleString(loc)}/m²</span>
                <Trend size={11} className="shrink-0 text-muted" />
              </button>
            </li>;
          })}
        </ul>
        <p className="mb-1 mt-2.5 text-[10.5px] font-semibold uppercase tracking-wide text-muted">{L.zones}</p>
        <ul className="space-y-1">
          {d.zones.map((z) => {
            const zone = ZONES.find((x) => x.id === z.zoneId);
            const Trend = trendIcon(z.trend);
            return <li key={z.zoneId} className="flex items-center gap-2 px-1 text-[11.5px]">
              <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: z.suppressed ? "var(--color-line-strong)" : DENSITY_COLORS[z.level] }} title={z.suppressed ? undefined : CROWD_LEVELS[z.level]!.label[lang]} />
              <span className="min-w-0 flex-1 truncate text-ink-2">{zone?.name[lang] ?? z.zoneId}</span>
              <span className="flex shrink-0 items-center gap-1 font-mono text-ink">{z.suppressed ? <span className="text-muted">{L.under.replace("{k}", String(d.k))}</span> : <>~{fmt(z.estimated)}<Trend size={11} className="text-muted" /></>}</span>
            </li>;
          })}
        </ul>
        <p className="mt-2.5 text-[10px] leading-snug text-muted">{L.note(d)}</p>
      </div>}
    </div>
  );
}
