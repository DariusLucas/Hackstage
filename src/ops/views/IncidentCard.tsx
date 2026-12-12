import { useState } from "react";
import { useReducedMotion } from "motion/react";
import { Check, MessageCircleQuestion, Smartphone } from "lucide-react";
import type { IncidentCluster } from "@shared/types";
import { formatClock } from "@shared/time";
import { FACILITIES } from "@shared/venue";
import { causeText, evidenceText } from "@shared/assist/templates";
import { severityFor } from "@shared/engine/clusters";
import type { OpsPulse } from "@/lib/useOpsPulse";
import { BorderBeam } from "@/components/magicui/border-beam";
import { cx, Card, Btn } from "../kit/primitives";
import { FlashBox } from "../kit/FlashBox";
import { placeName, useT } from "../i18n";
import { RichText, useFactSheet } from "../assist/ui";
import { openWhy } from "../assist/store";
import { RedirectDialog } from "./RedirectDialog";

/**
 * One incident: place, wait, trend, cause and evidence. No proposed fix: organizers decide.
 * "Preluat" records who took it (optional note), "Rezolvat" closes the loop with the people who reported.
 * The phone redirect is a tool the organizer opens and sends; nothing here suggests it.
 */
export function IncidentCard({ c, actions, compact = false, onSelect }: { c: IncidentCluster; actions: OpsPulse; compact?: boolean; onSelect?: () => void }) {
  const t = useT();
  const reduce = useReducedMotion();
  const facts = useFactSheet(actions.world);
  const [taking, setTaking] = useState(false);
  const [note, setNote] = useState("");
  const [redirectFor, setRedirectFor] = useState<string | null>(null);
  const now = actions.world?.clock.t ?? c.openedAt;
  const age = Math.max(0, Math.floor(now - c.openedAt));
  const resolved = c.status === "resolved";
  const facility = actions.world?.facilities.find((f) => f.id === c.facilityId);
  const meta = FACILITIES.find((f) => f.id === c.facilityId);
  const wait = facility?.waitMin ?? 0;
  const severity = c.severity >= 4 ? 4 : severityFor(wait, facility?.trend);
  const problem = facts?.problems.find((p) => p.placeId === c.facilityId);
  const waitColor = wait >= 15 ? "var(--color-crit)" : wait >= 8 ? "var(--color-warn)" : "var(--color-ink)";
  const sevDotClass = severity >= 3 ? "bg-crit" : severity === 2 ? "bg-hot" : "bg-warn";
  const sevTextClass = severity >= 3 ? "text-crit" : severity === 2 ? "text-hot" : "text-warn";
  const statusWord = c.status === "assigned" ? t.incident.taken : resolved ? t.incident.resolved : t.incident.open;
  const canRedirect = meta && (meta.kind === "toilet" || meta.kind === "bar" || meta.kind === "food");

  if (compact) {
    return (
      <button type="button" onClick={onSelect} className="panel w-full rounded-xl border border-line px-3 py-2.5 text-left transition hover:border-line-strong hover:bg-surface-2">
        <div className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2">
            <span className={cx("h-2 w-2 shrink-0 rounded-[2px]", sevDotClass)} />
            <span className="truncate text-[13px] font-semibold text-ink">{placeName(c.facilityId)}</span>
          </span>
          <span className="shrink-0 font-mono text-[13px] font-semibold tabular-nums" style={{ color: waitColor }}>{Math.round(wait)} min</span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-2 pl-4 text-[11.5px]">
          <span className="truncate text-muted">{t.incident.severityShort(severity, age, c.afterArtist)}{c.status === "assigned" ? ` · ${t.incident.taken}` : ""}</span>
        </div>
      </button>
    );
  }

  return (
    <FlashBox when={c.status} critical={severity === 4}>
      <Card className={cx("relative p-3.5", severity === 4 ? "shadow-[var(--glow-crit)]" : "")}>
        {severity >= 3 && !resolved && !reduce && <BorderBeam size={110} duration={5} colorFrom="var(--color-crit)" colorTo="var(--color-warn)" borderWidth={1.5} />}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11.5px]">
              <span className={cx("inline-block h-2 w-2 rounded-[2px]", sevDotClass)} />
              <span className={cx("font-semibold", sevTextClass)}>{t.incident.severity[severity]}</span>
              <span className="text-muted">· {t.incident.openFor(statusWord, age)}</span>
            </div>
            <h3 className="mt-1 text-[18px] font-semibold leading-tight text-ink">
              {placeName(c.facilityId)}
              {c.afterArtist && <span className="ml-2 text-[12px] font-normal text-muted">{t.incident.after(c.afterArtist)}</span>}
            </h3>
          </div>
          <div className="shrink-0 text-right font-mono text-[22px] font-semibold leading-none tabular-nums" style={{ color: waitColor }}>
            {Math.round(wait)}<span className="ml-1 text-[11px] font-normal text-muted">min</span>
            {facility && <div className="mt-1 font-sans text-[11px] font-normal text-muted">{t.assist.trend[facility.trend]}</div>}
          </div>
        </div>

        {problem && facts ? (
          <div className="mt-2 space-y-1">
            <p className="text-[12.5px] leading-snug text-ink-2"><RichText text={causeText(problem, facts)} /></p>
            <p className="text-[11.5px] leading-snug text-muted">{evidenceText(problem, facts.lang)}</p>
          </div>
        ) : (
          <p className="mt-2 text-[12.5px] leading-snug text-ink-2">{t.incident.signals(c.reportCount, c.humanReportCount)}</p>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <button type="button" onClick={() => openWhy(c.facilityId)} className="inline-flex items-center gap-1 text-[12px] font-semibold text-ink-2 underline decoration-line-strong underline-offset-4 hover:text-neon">
            <MessageCircleQuestion size={13} />{t.assist.why}
          </button>
          {canRedirect && !resolved && (
            <button type="button" onClick={() => setRedirectFor(c.facilityId)} className="inline-flex items-center gap-1 text-[12px] text-muted underline decoration-line underline-offset-4 hover:text-ink">
              <Smartphone size={13} />{t.incident.redirect}
            </button>
          )}
          {c.redirectedAt !== undefined && <span className="font-mono text-[11px] text-info">{t.incident.redirectSent(formatClock(c.redirectedAt))}</span>}
        </div>

        {c.status === "assigned" && c.assignedTo && c.assignedTo !== "—" && (
          <p className="mt-2 rounded-md bg-surface-2 px-2.5 py-1.5 text-[12px] text-ink-2">{t.incident.takenBy(c.assignedTo)}</p>
        )}

        {taking ? (
          <form className="mt-3 flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); actions.assign(c.id, note); setTaking(false); setNote(""); }}>
            <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} maxLength={100} placeholder={t.incident.takeNote} aria-label={t.incident.takeNote} className="h-9 min-w-0 flex-1 rounded-lg border border-line-strong bg-surface-2/60 px-2.5 text-[12.5px] text-ink outline-none placeholder:text-muted focus:border-neon/60" />
            <Btn><Check size={13} />{t.incident.confirmTake}</Btn>
            <Btn secondary onClick={() => setTaking(false)}>{t.incident.cancel}</Btn>
          </form>
        ) : (
          <div className="mt-3 flex items-center gap-2">
            <Btn secondary className="flex-1" disabled={resolved || c.status === "assigned"} onClick={() => setTaking(true)}>
              {c.status === "assigned" && <Check size={13} />}{t.incident.take}
            </Btn>
            <Btn className="flex-1" disabled={resolved} onClick={() => actions.resolve(c.id)}>{t.incident.resolve}</Btn>
          </div>
        )}

        <div className="mt-2.5 flex items-center gap-2 border-t border-line pt-2 text-[11px] text-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-warn" />{t.incident.open}
          <span className="h-px flex-1 bg-line" />
          <span className={cx("h-1.5 w-1.5 rounded-full", c.status === "open" ? "bg-line-strong" : "bg-info")} />{t.incident.taken}
          <span className="h-px flex-1 bg-line" />
          <span className={cx("h-1.5 w-1.5 rounded-full", resolved ? "bg-neon" : "bg-line-strong")} />{t.incident.resolved}
        </div>

        {resolved && (
          <div className="mt-2 font-mono text-[11px] font-semibold text-neon">
            {t.incident.resolvedIn(Math.max(1, Math.round((c.resolvedAt ?? now) - c.openedAt)), c.reportCount)}
          </div>
        )}
      </Card>
      <RedirectDialog pulse={actions} facilityId={redirectFor} onClose={() => setRedirectFor(null)} />
    </FlashBox>
  );
}
