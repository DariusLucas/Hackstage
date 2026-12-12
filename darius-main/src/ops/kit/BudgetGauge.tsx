// Linear meter (fuel-gauge style) instead of a glowing donut: spend vs daily budget, with 80% tick.
export function BudgetGauge({value,max,label="buget"}:{value:number;max:number;label?:string}){
 const ratio=Math.max(0,Math.min(1,value/Math.max(1,max)));
 const color=ratio>=1?"var(--color-crit)":ratio>=.8?"var(--color-warn)":"var(--color-ink-2)";
 return <div className="w-28 shrink-0" title={`${label}: ${Math.round(ratio*100)}%`}><div className="relative h-1.5 w-full bg-surface-3"><div className="absolute inset-y-0 left-0" style={{width:`${ratio*100}%`,background:color}}/><i className="absolute -top-1 h-3.5 w-px bg-muted" style={{left:"80%"}}/></div><div className="mt-1.5 flex justify-between font-mono text-[10px] text-muted"><span>{Math.round(ratio*100)}%</span><span>{label}</span></div></div>
}
