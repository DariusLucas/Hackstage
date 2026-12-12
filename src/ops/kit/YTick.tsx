/** Single-line category tick for horizontal bar charts (never wraps). */
export const singleLineYTick = (p: { x?: string | number; y?: string | number; payload?: { value?: unknown } }) =>
  <text x={Number(p.x) - 4} y={Number(p.y)} dy={4} textAnchor="end" fill="var(--color-ink-2)" fontSize={11} fontFamily="var(--font-mono)">{String(p.payload?.value ?? "")}</text>;
