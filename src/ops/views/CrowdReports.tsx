/** Waze-style reports from phones and staff, newest first. Organizers confirm or dismiss what phones report. */
import { Check, ShieldCheck, X } from "lucide-react";
import { formatClock } from "@shared/time";
import { manualPlaces } from "@shared/engine/manual";
import type { OpsReport } from "@shared/engine/crowdReports";
import { REPORT_T, kindColor, placeLabel, reportKindLabel } from "@/ui/report/ReportSheet";
import { useOpsLang } from "../i18n";
import { Card, Eyebrow, cx } from "../kit/primitives";
import type { useOpsPulse } from "../data";

const TEXT = {
  ro: { title: "Raportări", empty: "Nicio raportare încă", staff: "Staff", phone: "Participant", confirm: "Confirmă", dismiss: "Respinge", by: { estimate: "datele tale", others: "alte raportări", staff: "staff" } },
  en: { title: "Reports", empty: "No reports yet", staff: "Staff", phone: "Participant", confirm: "Confirm", dismiss: "Dismiss", by: { estimate: "your data", others: "other reports", staff: "staff" } },
};

export function CrowdReports({ pulse, limit = 12 }: { pulse: ReturnType<typeof useOpsPulse>; limit?: number }) {
  const lang = useOpsLang();
  const x = TEXT[lang];
  const list = pulse.world?.crowdReports ?? [];
  const places = manualPlaces();
  const pending = list.filter((r) => r.status === "pending").length;
  return <Card className="p-3" data-testid="crowd-reports">
    <div className="flex items-baseline justify-between gap-2"><Eyebrow>{x.title}</Eyebrow>{list.length > 0 && <span className="font-mono text-[11px] text-muted">{pending > 0 ? `${pending} ${REPORT_T.status.pending![lang]}` : list.length}</span>}</div>
    {!list.length && <p className="mt-3 text-[13px] text-muted">{x.empty}</p>}
    <ul className="mt-2 space-y-1.5">
      {list.slice(0, limit).map((r) => <Row key={r.id} r={r} lang={lang} label={placeLabel(places.find((p) => p.id === r.placeId), lang) || r.placeId} onReview={(ok) => pulse.crowd.review(r.id, ok)} />)}
    </ul>
  </Card>;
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
