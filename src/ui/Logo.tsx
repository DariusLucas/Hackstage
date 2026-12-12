/**
 * PULSE wordmark: condensed display type + an ECG line that cuts through the letters.
 * The ECG spike sits between "PUL" and "SE". `animated` redraws the line once on mount.
 */
type Props = { size?: number; animated?: boolean; className?: string; mono?: boolean; ecg?: boolean; glow?: boolean };

export function Logo({ size = 32, animated = false, className = "", mono = false, ecg = false, glow = false }: Props) {
  const stroke = mono ? "currentColor" : "var(--color-neon)";
  // Below 40px the ECG overlay reads as a strikethrough: use the square mark + clean wordmark instead.
  // `ecg` forces the full wordmark at any size (ops rail / top bar).
  if (size < 40 && !ecg) {
    return (
      <span className={`inline-flex items-center gap-2 select-none ${className}`} aria-label="Pulse" role="img">
        <PulseMark size={Math.round(size * 1.1)} />
        <span className="display" style={{ fontSize: size, lineHeight: 1, letterSpacing: "0.03em" }} aria-hidden="true">
          PULSE
        </span>
      </span>
    );
  }
  return (
    <span
      className={`relative inline-flex items-center select-none ${className}`}
      style={{ height: size, fontSize: size }}
      aria-label="Pulse"
      role="img"
    >
      <span className="display" style={{ fontSize: size, lineHeight: 1, letterSpacing: "0.02em" }}>
        PULSE
      </span>
      <svg
        viewBox="0 0 120 40"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
        style={glow ? { filter: "drop-shadow(0 0 3px var(--color-neon))" } : undefined}
        aria-hidden="true"
      >
        <path
          d="M0 22 H44 L50 22 L55 6 L61 36 L66 14 L70 22 H120"
          fill="none"
          stroke={stroke}
          strokeWidth={size < 40 ? 1.8 : 2.4}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          style={
            animated
              ? ({ strokeDasharray: 200, ["--ecg-len" as string]: 200, animation: "ecg-draw 1.2s var(--ease-out-expo) both" } as React.CSSProperties)
              : undefined
          }
        />
      </svg>
    </span>
  );
}

/** Square app mark (used for favicon / lock-screen notification icon). */
export function PulseMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="10" fill="#081631" />
      <path d="M5 22 H14 L17 22 L20 9 L24 31 L27 17 L29 22 H35" fill="none" stroke="var(--color-neon)" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
