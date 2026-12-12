import { useMemo } from "react";
import { Download, ShieldCheck } from "lucide-react";
import { ZONES } from "@shared/venue";
import { manualPlaces, readPlace, type ManualEntry } from "@shared/engine/manual";
import { useOpsPulse } from "../data";
import { Card, Eyebrow } from "../kit/primitives";
import { useOpsLang } from "../i18n";
import { useMT } from "../manual/text";
import { toClock } from "./Simulate";

const STEP = 2; // festival minutes between samples

interface PlaceStat { id: string; name: string; zoneId: string; group: string; measure: "queue" | "crowd"; avg: number; peak: number; peakAt: number; busyMin: number; redMin: number; personHours: number; peakWait: number; waits: number[] }
export const BUCKET = 15; // minutes per column in the wait grid

/** Everything a partner sees, added up from the organizer's entries: per place, per area, per hour. No people. */
export function partnerStats(entries: ManualEntry[], units: Record<string, number>, now: number) {
  if (!entries.length) return null;
  const t0 = Math.floor(Math.min(...entries.map((e) => e.t))), t1 = Math.ceil(Math.max(now, ...entries.map((e) => e.t)));
  const byPlace = new Map<string, ManualEntry[]>();
  for (const e of entries) byPlace.set(e.placeId, [...(byPlace.get(e.placeId) ?? []), e]);
  const samples = Math.max(1, Math.floor((t1 - t0) / STEP) + 1);
  const hours = new Map<number, Map<string, { sum: number; n: number }>>();
  const stats: PlaceStat[] = [];
  const buckets = Math.max(1, Math.ceil((t1 - t0 + 1) / BUCKET));
  const series = Array.from({ length: samples }, (_, i) => ({ t: t0 + i * STEP, stages: 0, inLine: 0, maxWait: 0 }));
  const hourSamples = new Map<number, number>();
  for (let i = 0; i < samples; i++) { const h = Math.floor((18 * 60 + t0 + i * STEP) / 60) % 24; hourSamples.set(h, (hourSamples.get(h) ?? 0) + 1); }
  for (const p of manualPlaces()) {
    const mine = byPlace.get(p.id);
    if (!mine) continue;
    const st: PlaceStat = { id: p.id, name: p.name, zoneId: p.zoneId, group: p.group, measure: p.measure, avg: 0, peak: 0, peakAt: t0, busyMin: 0, redMin: 0, personHours: 0, peakWait: 0, waits: Array(buckets).fill(0) };
    const counts = Array(buckets).fill(0);
    for (let i = 0; i < samples; i++) {
      const t = t0 + i * STEP;
      const r = readPlace(p, mine, t, units);
      const v = r?.mid ?? 0;
      st.avg += v / samples; if (v > st.peak) { st.peak = v; st.peakAt = t; }
      const b = Math.min(buckets - 1, Math.floor((t - t0) / BUCKET)); counts[b]++;
      if (r?.wait) { if (r.wait.mid >= 5) st.busyMin += STEP; if (r.wait.mid > 15) st.redMin += STEP; st.personHours += (v * STEP) / 60; st.peakWait = Math.max(st.peakWait, r.wait.mid); st.waits[b] += r.wait.mid; series[i]!.inLine += v; series[i]!.maxWait = Math.max(series[i]!.maxWait, r.wait.mid); }
      else if (r) series[i]!.stages += v;
      const hour = Math.floor((18 * 60 + t) / 60) % 24;
      const hz = hours.get(hour) ?? new Map(); hours.set(hour, hz);
      const cell = hz.get(p.zoneId) ?? { sum: 0, n: 0 }; cell.sum += v; hz.set(p.zoneId, cell);
    }
    st.waits = st.waits.map((x, b) => counts[b] ? x / counts[b] : 0);
    stats.push(st);
  }
  // per hour: average people per zone in that hour
  const hourRows = [...hours.entries()].sort((a, b) => ((a[0] + 6) % 24) - ((b[0] + 6) % 24)).map(([hour, hz]) => {
    const n = Math.max(1, hourSamples.get(hour) ?? 1);
    return { hour, zones: Object.fromEntries(ZONES.map((z) => [z.id, Math.round((hz.get(z.id)?.sum ?? 0) / n)])) as Record<string, number> };
  });
  const zones = ZONES.map((z) => {
    const mine = stats.filter((s) => s.zoneId === z.id);
    const service = mine.filter((s) => s.group === "food" || s.group === "bar" || s.group === "shop");
    const points = manualPlaces().filter((p) => p.zoneId === z.id && (p.group === "food" || p.group === "bar" || p.group === "shop")).length;
    const demand = service.reduce((a, s) => a + s.personHours, 0);
    return { id: z.id, avg: Math.round(mine.reduce((a, s) => a + s.avg, 0)), peak: Math.round(mine.reduce((a, s) => a + s.peak, 0)), points, demand, score: demand / Math.max(1, points), queueHours: mine.reduce((a, s) => a + s.personHours, 0) };
  });
  return { t0, t1, stats, zones, hourRows, series, buckets };
}

const waitBg = (w: number) => w <= 0 ? "transparent" : w < 5 ? "color-mix(in srgb, var(--color-ok) 35%, transparent)" : w <= 15 ? "color-mix(in srgb, var(--color-warn) 70%, transparent)" : w <= 25 ? "var(--color-hot)" : "var(--color-crit)";

/** Raport (manual mode): statistics for the whole festival site from the organizer's data, plus the partner view. */
export function Partners({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
  const w = pulse.world!;
  const m = useMT();
  const lang = useOpsLang();
  const view = w.manual;
  const minuteNow = Math.floor((w.clock.t) / STEP) * STEP;
  const data = useMemo(() => view ? partnerStats(view.entries, view.units, minuteNow) : null, [view?.entries, view?.units, minuteNow]); // eslint-disable-line react-hooks/exhaustive-deps
  const zoneName = (id: string) => ZONES.find((z) => z.id === id)?.name[lang] ?? id;
  const n = (x: number) => Math.round(x).toLocaleString(lang === "en" ? "en-GB" : "ro-RO");
  /** one decimal under 100, whole numbers above, in the dashboard's language */
  const d1 = (x: number) => x.toLocaleString(lang === "en" ? "en-GB" : "ro-RO", { maximumFractionDigits: x < 100 ? 1 : 0, minimumFractionDigits: x < 100 ? 1 : 0 });

  if (!data) return <div className="mx-auto max-w-3xl"><Card><div className="text-[17px] font-bold">{m.statsTitle}</div><p className="mt-2 text-[13px] text-muted">{m.partnersEmpty}</p></Card></div>;

  const zones = [...data.zones].sort((a, b) => b.avg - a.avg);
  const maxAvg = Math.max(1, ...zones.map((z) => z.avg));
  const queueStats = data.stats.filter((s) => s.measure === "queue" && s.personHours > 0).sort((a, b) => b.personHours - a.personHours);
  const spots = [...data.zones].filter((z) => z.demand > 0).sort((a, b) => b.score - a.score);
  const maxHour = Math.max(1, ...data.hourRows.flatMap((r) => Object.values(r.zones)));
  const peakOnSite = data.series.reduce((a, x) => x.stages + x.inLine > a.stages + a.inLine ? x : a, data.series[0]!);
  const peakLine = data.series.reduce((a, x) => x.inLine > a.inLine ? x : a, data.series[0]!);
  const longest = data.stats.filter((s) => s.measure === "queue").sort((a, b) => b.peakWait - a.peakWait)[0];
  const redMin = data.stats.reduce((a, s) => a + s.redMin, 0);
  const lineHours = data.stats.reduce((a, s) => a + s.personHours, 0);

  const csv = () => {
    const rows = [["place", "area", "type", "avg_people", "peak_people", "peak_time", "minutes_wait_5plus", "minutes_wait_15plus", "person_hours_in_line", "peak_wait_min"], ...data.stats.map((s) => [s.name, zoneName(s.zoneId), s.group, Math.round(s.avg), Math.round(s.peak), toClock(s.peakAt), s.busyMin, s.redMin, s.personHours.toFixed(1), s.peakWait.toFixed(1)])];
    const text = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" })); a.download = `pulse-raport-${w.venueId ?? ""}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-3">
      <Card>
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-[20px] font-bold">{m.statsTitle}</h1>
            <p className="mt-1 max-w-3xl text-[13px] leading-snug text-ink-2">{m.statsLead}</p>
            <p className="mt-1 font-mono text-[11.5px] text-muted">{m.window(toClock(data.t0), toClock(data.t1))}</p>
          </div>
          <button data-testid="partners-csv" onClick={csv} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neon px-3 text-[13px] font-extrabold text-on-neon"><Download size={14} />{m.csv}</button>
        </div>
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-surface-3 px-3 py-2 text-[12px] leading-snug text-ink-2"><ShieldCheck size={15} className="mt-0.5 shrink-0 text-neon" />{m.privacy}</p>
      </Card>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <Kpi label={m.kpiOnSite} value={n(peakOnSite.stages + peakOnSite.inLine)} sub={m.at(toClock(peakOnSite.t))} />
        <Kpi label={m.kpiInLine} value={n(peakLine.inLine)} sub={m.at(toClock(peakLine.t))} />
        <Kpi label={m.kpiLongest} value={longest ? `~${Math.round(longest.peakWait)} min` : "–"} sub={longest ? longest.name : ""} tone={longest && longest.peakWait > 15 ? "var(--color-crit)" : undefined} />
        <Kpi label={m.kpiRed} value={n(redMin)} sub="min" />
        <Kpi label={m.kpiHours} value={d1(lineHours)} sub="h" />
      </div>

      <Card>
        <Eyebrow>{m.chartTitle}</Eyebrow>
        <p className="mt-1 text-[12px] text-muted">{m.chartHint}</p>
        <EveningChart series={data.series} n={n} m={m} />
      </Card>

      <Card>
        <Eyebrow>{m.gridTitle}</Eyebrow>
        <p className="mt-1 text-[12px] text-muted">{m.gridHint}</p>
        <div className="mt-3 overflow-x-auto">
          <table data-testid="wait-grid" className="border-separate border-spacing-0.5 text-[11px]">
            <thead><tr><th />{Array.from({ length: data.buckets }, (_, b) => <th key={b} className="px-0.5 pb-1 text-left font-mono font-normal text-muted">{b % 2 === 0 ? toClock(data.t0 + b * BUCKET) : ""}</th>)}</tr></thead>
            <tbody>{queueStats.map((s) => <tr key={s.id}><td className="sticky left-0 z-[1] max-w-[150px] truncate bg-surface pr-2 font-semibold">{s.name}</td>{s.waits.map((v, b) => <td key={b} title={`${s.name} ${toClock(data.t0 + b * BUCKET)}: ~${Math.round(v)} min`} className="h-6 min-w-9 rounded text-center font-mono text-[10px]" style={{ background: waitBg(v), color: v > 15 ? "#fff" : undefined }}>{v >= 1 ? Math.round(v) : ""}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <Eyebrow>{m.zoneTitle}</Eyebrow>
          <p className="mt-1 text-[12px] text-muted">{m.zoneHint}</p>
          <ul className="mt-3 space-y-2">
            {zones.map((z) => (
              <li key={z.id}>
                <div className="flex justify-between gap-2 text-[13px]"><span className="truncate font-semibold">{zoneName(z.id)}</span><span className="shrink-0 font-mono">{n(z.avg)} <span className="text-muted">· {m.colPeak} {n(z.peak)}</span></span></div>
                <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-surface-3"><div className="h-full rounded-full bg-neon" style={{ width: `${(z.avg / maxAvg) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-[11.5px]">
              <thead><tr><th className="pb-1 text-left font-mono font-normal text-muted">{m.colZone}</th>{data.hourRows.map((r) => <th key={r.hour} className="pb-1 font-mono font-normal text-muted">{String(r.hour).padStart(2, "0")}:00</th>)}</tr></thead>
              <tbody>{ZONES.map((z) => <tr key={z.id}><td className="max-w-[140px] truncate py-0.5 pr-2">{zoneName(z.id)}</td>{data.hourRows.map((r) => { const v = r.zones[z.id] ?? 0; return <td key={r.hour} className="p-0.5"><div title={n(v)} className="grid h-7 min-w-10 place-items-center rounded font-mono text-[10.5px]" style={{ background: `color-mix(in srgb, var(--color-neon) ${Math.round((v / maxHour) * 85)}%, var(--color-surface-3))`, color: v / maxHour > 0.55 ? "var(--color-on-neon)" : undefined }}>{v ? n(v) : ""}</div></td>; })}</tr>)}</tbody>
            </table>
          </div>
        </Card>

        <Card>
          <Eyebrow>{m.partnersSection}</Eyebrow>
          <div className="mt-1 text-[15px] font-bold">{m.spotTitle}</div>
          <p className="mt-1 text-[12px] text-muted">{m.spotHint}</p>
          {!spots.length ? <p className="mt-3 text-[13px] text-muted">{m.partnersEmpty}</p> : (
            <ol className="mt-3 space-y-2">
              {spots.map((z, i) => (
                <li key={z.id} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2.5">
                  <span className="font-display text-[24px] leading-none text-neon">{i + 1}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold">{zoneName(z.id)}</span><span className="block text-[11.5px] text-muted">{m.colPoints}: {z.points} · {m.colAvg}: {n(z.avg)}</span></span>
                  <span className="text-right"><span className="block font-mono text-[14px] font-bold">{d1(z.score)}</span><span className="block text-[10.5px] text-muted">{m.colScore}</span></span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <Card>
        <Eyebrow>{m.queueTitle}</Eyebrow>
        <p className="mt-1 text-[12px] text-muted">{m.queueHint}</p>
        <div className="mt-3 overflow-x-auto">
          <table data-testid="partners-queues" className="w-full text-[13px]">
            <thead><tr className="text-left font-mono text-[11px] text-muted"><th className="pb-1.5 font-normal">{m.colPlace}</th><th className="pb-1.5 font-normal">{m.colZone}</th><th className="pb-1.5 text-right font-normal">{m.colBusy}</th><th className="pb-1.5 text-right font-normal">{m.colWaitHours}</th><th className="pb-1.5 text-right font-normal">{m.colPeakWait}</th><th className="pb-1.5 text-right font-normal">{m.colPeakAt}</th></tr></thead>
            <tbody className="divide-y divide-line">{queueStats.map((s) => <tr key={s.id}><td className="py-1.5 font-semibold">{s.name}</td><td className="py-1.5 text-ink-2">{zoneName(s.zoneId)}</td><td className="py-1.5 text-right font-mono">{s.busyMin}</td><td className="py-1.5 text-right font-mono">{d1(s.personHours)}</td><td className="py-1.5 text-right font-mono">~{Math.round(s.peakWait)} min</td><td className="py-1.5 text-right font-mono">{toClock(s.peakAt)}</td></tr>)}</tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return <div className="panel min-w-0 rounded-xl border border-line px-3 py-2.5"><Eyebrow>{label}</Eyebrow><div className="mt-1.5 flex min-w-0 items-baseline gap-1.5"><span className="font-display text-[28px] leading-none" style={{ color: tone }}>{value}</span><span className="min-w-0 truncate text-[12px] text-muted">{sub}</span></div></div>;
}

/** Stacked area: people at stages + people in line; dotted line: longest wait on its own axis. Time on x, hourly ticks. */
function EveningChart({ series, n, m }: { series: { t: number; stages: number; inLine: number; maxWait: number }[]; n: (x: number) => string; m: ReturnType<typeof useMT> }) {
  const W = 1000, H = 220, L = 56, R = 44, T = 10, B = 24;
  const t0 = series[0]!.t, t1 = series.at(-1)!.t || t0 + 1;
  const top = Math.max(10, ...series.map((x) => x.stages + x.inLine)) * 1.08, wTop = Math.max(20, ...series.map((x) => x.maxWait)) * 1.1;
  const x = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R), y = (v: number) => T + (H - T - B) * (1 - v / top), yw = (v: number) => T + (H - T - B) * (1 - v / wTop);
  const area = (f: (p: typeof series[number]) => number, g: (p: typeof series[number]) => number) => [...series.map((p) => `${x(p.t)},${y(f(p))}`), ...[...series].reverse().map((p) => `${x(p.t)},${y(g(p))}`)].join(" ");
  const hours: number[] = []; for (let h = Math.ceil((18 * 60 + t0) / 60) * 60 - 18 * 60; h <= t1; h += 60) hours.push(h);
  const yTicks = [0, 0.5, 1].map((k) => top / 1.08 * k);
  return (
    <div className="mt-3">
      <div className="mb-2 flex flex-wrap gap-4 text-[12px] text-ink-2">
        <span className="flex items-center gap-1.5"><i className="h-2.5 w-4 rounded-sm" style={{ background: "var(--color-stage)" }} />{m.legendStages}</span>
        <span className="flex items-center gap-1.5"><i className="h-2.5 w-4 rounded-sm" style={{ background: "var(--color-warn)" }} />{m.legendLine}</span>
        <span className="flex items-center gap-1.5"><i className="h-0 w-4 border-t-2 border-dashed" style={{ borderColor: "var(--color-crit)" }} />{m.legendWait}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={m.chartTitle}>
        {yTicks.map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--color-line)" /><text x={L - 6} y={y(v) + 4} fontSize={11} textAnchor="end" fill="var(--color-muted)" fontFamily="JetBrains Mono, monospace">{n(v)}</text></g>)}
        {hours.map((h) => <g key={h}><line x1={x(h)} x2={x(h)} y1={T} y2={H - B} stroke="var(--color-line)" strokeDasharray="2 4" /><text x={x(h)} y={H - 6} fontSize={11} textAnchor="middle" fill="var(--color-muted)" fontFamily="JetBrains Mono, monospace">{toClock(h)}</text></g>)}
        <polygon points={area((p) => p.stages, () => 0)} fill="var(--color-stage)" opacity={0.55} />
        <polygon points={area((p) => p.stages + p.inLine, (p) => p.stages)} fill="var(--color-warn)" opacity={0.8} />
        <polyline points={series.map((p) => `${x(p.t)},${yw(p.maxWait)}`).join(" ")} fill="none" stroke="var(--color-crit)" strokeWidth={2} strokeDasharray="5 4" />
        {[0, 0.5, 1].map((k) => <text key={k} x={W - R + 6} y={yw((wTop / 1.1) * k) + 4} fontSize={11} fill="var(--color-crit)" fontFamily="JetBrains Mono, monospace">{Math.round((wTop / 1.1) * k)}′</text>)}
      </svg>
    </div>
  );
}
