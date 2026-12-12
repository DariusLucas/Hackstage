import { Area, AreaChart, ResponsiveContainer } from "recharts";
// Quiet by default: thin ink line, barely-there fill. Colour is for meaning (pass a status colour), not decoration.
export function Sparkline({ data, color = "var(--color-ink-2)", height = 32, className = "" }: { data: number[]; color?: string; height?: number; className?: string }) {
  const points = data.map((value, index) => ({ index, value }));
  const id = `spark-${color.replace(/[^a-z0-9]/gi, "")}`;
  return <div className={className} style={{ height }} aria-hidden="true"><ResponsiveContainer width="100%" height="100%"><AreaChart data={points} margin={{ top: 3, right: 2, bottom: 1, left: 2 }}><defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.14}/><stop offset="100%" stopColor={color} stopOpacity={0}/></linearGradient></defs><Area isAnimationActive={false} type="linear" dataKey="value" stroke={color} strokeWidth={1.25} strokeOpacity={0.85} fill={`url(#${id})`} dot={false} activeDot={false}/></AreaChart></ResponsiveContainer></div>;
}
