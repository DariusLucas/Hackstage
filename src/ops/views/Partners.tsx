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

interface PlaceStat { id: string; name: string; zoneId: string; group: string; measure: "queue" | "crowd"; avg: number; peak: number; busyMin: number; personHours: number; peakWait: number }

/** Everything a partner sees, added up from the organizer's entries: per place, per area, per hour. No people. */
export function partnerStats(entries: ManualEntry[], units: Record<string, number>, now: number) {
  if (!entries.length) return null;
  const t0 = Math.floor(Math.min(...entries.map((e) => e.t))), t1 = Math.ceil(Math.max(now, ...entries.map((e) => e.t)));
  const byPlace = new Map<string, ManualEntry[]>();
  for (const e of entries) byPlace.set(e.placeId, [...(byPlace.get(e.placeId) ?? []), e]);
  const samples = Math.max(1, Math.floor((t1 - t0) / STEP) + 1);
  const hours = new Map<number, Map<string, { sum: number; n: number }>>();
  const stats: PlaceStat[] = [];
  const hourSamples = new Map<number, number>();
  for (let i = 0; i < samples; i++) { const h = Math.floor((18 * 60 + t0 + i * STEP) / 60) % 24; hourSamples.set(h, (hourSamples.get(h) ?? 0) + 1); }
  for (const p of manualPlaces()) {
    const mine = byPlace.get(p.id);
    if (!mine) continue;
    const st: PlaceStat = { id: p.id, name: p.name, zoneId: p.zoneId, group: p.group, measure: p.measure, avg: 0, peak: 0, busyMin: 0, personHours: 0, peakWait: 0 };
    for (let i = 0; i < samples; i++) {
      const t = t0 + i * STEP;
      const r = readPlace(p, mine, t, units);
      const v = r?.mid ?? 0;
      st.avg += v / samples; st.peak = Math.max(st.peak, v);
      if (r?.wait) { if (r.wait.mid >= 5) st.busyMin += STEP; st.personHours += (v * STEP) / 60; st.peakWait = Math.max(st.peakWait, r.wait.mid); }
      const hour = Math.floor((18 * 60 + t) / 60) % 24;
      const hz = hours.get(hour) ?? new Map(); hours.set(hour, hz);
      const cell = hz.get(p.zoneId) ?? { sum: 0, n: 0 }; cell.sum += v; hz.set(p.zoneId, cell);
    }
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
  return { t0, t1, stats, zones, hourRows };
}

export function Partners({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
  const w = pulse.world!;
  const m = useMT();
  const lang = useOpsLang();
  const view = w.manual;
  const minuteNow = Math.floor((w.clock.t) / STEP) * STEP;
  const data = useMemo(() => view ? partnerStats(view.entries, view.units, minuteNow) : null, [view?.entries, view?.units, minuteNow]); // eslint-disable-line react-hooks/exhaustive-deps
  const zoneName = (id: string) => ZONES.find((z) => z.id === id)?.name[lang] ?? id;
  const n = (x: number) => Math.round(x).toLocaleString(lang === "en" ? "en-GB" : "ro-RO");

  if (!data) return <div className="mx-auto max-w-3xl"><Card><div className="text-[17px] font-bold">{m.partnersTitle}</div><p className="mt-2 text-[13px] text-muted">{m.partnersEmpty}</p></Card></div>;

  const zones = [...data.zones].sort((a, b) => b.avg - a.avg);
  const maxAvg = Math.max(1, ...zones.map((z) => z.avg));
  const queues = data.stats.filter((s) => s.measure === "queue" && s.personHours > 0).sort((a, b) => b.personHours - a.personHours).slice(0, 10);
  const spots = [...data.zones].filter((z) => z.demand > 0).sort((a, b) => b.score - a.score);
  const maxHour = Math.max(1, ...data.hourRows.flatMap((r) => Object.values(r.zones)));

  const csv = () => {
    const rows = [["place", "area", "type", "avg_people", "peak_people", "minutes_wait_5plus", "person_hours_in_line", "peak_wait_min"], ...data.stats.map((s) => [s.name, zoneName(s.zoneId), s.group, Math.round(s.avg), Math.round(s.peak), s.busyMin, s.personHours.toFixed(1), s.peakWait.toFixed(1)])];
    const text = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" })); a.download = `pulse-parteneri-${w.venueId ?? ""}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-3">
      <Card>
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-[20px] font-bold">{m.partnersTitle}</h1>
            <p className="mt-1 max-w-3xl text-[13px] leading-snug text-ink-2">{m.partnersLead}</p>
            <p className="mt-1 font-mono text-[11.5px] text-muted">{m.window(toClock(data.t0), toClock(data.t1))}</p>
          </div>
          <button data-testid="partners-csv" onClick={csv} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neon px-3 text-[13px] font-extrabold text-on-neon"><Download size={14} />{m.csv}</button>
        </div>
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-surface-3 px-3 py-2 text-[12px] leading-snug text-ink-2"><ShieldCheck size={15} className="mt-0.5 shrink-0 text-neon" />{m.privacy}</p>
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
          <Eyebrow>{m.spotTitle}</Eyebrow>
          <p className="mt-1 text-[12px] text-muted">{m.spotHint}</p>
          {!spots.length ? <p className="mt-3 text-[13px] text-muted">{m.partnersEmpty}</p> : (
            <ol className="mt-3 space-y-2">
              {spots.map((z, i) => (
                <li key={z.id} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2.5">
                  <span className="font-display text-[24px] leading-none text-neon">{i + 1}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold">{zoneName(z.id)}</span><span className="block text-[11.5px] text-muted">{m.colPoints}: {z.points} · {m.colAvg}: {n(z.avg)}</span></span>
                  <span className="text-right"><span className="block font-mono text-[14px] font-bold">{z.score.toFixed(1)}</span><span className="block text-[10.5px] text-muted">{m.colScore}</span></span>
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
            <thead><tr className="text-left font-mono text-[11px] text-muted"><th className="pb-1.5 font-normal">{m.colPlace}</th><th className="pb-1.5 font-normal">{m.colZone}</th><th className="pb-1.5 text-right font-normal">{m.colBusy}</th><th className="pb-1.5 text-right font-normal">{m.colWaitHours}</th><th className="pb-1.5 text-right font-normal">{m.colPeakWait}</th></tr></thead>
            <tbody className="divide-y divide-line">{queues.map((s) => <tr key={s.id}><td className="py-1.5 font-semibold">{s.name}</td><td className="py-1.5 text-ink-2">{zoneName(s.zoneId)}</td><td className="py-1.5 text-right font-mono">{s.busyMin}</td><td className="py-1.5 text-right font-mono">{s.personHours.toFixed(1)}</td><td className="py-1.5 text-right font-mono">~{Math.round(s.peakWait)} min</td></tr>)}</tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
