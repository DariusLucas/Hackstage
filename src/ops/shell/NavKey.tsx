import type { CSSProperties, ReactNode } from "react";
import { motion, useReducedMotion, type Variants } from "motion/react";
import { NavLink } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import { BorderBeam } from "@/components/magicui/border-beam";
import { cx } from "../kit/primitives";

/**
 * Sidebar / tab-bar button for the ops dashboard: a lit "mixing desk key".
 * Idle: a dark glass keycap with a 1px top light. Hover: the key lifts and the icon does its own small move.
 * Active: the keycap fills with the section's accent, a light beam runs around the tile and a glowing
 * marker slides along the rail edge to it. Each section has its own accent; Live always uses the festival
 * accent (lime on Beach, Please!, pink on NIBIRU), and Roata gets the wheel's own colours.
 */
export type NavMotion = "pulse" | "slide" | "check" | "spin" | "alert" | "rain" | "bars" | "play";
export type NavAccent = { color: string; fill: string };

const NEON = { color: "var(--color-neon)", fill: "linear-gradient(160deg, var(--color-neon-soft), var(--color-neon))" };
export const ACCENTS: Record<string, NavAccent> = {
  "/ops": NEON,
  "/ops/simulare": { color: "var(--color-info)", fill: "linear-gradient(160deg, #8ffffa, var(--color-info))" },
  "/ops/raport": { color: "var(--color-stage-soft)", fill: "linear-gradient(160deg, #e2d0ff, var(--color-stage-soft))" },
  "/ops/roata": { color: "var(--color-stage)", fill: "conic-gradient(from 200deg, var(--color-neon), var(--color-info), var(--color-stage), #ff6ec7, var(--color-warn), var(--color-neon))" },
  "/ops/incidente": { color: "var(--color-warn)", fill: "linear-gradient(160deg, #fff3a6, var(--color-warn))" },
  "/ops/planb": { color: "var(--color-info)", fill: "linear-gradient(160deg, #8ffffa, var(--color-info))" },
  "/ops/ab": { color: "var(--color-ok-2)", fill: "linear-gradient(160deg, #e3ff9a, var(--color-ok-2))" },
  "/ops/demo": NEON,
};
export const MOTIONS: Record<string, NavMotion> = {
  "/ops": "pulse", "/ops/simulare": "slide", "/ops/raport": "check", "/ops/roata": "spin",
  "/ops/incidente": "alert", "/ops/planb": "rain", "/ops/ab": "bars", "/ops/demo": "play",
};

const iconMoves: Record<NavMotion, Variants> = {
  pulse: { rest: { scale: 1 }, hover: { scale: [1, 1.18, 1], transition: { duration: .6, repeat: Infinity } } },
  slide: { rest: { x: 0 }, hover: { x: [0, 2, -2, 0], transition: { duration: .7, repeat: Infinity } } },
  check: { rest: { rotate: 0, scale: 1 }, hover: { rotate: -10, scale: 1.12 } },
  spin: { rest: { rotate: 0 }, hover: { rotate: 360, transition: { duration: 1.1, ease: "easeInOut", repeat: Infinity } } },
  alert: { rest: { rotate: 0 }, hover: { rotate: [0, -12, 12, -8, 0], transition: { duration: .55 } } },
  rain: { rest: { y: 0 }, hover: { y: [0, 2, 0], transition: { duration: .6, repeat: Infinity } } },
  bars: { rest: { scaleY: 1 }, hover: { scaleY: [1, .8, 1.1, 1], transition: { duration: .6, repeat: Infinity } } },
  play: { rest: { x: 0 }, hover: { x: 2 } },
};

type Props = {
  to: string;
  label: string;
  title: string;
  Icon: LucideIcon;
  active: boolean;
  compact?: boolean;
  badge?: ReactNode;
  /** small "on air" dot on the key (Live while data is flowing) */
  live?: boolean;
};

const spring = { type: "spring", stiffness: 420, damping: 34 } as const;

export function NavKey({ to, label, title, Icon, active, compact = false, badge, live = false }: Props) {
  const reduce = useReducedMotion();
  const accent = ACCENTS[to] ?? NEON;
  const move = MOTIONS[to] ?? "play";
  const isWheel = move === "spin";
  const key = compact ? 34 : 40;
  const vars = { "--acc": accent.color } as CSSProperties;

  return (
    <NavLink to={to} end={to === "/ops"} title={title} aria-label={title} className="group relative block w-full outline-none" style={vars}>
      <motion.div
        initial="rest"
        animate="rest"
        whileHover={reduce ? undefined : "hover"}
        whileTap={reduce ? undefined : { scale: .95 }}
        className={cx("relative flex w-full flex-col items-center justify-center rounded-2xl transition-colors", compact ? "h-[62px] gap-1" : "h-[70px] gap-1.5", "group-focus-visible:ring-2 group-focus-visible:ring-[var(--acc)]")}
      >
        {/* sliding wash + rail marker for the active section */}
        {active && (
          <>
            <motion.span
              layoutId={compact ? "ops-key-wash-m" : "ops-key-wash"}
              transition={reduce ? { duration: 0 } : spring}
              className="absolute -z-10 overflow-hidden rounded-2xl"
              style={{ inset: compact ? "4px 8px" : 0, background: "radial-gradient(120% 90% at 50% 0%, color-mix(in srgb, var(--acc) 16%, transparent), color-mix(in srgb, var(--acc) 4%, transparent) 70%)", boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--acc) 22%, transparent)" }}
            >
              {!reduce && !compact && <BorderBeam size={46} duration={5} borderWidth={1.5} colorFrom={accent.color} colorTo="transparent" />}
            </motion.span>
            <motion.span
              layoutId={compact ? "ops-key-mark-m" : "ops-key-mark"}
              transition={reduce ? { duration: 0 } : spring}
              className={cx("absolute rounded-full", compact ? "left-1/2 top-0 h-[3px] w-7 -translate-x-1/2" : "-left-2 top-1/2 h-8 w-[3px] -translate-y-1/2")}
              style={{ background: "var(--acc)", boxShadow: "0 0 12px 1px var(--acc), 0 0 2px var(--acc)" }}
            />
          </>
        )}

        {/* the keycap */}
        <motion.span
          variants={{ rest: { y: 0 }, hover: { y: -2 } }}
          transition={spring}
          className="relative grid place-items-center rounded-[13px] transition-[box-shadow,border-color,background] duration-300"
          style={{
            width: key,
            height: key,
            border: "1px solid",
            borderColor: active ? "color-mix(in srgb, var(--acc) 70%, white 10%)" : "var(--color-line-strong)",
            background: active ? accent.fill : "linear-gradient(180deg, var(--color-surface-3), var(--color-surface))",
            boxShadow: active
              ? "0 6px 22px -6px var(--acc), inset 0 1px 0 rgb(255 255 255 / .45), inset 0 -2px 0 rgb(0 0 0 / .18)"
              : "inset 0 1px 0 rgb(200 215 255 / .08), 0 2px 0 rgb(0 0 0 / .35)",
          }}
        >
          {/* hover glow on idle keys */}
          {!active && <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ boxShadow: "0 0 0 1px color-mix(in srgb, var(--acc) 45%, transparent), 0 0 18px -6px var(--acc)" }} />}
          {/* wheel key: a small hub so the conic fill reads as a wheel */}
          {active && isWheel && <span aria-hidden className="absolute inset-[9px] rounded-full" style={{ background: "rgb(7 11 24 / .55)", boxShadow: "inset 0 0 0 1px rgb(255 255 255 / .25)" }} />}
          <motion.span
            variants={iconMoves[move]}
            animate={active && isWheel && !reduce ? { rotate: 360, transition: { duration: 6, ease: "linear", repeat: Infinity } } : undefined}
            className={cx("relative grid place-items-center transition-colors duration-200", active ? (isWheel ? "text-white" : "text-[#04120a]") : "text-muted group-hover:text-[var(--acc)]")}
          >
            <Icon size={compact ? 17 : 19} strokeWidth={active ? 2.4 : 2} />
          </motion.span>
          {live && (
            <span className="absolute -right-1 -top-1 grid h-3 w-3 place-items-center">
              {!reduce && <span className="absolute inset-0 animate-ping rounded-full bg-neon opacity-60" />}
              <span className="relative h-2 w-2 rounded-full bg-neon ring-2 ring-bg" />
            </span>
          )}
          {badge}
        </motion.span>

        <span
          className={cx("max-w-full truncate px-1 font-semibold leading-none tracking-[.02em] transition-colors duration-200", compact ? "text-[10px]" : "text-[10.5px]", active ? "text-ink" : "text-muted group-hover:text-ink-2")}
          style={active ? { textShadow: "0 0 14px color-mix(in srgb, var(--acc) 70%, transparent)" } : undefined}
        >
          {label}
        </span>
      </motion.div>
    </NavLink>
  );
}
