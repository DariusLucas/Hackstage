import { LevelDot } from "@/ui/LevelDot";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { BUCKET, RED_MIN, REPORT_DATA_MIN_PHONES, organizerStats, reportStats, type OrganizerStats, type R3, type RaportBase, type RaportReportRow, type Range } from "@shared/engine/raportStats";
import { placeById, type PlaceGroup } from "@shared/engine/manual";
import { C, HBars, LegendKey, Tip, TimeChart, TipHead, TipRow, niceMax, setHover, useHover, statusColor } from "./charts";
import type { Fmt } from "./fmt";
import type { RaportText } from "./text";

export const Section = ({ title, right, children, className = "", testId }: { title: ReactNode; right?: ReactNode; children: ReactNode; className?: string; testId?: string }) => (
  <section data-testid={testId} className={`panel raport-card min-w-0 rounded-xl border border-line p-4 ${className}`}>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
      <h2 className="h-section">{title}</h2>
      {right && <div className="flex flex-wrap items-center gap-x-3 gap-y-1">{right}</div>}
    </div>
    {children}
  </section>
);

export function Tile({ label, value, sub, tone, testId }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string; testId?: string }) {
  return (
    <div data-testid={testId} className="panel raport-card relative min-w-0 overflow-hidden rounded-xl border border-line px-4 pb-3 pt-3.5">
      <div className="flex items-center gap-2 text-[12px] font-medium text-muted">{tone && <LevelDot color={tone} size={7} />}{label}</div>
      <div className="mt-2 font-display text-[34px] leading-none tracking-[0.01em] text-ink">{value}</div>
      {sub && <div className="mt-2 truncate text-[12px] text-ink-2">{sub}</div>}
    </div>
  );
}

const GROUP_ORDER: PlaceGroup[] = ["toilet", "food", "bar", "shop", "topup", "gate", "access"];

export function Organizers({ base, range, rows, f, t, onSelectRange }: { base: RaportBase; range: Range; rows: RaportReportRow[]; f: Fmt; t: RaportText; onSelectRange: (r: Range) => void }) {
  const s = useMemo(() => organizerStats(base, range), [base, range]);
  const rep = useMemo(() => reportStats(rows, range, (id, tt) => { const sr = base.series.find((x) => x.place.id === id); const i = base.times.indexOf(Math.round(tt)); return sr && i >= 0 ? sr.wait[i]?.mid : undefined; }), [rows, range, base]);
  const [picked, setPicked] = useState<string | null>(null);
  const times = s.idx.map((i) => base.times[i]!);
  const name = (id: string) => placeById(id)?.name ?? id;
  const markers = base.events.filter((e) => e.t >= range.from && e.t <= range.to).map((e) => ({ t: e.t, label: `${t.events[e.kind]} (${t.sizes[e.size]}) · ${name(e.anchorId)}` }));
  const pickedSeries = picked ? base.series.find((x) => x.place.id === picked) : undefined;
  const pick = (id: string) => setPicked((p) => (p === id ? null : id));
  const select = (from: number, to: number) => onSelectRange({ from, to });

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Tile testId="tile-longest" label={t.tLongest} tone={s.longest ? statusColor(s.longest.wait.mid) : undefined}
          value={s.longest ? f.wait(s.longest.wait.mid) : t.noData}
          sub={s.longest ? `${s.longest.name} · ${f.clock(s.longest.t)}` : undefined} />
        <Tile testId="tile-busiest" label={t.tBusiest}
          value={s.busiest ? f.clock(s.busiest.t) : t.noData}
          sub={s.busiest ? `${s.busiest.name} · ${f.range(s.busiest.people)} ${t.people}` : undefined} />
        <Tile testId="tile-red" label={t.tRed} tone={s.red.n ? C.crit : undefined}
          value={s.red.of ? t.of(s.red.n, s.red.of) : t.noData} />
        <Tile testId="tile-avg" label={t.tAvg}
          value={s.avgWait !== undefined ? f.wait(s.avgWait) : t.noData}
          sub={s.avgWait !== undefined ? t.atPlaces(s.red.of) : undefined} />
      </div>

      <Section testId="chart-wait" title={t.sWait} right={<>
        <LegendKey kind="status" color="" label={t.longestAt} />
        <LegendKey kind="fill" color="rgb(255 214 10 / .25)" label={t.range} />
        {pickedSeries && <button onClick={() => setPicked(null)} className="inline-flex items-center gap-1 rounded-full border border-line-strong px-2 py-0.5"><LegendKey color={C.ink} label={pickedSeries.place.name} /><X size={12} className="text-muted" /></button>}
        {markers.length > 0 && <span className="inline-flex items-center gap-1.5 text-[11.5px] text-ink-2"><i className="inline-block size-2 rotate-45 bg-ink/85" />{t.colEvent}</span>}
      </>}>
        <TimeChart id="wait" times={times} height={270} yMax={20} yTicks={[0, 5, 10, 15, 20]} yFmt={(v) => `${v}′`} statusBands
          noDataLabel={t.noData} ariaLabel={t.sWait} markers={markers} now={base.now} onSelect={select}
          series={[
            { id: "max", label: t.longestAt, color: C.warn, status: true, width: 2.5, values: s.maxWait.map((m) => m?.wait.mid ?? null), band: s.maxWait.map((m) => m?.wait ?? null), wash: 0.13 },
            ...(pickedSeries ? [{ id: "picked", label: pickedSeries.place.name, color: C.ink, width: 1.6, values: s.idx.map((i) => pickedSeries.wait[i]?.mid ?? null) }] : []),
          ]}
          tip={(k) => {
            const m = s.maxWait[k], tt = times[k]!;
            const evs = markers.filter((e) => Math.abs(e.t - tt) <= 2);
            const pv = pickedSeries?.wait[s.idx[k]!];
            return <>
              <TipHead>{f.clock(tt)}</TipHead>
              {m ? <><TipRow color={statusColor(m.wait.mid)} value={f.wait(m.wait.mid)} label={name(m.id)} /><div className="pl-5 font-mono text-[11px] text-muted">{t.range} {f.waitRange(m.wait)}</div></> : <div className="text-muted">{t.noData}</div>}
              {pickedSeries && <TipRow color={C.ink} value={pv ? f.wait(pv.mid) : "–"} label={pickedSeries.place.name} />}
              {evs.map((e, j) => <div key={j} className="mt-1 flex items-center gap-1.5 text-[11.5px] text-ink-2"><i className="inline-block size-1.5 rotate-45 bg-ink" />{e.label}</div>)}
            </>;
          }} />
      </Section>

      {s.stages.length > 0 && <Section testId="chart-stages" title={t.sStages} right={<><LegendKey color={C.stage} label={t.people} /><LegendKey kind="fill" color="rgb(162 89 255 / .3)" label={t.range} /></>}>
        <div className={`grid gap-x-5 gap-y-4 ${s.stages.length > 2 ? "lg:grid-cols-3" : s.stages.length === 2 ? "lg:grid-cols-2" : ""} ${s.stages.length > 3 ? "xl:grid-cols-4" : ""}`}>
          {s.stages.map((st) => {
            const top = niceMax(Math.max(st.capacity * 1.15, (st.peak?.hi ?? 0) * 1.05));
            return (
              <div key={st.id} className="min-w-0">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[13px] font-semibold">{st.name}</span>
                  {st.peak && <span className="shrink-0 font-mono text-[11px] text-muted">{t.peak} {f.range(st.peak)} · {f.clock(st.peak.t)}</span>}
                </div>
                <TimeChart id={`stage-${st.id}`} compact times={times} height={150} yMax={top} yTicks={[0, top / 2, top]} yFmt={f.compact}
                  noDataLabel={t.noData} ariaLabel={st.name} onSelect={select} now={base.now}
                  refLine={{ v: st.capacity, label: `${t.capacity} ${f.people(st.capacity)}` }}
                  series={[{ id: "p", label: st.name, color: C.stage, values: st.people.map((p) => p?.mid ?? null), band: st.people, wash: 0.22 }]}
                  tip={(k) => { const p = st.people[k]; return <><TipHead>{f.clock(times[k]!)} · {st.name}</TipHead>{p ? <><TipRow color={C.stage} value={f.range(p)} label={t.people} /><div className="mt-0.5 font-mono text-[11px] text-muted">{Math.round((p.mid / st.capacity) * 100)}% {t.capacity}</div></> : <div className="text-muted">{t.noData}</div>}</>; }} />
              </div>
            );
          })}
        </div>
      </Section>}

      <HeatGrid s={s} f={f} t={t} picked={picked} onPick={pick} />

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Section testId="chart-hurt" title={t.sHurt}>
          {(() => {
            const hurt = s.places.filter((p) => p.redMin > 0).sort((a, b) => b.redMin - a.redMin || (b.peakWait?.mid ?? 0) - (a.peakWait?.mid ?? 0)).slice(0, 8);
            if (!hurt.length) return <p className="text-[13px] text-muted">{t.hurtEmpty}</p>;
            return <HBars color={C.crit} max={Math.max(...hurt.map((h) => h.redMin))} selected={picked} onPick={pick}
              rows={hurt.map((p) => ({
                id: p.id, label: p.name, value: p.redMin, end: `${p.redMin} min`,
                tip: <><TipHead>{p.name}</TipHead><TipRow color={C.crit} value={`${p.redMin} min`} label={t.over10Label} />{p.peakWait && <TipRow color={statusColor(p.peakWait.mid)} value={f.wait(p.peakWait.mid)} label={`${t.peak} · ${f.clock(p.peakWait.t)} · ${f.waitRange(p.peakWait)}`} />}</>,
              }))} />;
          })()}
        </Section>
        <Events s={s} f={f} t={t} name={name} onPick={pick} />
      </div>

      <Section testId="chart-types" title={t.sTypes} right={<><LegendKey kind="status" color="" label={t.longestAt} /><LegendKey color={C.ink2} label={t.average} /></>}>
          <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
            {s.byGroup.map((g) => (
              <div key={g.group} className="min-w-0">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[12.5px] font-semibold">{t.groups[g.group]}</span>
                  {g.peak && <span className="shrink-0 font-mono text-[10.5px] text-muted">{t.peak} {f.wait(g.peak.v)} · {f.clock(g.peak.t)}</span>}
                </div>
                <TimeChart id={`grp-${g.group}`} compact times={times} height={112} yMax={20} yTicks={[0, 10, 20]} yFmt={(v) => `${v}′`}
                  noDataLabel={t.noData} ariaLabel={t.groups[g.group]} onSelect={select}
                  series={[
                    { id: "max", label: t.longestAt, color: C.warn, status: true, values: g.max },
                    { id: "avg", label: t.average, color: C.ink2, width: 1.4, values: g.avg },
                  ]}
                  tip={(k) => <><TipHead>{f.clock(times[k]!)} · {t.groups[g.group]}</TipHead>{g.max[k] !== null ? <><TipRow color={statusColor(g.max[k]!)} value={f.wait(g.max[k]!)} label={t.longestAt} /><TipRow color={C.ink2} value={f.wait(g.avg[k]!)} label={t.average} /></> : <div className="text-muted">{t.noData}</div>}</>} />
              </div>
            ))}
          </div>
        </Section>
      <Reports rep={rep} f={f} t={t} name={name} />
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ heat grid

const cellBg = (w: R3 | null) => {
  if (!w) return "repeating-linear-gradient(45deg, rgb(140 148 179 / .16) 0 1px, transparent 1px 5px)";
  const v = w.mid;
  if (v < 5) return `color-mix(in srgb, var(--color-ok) ${Math.round(12 + (v / 5) * 22)}%, var(--color-surface-2))`;
  if (v <= 10) return `color-mix(in srgb, var(--color-warn) ${Math.round(45 + ((v - 5) / 5) * 35)}%, var(--color-surface-2))`;
  return `color-mix(in srgb, var(--color-crit) ${Math.round(70 + Math.min(1, (v - 10) / 10) * 30)}%, var(--color-surface-2))`;
};

function HeatGrid({ s, f, t, picked, onPick }: { s: OrganizerStats; f: Fmt; t: RaportText; picked: string | null; onPick: (id: string) => void }) {
  const h = useHover();
  const box = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; w: number; id: string; b: number } | null>(null);
  const queues = s.places.filter((p) => p.measure === "queue");
  const groups = GROUP_ORDER.map((g) => ({ g, rows: queues.filter((p) => p.group === g).sort((a, b) => (b.peakWait?.mid ?? 0) - (a.peakWait?.mid ?? 0)) })).filter((x) => x.rows.length);
  const cols = s.bucketStarts.length;
  const hb = h.t !== null ? Math.floor((h.t - s.range.from) / BUCKET) : null;
  if (!queues.length) return null;
  const tipPlace = tip ? queues.find((p) => p.id === tip.id) : undefined;
  const tipCell = tipPlace ? tipPlace.buckets[tip!.b] : undefined;
  return (
    <Section testId="wait-grid" title={t.sGrid} right={<>
      <LegendKey kind="fill" color="color-mix(in srgb, var(--color-ok) 30%, var(--color-surface-2))" label="< 5 min" />
      <LegendKey kind="fill" color="color-mix(in srgb, var(--color-warn) 70%, var(--color-surface-2))" label="5–10" />
      <LegendKey kind="fill" color="var(--color-crit)" label="> 10" />
      <LegendKey kind="hatch" color="" label={t.noData} />
    </>}>
      <div ref={box} className="relative overflow-x-auto" onPointerLeave={() => { setTip(null); setHover({ t: null, src: null }); }}>
        <div className="min-w-[560px]" style={{ display: "grid", gridTemplateColumns: `minmax(118px, 168px) repeat(${cols}, minmax(14px, 1fr)) 64px`, columnGap: 2, rowGap: 2 }}>
          <div />
          {s.bucketStarts.map((b, i) => <div key={b} className={`pb-1 font-mono text-[10px] ${hb === i ? "text-ink" : "text-muted"}`}>{(18 * 60 + b) % 60 === 0 || i === 0 ? f.clock(b) : ""}</div>)}
          <div className="pb-1 text-right font-mono text-[10px] text-muted">{t.peak}</div>
          {groups.map(({ g, rows }) => [
            <div key={`h${g}`} className="col-span-full mt-2 text-[11px] font-semibold text-muted first:mt-0">{t.groups[g]}</div>,
            ...rows.flatMap((p) => {
              const dim = picked && picked !== p.id;
              return [
                <button key={`n${p.id}`} type="button" onClick={() => onPick(p.id)} className={`truncate rounded pr-2 text-left text-[12px] font-medium transition-colors hover:text-ink ${picked === p.id ? "text-ink underline decoration-neon underline-offset-4" : "text-ink-2"}`} style={{ opacity: dim ? 0.45 : 1 }}>{p.name}</button>,
                ...p.buckets.map((w, b) => (
                  <div key={`${p.id}-${b}`} role="gridcell" aria-label={`${p.name} ${f.clock(s.bucketStarts[b]!)}: ${w ? f.wait(w.mid) : t.noData}`}
                    onPointerEnter={(e) => { const r = box.current!.getBoundingClientRect(), c = e.currentTarget.getBoundingClientRect(); setTip({ x: c.left - r.left + c.width / 2, y: c.top - r.top + c.height / 2, w: r.width, id: p.id, b }); setHover({ t: s.bucketStarts[b]! + BUCKET / 2, src: "grid" }); }}
                    className="grid h-[22px] place-items-center rounded-[4px] font-mono text-[10px] font-semibold transition-[outline,opacity]"
                    style={{ background: cellBg(w), color: w && w.mid > RED_MIN ? "#fff" : "transparent", opacity: dim ? 0.35 : 1, outline: tip?.id === p.id && tip.b === b ? "1.5px solid var(--color-ink)" : hb === b ? "1px solid rgb(242 244 255 / .25)" : "none", outlineOffset: 0 }}>
                    {w && w.mid > RED_MIN ? Math.round(w.mid) : ""}
                  </div>
                )),
                <div key={`p${p.id}`} className="self-center text-right font-mono text-[11px]" style={{ opacity: dim ? 0.45 : 1 }}>{p.peakWait ? f.wait(p.peakWait.mid) : "–"}</div>,
              ];
            }),
          ])}
        </div>
        {tip && tipPlace && <Tip x={tip.x} y={tip.y} width={tip.w}>
          <TipHead>{f.clock(s.bucketStarts[tip.b]!)}–{f.clock(s.bucketStarts[tip.b]! + BUCKET)} · {tipPlace.name}</TipHead>
          {tipCell ? <TipRow color={statusColor(tipCell.mid)} value={f.wait(tipCell.mid)} label={f.waitRange(tipCell)} /> : <div className="text-muted">{t.noData}</div>}
        </Tip>}
      </div>
    </Section>
  );
}

// ------------------------------------------------------------------------------------------------ events

function Events({ s, f, t, name, onPick }: { s: OrganizerStats; f: Fmt; t: RaportText; name: (id: string) => string; onPick: (id: string) => void }) {
  return (
    <Section testId="events" title={t.sEvents}>
      {!s.events.length ? <p className="text-[13px] text-muted">{t.eventsEmpty}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-[13px]">
            <thead><tr className="text-left text-[11.5px] text-muted">
              <th className="pb-2 font-medium">{t.colTime}</th><th className="pb-2 font-medium">{t.colEvent}</th><th className="pb-2 text-right font-medium">{t.colPlaces}</th><th className="pb-2 pl-6 font-medium">{t.colWorst}</th><th className="pb-2 text-right font-medium">{t.colBack}</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {s.events.map((e) => (
                <tr key={`${e.groupId}-${e.kind}`} className="cursor-pointer transition-colors hover:bg-surface-3/40" onClick={() => e.worst && onPick(e.worst.id)}
                  onPointerEnter={() => setHover({ t: e.t, src: "events" })} onPointerLeave={() => setHover({ t: null, src: null })}>
                  <td className="py-2 pr-3 font-mono text-ink">{f.clock(e.t)}</td>
                  <td className="py-2 pr-3"><span className="font-semibold">{t.events[e.kind]}</span> <span className="text-ink-2">({t.sizes[e.size]}) · {name(e.anchorId)}</span></td>
                  <td className="py-2 text-right font-mono">{e.places.length}</td>
                  <td className="py-2 pl-6">{e.worst ? <span className="inline-flex items-center gap-2"><i className="size-2 rounded-full" style={{ background: statusColor(e.worst.peak) }} /><span className="font-medium">{e.worst.name}</span><span className="font-mono text-ink-2">{f.wait(e.worst.peak)} · {f.clock(e.worst.peakT)}</span></span> : <span className="text-muted">{t.noData}</span>}</td>
                  <td className="py-2 text-right font-mono">{e.backUnder5 !== null ? f.clock(e.backUnder5) : <span className="text-muted">{t.notYet}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

// ------------------------------------------------------------------------------------------------ reports

function Reports({ rep, f, t, name }: { rep: ReturnType<typeof reportStats>; f: Fmt; t: RaportText; name: (id: string) => string }) {
  const reduce = useReducedMotion();
  const counted = rep.places.filter((p) => p.counts), pending = rep.places.filter((p) => !p.counts);
  const maxKind = Math.max(1, ...rep.byKind.map((k) => k.total));
  return (
    <Section testId="reports" title={t.sReports}>
      {!rep.total ? <p className="text-[13px] text-muted">{t.rEmpty}</p> : <>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {[[t.rTotal, f.n(rep.total)], [t.rPhones, f.n(rep.phones)], [t.rConfirmed, f.pct(rep.confirmed, rep.total)], [t.rMatched, rep.queueReports ? f.pct(rep.matchedData, rep.queueReports) : t.noData]].map(([l, v]) => (
            <div key={l} className="rounded-lg bg-surface-2/60 px-3 py-2.5"><div className="text-[11.5px] text-muted">{l}</div><div className="mt-1 font-mono text-[20px] font-semibold text-ink">{v}</div></div>
          ))}
        </div>
        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><span className="text-[12.5px] font-semibold">{t.rKinds}</span><span className="flex gap-3"><LegendKey kind="fill" color={C.accent} label={t.rLegendConfirmed} /><LegendKey kind="fill" color="color-mix(in srgb, var(--color-neon) 28%, transparent)" label={t.rLegendOther} /></span></div>
            <ul className="space-y-1.5">
              {rep.byKind.map((k) => (
                <li key={k.kind} className="grid grid-cols-[minmax(110px,34%)_1fr_auto] items-center gap-3">
                  <span className="truncate text-[12.5px] text-ink-2">{t.kinds[k.kind]}</span>
                  <span className="flex h-[14px]" style={{ width: `${(k.total / maxKind) * 100}%` }} title={`${k.confirmed} / ${k.total}`}>
                    {k.confirmed > 0 && <span className="h-full rounded-l-[4px]" style={{ width: `${(k.confirmed / k.total) * 100}%`, background: C.accent, borderRadius: k.confirmed === k.total ? "0 4px 4px 0" : undefined }} />}
                    {k.total > k.confirmed && <span className="h-full rounded-r-[4px]" style={{ width: `${((k.total - k.confirmed) / k.total) * 100}%`, marginLeft: k.confirmed ? 2 : 0, background: "color-mix(in srgb, var(--color-neon) 28%, transparent)" }} />}
                  </span>
                  <span className="font-mono text-[12px]">{f.n(k.total)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <div className="mb-2 text-[12.5px] font-semibold">{t.rPlaces}</div>
            <ul className="space-y-1">
              {[...counted, ...pending].slice(0, 12).map((p, i) => (
                <motion.li key={p.placeId} initial={reduce ? false : { opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: reduce ? 0 : i * 0.02 }}
                  className="grid grid-cols-[1fr_auto] items-center gap-3 rounded-md px-1.5 py-1" style={{ opacity: p.counts ? 1 : 0.55 }}>
                  <span className="min-w-0">
                    <span className="block truncate text-[12.5px] font-medium">{name(p.placeId)} <span className="font-normal text-ink-2">· {t.kinds[p.top]}</span></span>
                    <span className="block truncate text-[11px] text-muted">{[p.phones ? t.rPhonesN(p.phones) : "", p.staff ? t.rStaffN(p.staff) : "", p.confirmedByOrganizer ? t.rOrgN(p.confirmedByOrganizer) : ""].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <PhoneMeter n={p.phones} done={p.counts} />
                    <span className={`w-[112px] whitespace-nowrap text-right text-[11px] ${p.counts ? "font-semibold text-ink" : "text-muted"}`}>{p.counts ? t.rCounts : t.rUnconfirmed}</span>
                  </span>
                </motion.li>
              ))}
            </ul>
          </div>
        </div>
      </>}
    </Section>
  );
}

/** ten ticks: how many different phones reported here, out of the 10 needed */
function PhoneMeter({ n, done }: { n: number; done: boolean }) {
  return (
    <span className="flex gap-[2px]" aria-label={`${Math.min(n, REPORT_DATA_MIN_PHONES)}/${REPORT_DATA_MIN_PHONES}`}>
      {Array.from({ length: REPORT_DATA_MIN_PHONES }, (_, i) => <i key={i} className="h-2.5 w-[4px] rounded-[1.5px]" style={{ background: i < n ? (done ? C.accent : C.ink2) : "rgb(170 190 255 / .14)" }} />)}
    </span>
  );
}
