import { LevelDot } from "@/ui/LevelDot";
/** Waze-style reports from phones and staff, newest first. Organizers confirm or dismiss what phones report. */
import { Children, useState, type ReactNode } from "react";
import { Check, ChevronDown, ShieldCheck, X } from "lucide-react";
import { formatClock } from "@shared/time";
import { manualPlaces } from "@shared/engine/manual";
import type { OpsReport, ReportGroup } from "@shared/engine/crowdReports";
import { REPORT_T, kindColor, placeLabel, reportKindLabel } from "@/ui/report/ReportSheet";
import { useOpsLang } from "../i18n";
import { Card, Eyebrow, cx } from "../kit/primitives";
import type { useOpsPulse } from "../data";

const TEXT = {
  ro: { title: "Raportări", show: (n: number) => n === 1 ? "Vezi raportarea" : `Vezi cele ${n} raportări`, hide: "Ascunde", latest: "Ultimele raportări", people: (n: number) => n === 1 ? "1 persoană a raportat" : n % 100 >= 20 || (n >= 100 && n % 100 === 0) ? `${n} de persoane au raportat` : `${n} persoane au raportat`, at: "la", push: "din notificări", app: "din aplicație", last: "ultima", ok: "confirmat", empty: "Nicio raportare încă", staff: "Staff", phone: "Participant", confirm: "Confirmă", dismiss: "Respinge", confirmAll: (n: number) => `Confirmă ${n}`, dismissAll: "Respinge toate", waiting: (n: number) => `${n} în verificare`, by: { estimate: "datele tale", others: "alte raportări", staff: "staff" } },
  en: { title: "Reports", show: (n: number) => n === 1 ? "See the report" : `See the ${n} reports`, hide: "Hide", latest: "Latest reports", people: (n: number) => n === 1 ? "1 person reported" : `${n} people reported`, at: "at", push: "from notifications", app: "from the app", last: "last", ok: "confirmed", empty: "No reports yet", staff: "Staff", phone: "Participant", confirm: "Confirm", dismiss: "Dismiss", confirmAll: (n: number) => `Confirm ${n}`, dismissAll: "Dismiss all", waiting: (n: number) => `${n} being checked`, by: { estimate: "your data", others: "other reports", staff: "staff" } },
};

export function CrowdReports({ pulse, limit = 6 }: { pulse: ReturnType<typeof useOpsPulse>; limit?: number }) {
  const lang = useOpsLang();
  const x = TEXT[lang];
  const list = pulse.world?.crowdReports ?? [];
  const places = manualPlaces();
  const pending = list.filter((r) => r.status === "pending").length;
  const groups = pulse.world?.crowdGroups ?? [];
  const name = (id: string) => placeLabel(places.find((p) => p.id === id), lang) || id;
  // One card (Mihai 2026-12-13): each group is a row; tap it to see the single reports behind it.
  const key = (placeId: string, kind: string) => `${placeId}|${kind}`;
  const grouped = new Set(groups.map((g) => key(g.placeId, g.kind)));
  const loose = list.filter((r) => !grouped.has(key(r.placeId, r.kind))).slice(0, limit);
  const label = (id: string) => placeLabel(places.find((p) => p.id === id), lang) || id;
  return <>
  <Card className="p-3">
    <div className="flex items-baseline justify-between gap-2"><Eyebrow>{x.title}</Eyebrow>{list.length > 0 && <span className="font-mono text-[11px] text-muted">{pending > 0 ? `${pending} ${REPORT_T.status.pending![lang]}` : list.length}</span>}</div>
    {!groups.length && !list.length && <p className="mt-3 text-[13px] text-muted">{x.empty}</p>}
    <ul data-testid="crowd-groups" className="mt-2 space-y-1.5">
      {groups.slice(0, 10).map((g) => <GroupRow key={key(g.placeId, g.kind)} g={g} lang={lang} place={name(g.placeId)} onReview={(ok) => pulse.crowd.reviewGroup(g.placeId, g.kind, ok)}>
        {list.filter((r) => r.placeId === g.placeId && r.kind === g.kind).slice(0, limit).map((r) => <Row key={r.id} r={r} lang={lang} label={label(r.placeId)} onReview={(ok) => pulse.crowd.review(r.id, ok)} nested />)}
      </GroupRow>)}
      {loose.map((r) => <Row key={r.id} r={r} lang={lang} label={label(r.placeId)} onReview={(ok) => pulse.crowd.review(r.id, ok)} />)}
    </ul>
  </Card>
  </>;
}

function GroupRow({ g, lang, place, onReview, children }: { g: ReportGroup; lang: "ro" | "en"; place: string; onReview: (ok: boolean) => void; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const count = Children.count(children);
  const x = TEXT[lang];
  const parts = [g.viaPush ? `${g.viaPush} ${x.push}` : "", g.viaButton ? `${g.viaButton} ${x.app}` : "", g.staff ? `${g.staff} ${x.staff}` : "", `${x.last} ${formatClock(g.lastT)}`].filter(Boolean);
  return <li className="rounded-lg bg-surface-2/60">
    <div className="flex items-center gap-3 px-2.5 py-2">
    <LevelDot color={kindColor(g.kind)} size={9} className="ml-0.5" />
    <span className="w-10 shrink-0 text-right font-display text-[26px] leading-none tabular-nums">{g.people}</span>
    <div className="min-w-0 flex-1">
      <div className="text-[13px] leading-snug">{x.people(g.people).replace(/^\d+ /, "")} <b style={{ color: kindColor(g.kind) }}>„{reportKindLabel(g.kind, lang)}”</b> {x.at} <b>{place}</b></div>
      <div className="mt-0.5 truncate text-[11px] text-muted">{parts.join(" · ")}{g.pending > 0 ? <span className="text-warn"> · {x.waiting(g.pending)}</span> : g.confirmed && <span className="text-neon"> · {x.ok}</span>}</div>
      {g.pending > 0 && <div className="mt-1.5 flex gap-1.5">
        <button type="button" data-testid="group-confirm" onClick={() => onReview(true)} className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-neon px-2.5 text-[12px] font-extrabold text-on-neon"><Check size={14} />{x.confirmAll(g.pending)}</button>
        <button type="button" aria-label={x.dismissAll} title={x.dismissAll} onClick={() => onReview(false)} className="grid h-8 w-8 place-items-center rounded-lg border border-line text-muted hover:bg-surface-3"><X size={14} /></button>
      </div>}
      {count > 0 && <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-muted hover:text-ink"><ChevronDown size={12} className={cx("transition-transform", open && "rotate-180")} />{open ? x.hide : x.show(count)}</button>}
    </div>
    </div>
    {open && count > 0 && <ul className="space-y-1 border-t border-line px-1.5 py-1.5">{children}</ul>}
  </li>;
}

function Row({ r, lang, label, onReview, nested = false }: { r: OpsReport; lang: "ro" | "en"; label: string; onReview: (ok: boolean) => void; nested?: boolean }) {
    const x = TEXT[lang];
    const status = REPORT_T.status[r.status]![lang];
    return <li className={cx("flex items-center gap-2.5 rounded-lg px-2.5 py-2", nested ? "bg-transparent" : "bg-surface-2/60")}>
      <LevelDot color={kindColor(r.kind)} size={9} className="ml-0.5" />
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
