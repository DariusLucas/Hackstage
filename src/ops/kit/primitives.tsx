import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { FACILITIES } from "@shared/venue";
export const tone = (n: number) => n >= 20 ? "var(--color-crit)" : n >= 14 ? "var(--color-hot)" : n >= 8 ? "var(--color-warn)" : n >= 4 ? "var(--color-ok-2)" : "var(--color-ok)";
// For charts/tables: neutral when fine, colour only once it matters (>= 8 min). The map keeps the full ramp.
export const calmTone = (n: number) => n >= 20 ? "var(--color-crit)" : n >= 14 ? "var(--color-hot)" : n >= 8 ? "var(--color-warn)" : n >= 4 ? "color-mix(in srgb, var(--color-ok-2) 35%, var(--color-surface-3))" : "var(--color-surface-3)";
export const heatGradient = (n:number) => n >= 20 ? "url(#heat-crit)" : n >= 14 ? "url(#heat-hot)" : n >= 8 ? "url(#heat-warn)" : n >= 4 ? "url(#heat-ok-2)" : "url(#heat-ok)";
export const sev = ["", "SCĂZUT", "MEDIU", "RIDICAT", "CRITIC"];
export const cx = (...v: (string | false | undefined)[]) => v.filter(Boolean).join(" ");
// Panel: sea-ink hull, hairline border, a faint top light (see .panel). Panels separate content; they are not decoration.
export const Card = ({ children, className = "" }: { children: ReactNode; className?: string }) => <section className={cx("panel rounded-xl border border-line p-4", className)}>{children}</section>;
// Instrument-style label (mono, quiet). See .label-mono in tokens.css.
export const Eyebrow = ({ children }: { children: React.ReactNode }) => <div className="label-mono">{children}</div>;
export const AnimatedValue = ({ children }: { children: React.ReactNode }) => {
  const reduceMotion = useReducedMotion();
  return <motion.span key={String(children)} initial={reduceMotion ? false : { opacity: .55, y: 3 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : .22 }} className="inline-block tabular-nums">{children}</motion.span>;
};
export const Btn = ({ children, onClick, secondary = false, disabled = false, className = "" }: { children: React.ReactNode; onClick?: () => void; secondary?: boolean; disabled?: boolean; className?: string }) => <button disabled={disabled} onClick={onClick} className={cx("inline-flex min-h-9 items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold transition active:scale-[.97] disabled:cursor-not-allowed disabled:opacity-40", secondary ? "border border-line-strong bg-surface-2/40 text-ink-2 hover:border-ink-2 hover:text-ink" : "bg-neon text-on-neon hover:bg-neon-soft hover:shadow-[0_0_24px_-6px_var(--color-neon)]", className)}>{children}</button>;
export const facilityName = (id: string) => FACILITIES.find(f => f.id === id)?.short ?? id;
