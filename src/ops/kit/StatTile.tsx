import { CountUp, type CountFormat } from "./CountUp";
import { Sparkline } from "./Sparkline";
import { Eyebrow } from "./primitives";
// Readout, not a card: label, big tabular number + context line, and the trend underneath at full width.
export function StatTile({ label, value, series = [], delta, format = "int" }: { label: string; value: number; series?: number[]; delta?: string; format?: CountFormat }) {
  return <div className="min-w-0 rounded-lg border border-line bg-surface px-3 pb-2 pt-2.5">
    <div className="truncate"><Eyebrow>{label}</Eyebrow></div>
    <div className="mt-1 flex min-w-0 items-baseline gap-2"><span className="shrink-0 whitespace-nowrap font-mono text-[26px] font-semibold leading-none tracking-tight"><CountUp value={value} format={format}/></span>{delta && <span className="min-w-0 truncate font-mono text-[10.5px] text-muted">{delta}</span>}</div>
    {series.length >= 3 ? <Sparkline className="mt-2 w-full" data={series} height={22}/> : <div className="mt-2 h-[22px] border-b border-dashed border-line"/>}
  </div>;
}
