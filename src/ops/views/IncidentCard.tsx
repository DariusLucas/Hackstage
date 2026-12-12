import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import type { IncidentCluster } from "@shared/types";
import { useOpsPulse } from "../data";
import { cx, Card, Btn, facilityName, sev } from "../kit/primitives";
import { severityFor } from "@shared/engine/clusters";
import { FlashBox } from "../kit/FlashBox";
import { useReducedMotion } from "motion/react";
import { BorderBeam } from "@/components/magicui/border-beam";

export function IncidentCard({ c, actions, compact = false, onSelect }: { c: IncidentCluster; actions: ReturnType<typeof useOpsPulse>; compact?: boolean; onSelect?: () => void }) {
  const [team, setTeam] = useState(c.fix.who);
  const [showAssign, setShowAssign] = useState(false);
  const reduce = useReducedMotion();
  const now = actions.world?.clock.t ?? c.openedAt;
  const age = Math.max(0, Math.floor(now - c.openedAt));
  const resolved = c.status === "resolved";
  const delta = Math.round(c.fix.simulatedDeltaMin);
  const deltaLabel = Math.abs(delta) < 1 ? "≈0 min" : (delta > 0 ? "+" : "") + delta + " min";
  const redirect = c.fix.redirect?.shares.filter((s) => s.facilityId !== c.facilityId && s.share > 0) ?? [];
  const facility = actions.world?.facilities.find((f) => f.id === c.facilityId);
  const wait = facility?.waitMin ?? 0;
  const severity = c.severity >= 4 ? 4 : severityFor(wait, facility?.trend);
  const summary = (c.aiSummary || "").replace(/estimare\s+\d+(?:[.,]\d+)?\s*min/i, `estimare ${wait.toFixed(1)} min`);
  const waitColor = wait >= 15 ? "var(--color-crit)" : wait >= 8 ? "var(--color-warn)" : "var(--color-ink)";
  const sevDotClass = severity >= 3 ? "bg-crit" : severity === 2 ? "bg-hot" : "bg-warn";
  const sevTextClass = severity >= 3 ? "text-crit" : severity === 2 ? "text-hot" : "text-warn";

  if (compact) {
    return (
      <button
        type="button"
        onClick={onSelect}
        className="panel w-full rounded-xl border border-line px-3 py-2.5 text-left transition hover:border-line-strong hover:bg-surface-2"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2">
            <span className={cx("h-2 w-2 shrink-0 rounded-[2px]", sevDotClass)} />
            <span className="truncate text-[13px] font-semibold text-ink">{facilityName(c.facilityId)}</span>
          </span>
          <span className="shrink-0 font-mono text-[13px] font-semibold tabular-nums" style={{ color: waitColor }}>
            {wait.toFixed(1)} min
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-2 pl-4 font-mono text-[10.5px]">
          <span className="truncate text-muted">
            S{severity} {sev[severity].toLowerCase()} · {age}m{c.afterArtist ? ` · ${c.afterArtist}` : ""}
          </span>
          <span className={cx("shrink-0 font-semibold", delta < 0 ? "text-neon" : delta > 0 ? "text-crit" : "text-muted")}>
            {deltaLabel}
          </span>
        </div>
      </button>
    );
  }

  return (
    <FlashBox when={`${c.status}:${c.fix.simulatedDeltaMin}`} critical={severity === 4}>
      <Card className={cx("relative p-3.5", severity === 4 ? "shadow-[var(--glow-crit)]" : "")}>
        {/* a light runs round the card while the incident is serious and still open */}
        {severity >= 3 && !resolved && !reduce && <BorderBeam size={110} duration={5} colorFrom="var(--color-crit)" colorTo="var(--color-warn)" borderWidth={1.5} />}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[.04em]">
              <span className={cx("inline-block h-2 w-2 rounded-[2px]", sevDotClass)} />
              <span className={sevTextClass}>S{severity} {sev[severity].toLowerCase()}</span>
              <span className="text-muted">· {c.status === "assigned" ? "alocat" : resolved ? "rezolvat" : "deschis"} {age}m</span>
            </div>
            <h3 className="mt-1 text-[18px] font-semibold leading-tight text-ink">
              {facilityName(c.facilityId)}
              {c.afterArtist && <span className="ml-2 text-[12px] font-normal text-muted">după {c.afterArtist}</span>}
            </h3>
          </div>
          <div className="shrink-0 text-right font-mono text-[22px] font-semibold leading-none tabular-nums" style={{ color: waitColor }}>
            {wait.toFixed(1)}<span className="ml-1 text-[11px] font-normal text-muted">min</span>
          </div>
        </div>

        <p className="mt-2 text-[12.5px] leading-snug text-ink-2">
          {summary || `Semnale: ${c.reportCount} (${c.humanReportCount} umane).`}
        </p>

        <div className="mt-3 rounded-md bg-surface-2 p-3">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[13px] font-semibold leading-snug text-ink">{c.fix.what}</p>
            <span className={cx("shrink-0 rounded px-1.5 py-0.5 font-mono text-xs font-semibold", delta < 0 ? "bg-neon/10 text-neon" : delta > 0 ? "bg-crit/10 text-crit" : "text-ink-2")}>
              {deltaLabel}
            </span>
          </div>
          <p className="mt-1 text-[11.5px] text-muted">
            {c.fix.who}
            {!!redirect.length && (
              <>
                {" → "}
                {redirect.map((s, i) => (
                  <span key={s.facilityId}>
                    {i > 0 && ", "}
                    <span className="text-ink-2">{facilityName(s.facilityId)}</span>{" "}
                    <b className="font-mono text-ink">{Math.round(s.share * 100)}%</b>
                  </span>
                ))}
              </>
            )}
          </p>
        </div>

        <div className="mt-3 flex items-center gap-2">
          <Btn className="flex-1" disabled={resolved} onClick={() => actions.approveFix(c.id)}>
            <Check size={14} />
            {c.status === "assigned" ? "Aprobat" : "Aprobă propunerea"}
          </Btn>
          <Btn secondary disabled={resolved} onClick={() => actions.resolve(c.id)}>Rezolvat</Btn>
          <button
            type="button"
            disabled={resolved}
            onClick={() => setShowAssign((v) => !v)}
            aria-expanded={showAssign}
            className="inline-flex min-h-9 items-center gap-1 rounded-md border border-line-strong px-2.5 text-xs text-ink-2 transition hover:border-ink-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
          >
            Echipă
            <ChevronDown size={13} className={cx("transition-transform", showAssign && "rotate-180")} />
          </button>
        </div>

        {showAssign && !resolved && (
          <div className="mt-2 flex items-center gap-2 rounded-md border border-line bg-surface-2 p-2">
            <select value={team} onChange={(e) => setTeam(e.target.value)} className="h-8 min-w-0 flex-1 rounded border border-line-strong bg-bg px-2 text-xs text-ink">
              <option>{c.fix.who}</option>
              <option>Echipa Sanitar Nord</option>
              <option>Echipa Sanitar Vest</option>
              <option>Echipa Sanitar Centru</option>
              <option>Echipa Sanitar Est</option>
            </select>
            <Btn secondary className="min-h-8 px-2.5" onClick={() => { actions.assign(c.id, team); setShowAssign(false); }}>
              Alocă echipă
            </Btn>
          </div>
        )}

        <div className="mt-2.5 flex items-center gap-2 border-t border-line pt-2 text-[10px] text-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-warn" />deschis
          <span className="h-px flex-1 bg-line" />
          <span className={cx("h-1.5 w-1.5 rounded-full", c.status === "open" ? "bg-line-strong" : "bg-info")} />alocat
          <span className="h-px flex-1 bg-line" />
          <span className={cx("h-1.5 w-1.5 rounded-full", resolved ? "bg-neon" : "bg-line-strong")} />rezolvat
        </div>

        {resolved && (
          <div className="mt-2 font-mono text-[11px] font-semibold text-neon">
            rezolvat în {Math.max(1, Math.round((c.resolvedAt ?? now) - c.openedAt))} min · {c.reportCount} semnale confirmate
          </div>
        )}
      </Card>
    </FlashBox>
  );
}
