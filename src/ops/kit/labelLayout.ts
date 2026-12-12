/** Collision-free layout for short text labels hanging off vertical markers (e.g. artist names on a time axis). */
export const LABEL_CHAR_W = 7.4; // approx. px per character of 11px mono text

export type LabelInput = { key: string; x: number; text: string };
export type PlacedLabel = { key: string; x: number; row: number; text: string; full: string; anchor: "start" | "end"; truncated: boolean };

type Slot = PlacedLabel & { a: number; b: number };
const textWidth = (text: string) => text.length * LABEL_CHAR_W;
const ellipsize = (text: string, maxPx: number) => {
  const chars = Math.floor(maxPx / LABEL_CHAR_W);
  if (chars >= text.length) return text;
  return chars < 2 ? "…" : `${text.slice(0, chars - 1).trimEnd()}…`;
};
const overlaps = (a: Slot, lo: number, hi: number, gap: number) => a.a < hi + gap && lo < a.b + gap;

/**
 * Assign every label to the first of `rows` stacked rows where it does not overlap another label.
 * Labels start at their marker (anchor "start") and flip to anchor "end" near the right edge.
 * When no row is free, earlier labels are truncated with an ellipsis; `full` always keeps the original for a <title>.
 */
export function layoutLabels(items: LabelInput[], opts: { width: number; rows?: number; gap?: number; pad?: number }): PlacedLabel[] {
  const rows = opts.rows ?? 3, gap = opts.gap ?? 12, pad = opts.pad ?? 4;
  const placed: Slot[] = [];
  for (const item of [...items].sort((p, q) => p.x - q.x)) {
    let w = textWidth(item.text);
    const anchor: "start" | "end" = item.x + pad + w > opts.width ? "end" : "start";
    const bounds = () => anchor === "start" ? [item.x + pad, item.x + pad + w] as const : [item.x - pad - w, item.x - pad] as const;
    const make = (row: number, text: string, truncated: boolean): Slot => {
      const [a, b] = bounds();
      return { key: item.key, x: item.x, row, text, full: item.text, anchor, truncated, a, b };
    };
    let [lo, hi] = bounds();
    const free = Array.from({ length: rows }, (_, r) => r).find((r) => !placed.some((p) => p.row === r && overlaps(p, lo, hi, gap)));
    if (free !== undefined) { placed.push(make(free, item.text, false)); continue; }
    // no free row: shorten the blockers (start-anchored labels to the left) so that this label fits
    let best: { row: number; cost: number; blockers: Slot[] } | undefined;
    for (let r = 0; r < rows; r++) {
      const blockers = placed.filter((p) => p.row === r && overlaps(p, lo, hi, gap));
      const ok = anchor === "start" && blockers.every((p) => p.anchor === "start" && lo - gap - p.a >= 3 * LABEL_CHAR_W);
      if (!ok) continue;
      const cost = blockers.reduce((n, p) => n + Math.max(0, Math.ceil((p.b - (lo - gap)) / LABEL_CHAR_W)), 0);
      if (!best || cost < best.cost) best = { row: r, cost, blockers };
    }
    if (best) {
      for (const p of best.blockers) {
        p.text = ellipsize(p.full, lo - gap - p.a);
        p.truncated = true;
        p.b = p.a + textWidth(p.text);
      }
      placed.push(make(best.row, item.text, false));
      continue;
    }
    // last resort: squeeze this label into the least crowded row (clipped to the space right of the last label)
    const row = rows - 1;
    const last = Math.max(-Infinity, ...placed.filter((p) => p.row === row).map((p) => p.b));
    const room = anchor === "start" ? opts.width - Math.max(lo, last + gap) : item.x - pad - Math.max(0, last + gap);
    w = Math.max(LABEL_CHAR_W, Math.min(w, room));
    const text = ellipsize(item.text, w);
    w = textWidth(text);
    [lo, hi] = bounds();
    placed.push({ ...make(row, text, true), a: lo, b: hi });
  }
  return placed.map(({ a: _a, b: _b, ...rest }) => rest);
}
