import { useMemo } from "react";
import { ZONES } from "@shared/venue";
import { partnerStats, partnersFor, standSpots, type Partner, type PartnerStats, type RaportBase, type Range } from "@shared/engine/raportStats";
import { C, Columns, HBars, LegendKey, TimeChart, TipHead, TipRow, statusColor } from "./charts";
import { Section, Tile } from "./Organizers";
import type { Fmt } from "./fmt";
import type { RaportText } from "./text";
import type { OpsLang } from "../i18n";

export function usePartner(base: RaportBase, range: Range, wanted: string | null) {
  const partners = useMemo(() => partnersFor(), [base]); // venue changes rebuild the base
  const withData = useMemo(() => new Set(partners.filter((p) => base.series.some((s) => p.placeIds.includes(s.place.id))).map((p) => p.id)), [partners, base]);
  const partner = partners.find((p) => p.id === wanted) ?? partners.find((p) => withData.has(p.id)) ?? partners[0]!;
  const stats = useMemo(() => partnerStats(base, partner, range), [base, partner, range]);
  return { partners, withData, partner, stats };
}

export function PartnersTab({ base, range, f, t, lang, partners, withData, stats, onPartner, onSelectRange }: {
  base: RaportBase; range: Range; f: Fmt; t: RaportText; lang: OpsLang;
  partners: Partner[]; withData: Set<string>; stats: PartnerStats; onPartner: (id: string) => void; onSelectRange: (r: Range) => void;
}) {
  const p = stats.partner;
  const zoneName = (id: string) => ZONES.find((z) => z.id === id)?.name[lang] ?? id;
  const times = base.times.filter((x) => x >= range.from - 1e-9 && x <= range.to + 1e-9);
  const spots = useMemo(() => standSpots(base, range), [base, range]);
  const brands = partners.filter((x) => x.kind === "brand"), bars = partners.filter((x) => x.kind === "bar");
  const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;
  const select = (from: number, to: number) => onSelectRange({ from, to });
  const secondColor = C.ink2;

  const chip = (x: Partner) => {
    const on = x.id === p.id, has = withData.has(x.id);
    return (
      <button key={x.id} type="button" onClick={() => onPartner(x.id)} aria-pressed={on} data-testid={`partner-${x.id}`}
        className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[12.5px] font-semibold transition-colors ${on ? "border-transparent bg-neon text-on-neon" : has ? "border-line-strong text-ink hover:border-ink-2" : "border-line text-muted hover:text-ink-2"}`}>
        {!on && <i className="size-1.5 rounded-full" style={{ background: has ? C.accent : "rgb(140 148 179 / .4)" }} />}
        {x.name}
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <section className="panel raport-card raport-noprint rounded-xl border border-line px-4 py-3">
        <div className="grid grid-cols-1 items-start gap-x-3 sm:grid-cols-[64px_1fr]">
          <span className="pb-1 text-[11.5px] font-medium text-muted sm:pb-0 sm:pt-2">{t.brands}</span>
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible">{brands.map(chip)}</div>
        </div>
        {bars.length > 0 && <div className="mt-2 grid grid-cols-1 items-start gap-x-3 sm:grid-cols-[64px_1fr]">
          <span className="pb-1 text-[11.5px] font-medium text-muted sm:pb-0 sm:pt-2">{t.bars}</span>
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible">{bars.map(chip)}</div>
        </div>}
      </section>

      <div className="flex flex-wrap items-end justify-between gap-3 px-1 pt-1">
        <div className="min-w-0">
          <h2 data-testid="partner-name" className="font-display text-[44px] uppercase leading-[0.9] tracking-[0.01em] text-ink">{p.name}</h2>
          <div className="mt-2 text-[12.5px] text-ink-2">{zoneName(stats.zoneId)} · {stats.waits.map((w) => w.name).join(" · ")}</div>
        </div>
      </div>

      {!stats.hasData ? (
        <section className="panel raport-card rounded-xl border border-line p-6 text-[13.5px] text-muted">{t.partnerEmpty}</section>
      ) : <>
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <Tile testId="p-peak" label={t.pPeak} value={stats.peak ? f.range(stats.peak) : t.noData} sub={stats.peak ? `${t.people} ${t.inLine} · ${f.clock(stats.peak.t)}` : undefined} />
          <Tile testId="p-avg" label={t.pAvg} value={stats.avgWait !== undefined ? f.wait(stats.avgWait) : t.noData} tone={stats.avgWait !== undefined ? statusColor(stats.avgWait) : undefined} />
          <Tile testId="p-max" label={t.pMax} value={stats.maxWait ? f.wait(stats.maxWait.v) : t.noData} tone={stats.maxWait ? statusColor(stats.maxWait.v) : undefined} sub={stats.maxWait ? `${stats.waits.length > 1 ? `${stats.maxWait.name} · ` : ""}${f.clock(stats.maxWait.t)}` : undefined} />
          <Tile testId="p-hour" label={t.pHour} value={stats.busiestHour ? `${hourLabel(stats.busiestHour.hour)}` : t.noData} sub={stats.busiestHour?.people ? `~${f.people(stats.busiestHour.people.mid)} ${t.people} ${t.inLine}` : undefined} />
        </div>

        <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <Section testId="p-hourly" title={t.sHourly} right={<><LegendKey kind="fill" color={C.accent} label={`${t.people} ${t.inLine}`} /><LegendKey kind="hatch" color="" label={t.noData} /></>}>
            <Columns height={230} color={C.accent} yFmt={f.compact} noDataLabel={t.noData} ariaLabel={t.sHourly}
              cols={stats.hours.map((h) => ({
                key: String(h.t), label: hourLabel(h.hour), value: h.people?.mid ?? null, lo: h.people?.lo, hi: h.people?.hi,
                tip: <><TipHead>{hourLabel(h.hour)}–{hourLabel((h.hour + 1) % 24)}</TipHead>{h.people && <TipRow color={C.accent} value={`~${f.people(h.people.mid)}`} label={`${t.people} ${t.inLine} · ${f.range(h.people)}`} />}{h.wait !== null && <TipRow color={statusColor(h.wait)} value={f.wait(h.wait)} label={t.pAvg.toLowerCase()} />}<div className="mt-0.5 font-mono text-[10.5px] text-muted">{t.dataMin(h.dataMin)}</div></>,
              }))} />
          </Section>
          <Section testId="p-compare" title={t.sCompare}>
            <CompareBars stats={stats} f={f} t={t} zone={zoneName(stats.zoneId)} />
          </Section>
        </div>

        <Section testId="p-evening" title={t.sEvening} right={<>
          {stats.waits.map((w, i) => <LegendKey key={w.id} color={i === 0 ? C.accent : secondColor} label={w.name} />)}
          <LegendKey color={C.muted} dashed label={t.festivalAvg} />
        </>}>
          <TimeChart id="p-wait" times={times} height={230} yMax={20} yTicks={[0, 5, 10, 15, 20]} yFmt={(v) => `${v}′`} statusBands noDataLabel={t.noData} ariaLabel={t.sEvening} now={base.now} onSelect={select}
            series={[
              ...stats.waits.map((w, i) => ({ id: w.id, label: w.name, color: i === 0 ? C.accent : secondColor, values: w.wait.map((x) => x?.mid ?? null), band: w.wait, wash: i === 0 ? 0.16 : 0.08, width: i === 0 ? 2.4 : 1.8 })),
              { id: "fest", label: t.festivalAvg, color: C.muted, dashed: true, width: 1.5, values: stats.festivalAvg },
            ]}
            tip={(k) => <>
              <TipHead>{f.clock(times[k]!)}</TipHead>
              {stats.waits.map((w, i) => { const v = w.wait[k]; return <TipRow key={w.id} color={i === 0 ? C.accent : secondColor} value={v ? f.wait(v.mid) : "–"} label={v ? `${w.name} · ${f.waitRange(v)}` : `${w.name} · ${t.noData}`} />; })}
              <TipRow color={C.muted} dashed value={stats.festivalAvg[k] !== null ? f.wait(stats.festivalAvg[k]!) : "–"} label={t.festivalAvg} />
            </>} />
        </Section>

        <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <Section testId="p-area" title={`${t.sArea} · ${zoneName(stats.zoneId)}`} right={<LegendKey kind="fill" color={C.stage} label={`${t.people} ${t.inArea}`} />}>
            <Columns height={210} color={C.stage} yFmt={f.compact} noDataLabel={t.noData} ariaLabel={t.sArea}
              highlight={stats.promoHours[0] ? String(stats.promoHours[0].t) : undefined}
              cols={stats.hours.map((h) => ({
                key: String(h.t), label: hourLabel(h.hour), value: h.area?.total ?? null,
                tip: <><TipHead>{hourLabel(h.hour)}–{hourLabel((h.hour + 1) % 24)} · {zoneName(stats.zoneId)}</TipHead>{h.area && <><TipRow color={C.stage} value={`~${f.people(h.area.total)}`} label={t.inArea} /><div className="mt-0.5 pl-5 font-mono text-[11px] text-muted">{f.people(h.area.stages)} {t.atStages} · {f.people(h.area.lines)} {t.inLines}</div></>}{h.wait !== null && <TipRow color={statusColor(h.wait)} value={f.wait(h.wait)} label={`${t.here.toLowerCase()} · ${p.name}`} />}</>,
              }))} />
          </Section>
          <Section testId="p-promo" title={t.sPromo}>
            {!stats.promoHours.length ? <p className="text-[13px] text-muted">{t.promoEmpty}</p> : (
              <ol className="space-y-2">
                {stats.promoHours.map((h) => (
                  <li key={h.t} className="flex items-center gap-3 rounded-lg border border-line bg-surface-2/40 px-3 py-2.5">
                    <span className="font-display text-[26px] leading-none text-ink">{hourLabel(h.hour)}</span>
                    <span className="min-w-0 flex-1 text-[12.5px] text-ink-2">{t.promoRow(`~${f.people(h.area!.total)}`, f.wait(h.wait!))}</span>
                    <i className="size-2 shrink-0 rounded-full" style={{ background: statusColor(h.wait!) }} />
                  </li>
                ))}
              </ol>
            )}
          </Section>
        </div>
      </>}

      <Section testId="p-stand" title={t.sStand}>
        {!spots.length ? <p className="text-[13px] text-muted">{t.noData}</p> : (
          <HBars color={C.accent} max={Math.max(...spots.map((s) => s.perPoint))}
            rows={spots.map((s) => ({
              id: s.zoneId, label: zoneName(s.zoneId), value: s.perPoint, end: f.d1(s.perPoint), dim: s.zoneId !== stats.zoneId && false,
              tip: <><TipHead>{zoneName(s.zoneId)}</TipHead><TipRow color={C.accent} value={f.d1(s.perPoint)} label={t.perPoint} /><div className="mt-0.5 font-mono text-[11px] text-muted">{t.points(s.points)}{s.traffic !== null ? ` · ~${f.people(s.traffic)} ${t.inArea}` : ""}</div></>,
            }))} />
        )}
        {spots.length > 0 && <div className="mt-2 text-right text-[11px] text-muted">{t.perPoint}</div>}
      </Section>
    </div>
  );
}

function CompareBars({ stats, f, t, zone }: { stats: PartnerStats; f: Fmt; t: RaportText; zone: string }) {
  const rows = [
    { id: "here", label: `${t.here} · ${stats.partner.name}`, v: stats.compare.here, color: C.accent },
    { id: "area", label: `${t.area} · ${zone}`, v: stats.compare.area, color: "rgb(196 202 227 / .55)" },
    { id: "fest", label: t.festival, v: stats.compare.festival, color: "rgb(196 202 227 / .35)" },
  ];
  const max = 20;
  return (
    <div className="flex flex-col gap-4 pt-1">
      {rows.map((r) => (
        <div key={r.id}>
          <div className="mb-1.5 flex items-baseline justify-between gap-2"><span className="truncate text-[12.5px] font-medium text-ink-2">{r.label}</span><span className="font-mono text-[15px] font-semibold text-ink">{r.v !== undefined ? f.wait(r.v) : t.noData}</span></div>
          <div className="relative h-[16px] rounded-[4px] bg-surface-2/70">
            {[5, 10, 15].map((g) => <i key={g} className="absolute inset-y-0 w-px bg-line-strong" style={{ left: `${(g / max) * 100}%` }} />)}
            {r.v !== undefined && <span className="absolute inset-y-0 left-0 rounded-r-[4px]" style={{ width: `${Math.max(1, (Math.min(r.v, max) / max) * 100)}%`, background: r.color }} />}
          </div>
        </div>
      ))}
      <div className="relative h-4 font-mono text-[10.5px] text-muted">{[0, 5, 10, 15, 20].map((g) => <span key={g} className="absolute -translate-x-1/2 first:translate-x-0 last:-translate-x-full" style={{ left: `${(g / max) * 100}%` }}>{g}′</span>)}</div>
    </div>
  );
}
