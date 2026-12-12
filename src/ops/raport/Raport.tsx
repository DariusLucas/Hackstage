import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, Printer, ShieldCheck, X } from "lucide-react";
import { VENUES, ZONES } from "@shared/venue";
import { BUCKET, organizerStats, raportBase, type Range } from "@shared/engine/raportStats";
import type { useOpsPulse } from "../data";
import { useOpsLang } from "../i18n";
import { useRT } from "./text";
import { downloadCsv, makeFmt } from "./fmt";
import { Organizers } from "./Organizers";
import { PartnersTab, usePartner } from "./PartnersTab";

type Preset = "all" | "h3" | "h1";

/** Raport: whole-evening statistics for organizers and a per-brand page for partners, from the organizer's own data. */
export function Raport({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
  const w = pulse.world!;
  const t = useRT();
  const lang = useOpsLang();
  const f = useMemo(() => makeFmt(lang), [lang]);
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "parteneri" ? "partners" : "org";
  const view = w.manual;
  const minute = Math.floor(w.clock.t);
  const base = useMemo(() => view ? raportBase(view.entries, view.units, minute) : null, [view?.entries, view?.units, minute, w.venueId]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = w.raportReports ?? [];
  const [preset, setPreset] = useState<Preset>("all");
  const [custom, setCustom] = useState<Range | null>(null);

  const setTab = (next: "org" | "partners") => { const p = new URLSearchParams(params); if (next === "partners") p.set("tab", "parteneri"); else p.delete("tab"); setParams(p, { replace: true }); };
  const setPartnerId = (id: string) => { const p = new URLSearchParams(params); p.set("tab", "parteneri"); p.set("p", id); setParams(p, { replace: true }); };

  const range: Range | null = useMemo(() => {
    if (!base) return null;
    if (custom) return { from: Math.max(base.t0, custom.from), to: Math.min(base.t1, custom.to) };
    const end = Math.min(base.t1, Math.max(base.t0 + 1, base.now));
    if (preset === "h1") return { from: Math.max(base.t0, end - 60), to: end };
    if (preset === "h3") return { from: Math.max(base.t0, end - 180), to: end };
    return { from: base.t0, to: base.t1 };
  }, [base, preset, custom]);

  const venueName = VENUES[w.venueId ?? "beach_please"]?.name ?? "";

  if (!base || !range) {
    return (
      <div className="mx-auto max-w-3xl">
        <section className="panel rounded-xl border border-line p-6">
          <h1 className="font-display text-[44px] uppercase leading-none">{t.title}</h1>
          <p className="mt-3 text-[13.5px] text-ink-2">{t.empty}</p>
        </section>
      </div>
    );
  }

  return (
    <RaportBody key={w.venueId} {...{ base, range, rows, tab, t, f, lang, venueName, preset, custom, setPreset, setCustom, setTab, setPartnerId, wanted: params.get("p") }} />
  );
}

function RaportBody({ base, range, rows, tab, t, f, lang, venueName, preset, custom, setPreset, setCustom, setTab, setPartnerId, wanted }: {
  base: NonNullable<ReturnType<typeof raportBase>>; range: Range; rows: NonNullable<ReturnType<typeof useOpsPulse>["world"]>["raportReports"] & object;
  tab: "org" | "partners"; t: ReturnType<typeof useRT>; f: ReturnType<typeof makeFmt>; lang: ReturnType<typeof useOpsLang>; venueName: string;
  preset: Preset; custom: Range | null; setPreset: (p: Preset) => void; setCustom: (r: Range | null) => void; setTab: (t: "org" | "partners") => void; setPartnerId: (id: string) => void; wanted: string | null;
}) {
  const ps = usePartner(base, range, wanted);
  const coverage = new Set(base.series.map((s) => s.place.id)).size;
  const zoneName = (id: string) => ZONES.find((z) => z.id === id)?.name[lang] ?? id;
  const onSelectRange = (r: Range) => setCustom(r);

  const csv = () => {
    if (tab === "partners") {
      const s = ps.stats;
      const out: (string | number)[][] = [["partner", "area", "hour", "people_in_line_avg", "people_in_line_low", "people_in_line_high", "wait_avg_min", "minutes_with_data", "people_in_area_avg"]];
      for (const h of s.hours) out.push([s.partner.name, zoneName(s.zoneId), `${String(h.hour).padStart(2, "0")}:00`, h.people ? Math.round(h.people.mid) : "", h.people ? Math.round(h.people.lo) : "", h.people ? Math.round(h.people.hi) : "", h.wait !== null ? h.wait.toFixed(1) : "", h.dataMin, h.area ? Math.round(h.area.total) : ""]);
      out.push([]);
      out.push(["summary", "value"]);
      out.push(["avg_wait_min_here", s.compare.here?.toFixed(1) ?? ""], ["avg_wait_min_area", s.compare.area?.toFixed(1) ?? ""], ["avg_wait_min_festival", s.compare.festival?.toFixed(1) ?? ""]);
      if (s.maxWait) out.push(["max_wait_min", s.maxWait.v.toFixed(1)], ["max_wait_time", f.clock(s.maxWait.t)]);
      if (s.peak) out.push(["peak_people_in_line", `${Math.round(s.peak.lo)}-${Math.round(s.peak.hi)}`], ["peak_time", f.clock(s.peak.t)]);
      downloadCsv(`pulse-partener-${s.partner.id}-${f.clock(range.from).replace(":", "")}-${f.clock(range.to).replace(":", "")}.csv`, out);
      return;
    }
    const s = organizerStats(base, range);
    const out: (string | number)[][] = [["place", "type", "area", "minutes_with_data", "avg_wait_min", "peak_wait_min", "peak_wait_low", "peak_wait_high", "peak_time", "minutes_over_10", "peak_people_low", "peak_people_high"]];
    for (const p of s.places) out.push([p.name, p.group, zoneName(p.zoneId), p.dataMin, p.avgWait?.toFixed(1) ?? "", p.peakWait?.mid.toFixed(1) ?? "", p.peakWait?.lo.toFixed(1) ?? "", p.peakWait?.hi.toFixed(1) ?? "", p.peakWait ? f.clock(p.peakWait.t) : p.peakPeople ? f.clock(p.peakPeople.t) : "", p.measure === "queue" ? p.redMin : "", p.peakPeople ? Math.round(p.peakPeople.lo) : "", p.peakPeople ? Math.round(p.peakPeople.hi) : ""]);
    out.push([]);
    out.push(["place", "from", "to", "wait_avg_min", "wait_low", "wait_high"]);
    for (const p of s.places) if (p.measure === "queue") p.buckets.forEach((b, i) => { const from = s.bucketStarts[i]!; out.push([p.name, f.clock(from), f.clock(from + BUCKET), b ? b.mid.toFixed(1) : "no data", b ? b.lo.toFixed(1) : "", b ? b.hi.toFixed(1) : ""]); });
    downloadCsv(`pulse-raport-${f.clock(range.from).replace(":", "")}-${f.clock(range.to).replace(":", "")}.csv`, out);
  };

  const chip = (on: boolean) => `inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold transition-colors ${on ? "bg-ink text-bg" : "text-ink-2 hover:bg-surface-3/70 hover:text-ink"}`;

  return (
    <div className="raport-print mx-auto flex max-w-[1500px] flex-col gap-3">
      <header className="panel raport-card rounded-xl border border-line px-4 pb-3 pt-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-[48px] uppercase leading-[0.88] tracking-[0.01em]">{t.title}<span className="ml-3 align-[0.35em] font-sans text-[14px] font-semibold normal-case tracking-normal text-ink-2">{venueName}</span></h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-ink-2">
              <span className="font-mono text-ink">{t.window(f.clock(range.from), f.clock(range.to))}</span>
              <span>{t.coverage(coverage, base.placeCount)}</span>
              <span className="inline-flex items-center gap-1.5 text-muted"><ShieldCheck size={14} className="text-neon" />{t.privacy}</span>
            </p>
          </div>
          <div className="raport-noprint flex gap-2">
            <button data-testid="raport-csv" onClick={csv} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neon px-3 text-[13px] font-bold text-on-neon transition hover:brightness-110"><Download size={14} />{t.csv}</button>
            <button data-testid="raport-print" onClick={() => window.print()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[13px] font-semibold text-ink-2 transition hover:border-ink-2 hover:text-ink"><Printer size={14} />{t.print}</button>
          </div>
        </div>
        <div className="raport-noprint mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          <div role="tablist" className="inline-flex rounded-full bg-surface-2/80 p-1">
            {(["org", "partners"] as const).map((k) => (
              <button key={k} role="tab" aria-selected={tab === k} data-testid={`tab-${k}`} onClick={() => setTab(k)}
                className={`h-9 min-w-[132px] rounded-full px-4 text-[13.5px] font-bold transition-colors ${tab === k ? "bg-neon text-on-neon" : "text-ink-2 hover:text-ink"}`}>{t.tabs[k]}</button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1" title={t.dragHint}>
            {(["all", "h3", "h1"] as const).map((k) => <button key={k} onClick={() => { setCustom(null); setPreset(k); }} className={chip(!custom && preset === k)}>{t.ranges[k]}</button>)}
            {custom && <button onClick={() => setCustom(null)} className={chip(true)}>{t.custom} {f.clock(range.from)}–{f.clock(range.to)}<X size={13} /></button>}
          </div>
        </div>
      </header>

      {tab === "org"
        ? <Organizers base={base} range={range} rows={rows} f={f} t={t} onSelectRange={onSelectRange} />
        : <PartnersTab base={base} range={range} f={f} t={t} lang={lang} {...ps} onPartner={setPartnerId} onSelectRange={onSelectRange} />}
    </div>
  );
}
