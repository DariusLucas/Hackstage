import { useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { X } from "lucide-react";
import { formatClock } from "@shared/time";
import { FACILITIES } from "@shared/venue";
import type { IncidentCluster } from "@shared/types";
import { useOpsPulse } from "../data";
import { Card, cx, Eyebrow, facilityName, calmTone } from "../kit/primitives";
import { IncidentCard } from "./IncidentCard";
import { CountUp } from "../kit/CountUp";
import { chartTheme } from "../kit/chartTheme";
import { singleLineYTick } from "../kit/YTick";
import { SignalSankey } from "../kit/SignalSankey";

const kindRo: Record<string, string> = { queue: "Coadă", access: "Acces", safety: "Siguranță", cleanliness: "Curățenie" };
const statusRo: Record<string, string> = { open: "Deschis", assigned: "Alocat", resolved: "Rezolvat" };
const severityColor = (s: number) => `var(--color-${s >= 4 ? "crit" : s === 3 ? "hot" : s === 2 ? "warn" : "ok-2"})`;
const Pill = ({ children, color = "var(--color-ink-2)" }: { children: ReactNode; color?: string }) => (
  <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-[10.5px] uppercase tracking-[.03em] text-ink-2">
    <i className="inline-block h-[7px] w-[7px] rounded-[1px]" style={{ background: color }} />
    {children}
  </span>
);

export function Incidents({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
  const [filter, setFilter] = useState("toate");
  const [tab, setTab] = useState<"register" | "analytics">("register");
  const [selectedId, setSelectedId] = useState<string | null | undefined>(undefined);
  const reduce = useReducedMotion();
  const world = pulse.world!;
  const all = world.clusters;
  const list = all.filter((c) => filter === "toate" || (filter === "deschise" ? c.status !== "resolved" : filter === "rezolvate" ? c.status === "resolved" : c.kind === filter));
  const open = all.filter((c) => c.status !== "resolved").length;
  const resolved = all.length - open;
  const median = world.stats.medianResolveMin;

  const active = selectedId === null ? null : (list.find((c) => c.id === selectedId) ?? (selectedId === undefined ? (list.find((c) => c.status !== "resolved") ?? list[0] ?? null) : null));

  const facilityData = useMemo(
    () => FACILITIES.map((f) => ({ name: f.short, count: all.filter((c) => c.facilityId === f.id).length, wait: world.facilities.find((x) => x.id === f.id)?.waitMin ?? 0 })).filter((x) => x.count).sort((a, b) => b.count - a.count || b.wait - a.wait).slice(0, 7),
    [all, world.facilities],
  );
  const duration = (c: IncidentCluster) => c.status === "resolved" ? Math.max(0, (c.resolvedAt ?? c.openedAt) - c.openedAt) : Math.max(0, world.clock.t - c.openedAt);
  const buckets = [
    { range: "0–5", value: all.filter((c) => duration(c) <= 5).length },
    { range: "6–10", value: all.filter((c) => duration(c) > 5 && duration(c) <= 10).length },
    { range: "11–20", value: all.filter((c) => duration(c) > 10 && duration(c) <= 20).length },
    { range: "20+", value: all.filter((c) => duration(c) > 20).length },
  ];

  const filters = ["toate", "deschise", "rezolvate", "queue", "access", "safety"];

  return (
    <div className="space-y-3">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="display text-[32px] leading-none lg:text-[40px]">Incidente</h1>
          <span className="font-mono text-xs text-muted">{all.length} semnale grupate</span>
        </div>
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          <div className="flex overflow-hidden rounded-md border border-line-strong bg-surface">
            <button type="button" onClick={() => setTab("register")} className={cx("px-3 py-1.5 font-mono text-[11px] transition-colors", tab === "register" ? "bg-surface-3 font-semibold text-ink" : "text-muted hover:text-ink")}>
              Registru
            </button>
            <button type="button" onClick={() => setTab("analytics")} className={cx("border-l border-line-strong px-3 py-1.5 font-mono text-[11px] transition-colors", tab === "analytics" ? "bg-surface-3 font-semibold text-ink" : "text-muted hover:text-ink")}>
              Analiză
            </button>
          </div>
          {tab === "register" && (
            <div className="flex max-w-full overflow-x-auto rounded-md border border-line-strong">
              {filters.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={cx("shrink-0 whitespace-nowrap border-l border-line-strong px-3 py-1.5 font-mono text-[11px] transition-colors first:border-l-0", filter === f ? "bg-ink text-bg font-semibold" : "text-muted hover:text-ink")}
                >
                  {f === "toate" ? "Toate" : f === "deschise" ? "Deschise" : f === "rezolvate" ? "Rezolvate" : kindRo[f]}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* Single Horizontal KPI Strip */}
      <div className="grid grid-cols-2 gap-y-3 lg:grid-cols-4 lg:gap-y-0 lg:divide-x divide-line panel rounded-xl border border-line py-3">
        {[
          { label: "Deschise", value: open, format: "int" as const, note: "incidente active" },
          { label: "Rezolvate", value: resolved, format: "int" as const, note: "închise în buclă" },
          { label: "Median rezolvare", value: median, format: "min" as const, note: "până la fix" },
          { label: "Bucle închise", value: world.stats.loopsClosed, format: "int" as const, note: "confirmări returnate" },
        ].map((kpi) => (
          <div key={kpi.label} className="px-4">
            <Eyebrow>{kpi.label}</Eyebrow>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-[24px] font-semibold leading-none tabular-nums text-ink">
                <CountUp value={kpi.value} format={kpi.format} />
              </span>
              <span className="truncate font-mono text-[10.5px] text-muted">{kpi.note}</span>
            </div>
          </div>
        ))}
      </div>

      {tab === "analytics" ? (
        <div className="grid grid-cols-12 gap-3">
          <Card className="col-span-12 lg:col-span-4 h-[290px] p-3.5">
            <h2 className="h-section">Incidente per punct</h2>
            <p className="mt-0.5 text-[11px] text-muted">Culoarea indică așteptarea curentă</p>
            <div className="mt-2 h-[215px]">
              {facilityData.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={facilityData} layout="vertical" margin={{ left: 0, right: 0, top: 2, bottom: 0 }}>
                    <CartesianGrid {...chartTheme.grid} />
                    <XAxis type="number" hide />
                    <YAxis yAxisId="n" orientation="right" type="category" dataKey="name" width={30} interval={0} tickLine={false} axisLine={false} tick={(p: { x?: string | number; y?: string | number; payload?: { value?: unknown } }) => <text x={Number(p.x) + 6} y={Number(p.y)} dy={4} fill="var(--color-ink)" fontSize={11} fontWeight={700} fontFamily="var(--font-mono)">{facilityData.find((d) => d.name === p.payload?.value)?.count ?? ""}</text>} />
                    <YAxis type="category" dataKey="name" width={92} interval={0} tickLine={false} axisLine={false} tick={singleLineYTick} />
                    <Tooltip contentStyle={chartTheme.tooltip.contentStyle} formatter={(v, _n, item) => [`${v} · așteptare ${(item.payload as { wait: number }).wait.toFixed(0)} min`, "Incidente"]} />
                    <Bar dataKey="count" name="Incidente" radius={[0, 2, 2, 0]} barSize={12}>
                      {facilityData.map((d) => <Cell key={d.name} fill={calmTone(d.wait)} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <Empty text="Punctele respiră. Niciun incident încă." />
              )}
            </div>
          </Card>

          <Card className="col-span-12 lg:col-span-3 h-[290px] p-3.5">
            <h2 className="h-section">Timp până la rezolvare</h2>
            <p className="mt-0.5 text-[11px] text-muted">Distribuție în minute</p>
            <div className="mt-2 h-[215px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={buckets} margin={{ left: -22, right: 6, top: 8, bottom: 0 }}>
                  <CartesianGrid {...chartTheme.grid} />
                  <XAxis dataKey="range" tick={chartTheme.tick} />
                  <YAxis allowDecimals={false} tick={chartTheme.tick} />
                  <Tooltip contentStyle={chartTheme.tooltip.contentStyle} />
                  <Bar dataKey="value" name="Incidente" fill="var(--color-ink-2)" fillOpacity={0.6} radius={[2, 2, 0, 0]} barSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="col-span-12 lg:col-span-5 h-[290px] p-3.5">
            <div className="flex items-baseline justify-between">
              <h2 className="h-section">Fluxul semnalelor</h2>
              <span className="font-mono text-[10px] text-muted">mix surse și rezolvare</span>
            </div>
            <div className="mt-2"><SignalSankey world={world} height={215} /></div>
          </Card>
        </div>
      ) : (
        <div className="grid grid-cols-12 gap-3">
          <Card className={cx(active ? "col-span-12 lg:col-span-8" : "col-span-12", "min-h-[340px] overflow-hidden p-0")}>
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div className="flex items-baseline gap-2.5">
                <h2 className="h-section">Registru complet</h2>
                <span className="font-mono text-[11px] text-muted">{list.length} înregistrări</span>
              </div>
              {!active && list.length > 0 && <span className="font-mono text-[11px] text-muted">Click pe un rând pentru detalii</span>}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-[11.5px]">
                <thead className="label-mono border-b border-line bg-surface-2/50">
                  <tr>
                    {["Severitate", "Punct", "Tip", "Raportări", "Deschis", "Echipă", "Rezolvare", "Status", "Tendință"].map((x) => (
                      <th key={x} className="px-3 py-2.5">{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <AnimatePresence initial={false}>
                    {list.map((c, i) => {
                      const isRowActive = active?.id === c.id;
                      return (
                        <motion.tr
                          key={c.id}
                          layout
                          initial={reduce ? false : { opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: reduce ? 0 : .18, delay: reduce ? 0 : Math.min(i * .02, .16) }}
                          onClick={() => setSelectedId(c.id)}
                          className={cx("group cursor-pointer border-t border-line transition-colors hover:bg-surface-2", isRowActive && "bg-surface-3")}
                        >
                          <td className="px-3 py-2.5">
                            <Pill color={severityColor(c.severity)}>
                              S{c.severity} · {c.severity === 4 ? "Critic" : c.severity === 3 ? "Ridicat" : c.severity === 2 ? "Mediu" : "Scăzut"}
                            </Pill>
                          </td>
                          <td className="px-3 py-2.5 font-semibold text-ink">{facilityName(c.facilityId)}</td>
                          <td className="px-3 py-2.5"><Pill>{kindRo[c.kind]}</Pill></td>
                          <td className="px-3 py-2.5 font-mono text-ink-2">{c.humanReportCount} uman · {Math.max(0, c.reportCount - c.humanReportCount)} bot</td>
                          <td className="px-3 py-2.5 font-mono">{formatClock(c.openedAt)}</td>
                          <td className="px-3 py-2.5 text-ink-2">{c.assignedTo ?? "—"}</td>
                          <td className="px-3 py-2.5 font-mono">{c.status === "resolved" ? `${Math.max(1, Math.round((c.resolvedAt ?? c.openedAt) - c.openedAt))} min` : "—"}</td>
                          <td className="px-3 py-2.5">
                            <Pill color={c.status === "resolved" ? "var(--color-neon)" : c.status === "assigned" ? "var(--color-info)" : "var(--color-warn)"}>
                              {statusRo[c.status]}
                            </Pill>
                          </td>
                          <td className="px-3 py-2.5">
                            <svg className="h-6 w-14 opacity-55 group-hover:opacity-100" viewBox="0 0 64 24">
                              <polyline points={pulse.history.slice(-12).map((p, j) => `${j * 5.8},${22 - (p.waits[c.facilityId] ?? 0)}`).join(" ")} fill="none" stroke="var(--color-ink-2)" strokeWidth="1.25" />
                            </svg>
                          </td>
                        </motion.tr>
                      );
                    })}
                  </AnimatePresence>
                </tbody>
              </table>
              {!list.length && <Empty text="Niciun incident în filtrul ales." />}
            </div>
          </Card>

          {active && (
            <aside className="col-span-12 lg:col-span-4">
              <div className="sticky top-16">
                <div className="mb-2 flex items-center justify-between px-0.5">
                  <span className="label-mono">Detaliu incident</span>
                  <button type="button" className="inline-flex items-center gap-1 font-mono text-[11px] text-muted hover:text-ink" onClick={() => setSelectedId(null)}>
                    Închide <X size={13} />
                  </button>
                </div>
                <IncidentCard c={active} actions={pulse} />
              </div>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="flex h-full min-h-24 items-center justify-center text-center text-xs text-muted">{text}</div>;
}
