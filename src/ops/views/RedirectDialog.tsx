import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Send, Smartphone, X } from "lucide-react";
import type { RedirectPreview } from "@shared/types";
import type { OpsPulse } from "@/lib/useOpsPulse";
import { Btn, cx } from "../kit/primitives";
import { placeName, useT } from "../i18n";

/**
 * Organizer tool, never an AI suggestion: preview a phone redirect for one place, then send it.
 * Shows the nearby waits, the planned split and how many phones get the message. Nothing is sent before "Send".
 */
export function RedirectDialog({ pulse, facilityId, onClose }: { pulse: OpsPulse; facilityId: string | null; onClose: () => void }) {
  const t = useT().redirect;
  const reduce = useReducedMotion();
  const [preview, setPreview] = useState<RedirectPreview | null | undefined>(undefined);
  const [result, setResult] = useState<string>("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setPreview(undefined); setResult("");
    if (facilityId) void pulse.previewRedirect(facilityId).then(setPreview);
  }, [facilityId]); // eslint-disable-line react-hooks/exhaustive-deps
  const sim = pulse.feed === "sim";
  const send = async () => {
    if (!facilityId) return;
    setBusy(true);
    const r = await pulse.sendRedirect(facilityId);
    setBusy(false);
    setResult(r.ok ? (sim ? t.sentSim : t.sent(r.phones)) : t.failed);
  };
  const shares = preview?.plan.shares.filter((s) => s.facilityId !== facilityId) ?? [];
  return createPortal(
    <AnimatePresence>
      {facilityId && (
        <motion.div key="redirect" className="fixed inset-0 z-[60] grid place-items-center bg-black/55 p-3" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div role="dialog" aria-modal="true" aria-label={t.title} onClick={(e) => e.stopPropagation()} initial={reduce ? false : { y: 16, scale: .97 }} animate={{ y: 0, scale: 1 }} exit={{ y: 10, opacity: 0 }}
            className="w-full max-w-[440px] rounded-2xl border border-line-strong bg-surface p-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-semibold">{t.title}</h2>
                <p className="mt-1 text-[12.5px] leading-snug text-muted">{t.lead}</p>
              </div>
              <button type="button" onClick={onClose} aria-label={t.close} className="text-muted hover:text-ink"><X size={16} /></button>
            </div>
            {preview === undefined ? <p className="mt-4 text-[13px] text-muted">{t.loading}</p> : !preview ? <p className="mt-4 text-[13px] text-muted">{t.skipped.no_capacity}</p> : (
              <div className="mt-3.5 space-y-3 text-[13px]">
                <div className="flex items-baseline justify-between rounded-lg bg-surface-2 px-3 py-2">
                  <span className="text-muted">{t.from}</span>
                  <span className="font-semibold">{placeName(preview.facilityId)} <b className="ml-1 font-mono text-crit">{Math.round(preview.waitMin)} min</b></span>
                </div>
                <div>
                  <div className="label-mono mb-1">{t.nearby}</div>
                  <ul className="divide-y divide-line rounded-lg border border-line">
                    {preview.nearby.map((n) => <li key={n.facilityId} className="flex justify-between px-3 py-1.5"><span>{placeName(n.facilityId)}</span><b className="font-mono">{Math.round(n.waitMin)} min</b></li>)}
                  </ul>
                </div>
                {preview.plan.skippedReason ? <p className="rounded-lg border border-warn/30 bg-warn/5 px-3 py-2 text-[12.5px] text-warn">{t.skipped[preview.plan.skippedReason]}</p> : (
                  <div>
                    <div className="label-mono mb-1">{t.split}</div>
                    <ul className="space-y-1">
                      {shares.map((s) => (
                        <li key={s.facilityId} className="flex items-center gap-2">
                          <span className="w-36 truncate">{placeName(s.facilityId)}</span>
                          <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-3"><i className="block h-full rounded-full bg-info" style={{ width: `${Math.round(s.share * 100)}%` }} /></span>
                          <b className="w-10 text-right font-mono">{Math.round(s.share * 100)}%</b>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <p className="flex items-center gap-2 text-[12.5px] text-ink-2"><Smartphone size={14} className="text-muted" />{sim ? t.phonesOffline : t.phones(preview.phones)}</p>
              </div>
            )}
            <div className="mt-4 flex items-center justify-end gap-2">
              {result && <span className={cx("mr-auto text-[12.5px] font-semibold", result === t.failed ? "text-crit" : "text-neon")}>{result}</span>}
              <Btn secondary onClick={onClose}>{t.close}</Btn>
              {!result && <Btn disabled={busy || !preview || !!preview.plan.skippedReason || !shares.length} onClick={() => void send()}><Send size={13} />{t.send}</Btn>}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
