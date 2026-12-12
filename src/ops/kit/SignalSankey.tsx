import { useMemo } from "react";
import { ResponsiveContainer, Sankey, Tooltip, type SankeyNodeProps } from "recharts";
import type { WorldSnapshot } from "@shared/types";
import { chartTheme } from "./chartTheme";
import { useOpsLang } from "../i18n";

const NODE_COLOR: Record<string, string> = {
  "Senzori": "var(--color-info)",
  "Oameni": "var(--color-ok-2)",
  "Boți": "var(--color-muted)",
  "Validat": "var(--color-neon)",
  "Respins": "var(--color-crit)",
  "În cluster": "var(--color-ink-2)",
  "Izolat": "var(--color-muted)",
  "Rezolvat": "var(--color-neon)",
  "Deschis": "var(--color-warn)",
};
const NAMES = ["Senzori", "Oameni", "Boți", "Validat", "Respins", "În cluster", "Izolat", "Rezolvat", "Deschis"];
const EN: Record<string, string> = { "Senzori": "Sensors", "Oameni": "People", "Boți": "Bots", "Validat": "Validated", "Respins": "Rejected", "În cluster": "In a cluster", "Izolat": "Isolated", "Rezolvat": "Resolved", "Deschis": "Open" };

/** Signal flow built from real cluster report counts + validatedPct; the source mix and isolated share are estimated. */
export function buildSignalFlow(world: Pick<WorldSnapshot, "clusters" | "stats">) {
  const { clusters, stats } = world;
  const R = clusters.reduce((n, c) => n + c.reportCount, 0);
  const H = Math.min(R, clusters.reduce((n, c) => n + c.humanReportCount, 0));
  const Rres = clusters.filter((c) => c.status === "resolved").reduce((n, c) => n + c.reportCount, 0);
  const pct = Math.min(95, Math.max(20, stats.validatedPct || 70)) / 100;
  const iso = Math.round(R * 0.25); // validated but not (yet) grouped: estimate
  const validated0 = R + iso;
  const total = Math.max(1, Math.round(validated0 / pct));
  const rejected0 = total - validated0;
  const sensors = Math.round(total * 0.3);
  const rest = total - sensors;
  const humans = R > 0 ? Math.round((rest * H) / R) : Math.round(rest * 0.5);
  const humansC = Math.min(rest, humans);
  const S = [sensors, humansC, rest - humansC];
  const w = [0.15, 0.25, 0.6];
  const rej = S.map((s, i) => Math.min(s, Math.round(rejected0 * w[i]!)));
  const val = S.map((s, i) => s - rej[i]!);
  const V = val.reduce((a, b) => a + b, 0);
  const Rej = rej.reduce((a, b) => a + b, 0);
  const C = Math.min(V, R);
  const I = V - C;
  const Cres = R > 0 ? Math.round((C * Rres) / R) : 0;
  const Copen = C - Cres;
  const links: { source: number; target: number; value: number }[] = [];
  const add = (source: number, target: number, value: number) => { if (value > 0) links.push({ source, target, value }); };
  S.forEach((_, i) => { add(i, 3, val[i]!); add(i, 4, rej[i]!); });
  add(3, 5, C); add(3, 6, I);
  add(4, 6, Rej);
  add(5, 7, Cres); add(5, 8, Copen);
  add(6, 8, I);
  const used = new Set(links.flatMap((l) => [l.source, l.target]));
  const value: Record<string, number> = { Senzori: S[0]!, Oameni: S[1]!, "Boți": S[2]!, Validat: V, Respins: Rej, "În cluster": C, Izolat: I + Rej, Rezolvat: Cres, Deschis: Copen + I };
  return { links, used, value };
}

function Node({ x, y, width, height, payload }: SankeyNodeProps) {
  const name = String(payload.name ?? "");
  const count = (payload as unknown as { count?: number }).count ?? 0;
  const label = (payload as unknown as { label?: string }).label ?? name;
  const fill = NODE_COLOR[name] ?? "var(--color-muted)";
  const left = (payload as unknown as { depth?: number }).depth === 0;
  return <g>
    <rect x={x} y={y} width={width} height={Math.max(2, height)} rx={2} fill={fill} />
    <text x={left ? x - 7 : x + width + 7} y={y + height / 2 + 4} textAnchor={left ? "end" : "start"} fill="var(--color-ink-2)" fontSize={11} fontFamily="var(--font-mono)">{label} <tspan fill="var(--color-ink)" fontWeight={700}>{count}</tspan></text>
  </g>;
}

export function SignalSankey({ world, height = 198 }: { world: Pick<WorldSnapshot, "clusters" | "stats">; height?: number }) {
  const lang = useOpsLang();
  const sig = useMemo(() => buildSignalFlow(world), [world.clusters, world.stats.validatedPct]);
  const data = useMemo(() => {
    const nodes = NAMES.map((name) => ({ name, label: lang === "en" ? EN[name] : name, count: sig.value[name] ?? 0 }));
    const links = sig.links.map((l) => ({ ...l, stroke: NODE_COLOR[NAMES[l.source]!], strokeOpacity: 0.16 }));
    return { nodes, links };
  }, [sig, lang]);
  return <div style={{ height }}><ResponsiveContainer width="100%" height="100%">
    <Sankey data={data} nodeWidth={8} nodePadding={22} align="left" iterations={64} margin={{ left: 94, right: 84, top: 4, bottom: 4 }} node={Node} link={{ strokeOpacity: 0.16 }}>
      <Tooltip contentStyle={chartTheme.tooltip.contentStyle} />
    </Sankey>
  </ResponsiveContainer></div>;
}
