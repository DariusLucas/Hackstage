export const chartTheme = {
  tick: { fill: "var(--color-muted)", fontSize: 11, fontFamily: "var(--font-mono)" },
  grid: { stroke: "var(--color-line)", vertical: false },
  tooltip: { contentStyle: { background: "var(--color-surface-2)", border: "1px solid var(--color-line-strong)", borderRadius: 8, color: "var(--color-ink)", fontFamily: "var(--font-mono)" } },
  cursor: { stroke: "var(--color-neon)", strokeWidth: 1 },
} as const;
