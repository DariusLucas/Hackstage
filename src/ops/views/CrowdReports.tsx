/** Waze-style reports from phones and staff, newest first. Organizers confirm or dismiss what phones report. */
import { useState, type ReactNode } from "react";
import { Check, ChevronDown, ShieldCheck, X } from "lucide-react";
import { formatClock } from "@shared/time";
import { manualPlaces } from "@shared/engine/manual";
import type { OpsReport, ReportGroup } from "@shared/engine/crowdReports";
import { REPORT_T, kindColor, placeLabel, reportKindLabel } from "@/ui/report/ReportSheet";
import { useOpsLang } from "../i18n";
import { Card, Eyebrow, cx } from "../kit/primitives";
import type { useOpsPulse } from "../data";

const TEXT = {
  ro: { title: "Raportări", latest: "Ultimele raportări", people: (n: number) => n === 1 ? "1 persoană a raportat" : n % 100 >= 20 || (n >= 100 && n % 100 === 0) ? `${n} de persoane au raportat` : `${n} persoane au raportat`, at: "la", push: "din notificări", app: "din aplicație", last: "ultima", ok: "confirmat", empty: "Nicio raportare încă", staff: "Staff", phone: "Participant", confirm: "Confirmă", dismiss: "Respinge", confirmAll: (n: number) => `Confirmă ${n}`, dismissAll: "Respinge toate", details: "Vezi raportările", waiting: (n: number) => `${n} în verificare`, by: { estimate: "datele tale", others: "alte raportări", staff: "staff" } },
  en: { title: "Reports", latest: "Latest reports", people: (n: number) => n === 1 ? "1 person reported" : `${n} people reported`, at: "at", push: "from notifications", app: "from the app", last: "last", ok: "confirmed", empty: "No reports yet", staff: "Staff", phone: "Participant", confirm: "Confirm", dismiss: "Dismiss", confirmAll: (n: number) => `Confirm ${n}`, dismissAll: "Dismiss all", details: "Show reports", waiting: (n: number) => `${n} being checked`, by: { estimate: "your data", others: "other reports", staff: "staff" } },
};

export function CrowdReports({ pulse, limit = 6 }: { pulse: ReturnType<typeof useOpsPulse>; limit?: number }) {
  const lang = useOpsLang();
  const x = TEXT[lang];
  const [open, setOpen] = useState<string | null>(null);
  const list = pulse.world?.crowdReports ?? [];
  const places = manualPlaces();
  const groups = pulse.world?.crowdGroups ?? [];
  const now = pulse.world?.clock.t ?? 0;
  const name = (id: string) => placeLabel(places.find((p) => p.id === id), lang) || id;
  const keys = new Set(groups.map((g) => `${g.placeId}|${g.kind}`));
  // A report shown inside an active group is not listed again on its own.
  const inGroup = (r: OpsReport) => r.status !== "dismissed" && now - r.t <= 30 && r.t <= now + 1 && keys.has(`${r.placeId}|${r.kind}`);
  const loose = list.filter((r) => !inGroup(r)).slice(0, limit);
  const pending = list.filter((r) => r.status === "pending" && !r.staff).length;
  const row = (r: OpsReport) => <Row key={r.id} r={r} lang={lang} label={name(r.placeId)} onReview={(ok) => pulse.crowd.review(r.id, ok)} />;
  return <Card className="p-3">
    <div className="flex items-baseline justify-between gap-2"><Eyebrow>{x.title}</Eyebrow>{list.length > 0 && <span className="font-mono text-[11px] text-muted">{pending > 0 ? `${pending} ${REPORT_T.status.pending![lang]}` : list.length}</span>}</div>
    {!groups.length && !loose.length && <p className="mt-3 text-[13px] text-muted">{x.empty}</p>}
    <ul data-testid="crowd-groups" className="mt-2 space-y-1.5">
      {groups.slice(0, 10).map((g) => { const key = `${g.placeId}|${g.kind}`; const items = list.filter((r) => inGroup(r) && `${r.placeId}|${r.kind}` === key); return <GroupRow key={key} g={g} lang={lang} place={name(g.placeId)} open={open === key} count={items.length} onToggle={() => setOpen(open === key ? null : key)} onReview={(ok) => pulse.crowd.reviewGroup(g.placeId, g.kind, ok)}>{open === key && <ul className="mt-2 space-y-1">{items.map(row)}</ul>}</GroupRow>; })}
      {loose.map(row)}
    </ul>
  </Card>;
}

function GroupRow({ g, lang, place, onReview, open, count, onToggle, children }: { g: ReportGroup; lang: "ro" | "en"; place: string; onReview: (ok: boolean) => void; open: boolean; count: number; onToggle: () => void; children?: ReactNode }) {
  const x = TEXT[lang];
  const parts = [g.viaPush ? `${g.viaPush} ${x.push}` : "", g.viaButton ? `${g.viaButton} ${x.app}` : "", g.staff ? `${g.staff} ${x.staff}` : "", `${x.last} ${formatClock(g.lastT)}`].filter(Boolean);
  return <li className="rounded-lg bg-surface-2/60 px-2.5 py-2"><div className="flex items-center gap-3">
    <i className="h-10 w-1 shrink-0 rounded-full" style={{ background: kindColor(g.kind) }} />
    <span className="w-10 shrink-0 text-right font-display text-[26px] leading-none tabular-nums">{g.people}</span>
    <div className="min-w-0 flex-1">
      <div className="text-[13px] leading-snug">{x.people(g.people).replace(/^\d+ /, "")} <b style={{ color: kindColor(g.kind) }}>„{reportKindLabel(g.kind, lang)}”</b> {x.at} <b>{place}</b></div>
      <div className="mt-0.5 truncate text-[11px] text-muted">{parts.join(" · ")}{g.pending > 0 ? <span className="text-warn"> · {x.waiting(g.pending)}</span> : g.confirmed && <span className="text-neon"> · {x.ok}</span>}</div>
      {g.pending > 0 && <div className="mt-1.5 flex gap-1.5">
        <button type="button" data-testid="group-confirm" onClick={() => onReview(true)} className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-neon px-2.5 text-[12px] font-extrabold text-on-neon"><Check size={14} />{x.confirmAll(g.pending)}</button>
        <button type="button" aria-label={x.dismissAll} title={x.dismissAll} onClick={() => onReview(false)} className="grid h-8 w-8 place-items-center rounded-lg border border-line text-muted hover:bg-surface-3"><X size={14} /></button>
      </div>}
    </div>
    {count > 0 && <button type="button" aria-expanded={open} aria-label={x.details} title={x.details} onClick={onToggle} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-3 hover:text-ink"><ChevronDown size={16} className={cx("transition-transform", open && "rotate-180")} /></button>}
    </div>
    {children}
  </li>;
}

function Row({ r, lang, label, onReview }: { r: OpsReport; lang: "ro" | "en"; label: string; onReview: (ok: boolean) => void }) {
    const x = TEXT[lang];
    const status = REPORT_T.status[r.status]![lang];
    return <li className="flex items-center gap-2.5 rounded-lg bg-surface-2/60 px-2.5 py-2">
      <i className="h-8 w-1 shrink-0 rounded-full" style={{ background: kindColor(r.kind) }} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5"><span className="truncate text-[13.5px] font-semibold">{label}</span>
          {r.staff ? <span className="inline-flex shrink-0 items-center gap-0.5 rounded border border-info/50 px-1 text-[10px] font-bold text-info"><ShieldCheck size={10} />{x.staff}</span> : null}
        </div>
        <div className="truncate text-[11.5px] text-muted"><span style={{ color: kindColor(r.kind) }}>{reportKindLabel(r.kind, lang)}</span> · {formatClock(r.t)}{!r.staff && <> · {x.phone}</>}{r.status !== "confirmed" || !r.staff ? <> · <span className={cx(r.status === "confirmed" && "text-neon", r.status === "dismissed" && "line-through")}>{status}{r.status === "confirmed" && r.confirmedBy && !r.staff ? ` (${x.by[r.confirmedBy]})` : ""}</span></> : null}</div>
      </div>
      {r.status === "pending" && !r.staff && <div className="flex shrink-0 gap-1">
        <button type="button" aria-label={x.confirm} title={x.confirm} data-testid="crowd-confirm" onClick={() => onReview(true)} className="grid h-8 w-8 place-items-center rounded-lg border border-neon/50 text-neon hover:bg-neon/10"><Check size={15} /></button>
        <button type="button" aria-label={x.dismiss} title={x.dismiss} onClick={() => onReview(false)} className="grid h-8 w-8 place-items-center rounded-lg border border-line text-muted hover:bg-surface-3"><X size={15} /></button>
      </div>}
    </li>;
  }
