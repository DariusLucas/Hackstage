import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download } from "lucide-react";
import { formatClock } from "@shared/time";
import { FACILITIES, LINEUP, ZONES, facilityById } from "@shared/venue";
import type { PostEventReport } from "@shared/types";
import { useOpsPulse } from "../data";
import { Btn, Card, Eyebrow, facilityName, tone, calmTone } from "../kit/primitives";
import { CountUp } from "../kit/CountUp";
import { chartTheme } from "../kit/chartTheme";
import { layoutLabels } from "../kit/labelLayout";
import { reportNarrative } from "@shared/engine/report";
import { useOpsLang, locale, type OpsLang } from "../i18n";

const L = {
  ro: { heatAria: "Așteptare maximă pe puncte în intervale de 15 minute", noData: "fără date", title: "Raport post-eveniment · Ziua 2", sub: "analiză operațională", print: "Exportă / Printează", zones: "Presiune pe zone · live istoric", zonesNote: "Așteptarea maximă dintre punctele fiecărei zone, în minute · liniile verticale marchează finalul seturilor.",
    points: "Puncte sub presiune", top: "top 10 vârf", peak: "Vârf", pointsNote: "Minut critic calculat pentru fiecare punct · date din raportul de final.", heat: "Hartă de căldură în timp", perCol: (n: number) => `${n} min / coloană`, low: "Mică", mid: "Medie", high: "Mare",
    roi: "ROI estimat", editable: "ipoteze editabile", roiFields: ["Cost personal / oră (lei)", "Personal / incident", "Minute economisite", "Incidente / zi", "Escaladări evitate (%)", "Cost escaladare (lei)", "Buget premii / zi (lei)", "Zile în sezon"], season: "SEZON",
    roiLine: (b: string, c: number, d: number) => `beneficiu/zi ${b} lei · cost/zi ${c} lei · × ${d} zile`, hypothesis: "Ipoteză — se validează în pilot (NIBIRU). Nu promitem cifre.", loop: "Închidem bucla", totals: ["Raportări", "Validate", "Întrebări", "Bucle închise"], loading: "Se încarcă raportul..." },
  en: { heatAria: "Highest wait per point in 15-minute windows", noData: "no data", title: "Post-event report · Day 2", sub: "operations review", print: "Export / Print", zones: "Pressure by zone · live history", zonesNote: "Highest wait among the points of each zone, in minutes · vertical lines mark the end of sets.",
    points: "Points under pressure", top: "top 10 peak", peak: "Peak", pointsNote: "Critical minutes computed for each point · data from the final report.", heat: "Heat map over time", perCol: (n: number) => `${n} min / column`, low: "Low", mid: "Medium", high: "High",
    roi: "Estimated ROI", editable: "editable assumptions", roiFields: ["Staff cost / hour (lei)", "Staff / incident", "Minutes saved", "Incidents / day", "Escalations avoided (%)", "Escalation cost (lei)", "Prize budget / day (lei)", "Days in season"], season: "SEASON",
    roiLine: (b: string, c: number, d: number) => `benefit/day ${b} lei · cost/day ${c} lei · × ${d} days`, hypothesis: "Assumption, to be validated in the pilot (NIBIRU). We do not promise numbers.", loop: "Closing the loop", totals: ["Reports", "Validated", "Questions", "Loops closed"], loading: "Loading the report..." },
};

const colors=["var(--color-neon)","var(--color-info)","var(--color-warn)","var(--color-ai)"];
const MONO="var(--font-mono)";
type ZoneRow={t:number;[zone:string]:number};
/** Max wait per zone per fest-minute. Minutes before the live history started are filled from the report's 15-min buckets. */
function buildZoneRows(history:{t:number;waits:Record<string,number>}[],report:PostEventReport|null):ZoneRow[]{
 const perMin=new Map<number,ZoneRow>();
 for(const p of history){const m=Math.floor(p.t);const row=perMin.get(m)??{t:m};for(const f of FACILITIES)row[f.zoneId]=Math.max(row[f.zoneId]??0,p.waits[f.id]??0);perMin.set(m,row)}
 const first=perMin.size?Math.min(...perMin.keys()):Infinity;const rows=[...perMin.values()];
 if(report&&(perMin.size<30||!Number.isFinite(first))){report.heat.length&&report.heat[0]!.buckets.forEach((_,i)=>{const end=(i+1)*report.bucketMin;if(end>first)return;const row:ZoneRow={t:i*report.bucketMin+report.bucketMin/2};let any=false;for(const h of report.heat){const v=h.buckets[i]??-1;if(v<0)continue;any=true;const z=facilityById(h.facilityId)?.zoneId;if(z)row[z]=Math.max(row[z]??0,v)}if(any){for(const z of ZONES)row[z.id]??=0;rows.push(row)}})}
 return rows.sort((a,b)=>a.t-b.t);
}
function SetLabel({viewBox,text,row,flip}:{viewBox?:{x?:number;y?:number};text:string;row:number;flip:boolean}){
 if(!viewBox)return null;const x=(viewBox.x??0)+(flip?-4:4),y=(viewBox.y??0)+11+row*12;
 return <text x={x} y={y} textAnchor={flip?"end":"start"} fontSize={10} fontFamily={MONO} fill="var(--color-muted)">{text}</text>;
}
const shortArtist=(a:string)=>a.length>14?`${a.slice(0,13).trimEnd()}…`:a;
function ZonePressureChart({rows,lang}:{rows:ZoneRow[];lang:OpsLang}){
 const min=rows[0]?.t??0,max=rows.at(-1)?.t??1,span=Math.max(1,max-min),step=span>150?30:span>75?15:span>30?10:5;
 const ticks:number[]=[];for(let t=Math.ceil(min/step)*step;t<=max;t+=step)ticks.push(t);
 const yMax=Math.max(10,Math.ceil(Math.max(0,...rows.flatMap(r=>ZONES.map(z=>r[z.id]??0)))/5)*5),yStep=yMax<=20?5:yMax<=40?10:20,yTicks:number[]=[];for(let v=0;v<=yMax;v+=yStep)yTicks.push(v);
 const ends=LINEUP.filter(s=>s.end>min+1&&s.end<max-1).sort((a,b)=>a.end-b.end);
 return <ResponsiveContainer width="100%" height="100%"><AreaChart data={rows} margin={{left:0,right:12,top:6,bottom:0}}><CartesianGrid {...chartTheme.grid}/>
  <XAxis type="number" dataKey="t" domain={[min,max]} ticks={ticks} tickFormatter={(v)=>formatClock(Number(v))} tick={chartTheme.tick} allowDecimals={false}/>
  <YAxis width={42} domain={[0,yMax]} ticks={yTicks} allowDecimals={false} tickFormatter={(v)=>`${v}m`} tick={chartTheme.tick}/>
  <Tooltip contentStyle={chartTheme.tooltip.contentStyle} labelFormatter={(v)=>formatClock(Number(v))} formatter={(v)=>`${Math.round(Number(v))} min`}/>
  {ends.map((s,i)=><ReferenceLine key={s.id} x={s.end} stroke="var(--color-info)" strokeOpacity={.5} strokeDasharray="4 4" label={<SetLabel text={shortArtist(s.artist)} row={i%3} flip={(s.end-min)/span>.75}/>}/>)}
  {ZONES.map((z,i)=><Area key={z.id} type="monotone" dataKey={z.id} name={z.name[lang]} stroke={colors[i%colors.length]} strokeWidth={1.75} fill={colors[i%colors.length]} fillOpacity={.05} dot={false} isAnimationActive={false}/>)}
 </AreaChart></ResponsiveContainer>;
}
function HeatMatrix({ heat, bucketMin, lang }: { heat: PostEventReport["heat"]; bucketMin: number; lang: OpsLang }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);
  const reduce = useReducedMotion();
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setWidth(Math.max(790, Math.floor(el.clientWidth)));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cols = Math.max(1, ...heat.map((x) => x.buckets.length));
  const left = 132, right = 14, gap = 2, row = 24, labelRows = 4, rowPitch = 15, labelBand = labelRows * rowPitch + 8, top = labelBand + 4;
  const cell = (width - left - right) / cols;
  const height = top + heat.length * row + 24;
  const ends = LINEUP.filter((s) => s.end > 0 && s.end <= cols * bucketMin);
  const placed = useMemo(
    () => layoutLabels(ends.map((s) => ({ key: s.id, x: left + (s.end / bucketMin) * cell, text: shortArtist(s.artist) })), { width: left + cols * cell + right, rows: labelRows, gap: 12 }),
    [cell, cols, bucketMin],
  );
  return (
    <div ref={box} className="mt-3 overflow-x-auto">
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={L[lang].heatAria}>
        <defs>
          <pattern id="report-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="5" stroke="var(--color-line)" strokeWidth="1" />
          </pattern>
        </defs>
        {heat.map((r, ri) => (
          <g key={r.facilityId}>
            <text x={left - 10} y={top + ri * row + row / 2 + 4} textAnchor="end" fontSize="12" fontFamily={MONO} fill="var(--color-ink)">
              {facilityName(r.facilityId)}
            </text>
            {r.buckets.map((v, ci) => (
              <motion.rect
                key={ci}
                x={left + ci * cell + gap / 2}
                y={top + ri * row + gap / 2}
                width={Math.max(2, cell - gap)}
                height={row - gap}
                rx="3"
                fill={v < 0 ? "url(#report-hatch)" : calmTone(v)}
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: reduce ? 0 : .18, delay: reduce ? 0 : ci * .015 }}
              >
                <title>{facilityName(r.facilityId)} · {formatClock(ci * bucketMin)} · {v < 0 ? L[lang].noData : `${Math.round(v)} min`}</title>
              </motion.rect>
            ))}
          </g>
        ))}
        {Array.from({ length: Math.ceil(cols / 4) }, (_, i) => (
          <text key={i} x={left + i * 4 * cell} y={height - 6} fontSize="11" fontFamily={MONO} fill="var(--color-muted)">
            {formatClock(i * 4 * bucketMin)}
          </text>
        ))}
        {placed.map((p) => (
          <g key={p.key}>
            <line x1={p.x} x2={p.x} y1={4 + p.row * rowPitch} y2={top + heat.length * row} stroke="var(--color-info)" strokeOpacity={.45} strokeDasharray="3 3" />
            <text x={p.x + (p.anchor === "start" ? 4 : -4)} y={14 + p.row * rowPitch} textAnchor={p.anchor} fontSize="10.5" fontFamily={MONO} fill="var(--color-muted)">
              {p.text}
              {p.truncated && <title>{p.full}</title>}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function Report({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
  const [r, setR] = useState<PostEventReport | null>(null);
  const lang = useOpsLang();
  const t = L[lang];
  const [roi, setRoi] = useState({ hourly: 80, staff: 3, saved: 9, incidents: 25, escalationPct: 30, escalation: 250, rewards: 150, days: 70 });
  useEffect(() => { pulse.report().then(setR).catch(() => {}); }, []);
  const report = r;
  const benefitDay = roi.incidents * (roi.saved / 60) * roi.hourly * roi.staff + roi.incidents * (roi.escalationPct / 100) * roi.escalation;
  const saving = Math.round((benefitDay - roi.rewards) * roi.days);
  const zoneRows = useMemo(() => buildZoneRows(pulse.history, report), [pulse.history, report]);
  const peak = report?.topProblems.slice(0, 10) ?? [];

  return (
    <div className="space-y-4 print:text-black">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="display text-[32px] leading-none lg:text-[40px]">{t.title}</h1>
          <span className="font-mono text-xs text-muted">{t.sub}</span>
        </div>
        <Btn onClick={() => window.print()}><Download size={15} />{t.print}</Btn>
      </header>

      <div className="grid grid-cols-12 gap-4">
        <Card className="col-span-12 lg:col-span-8">
          <div className="flex items-end justify-between">
            <h2 className="h-section">{t.zones}</h2>
            <div className="flex gap-3">
              {ZONES.map((z, i) => (
                <span key={z.id} className="flex items-center gap-1.5 text-[11px] text-muted">
                  <i className="h-2 w-2 rounded-full" style={{ background: colors[i % colors.length] }} />
                  {z.name[lang]}
                </span>
              ))}
            </div>
          </div>
          <div className="mt-3 h-[285px]"><ZonePressureChart rows={zoneRows} lang={lang} /></div>
          <div className="mt-1.5 text-[10.5px] text-muted">{t.zonesNote}</div>
        </Card>

        <Card className="col-span-12 lg:col-span-4">
          <div className="flex items-baseline justify-between">
            <h2 className="h-section">{t.points}</h2>
            <span className="font-mono text-[10.5px] text-muted">{t.top}</span>
          </div>
          <div className="mt-3 h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={peak} layout="vertical" margin={{ left: 2, right: 12, top: 2, bottom: 0 }}>
                <CartesianGrid {...chartTheme.grid} />
                <XAxis type="number" tick={chartTheme.tick} unit="m" />
                <YAxis type="category" dataKey="facilityId" width={112} interval={0} tickFormatter={facilityName} tick={chartTheme.tick} />
                <Tooltip contentStyle={chartTheme.tooltip.contentStyle} formatter={(v) => `${v} min`} />
                <Bar dataKey="peakWaitMin" name={t.peak} radius={[0, 4, 4, 0]}>
                  {peak.map((p) => <Cell key={p.facilityId} fill={calmTone(p.peakWaitMin)} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          {report && <p className="mt-1.5 text-[10.5px] text-muted">{t.pointsNote}</p>}
        </Card>
      </div>

      <Card>
        <div className="flex items-end justify-between">
          <div className="flex items-baseline gap-2.5">
            <h2 className="h-section">{t.heat}</h2>
            <span className="font-mono text-[10.5px] text-muted">{t.perCol(report?.bucketMin ?? 15)}</span>
          </div>
          <div className="flex gap-3 font-mono text-[10px]">
            <span className="text-neon">{t.low}</span>
            <span className="text-warn">{t.mid}</span>
            <span className="text-crit">{t.high}</span>
          </div>
        </div>
        {report ? <HeatMatrix heat={report.heat} bucketMin={report.bucketMin} lang={lang} /> : <div className="mt-4 h-40 animate-pulse rounded bg-surface-2" />}
      </Card>

      <div className="grid grid-cols-12 gap-4">
        <Card className="col-span-12 lg:col-span-8">
          <div className="flex items-baseline justify-between">
            <h2 className="h-section">{t.roi}</h2>
            <span className="font-mono text-[10.5px] text-muted">{t.editable}</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              "hourly", "staff", "saved", "incidents", "escalationPct", "escalation", "rewards", "days",
            ].map((key, i) => [t.roiFields[i]!, key] as const).map(([label, key]) => (
              <label key={key} className="text-[11px] text-muted">
                {label}
                <input
                  type="number"
                  value={roi[key as keyof typeof roi]}
                  onChange={(e) => setRoi((x) => ({ ...x, [key]: +e.target.value }))}
                  className="mt-1 w-full rounded border border-line bg-surface-2 p-2 font-mono text-sm text-ink"
                />
              </label>
            ))}
          </div>
          <div className={`display mt-4 text-6xl ${saving < 0 ? "text-crit" : "text-neon"}`}>
            <CountUp value={saving} format="lei" /> / {t.season}
          </div>
          <p className="mt-1 font-mono text-[11px] text-muted">
            {t.roiLine(Math.round(benefitDay).toLocaleString(locale(lang)), roi.rewards, roi.days)}
          </p>
          <p className="mt-2 text-[11px] text-warn">{t.hypothesis}</p>
        </Card>

        <Card className="col-span-12 lg:col-span-4">
          <h2 className="h-section">{t.loop}</h2>
          {report ? (
            <div className="mt-4 grid grid-cols-2 gap-4">
              {[
                [t.totals[0], report.totals.reports],
                [t.totals[1], report.totals.validatedReports],
                [t.totals[2], report.totals.questionsSent],
                [t.totals[3], report.totals.loopsClosed],
              ].map(([label, value]) => (
                <div key={label}>
                  <div className="font-mono text-2xl font-semibold tabular-nums"><CountUp value={Number(value)} /></div>
                  <Eyebrow>{label}</Eyebrow>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-xs text-muted">{t.loading}</p>
          )}
          <p className="mt-4 border-t border-line pt-3 text-xs leading-5 text-ink-2">{report && reportNarrative(report.topProblems, FACILITIES, report.totals.loopsClosed, report.totals.medianResolveMin, lang)}</p>
        </Card>
      </div>
    </div>
  );
}
