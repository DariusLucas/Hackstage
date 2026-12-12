import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import confetti from "canvas-confetti";
import { QRCodeSVG } from "qrcode.react";
import { ArrowLeft, Disc3, X } from "lucide-react";
import type { Lang, Prize, SpinResult } from "@shared/types";
import type { PublicPulse } from "@/lib/usePublicPulse";
import { t } from "./i18n";

const palette = ["var(--color-surface-2)", "var(--color-navy-2)"];
export default function Wheel({lang,pulse,onOdds}:{lang:Lang;pulse:PublicPulse;onOdds:()=>void}) {
  const reduce=useReducedMotion();
  const [rotation,setRotation]=useState(0);
  const [busy,setBusy]=useState(false);
  const [result,setResult]=useState<{prize:Prize;spin:SpinResult}|null>(null);
  const [notice,setNotice]=useState("");
  const prizes=pulse.state?.wheelOdds?.filter(p=>p.available).map(p=>({id:p.prizeId,name:p.name,pct:p.pct})) ?? [];
  const slices=useMemo(()=>{let offset=0;const total=prizes.reduce((sum,p)=>sum+p.pct,0)||1;return prizes.map((p,i)=>{
    const span=360*p.pct/total;const a0=(-90+offset)*Math.PI/180;const a1=(-90+offset+span)*Math.PI/180;const centerOffset=offset+span/2;offset+=span;const cx=150,cy=150,r=142;
    const pts=`${cx},${cy} ${cx+r*Math.cos(a0)},${cy+r*Math.sin(a0)} ${cx+r*Math.cos(a1)},${cy+r*Math.sin(a1)}`;
    const mid=(a0+a1)/2;return {p,i,pts,lx:cx+84*Math.cos(mid),ly:cy+84*Math.sin(mid),centerOffset};
  });},[prizes]);
  const spin=async()=>{
    if(busy)return;setBusy(true);setNotice("");
    const response=await pulse.spin();
    if(!response.ok){setNotice(response.reason);setBusy(false);return;}
    const index=Math.max(0,prizes.findIndex(p=>p.id===response.prize.id));
    const target=(360-(slices[index]?.centerOffset??0))%360;
    const delta=(target-(rotation%360)+360)%360;
    const final=rotation+2160+delta;
    setRotation(final);
    window.setTimeout(()=>{
      setResult({prize:response.prize,spin:response.result});setBusy(false);
      if(!reduce){const css=getComputedStyle(document.documentElement);void confetti({particleCount:100,spread:78,origin:{y:.63},colors:["--color-neon","--color-neon-soft","--color-ink","--color-warn"].map(v=>css.getPropertyValue(v).trim())});}
    },reduce?50:4200);
  };
  const close=()=>setResult(null);
  const spins=pulse.state?.me.spinsAvailable??0;
  const owned=pulse.state?.me.prizes??[];
  return <main className="mx-auto flex min-h-[calc(100dvh-40px)] max-w-lg flex-col px-4 pb-[max(24px,env(safe-area-inset-bottom))] pt-3">
    <header className="flex items-center justify-between"><Link to="/p" className="grid h-12 w-12 place-items-center rounded-full border border-line bg-surface" aria-label="Back"><ArrowLeft size={20}/></Link><LogoMini/><button data-testid="wheel-odds" onClick={onOdds} className="min-h-12 px-2 text-xs font-bold text-neon">{t(lang,"seeOdds")}</button></header>
    <h1 className="display mt-5 py-1 text-center text-4xl" style={{lineHeight:1.25}}>{t(lang,"wheelTitle")}</h1><p className="mx-auto mt-2 max-w-xs text-center text-sm text-muted">{t(lang,"everySpin")}</p>
    <div className="relative mx-auto mt-7 w-full max-w-[320px]">
      <div className="absolute left-1/2 top-[-7px] z-10 -translate-x-1/2"><svg width="32" height="34" viewBox="0 0 32 34"><path d="M16 34 1 1h30z" fill="var(--color-neon)" stroke="var(--color-bg)" strokeWidth="2"/></svg></div>
      <motion.svg viewBox="0 0 300 300" className="w-full drop-shadow-[var(--glow-neon)]" animate={{rotate:rotation}} transition={reduce?{duration:.05}:{duration:4.2,ease:[.12,.75,.1,1]}}>
        {slices.map(({p,i,pts,lx,ly,centerOffset})=><g key={p.id}><polygon points={pts} fill={palette[i%2]} stroke="var(--color-neon)" strokeOpacity=".55" strokeWidth="1.5"/><text x={lx} y={ly} fill="var(--color-ink)" fontSize="9" fontWeight="800" textAnchor="middle" dominantBaseline="middle" transform={`rotate(${centerOffset} ${lx} ${ly})`}>{p.name[lang].toUpperCase().slice(0,18)}</text></g>)}<circle cx="150" cy="150" r="24" fill="var(--color-neon)"/><text x="150" y="154" textAnchor="middle" fontSize="10" fontWeight="900" fill="var(--color-on-neon)">PULSE</text>
      </motion.svg>
    </div>
    <div className="mt-auto pt-6">
      {notice&&<p className="mb-3 text-center text-sm text-crit">{notice}</p>}
      <button data-testid="spin-now" onClick={()=>void spin()} disabled={busy||spins<1} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-md bg-neon text-lg font-extrabold tracking-widest text-on-neon shadow-[var(--glow-neon)] disabled:opacity-40"><Disc3 size={21}/>{busy?"…":t(lang,"spinNow")}</button>
      <p className="mt-3 text-center text-xs text-muted">{t(lang,"spins")}: <span className="font-mono text-ink">{spins}</span> · {t(lang,"prizes")}: {owned.length}</p>
      {owned.length>0&&<div className="mt-3 flex gap-2 overflow-x-auto">{owned.slice(0,3).map((token)=><span key={token.token} className="rounded-full border border-line bg-surface px-3 py-2 font-mono text-xs">{token.token}</span>)}</div>}
    </div>
      {result&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-5"><motion.section initial={{scale:.8,opacity:0}} animate={{scale:1,opacity:1}} className="relative w-full max-w-sm rounded-xl border border-neon/50 bg-surface p-5 text-center shadow-[var(--glow-neon)]"><button onClick={close} className="absolute right-2 top-2 grid h-12 w-12 place-items-center text-muted" aria-label={t(lang,"close")}><X/></button><p className="text-[10px] font-bold tracking-[.18em] text-neon">{t(lang,"result")}</p><h2 className="display mt-2 py-1 text-4xl" style={{lineHeight:1.25}}>{result.prize.name[lang]}</h2><p className="mt-3 text-xs text-muted">{t(lang,"token")}</p><div className="mt-1 rounded-md border border-dashed border-neon p-3 font-mono text-xl font-bold tracking-widest text-neon">{result.spin.token}</div><div className="mx-auto mt-4 inline-block rounded-md bg-white p-2"><QRCodeSVG value={result.spin.token} size={160} bgColor="white" fgColor="var(--color-bg)"/></div><p className="mt-3 text-sm text-ink-2">{t(lang,"redeem")}</p><button onClick={close} className="mt-4 min-h-12 w-full rounded-md bg-neon font-bold text-on-neon">OK</button></motion.section></div>}
  </main>;
}
function LogoMini(){return <div className="font-display text-xl text-neon" style={{lineHeight:1.25}}>PULSE</div>}
