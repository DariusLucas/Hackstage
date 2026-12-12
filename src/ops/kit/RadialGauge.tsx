import { RadialBar, RadialBarChart, ResponsiveContainer } from "recharts";
export function RadialGauge({ value, max, label }: { value: number; max: number; label: string }) {
  const ratio = Math.max(0, Math.min(1, value / Math.max(1, max)));
  const color = ratio >= 0.75 ? "var(--color-crit)" : ratio >= 0.4 ? "var(--color-warn)" : "var(--color-neon)";
  return <div className="relative h-28 w-28"><ResponsiveContainer width="100%" height="100%"><RadialBarChart data={[{ value: ratio * 100 }]} startAngle={250} endAngle={30} innerRadius="78%" outerRadius="100%" barSize={9}><RadialBar dataKey="value" cornerRadius={8} fill={color} background={{ fill: "var(--color-surface-2)" }} isAnimationActive={false}/></RadialBarChart></ResponsiveContainer><div className="absolute inset-0 flex flex-col items-center justify-center"><span className="font-mono text-xl font-bold tabular-nums" data-testid="gauge-value">{value.toFixed(1)}</span><span className="text-[9px] uppercase tracking-wider text-muted">{label}</span></div></div>;
}
