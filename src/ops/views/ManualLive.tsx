import { CrowdReports } from "./CrowdReports";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, MoveRight, TrendingDown, TrendingUp, X, Zap } from "lucide-react";
import { alternativeFor, manualPlaces, presumedCause, valueAt, type ManualPlace, type PlaceReading } from "@shared/engine/manual";
import { peopleText, rangeText, waitText } from "@/ui/map/crowd";
import { useOpsPulse } from "../data";
import { cx, Card, Eyebrow } from "../kit/primitives";
import { MapView } from "../map/MapView";
import { useOpsLang } from "../i18n";
import { useMT } from "../manual/text";
import { ClockCard, toClock } from "./Simulate";

const statusColor = (s: PlaceReading["status"]) => s === "critical" ? "var(--color-crit)" : s === "busy" ? "var(--color-warn)" : "var(--color-ok)";

/**
 * Live in manual data mode: only places with the organizer's data, waits as "~middle (range)", the busiest list,
 * and for a picked place its evening timeline, its presumed cause and a calmer alternative.
 */
export function ManualLive({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
  const w = pulse.world!;
  const m = useMT();
  const lang = useOpsLang();
  const view = w.manual!;
  const places = useMemo(() => manualPlaces(), [w.venueId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [picked, setPicked] = useState("");
  const readings = view.places;
  const rows = useMemo(() => places.filter((p) => readings[p.id]).map((p) => ({ p, r: readings[p.id]! })), [places, readings]);
  const queues = rows.filter((x) => x.r.measure === "queue").sort((a, b) => b.r.wait!.mid - a.r.wait!.mid);
  const crowds = rows.filter((x) => x.r.measure === "crowd" && x.r.source !== "reports").sort((a, b) => b.r.mid - a.r.mid);
  const worst = queues.find((x) => x.r.source !== "reports" || x.r.confirmed || (x.r.reports ?? 0) >= 3), biggest = crowds[0];
  const attention = queues.filter((x) => x.r.status !== "ok");
  const pickedPlace = places.find((p) => p.id === picked) ?? places.find((p) => p.id === `stage:${picked}`);
  const empty = !view.entries.length && !(w.crowdReports?.length);

  return (
    <div className="lg:flex lg:h-[calc(100dvh-80px)] lg:gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-3 lg:h-full lg:overflow-hidden">
        <div className="grid shrink-0 grid-cols-2 gap-2 lg:grid-cols-4">
          <Readout label={m.worstWait}>
            {worst ? <><span className="font-display text-[30px] leading-none" style={{ color: statusColor(worst.r.status) }}>~{Math.round(worst.r.wait!.mid)}</span><span className="ml-1 text-[12px] text-muted">min, {worst.p.name}</span></> : <span className="text-[13px] text-muted">{m.noData}</span>}
          </Readout>
          <Readout label={m.biggestCrowd}>
            {biggest ? <><span className="font-display text-[30px] leading-none">~{rangeText(biggest.r.mid, biggest.r.mid, lang)}</span><span className="ml-1.5 min-w-0 truncate text-[12px] text-muted">{biggest.p.name}</span></> : <span className="text-[13px] text-muted">{m.noData}</span>}
          </Readout>
          <Readout label={m.placesWithData}>
            <span className="font-display text-[30px] leading-none text-neon">{rows.length}</span><span className="ml-1.5 text-[12px] text-muted">/ {places.length}</span>
          </Readout>
          <Readout label={m.typedCount}>
            <span className="font-display text-[30px] leading-none">{view.entries.length}</span>
            <span className="ml-1.5 text-[12px] text-muted">{view.entries.filter((e) => e.source === "typed").length} {m.typed}</span>
          </Readout>
        </div>

        <div className="relative min-h-[420px] flex-1 overflow-hidden rounded-xl border border-line">
          <MapView facilities={w.facilities} onPick={(id) => setPicked((x) => x === id ? "" : id)} selected={picked} heat labels clusters={[]} festivalMinute={w.clock.t} density={w.density} manual={readings} manualEntries={view.entries} manualUnits={view.units} />
          {empty && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center p-4">
              <div className="pointer-events-auto max-w-md rounded-2xl border border-line-strong bg-bg/90 p-5 text-center shadow-2xl backdrop-blur-md">
                <div className="text-[17px] font-bold">{m.emptyTitle}</div>
                <Link to="/ops/simulare" className="mt-3 inline-flex h-10 items-center gap-2 rounded-lg bg-neon px-4 text-[14px] font-extrabold text-on-neon">{m.goSimulate}<ArrowRight size={15} /></Link>
              </div>
            </div>
          )}
        </div>
        <div className="shrink-0"><ClockCard pulse={pulse} compact /></div>
      </div>

      <aside className="mt-3 flex w-full shrink-0 flex-col gap-3 lg:mt-0 lg:h-full lg:w-[380px] lg:overflow-y-auto">
        {pickedPlace && <PlaceDetail pulse={pulse} place={pickedPlace} onClose={() => setPicked("")} />}
        <CrowdReports pulse={pulse} />
        <Card className="p-3">
          <div className="flex items-baseline justify-between gap-2"><Eyebrow>{m.busiest}</Eyebrow><span className="font-mono text-[11px] text-muted">{attention.length}/{queues.length}</span></div>
          {!queues.length && <p className="mt-3 text-[13px] text-muted">{m.noDataYet}</p>}
          {queues.length > 0 && !attention.length && <p className="mt-3 text-[13px] text-neon">{m.calm}</p>}
          <ul data-testid="busiest" className="mt-2 space-y-1.5">
            {queues.slice(0, 12).map(({ p, r }) => <PlaceRow key={p.id} p={p} r={r} on={picked === p.id} onPick={() => setPicked((x) => x === p.id ? "" : p.id)} />)}
          </ul>
        </Card>
        {crowds.length > 0 && <Card className="p-3">
          <Eyebrow>{m.heatTitle}</Eyebrow>
          <ul className="mt-2 space-y-1.5">{crowds.map(({ p, r }) => <PlaceRow key={p.id} p={p} r={r} on={picked === p.id} onPick={() => setPicked((x) => x === p.id ? "" : p.id)} />)}</ul>
        </Card>}
      </aside>
    </div>
  );
}

function Readout({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="panel min-w-0 rounded-xl border border-line px-3 py-2.5"><Eyebrow>{label}</Eyebrow><div className="mt-1.5 flex min-w-0 items-baseline">{children}</div></div>;
}

function PlaceRow({ p, r, on, onPick }: { p: ManualPlace; r: PlaceReading; on: boolean; onPick: () => void }) {
  const m = useMT();
  const lang = useOpsLang();
  const Trend = r.trend === "up" ? TrendingUp : r.trend === "down" ? TrendingDown : MoveRight;
  return (
    <li>
      <button onClick={onPick} className={cx("flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors", on ? "border-neon/60 bg-neon/5" : "border-line hover:bg-surface-3")}>
        <i className="h-8 w-1.5 shrink-0 rounded-full" style={{ background: statusColor(r.status) }} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5"><span className="truncate text-[14px] font-semibold">{p.name}</span>{r.source !== "typed" && <Zap size={11} className="shrink-0 text-info" aria-label={m.forecast} />}</span>
          <span className="block truncate font-mono text-[11.5px] text-muted">{peopleText(r, lang, r.measure === "queue" ? m.inLine : m.present)}</span>
        </span>
        <span className="shrink-0 text-right">
          {r.wait ? <span className="block font-mono text-[13.5px] font-bold" style={{ color: statusColor(r.status) }}>{waitText(r.wait)}</span> : <span className="block font-mono text-[13px] font-bold" style={{ color: statusColor(r.status) }}>{Math.round((r.mid / (p.capacity ?? 1)) * 100)}%</span>}
          <span className="flex items-center justify-end gap-1 text-[11px] text-muted"><Trend size={12} />{r.trend === "up" ? m.trendUp : r.trend === "down" ? m.trendDown : m.trendFlat}</span>
        </span>
      </button>
    </li>
  );
}

function PlaceDetail({ pulse, place, onClose }: { pulse: ReturnType<typeof useOpsPulse>; place: ManualPlace; onClose: () => void }) {
  const w = pulse.world!;
  const m = useMT();
  const lang = useOpsLang();
  const view = w.manual!;
  const r = view.places[place.id];
  const mine = view.entries.filter((e) => e.placeId === place.id);
  const alt = r ? alternativeFor(place.id, view.places, view.units) : undefined;
  const altName = alt ? manualPlaces().find((p) => p.id === alt.to)?.name : "";
  const cause = r ? presumedCause(place.id, view.entries, w.clock.t, w.venueId) : null;
  const causeLine = cause ? m.causeText(cause.kind, cause.size ? m.sizes[cause.size] : "", manualPlaces().find((p) => p.id === cause.anchorId)?.name ?? "", toClock(cause.at)) : "";
  return (
    <Card className="p-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1"><Eyebrow>{m.groups[place.group]}</Eyebrow><div className="mt-0.5 text-[17px] font-bold leading-tight">{place.name}</div></div>
        <button onClick={onClose} aria-label="close" className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:text-ink"><X size={16} /></button>
      </div>
      {!r ? <p className="mt-2 text-[13px] text-muted">{m.noDataYet}. <Link to="/ops/simulare" className="font-semibold text-info underline">{m.goSimulate}</Link></p> : (
        <div className="mt-2">
          <div className="flex items-baseline gap-2">
            <span className="font-display text-[34px] leading-none" style={{ color: statusColor(r.status) }}>{r.wait ? `~${Math.round(r.wait.mid)}` : rangeText(r.min, r.max, lang)}</span>
            <span className="text-[13px] text-muted">{r.wait ? `min ${m.wait} (${Math.round(r.wait.lo)}-${Math.round(r.wait.hi)})` : m.present}</span>
          </div>
          <div className="mt-1 text-[12.5px] text-ink-2">{peopleText(r, lang, r.measure === "queue" ? m.inLine : m.present)} · {r.source === "typed" ? m.typed : r.source === "button" ? m.forecast : r.source === "reports" ? (lang === "ro" ? "din raportări" : "from reports") : m.mixed}</div>
          {causeLine && <div data-testid="cause" className="mt-2 rounded-lg border border-line px-2.5 py-2"><Eyebrow>{m.cause}</Eyebrow><p className="mt-0.5 text-[12.5px] leading-snug text-ink">{causeLine}</p></div>}
          {r.measure === "queue" && <p className={cx("mt-2 rounded-lg px-2.5 py-2 text-[12.5px] leading-snug", alt ? "bg-info/10 text-ink" : "bg-surface-3 text-muted")}>{alt ? m.alternative(altName ?? "", Math.round(alt.toWait), Math.max(1, alt.walkMin), alt.room) : r.status === "ok" ? m.calm : m.noAlternative}</p>}
        </div>
      )}
      {mine.length > 0 && <Timeline entries={mine} now={w.clock.t} capacity={place.capacity} />}
    </Card>
  );
}

/** The place over the evening: the range as a band, a dot at each entry, a line at now. */
function Timeline({ entries, now, capacity }: { entries: { t: number; min: number; max: number; source: string }[]; now: number; capacity?: number }) {
  const m = useMT();
  const t0 = Math.min(now, ...entries.map((e) => e.t)) - 5, t1 = Math.max(now, ...entries.map((e) => e.t)) + 5;
  const top = Math.max(capacity ? 0 : 10, ...entries.map((e) => e.max)) * 1.1 || 1;
  const W = 340, H = 90, x = (t: number) => ((t - t0) / (t1 - t0)) * W, y = (v: number) => H - (v / top) * H;
  const steps = 60, pts = Array.from({ length: steps + 1 }, (_, i) => t0 + ((t1 - t0) * i) / steps).map((t) => ({ t, v: valueAt(entries as never, t) }));
  const upper = pts.filter((p) => p.v).map((p) => `${x(p.t)},${y(p.v!.max)}`), lower = pts.filter((p) => p.v).reverse().map((p) => `${x(p.t)},${y(p.v!.min)}`);
  const mid = pts.filter((p) => p.v).map((p) => `${x(p.t)},${y((p.v!.min + p.v!.max) / 2)}`).join(" ");
  return (
    <div className="mt-3">
      <Eyebrow>{m.timeline}</Eyebrow>
      <svg viewBox={`0 0 ${W} ${H + 16}`} className="mt-1 w-full" role="img" aria-label={m.timeline}>
        {upper.length > 1 && <polygon points={[...upper, ...lower].join(" ")} fill="var(--color-neon)" opacity={0.14} />}
        {mid && <polyline points={mid} fill="none" stroke="var(--color-neon)" strokeWidth={2} />}
        {entries.map((e, i) => <circle key={i} cx={x(e.t)} cy={y((e.min + e.max) / 2)} r={3.5} fill={e.source === "typed" ? "var(--color-neon)" : "var(--color-bg)"} stroke={e.source === "typed" ? "none" : "var(--color-info)"} strokeWidth={1.5} />)}
        <line x1={x(now)} x2={x(now)} y1={0} y2={H} stroke="var(--color-ink)" strokeDasharray="3 3" opacity={0.6} />
        <text x={2} y={H + 13} fontSize={10} fill="var(--color-muted)" fontFamily="JetBrains Mono, monospace">{toClock(t0)}</text>
        <text x={W - 2} y={H + 13} fontSize={10} fill="var(--color-muted)" textAnchor="end" fontFamily="JetBrains Mono, monospace">{toClock(t1)}</text>
      </svg>
    </div>
  );
}
