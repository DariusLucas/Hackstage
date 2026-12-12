import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { useReducedMotion } from "motion/react";
import confetti from "canvas-confetti";
import { Disc3 } from "lucide-react";
import type { L10n, Lang } from "@shared/types";
import type { CopyKey } from "@/public/i18n";
import { playPegTick } from "@/public/wheelAudio";
import {
  TIER_STYLE,
  computeSpinTarget,
  getPrizeIcon,
  getPrizeTier,
  pegCountForSlices,
  pegIndexAtAngle,
  sampleSpinAngle,
  sliceIndexAtAngle,
  type PrizeIconKind,
  type PrizeTier,
} from "@/public/wheelConfig";

export type ArcadeWheelPrize = { id: string; name: L10n; pct: number };
export type WheelPhase = "idle" | "spinning" | "won";

export interface ArcadeWheelHandle {
  getAngle(): number;
  setAngle(deg: number): void;
  spinTo(
    targetIndex: number,
    opts?: { durationMs?: number; onComplete?: (finalDeg: number) => void },
  ): void;
}

export const FALLBACK_PLACEHOLDER_PRIZES: ArcadeWheelPrize[] = [
  { id: "fast_lane", name: { ro: "Fast Lane", en: "Fast Lane", bg: "Fast Lane", hu: "Fast Lane" }, pct: 4 },
  { id: "nibiru", name: { ro: "NIBIRU", en: "NIBIRU", bg: "NIBIRU", hu: "NIBIRU" }, pct: 3 },
  { id: "disc5", name: { ro: "5%", en: "5%", bg: "5%", hu: "5%" }, pct: 1 },
  { id: "drink", name: { ro: "Băutură −50%", en: "Drink −50%", bg: "Напитка −50%", hu: "Ital −50%" }, pct: 20 },
  { id: "stickers", name: { ro: "Stickere", en: "Stickers", bg: "Стикери", hu: "Matricák" }, pct: 30 },
  { id: "badge", name: { ro: "Legendă", en: "Legend", bg: "Легенда", hu: "Legenda" }, pct: 42 },
];

const RO_SHORT_LABELS: Record<string, string> = {
  fast_lane: "Fast Lane",
  nibiru: "NIBIRU",
  disc5: "Reducere 5%",
  drink: "Băutură −50%",
  stickers: "Sticker pack",
  badge: "Legendă",
};

export function wheelSliceLabel(id: string, text: string, lang: Lang): string {
  if (lang === "ro" && RO_SHORT_LABELS[id]) return RO_SHORT_LABELS[id];
  if (text.length <= 13) return text;
  const cut = text.slice(0, 13);
  const space = cut.lastIndexOf(" ");
  return (space > 4 ? cut.slice(0, space) : cut.trimEnd()) + "…";
}

export function tierCopyKey(tier: PrizeTier): CopyKey {
  if (tier === "legendary") return "tierLegendary";
  if (tier === "epic") return "tierEpic";
  if (tier === "rare") return "tierRare";
  if (tier === "uncommon") return "tierUncommon";
  return "tierCommon";
}

function formatPct(pct: number): string {
  if (pct >= 1) return `${Math.round(pct * 10) / 10}%`;
  return `${pct.toFixed(1)}%`;
}

function polar(cx: number, cy: number, r: number, deg: number): readonly [number, number] {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function wedgePath(cx: number, cy: number, r: number, a0Deg: number, a1Deg: number): string {
  const span = a1Deg - a0Deg;
  if (span >= 359.99) {
    return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx} ${cy + r} A ${r} ${r} 0 1 1 ${cx} ${cy - r} Z`;
  }
  const [x0, y0] = polar(cx, cy, r, a0Deg);
  const [x1, y1] = polar(cx, cy, r, a1Deg);
  return `M ${cx} ${cy} L ${x0} ${y0} A ${r} ${r} 0 ${span > 180 ? 1 : 0} 1 ${x1} ${y1} Z`;
}

export function SvgPrizeGlyph({ kind, stroke }: { kind: PrizeIconKind; stroke: string }) {
  if (kind === "crown") {
    return (
      <path
        d="M-7 5 L-8 -3 L-3.5 1 L0 -6 L3.5 1 L8 -3 L7 5 Z"
        fill="none"
        stroke={stroke}
        strokeWidth="1.75"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    );
  }
  if (kind === "ticket") {
    return (
      <g fill="none" stroke={stroke} strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
        <path d="M-8 -4 H8 V-1.2 A1.5 1.5 0 0 0 8 1.8 V4 H-8 V1.8 A1.5 1.5 0 0 0 -8 -1.2 Z" />
        <line x1="-2.5" y1="-3.5" x2="-2.5" y2="3.5" strokeDasharray="1.5 1.5" />
      </g>
    );
  }
  if (kind === "percent") {
    return (
      <g fill="none" stroke={stroke} strokeWidth="1.75" strokeLinecap="round">
        <line x1="-5" y1="5" x2="5" y2="-5" />
        <circle cx="-4" cy="-3.5" r="1.8" />
        <circle cx="4" cy="3.5" r="1.8" />
      </g>
    );
  }
  if (kind === "drink") {
    return (
      <g fill="none" stroke={stroke} strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
        <path d="M-5 -4 H5 L3.8 6 H-3.8 Z" />
        <path d="M1 -4 L3.5 -7.5" />
      </g>
    );
  }
  if (kind === "sparkles") {
    return (
      <path
        d="M0 -7 L1.7 -1.7 L7 0 L1.7 1.7 L0 7 L-1.7 1.7 L-7 0 L-1.7 -1.7 Z"
        fill="none"
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    );
  }
  return (
    <g fill="none" stroke={stroke} strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="0" cy="-1.5" r="4.5" />
      <path d="M-2.5 2.6 L-3.5 7 L0 5.4 L3.5 7 L2.5 2.6" />
    </g>
  );
}

export function fireWinConfetti(tier: PrizeTier, reduce: boolean | null): void {
  if (reduce) return;
  const colors = TIER_STYLE[tier].confetti;
  const highTier = tier === "legendary" || tier === "epic";
  void confetti({
    particleCount: highTier ? 120 : 80,
    spread: 88,
    startVelocity: 40,
    origin: { y: 0.56 },
    colors,
  });
  window.setTimeout(() => {
    void confetti({ particleCount: highTier ? 52 : 30, angle: 62, spread: 60, origin: { x: 0.08, y: 0.68 }, colors });
    void confetti({ particleCount: highTier ? 52 : 30, angle: 118, spread: 60, origin: { x: 0.92, y: 0.68 }, colors });
  }, 150);
  if (highTier) {
    window.setTimeout(() => {
      void confetti({
        particleCount: 50,
        spread: 115,
        shapes: ["star"],
        scalar: 1.25,
        origin: { y: 0.45 },
        colors: ["#ffd60a", "#ff3df0", "#ffffff"],
      });
    }, 310);
  }
}

export interface ArcadeWheelProps {
  idPrefix: string;
  prizes: ArcadeWheelPrize[];
  lang: Lang;
  phase: WheelPhase;
  winningIndex?: number | null;
  shockwaveKey?: number;
  idleSpin?: boolean;
  soundEnabled?: boolean;
  hapticsEnabled?: boolean;
  centerMode?: "spin" | "brand";
  canSpin?: boolean;
  busy?: boolean;
  spinLabel?: string;
  initialAngle?: number;
  sizeClassName?: string;
  onSpinClick?: () => void;
  onActiveSliceChange?: (index: number) => void;
}

export const ArcadeWheel = forwardRef<ArcadeWheelHandle, ArcadeWheelProps>(function ArcadeWheel(
  {
    idPrefix,
    prizes,
    lang,
    phase,
    winningIndex = null,
    shockwaveKey = 0,
    idleSpin = true,
    soundEnabled = true,
    hapticsEnabled = true,
    centerMode = "spin",
    canSpin = false,
    busy = false,
    spinLabel = "SPIN",
    initialAngle = 0,
    sizeClassName = "max-w-[350px]",
    onSpinClick,
    onActiveSliceChange,
  },
  ref,
) {
  const reduce = useReducedMotion();
  const displayPrizes = prizes.length > 0 ? prizes : FALLBACK_PLACEHOLDER_PRIZES;

  const rotorRef = useRef<SVGSVGElement | null>(null);
  const flapperRef = useRef<HTMLDivElement | null>(null);
  const rotationRef = useRef(initialAngle);
  const idleRafRef = useRef<number | null>(null);
  const spinRafRef = useRef<number | null>(null);
  const spinActiveRef = useRef(false);

  const prizesRef = useRef(displayPrizes);
  prizesRef.current = displayPrizes;
  const reduceRef = useRef(reduce);
  reduceRef.current = reduce;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const hapticsEnabledRef = useRef(hapticsEnabled);
  hapticsEnabledRef.current = hapticsEnabled;
  const onActiveSliceRef = useRef(onActiveSliceChange);
  onActiveSliceRef.current = onActiveSliceChange;

  const cx = 170;
  const cy = 170;
  const rWheel = 148;

  const slices = useMemo(() => {
    const count = Math.max(1, displayPrizes.length);
    const span = 360 / count;
    return displayPrizes.map((p, i) => {
      const a0 = i * span;
      const a1 = (i + 1) * span;
      const centerOffset = a0 + span / 2;
      const d = wedgePath(cx, cy, rWheel, a0, a1);
      const flip = centerOffset > 180;
      const tier = getPrizeTier(p);
      const icon = getPrizeIcon(p.id);
      return { p, i, span, centerOffset, d, flip, tier, icon, style: TIER_STYLE[tier] };
    });
  }, [displayPrizes]);

  const pegCount = pegCountForSlices(displayPrizes.length);

  // Sync initial angle cleanly before browser paint so transitions never flicker at 0deg.
  useLayoutEffect(() => {
    if (rotorRef.current) {
      rotorRef.current.style.transform = `translateZ(1px) rotate(${rotationRef.current.toFixed(3)}deg)`;
    }
    if (flapperRef.current) {
      flapperRef.current.style.transform = "rotate(0deg)";
    }
  }, []);

  useEffect(() => {
    return () => {
      if (idleRafRef.current !== null) cancelAnimationFrame(idleRafRef.current);
      if (spinRafRef.current !== null) cancelAnimationFrame(spinRafRef.current);
    };
  }, []);

  // Gentle 14 deg/s ambient showcase drift whenever idle.
  useEffect(() => {
    if (phase !== "idle" || !idleSpin || reduce || spinActiveRef.current) {
      if (idleRafRef.current !== null) {
        cancelAnimationFrame(idleRafRef.current);
        idleRafRef.current = null;
      }
      return;
    }

    let prevTime = performance.now();
    let lastSlice = sliceIndexAtAngle(rotationRef.current, prizesRef.current.length);
    onActiveSliceRef.current?.(lastSlice);

    const stepIdle = (now: number) => {
      if (spinActiveRef.current) {
        idleRafRef.current = null;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;
      const next = rotationRef.current + 14 * dt;
      rotationRef.current = next;
      if (rotorRef.current) {
        rotorRef.current.style.transform = `translateZ(1px) rotate(${next.toFixed(3)}deg)`;
      }
      const sIdx = sliceIndexAtAngle(next, prizesRef.current.length);
      if (sIdx !== lastSlice) {
        lastSlice = sIdx;
        onActiveSliceRef.current?.(sIdx);
      }
      idleRafRef.current = requestAnimationFrame(stepIdle);
    };

    idleRafRef.current = requestAnimationFrame(stepIdle);
    return () => {
      if (idleRafRef.current !== null) {
        cancelAnimationFrame(idleRafRef.current);
        idleRafRef.current = null;
      }
    };
  }, [phase, idleSpin, reduce]);

  useImperativeHandle(
    ref,
    () => ({
      getAngle: () => rotationRef.current,
      setAngle: (deg: number) => {
        rotationRef.current = deg;
        if (rotorRef.current) {
          rotorRef.current.style.transform = `translateZ(1px) rotate(${deg.toFixed(3)}deg)`;
        }
        if (flapperRef.current) {
          flapperRef.current.style.transform = "rotate(0deg)";
        }
        onActiveSliceRef.current?.(sliceIndexAtAngle(deg, prizesRef.current.length));
      },
      spinTo: (targetIndex, opts) => {
        if (idleRafRef.current !== null) {
          cancelAnimationFrame(idleRafRef.current);
          idleRafRef.current = null;
        }
        if (spinRafRef.current !== null) {
          cancelAnimationFrame(spinRafRef.current);
          spinRafRef.current = null;
        }

        const currentList = prizesRef.current;
        const count = Math.max(1, currentList.length);
        const startDeg = rotationRef.current;
        const finalDeg = computeSpinTarget(startDeg, targetIndex, count);
        const durationMs = opts?.durationMs ?? 5400;

        if (reduceRef.current || durationMs <= 0) {
          spinActiveRef.current = false;
          rotationRef.current = finalDeg;
          if (rotorRef.current) {
            rotorRef.current.style.transform = `translateZ(1px) rotate(${finalDeg.toFixed(3)}deg)`;
          }
          if (flapperRef.current) flapperRef.current.style.transform = "rotate(0deg)";
          onActiveSliceRef.current?.(sliceIndexAtAngle(finalDeg, count));
          opts?.onComplete?.(finalDeg);
          return;
        }

        spinActiveRef.current = true;
        const totalPegs = pegCountForSlices(count);
        let startTime: number | null = null;
        let lastFrameTime = performance.now();
        let prevDeg = startDeg;
        let prevPeg = pegIndexAtAngle(startDeg, totalPegs);
        let lastTickSoundAt = 0;
        let lastHapticAt = 0;
        let flapperAngle = 0;
        let flapperVel = 0;
        let curSlice = sliceIndexAtAngle(startDeg, count);
        onActiveSliceRef.current?.(curSlice);

        const stepSpin = (now: number) => {
          if (startTime === null) startTime = now;
          const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
          lastFrameTime = now;
          const p = Math.min(1, (now - startTime) / durationMs);
          const deg = sampleSpinAngle(startDeg, finalDeg, p);

          if (rotorRef.current) {
            rotorRef.current.style.transform = `translateZ(1px) rotate(${deg.toFixed(3)}deg)`;
          }

          const peg = pegIndexAtAngle(deg, totalPegs);
          if (peg !== prevPeg) {
            const dir = deg >= prevDeg ? 1 : -1;
            const speedNorm = Math.min(1, Math.abs(deg - prevDeg) / 14);
            flapperAngle = dir > 0 ? Math.max(-44, flapperAngle - (18 + speedNorm * 20)) : Math.min(28, flapperAngle + 12);
            flapperVel = dir > 0 ? -120 : 80;
            if (now - lastTickSoundAt >= 26) {
              lastTickSoundAt = now;
              if (soundEnabledRef.current) {
                const activePrize = currentList[curSlice];
                const activeTier = activePrize ? getPrizeTier(activePrize) : "common";
                playPegTick(speedNorm, activeTier === "legendary" || activeTier === "epic");
              }
              if (hapticsEnabledRef.current && now - lastHapticAt > 75 && speedNorm < 0.38) {
                lastHapticAt = now;
                navigator.vibrate?.(6);
              }
            }
            prevPeg = peg;
          }

          const acc = -360 * flapperAngle - 22 * flapperVel;
          flapperVel += acc * dt;
          flapperAngle += flapperVel * dt;
          if (flapperRef.current) {
            flapperRef.current.style.transform = `rotate(${flapperAngle.toFixed(2)}deg)`;
          }

          const nextSlice = sliceIndexAtAngle(deg, count);
          if (nextSlice !== curSlice) {
            curSlice = nextSlice;
            onActiveSliceRef.current?.(nextSlice);
          }
          prevDeg = deg;

          if (p < 1) {
            spinRafRef.current = requestAnimationFrame(stepSpin);
            return;
          }

          spinRafRef.current = null;
          spinActiveRef.current = false;
          rotationRef.current = finalDeg;
          if (rotorRef.current) {
            rotorRef.current.style.transform = `translateZ(1px) rotate(${finalDeg.toFixed(3)}deg)`;
          }
          if (flapperRef.current) flapperRef.current.style.transform = "rotate(0deg)";
          onActiveSliceRef.current?.(sliceIndexAtAngle(finalDeg, count));
          opts?.onComplete?.(finalDeg);
        };

        spinRafRef.current = requestAnimationFrame(stepSpin);
      },
    }),
    [],
  );

  const curIdx = sliceIndexAtAngle(rotationRef.current, slices.length);
  const highlightSlice =
    phase === "won" && winningIndex !== null && slices[winningIndex]
      ? slices[winningIndex]!
      : (slices[curIdx] ?? slices[0]!);
  const highlightStyle = highlightSlice.style;

  const rimMetalId = `${idPrefix}-rim-metal`;
  const glossId = `${idPrefix}-gloss-sheen`;
  const pegId = `${idPrefix}-peg-metal`;
  const flapperId = `${idPrefix}-flapper-grad`;
  const readyButton = centerMode === "spin" && canSpin && !busy;

  return (
    <div className={`relative mx-auto aspect-square w-full ${sizeClassName}`} style={{ perspective: 900 }}>
      {/* Tier-reactive ambient glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-[-12%] rounded-full blur-2xl transition-all duration-300"
        style={{
          background: `radial-gradient(closest-side, ${highlightStyle.glow}, transparent 72%)`,
          opacity: phase === "spinning" || phase === "won" ? 0.92 : readyButton ? 0.65 : 0.45,
          transform: phase === "won" ? "scale(1.08)" : "scale(1)",
        }}
      />

      {/* Double shockwave rings on win lock */}
      {!reduce && shockwaveKey > 0 && phase === "won" && (
        <>
          <div
            key={`sw1-${shockwaveKey}`}
            aria-hidden
            className="pointer-events-none absolute inset-[5%] rounded-full border-2"
            style={{
              borderColor: highlightStyle.accent,
              boxShadow: `0 0 28px ${highlightStyle.glow}`,
              animation: "wheel-shockwave 700ms cubic-bezier(0.16, 1, 0.3, 1) forwards",
            }}
          />
          <div
            key={`sw2-${shockwaveKey}`}
            aria-hidden
            className="pointer-events-none absolute inset-[2%] rounded-full border opacity-0"
            style={{
              borderColor: "#ffffff",
              animation: "wheel-shockwave 920ms cubic-bezier(0.16, 1, 0.3, 1) 110ms forwards",
            }}
          />
        </>
      )}

      {/* Shared 3D tilted wheel assembly */}
      <div
        className="relative h-full w-full"
        style={{
          transform: reduce ? undefined : "rotateX(9deg)",
          transformStyle: "preserve-3d",
        }}
      >
        {/* Layer 1: Metallic cabinet & 24 chasing marquee LEDs */}
        <svg
          viewBox="0 0 340 340"
          className="absolute inset-0 h-full w-full"
          style={{ transform: "translateZ(0px)" }}
          aria-hidden
        >
          <defs>
            <linearGradient id={rimMetalId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="var(--color-chrome-light)" stopOpacity="0.45" />
              <stop offset="45%" stopColor="var(--color-chrome-dark)" />
              <stop offset="100%" stopColor="var(--color-bg-deep)" />
            </linearGradient>
          </defs>
          <circle
            cx={cx}
            cy={cy}
            r={167}
            fill={`url(#${rimMetalId})`}
            stroke="var(--color-chrome-light)"
            strokeOpacity="0.24"
            strokeWidth="1.5"
          />
          <circle cx={cx} cy={cy} r={153} fill="var(--color-bg-deep)" stroke="var(--color-stage)" strokeOpacity="0.55" strokeWidth="2" />
          {Array.from({ length: 24 }, (_, k) => {
            const [bx, by] = polar(cx, cy, 160, k * 15);
            const bulbColor =
              phase === "won"
                ? highlightStyle.accent
                : phase === "spinning"
                  ? k % 2
                    ? highlightStyle.accent
                    : "var(--color-neon)"
                  : k % 2
                    ? "var(--color-tier-legendary)"
                    : "var(--color-neon)";
            const pulseAnim = reduce
              ? undefined
              : phase === "won"
                ? "wheel-bulb-pulse 0.28s ease-in-out infinite"
                : phase === "spinning"
                  ? `wheel-bulb-pulse 0.36s linear ${(k * 0.03).toFixed(2)}s infinite`
                  : `wheel-bulb-pulse 1.6s ease-in-out ${k % 2 ? "0.8s" : "0s"} infinite`;
            return (
              <g key={k}>
                <circle cx={bx} cy={by} r={3.8} fill="#060913" />
                <circle cx={bx} cy={by} r={2.8} fill={bulbColor} style={{ animation: pulseAnim }} />
                <circle cx={bx - 0.6} cy={by - 0.7} r={0.9} fill="#ffffff" opacity="0.85" />
              </g>
            );
          })}
        </svg>

        {/* Layer 2: Imperatively animated rotor (60/120fps rAF transform) */}
        <svg
          ref={rotorRef}
          viewBox="0 0 340 340"
          className="absolute inset-0 h-full w-full will-change-transform"
          style={{ transformOrigin: "50% 50%" }}
        >
          <defs>
            {slices.map((s) => (
              <radialGradient key={s.i} id={`${idPrefix}-slice-grad-${s.i}`} cx="50%" cy="50%" r="54%">
                <stop offset="16%" stopColor={s.style.gradTo} />
                <stop offset="68%" stopColor={s.style.gradFrom} />
                <stop offset="100%" stopColor={s.style.gradTo} />
              </radialGradient>
            ))}
            <linearGradient id={glossId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
              <stop offset="48%" stopColor="#ffffff" stopOpacity="0.04" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.18" />
            </linearGradient>
            <radialGradient id={pegId} cx="35%" cy="30%" r="65%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="45%" stopColor="var(--color-chrome-light)" />
              <stop offset="100%" stopColor="var(--color-chrome-dark)" />
            </radialGradient>
          </defs>

          {slices.map(({ p, i, d, span, centerOffset, flip, tier, icon, style }) => {
            const isWinner = phase === "won" && winningIndex === i;
            const isHot = tier === "legendary" || tier === "epic";
            const haloStroke =
              style.text === "#090d1a" || style.text === "#071428" || style.text === "#04160b"
                ? "rgb(255 255 255 / 0.35)"
                : "rgb(5 8 20 / 0.72)";
            return (
              <g key={`${p.id}-${i}`}>
                <path
                  d={d}
                  fill={`url(#${idPrefix}-slice-grad-${i})`}
                  stroke={isWinner ? "#ffffff" : "rgb(255 255 255 / 0.34)"}
                  strokeWidth={isWinner ? 3 : 1.25}
                />
                {isHot && <path d={d} fill="none" stroke={style.accent} strokeOpacity="0.6" strokeWidth="2.5" />}
                <g transform={`rotate(${centerOffset}, ${cx}, ${cy}) translate(${cx}, 46)`}>
                  <circle cx="0" cy="0" r="10.5" fill="rgb(6 9 19 / 0.38)" stroke={style.text} strokeOpacity="0.32" strokeWidth="1" />
                  <SvgPrizeGlyph kind={icon} stroke={style.text} />
                </g>
                {span >= 18 && (
                  <g transform={`rotate(${flip ? centerOffset + 90 : centerOffset - 90}, ${cx}, ${cy})`}>
                    <text
                      x={flip ? 62 : 278}
                      y={cy - 2}
                      fill={style.text}
                      stroke={haloStroke}
                      strokeWidth="2.4"
                      paintOrder="stroke"
                      fontSize="10.5"
                      fontWeight="800"
                      letterSpacing="0.01em"
                      textAnchor={flip ? "start" : "end"}
                    >
                      {wheelSliceLabel(p.id, p.name[lang], lang)}
                    </text>
                    <text
                      x={flip ? 62 : 278}
                      y={cy + 9}
                      fill={style.text}
                      opacity="0.88"
                      fontSize="7.8"
                      fontWeight="700"
                      fontFamily="var(--font-mono)"
                      textAnchor={flip ? "start" : "end"}
                    >
                      {formatPct(p.pct)}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          <circle cx={cx} cy={cy} r={rWheel} fill={`url(#${glossId})`} pointerEvents="none" />

          {Array.from({ length: pegCount }, (_, k) => {
            const [px, py] = polar(cx, cy, rWheel - 2, k * (360 / pegCount));
            return (
              <g key={k}>
                <circle cx={px} cy={py + 0.8} r={3.6} fill="rgb(0 0 0 / 0.55)" />
                <circle cx={px} cy={py} r={3.1} fill={`url(#${pegId})`} stroke="var(--color-bg-deep)" strokeWidth="0.7" />
              </g>
            );
          })}
        </svg>

        {/* Layer 3: Center medallion (interactive SPIN for players, PULSE emblem for organizers) */}
        {centerMode === "spin" ? (
          <button
            type="button"
            onClick={onSpinClick}
            disabled={!readyButton}
            aria-label={spinLabel}
            className="group absolute left-1/2 top-1/2 z-10 grid h-[74px] w-[74px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full disabled:cursor-default"
            style={{ transform: "translateZ(4px)" }}
          >
            <span
              className="grid h-full w-full place-items-center rounded-full border-2 border-[var(--color-chrome-light)]/50 bg-[radial-gradient(circle_at_35%_28%,var(--color-chrome-light),var(--color-chrome-dark)_65%)] p-[4px] shadow-[0_8px_22px_rgb(0_0_0_/_0.65)] transition-transform group-hover:scale-105 group-active:scale-95"
              style={{ animation: !reduce && readyButton ? "wheel-float 2.2s ease-in-out infinite" : undefined }}
            >
              <span
                className={`grid h-full w-full place-items-center rounded-full border font-display text-sm tracking-wider transition-all ${
                  readyButton
                    ? "border-white/50 bg-neon text-on-neon shadow-[0_0_20px_var(--color-neon)]"
                    : "border-line-strong bg-surface-2 text-ink-2"
                }`}
              >
                {busy ? <Disc3 size={22} className="animate-spin text-neon" /> : <span className="leading-none">SPIN</span>}
              </span>
            </span>
          </button>
        ) : (
          <div
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-1/2 z-10 grid h-[68px] w-[68px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full"
            style={{ transform: "translateZ(4px)" }}
          >
            <span className="grid h-full w-full place-items-center rounded-full border-2 border-[var(--color-chrome-light)]/45 bg-[radial-gradient(circle_at_35%_28%,var(--color-chrome-light),var(--color-chrome-dark)_65%)] p-[4px] shadow-[0_8px_20px_rgb(0_0_0_/_0.6)]">
              <span className="grid h-full w-full place-items-center rounded-full border border-line-strong bg-surface-2 font-display text-xs tracking-widest text-neon">
                PULSE
              </span>
            </span>
          </div>
        )}

        {/* Layer 4: Spring-loaded top flapper pointer */}
        <div
          className="pointer-events-none absolute left-1/2 top-[-12px] z-20 -translate-x-1/2"
          style={{ transform: "translateZ(6px)" }}
        >
          <div ref={flapperRef} style={{ transformOrigin: "21px 14px", willChange: "transform" }}>
            <svg width="42" height="48" viewBox="0 0 42 48" className="drop-shadow-[0_4px_10px_rgb(0_0_0_/_0.75)]">
              <defs>
                <linearGradient id={flapperId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-chrome-light)" />
                  <stop offset="40%" stopColor="var(--color-tier-legendary)" />
                  <stop offset="100%" stopColor="var(--color-neon)" />
                </linearGradient>
              </defs>
              <path
                d="M21 46 L7 14 C7 6 13 2 21 2 C29 2 35 6 35 14 Z"
                fill={`url(#${flapperId})`}
                stroke="var(--color-bg-deep)"
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
              <circle cx="21" cy="14" r="6" fill="var(--color-chrome-dark)" stroke="var(--color-chrome-light)" strokeWidth="1.5" />
              <circle cx="21" cy="14" r="2.2" fill="var(--color-neon)" />
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
});
