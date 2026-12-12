import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Link, useLocation } from "react-router-dom";
import { Activity, Check, CheckCircle2, ChevronRight, Clock3, Disc3, MapPin, ShieldCheck, WifiOff, X } from "lucide-react";
import { FACILITIES, LANDMARKS, SEA_Y, STAGES, ZONES } from "@shared/venue";
import type { Lang, PublicState, QueueLevel, TicketType } from "@shared/types";
import { formatClock } from "@shared/time";
import { Logo, PulseMark } from "@/ui/Logo";
import { shouldUseMock, useMockPublicPulse, usePublicPulse } from "./data";
import { copy, detectLanguage, t } from "./i18n";
import Wheel from "./Wheel";
import type { PublicPulse } from "@/lib/usePublicPulse";
import { getStoredProfile } from "@/lib/device";

const levels: QueueLevel[] = ["S", "M", "L"];
const levelColor = { S: "var(--color-ok)", M: "var(--color-warn)", L: "var(--color-crit)" };
const langNames: Record<Lang, string> = { ro: "Română", en: "English", bg: "Български", hu: "Magyar" };
const localeByLang: Record<Lang, string> = { ro: "ro-RO", en: "en", bg: "bg-BG", hu: "hu-HU" };
const ticketNames: Record<Lang,Record<TicketType,string>> = {
  ro: { GA:"Acces general", GOLDEN:"Golden Circle", VIP:"VIP", CAMPING:"Camping" },
  en: { GA:"General Access", GOLDEN:"Golden Circle", VIP:"VIP", CAMPING:"Camping" },
  bg: { GA:"Общ достъп", GOLDEN:"Golden Circle", VIP:"VIP", CAMPING:"Къмпинг" },
  hu: { GA:"Általános belépő", GOLDEN:"Golden Circle", VIP:"VIP", CAMPING:"Kemping" },
};

export default function PublicApp() {
  return shouldUseMock() ? <MockSource/> : <LiveSource/>;
}
function MockSource(){const pulse=useMockPublicPulse();return <PhoneApp pulse={pulse}/>;}
function LiveSource(){const pulse=usePublicPulse();return <PhoneApp pulse={pulse}/>;}
function PhoneApp({pulse}:{pulse:PublicPulse}) {
  const location = useLocation();
  const demoMode = shouldUseMock();
  const reduce = useReducedMotion();
  const [lang, setLang] = useState<Lang>(() => pulse.state?.me.lang ?? getStoredProfile()?.lang ?? detectLanguage());
  const [ticket, setTicket] = useState<TicketType>("GA");
  const [marketing, setMarketing] = useState(false);
  const [step, setStep] = useState(pulse.onboarded ? 3 : 0);
  const [overlay, setOverlay] = useState(false);
  const [answered, setAnswered] = useState(false);
  const [answerLevel, setAnswerLevel] = useState<QueueLevel | null>(null);
  const [ackCount, setAckCount] = useState(42);
  const [selected, setSelected] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"odds" | "data" | "language" | null>(null);
  const [cooldowns, setCooldowns] = useState<Record<string, number>>({});
  const [toast, setToast] = useState("");
  const previousOutbox = useRef(pulse.outboxCount);

  useEffect(() => { if (pulse.state?.me.lang && pulse.state.me.lang !== lang) setLang(pulse.state.me.lang); }, [pulse.state?.me.lang]);
  useEffect(() => { if (pulse.onboarded) setStep(3); }, [pulse.onboarded]);
  useEffect(() => {
    if (previousOutbox.current > 0 && pulse.outboxCount === 0 && pulse.connected) { setToast(t(lang,"synced")); window.setTimeout(() => setToast(""), 2200); }
    previousOutbox.current = pulse.outboxCount;
  }, [pulse.outboxCount, pulse.connected, lang]);
  useEffect(() => { if (pulse.lastAck) setAckCount(pulse.lastAck.confirmations); }, [pulse.lastAck]);
  useEffect(() => { if (pulse.question && step === 3) {
    setOverlay(true); setAnswered(false); if (navigator.vibrate) navigator.vibrate([30, 40, 30]);
    if ("Notification" in window && Notification.permission === "granted" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.ready.then((registration) => registration.active?.postMessage({ type: "SHOW_PULSE_QUESTION", questionId: pulse.question?.id, facilityId: pulse.question?.facilityId, title: t(lang,"notificationTitle"), body: pulse.question?.text[lang], levels: { S: t(lang,"small"), M: t(lang,"medium"), L: t(lang,"large") } }));
    }
  } }, [pulse.question?.id, step, lang]);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    const handler = (event: MessageEvent) => {
      if (event.data?.type === "PULSE_ANSWER" && ["S", "M", "L"].includes(event.data.level)) {
        setOverlay(true); setAnswered(true); setAnswerLevel(event.data.level);
        pulse.report(event.data.facilityId || "wc_rink", event.data.level, event.data.questionId);
        window.setTimeout(() => { setOverlay(false); setAnswered(false); pulse.dismissQuestion(); }, 1600);
      }
    };
    navigator.serviceWorker.addEventListener("message", handler);
    return () => navigator.serviceWorker.removeEventListener("message", handler);
  }, [pulse]);
  useEffect(() => {
    if (!pulse.closures.length) return;
    const c = pulse.closures[0]; setToast(c.text[lang]);
    if (navigator.vibrate) navigator.vibrate([20, 35, 20]);
    const timer = window.setTimeout(() => setToast(""), 6000);
    return () => clearTimeout(timer);
  }, [pulse.closures, lang]);
  useEffect(() => {
    const timer = window.setInterval(() => setCooldowns((current) => Object.fromEntries(Object.entries(current).filter(([, until]) => until > Date.now()))), 1000);
    return () => clearInterval(timer);
  }, []);

  const state = pulse.state;
  const me = state?.me;
  const langCopy = copy[lang];
  const reputationIndex = me?.reputation === "nou" ? 0 : me?.reputation === "localnic" ? 1 : me?.reputation === "veteran" ? 2 : 3;
  const sortedFacilities = useMemo(() => [...FACILITIES].sort((a, b) => (state?.facilities.find((f) => f.id === b.id)?.waitMin ?? 0) - (state?.facilities.find((f) => f.id === a.id)?.waitMin ?? 0)), [state?.facilities]);
  const reports = me?.validatedReports ?? 0;
  const spins = me?.spinsAvailable ?? 0;
  const next = state?.nextWave;
  const nextSlot = state?.lineup.find((s) => s.id === next?.slotId);

  const startApp = async () => {
    pulse.updateProfile({ lang, ticket, consentOps: true, consentMarketing: marketing, zoneId: "center" });
    if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission();
    setStep(3);
  };
  const answer = (level: QueueLevel) => {
    if (answered) return;
    setAnswered(true);
    setAnswerLevel(level);
    if (navigator.vibrate) navigator.vibrate(12);
    pulse.report(pulse.question?.facilityId ?? "wc_rink", level, pulse.question?.id);
    setAckCount(pulse.lastAck?.confirmations ?? 42);
    window.setTimeout(() => { setOverlay(false); setAnswered(false); pulse.dismissQuestion(); }, 1600);
  };
  const quickReport = (facilityId: string, level: QueueLevel) => {
    if (cooldowns[facilityId] && cooldowns[facilityId] > Date.now()) return;
    pulse.report(facilityId, level);
    setCooldowns((current) => ({ ...current, [facilityId]: Date.now() + 180000 }));
    setToast(t(lang, "thanks")); window.setTimeout(() => setToast(""), 1800);
  };
  const consentStep = () => { if (step === 2) void startApp(); else setStep(step + 1); };

  if (step < 3) return <Onboarding step={step} lang={lang} setLang={setLang} ticket={ticket} setTicket={setTicket} marketing={marketing} setMarketing={setMarketing} onNext={consentStep}/>;

  return <div className="relative min-h-dvh bg-bg pb-[calc(20px+env(safe-area-inset-bottom))] text-ink">
    <div className="px-4 pt-[max(8px,env(safe-area-inset-top))] text-center text-[11px] font-semibold tracking-wide text-muted">{t(lang,"strip")}</div>
    {location.pathname.endsWith("/roata") ? <Wheel lang={lang} pulse={pulse} onOdds={() => setSheet("odds")}/> : <>
      <header className="mx-auto flex max-w-lg items-center justify-between px-4 py-4">
        <Logo size={24}/>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] uppercase tracking-[.04em] text-muted">{langCopy.reputation[reputationIndex]}</span>
          <button aria-label={t(lang,"language")} onClick={()=>setSheet("language")} className="min-h-12 min-w-12 rounded-md border border-line-strong px-3 font-mono text-[12px] font-semibold text-ink">{lang.toUpperCase()}</button>
        </div>
      </header>
      {(pulse.feed === "sim" || !pulse.connected || pulse.outboxCount > 0) && <div className={`mx-auto mb-3 flex max-w-lg items-center gap-2 px-4 text-xs ${!pulse.connected?"text-warn":"text-info"}`}>{pulse.connected?<Activity size={15}/>:<WifiOff size={15}/>} {pulse.outboxCount ? `${pulse.outboxCount} ${t(lang,"queued")}` : !pulse.connected ? t(lang,"offline") : t(lang,"sim")}</div>}
      <main className="mx-auto flex max-w-lg flex-col gap-5 px-4">
        <section className="grain overflow-hidden rounded-lg border border-line bg-gradient-to-br from-navy via-navy to-navy-2 p-4 shadow-[var(--shadow-card)]">
          {(next?.inMin ?? 0)<0 ? <>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-ink-2">{t(lang,"ended")}</p>
            <div className="mt-2 flex min-w-0 items-center justify-between gap-2"><h1 className="display min-w-0 flex-1 truncate py-1" style={{fontSize:"clamp(24px, 8vw, 36px)",lineHeight:1.25}}>{next?.artist ?? "Lil Dun\u0103re"}</h1><span className="shrink-0 font-mono text-[12px] font-semibold text-neon">{t(lang,"endedAgo",{n:Math.max(1,Math.floor(Math.abs(next?.inMin ?? 0)))})}</span></div>
            <p className="mt-2 text-xs text-ink-2">{t(lang,"endedHint")}</p>
          </> : <>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-ink-2">{t(lang,"next").toUpperCase()}</p>
            <div className="mt-2 flex items-end justify-between gap-2"><h1 className="display min-w-0 truncate py-1 text-4xl" style={{lineHeight:1.25}}>{next?.artist ?? "Lil Dun\u0103re"}</h1><div className="shrink-0 font-mono text-right text-sm text-neon"><span>{t(lang,"ends")}</span><br/><strong className="text-xl">{String(Math.floor((next?.inMin ?? 10) % 60)).padStart(2,"0")}:{String(Math.floor(((next?.inMin ?? 10)%1)*60)).padStart(2,"0")}</strong></div></div>
            <p className="mt-2 text-xs text-ink-2">{t(lang,"waveHint")}</p>
          </>}
        </section>
        <section className="rounded-lg border border-line bg-surface p-3 shadow-[var(--shadow-card)]">
          {spins>0 ? <Link to="/p/roata" className="flex min-h-12 items-center justify-between rounded-md bg-neon px-3 font-extrabold text-on-neon shadow-[var(--glow-neon)]"><span>{t(lang,"spin")}</span><Disc3/></Link> : <div className="flex items-center gap-2 text-[10px]"><b className="shrink-0">{reports%5}/5</b><div className="flex min-w-12 flex-1 gap-1">{[0,1,2,3,4].map(i=><div key={i} className={`h-1.5 flex-1 rounded-full ${i<reports%5?"bg-neon":"bg-surface-3"}`}/>)}</div><span className="shrink-0 whitespace-nowrap">{t(lang,"spinLeftShort",{n:Math.max(0,5-reports%5)})}</span></div>}
        </section>
        <section className="overflow-hidden rounded-lg border border-line bg-surface shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between px-4 pt-4"><h2 className="text-[17px] font-semibold">{t(lang,"map")}</h2><span className="flex items-center gap-1.5 font-mono text-[10.5px] text-neon"><i className="h-1.5 w-1.5 animate-live rounded-full bg-neon"/>live</span></div>
          {state ? <VenueMap state={state} lang={lang} selected={selected} onSelect={setSelected}/> : <ECG/>}
        </section>
        {selected && state && <FacilitySheet id={selected} state={state} lang={lang} onClose={()=>setSelected(null)} onReport={quickReport} disabled={!!cooldowns[selected]}/>}
        <section className="flex flex-col gap-2">
          {sortedFacilities.slice(0,5).map((facility) => {
            const fs = state?.facilities.find((f)=>f.id===facility.id); const disabled=(cooldowns[facility.id]??0)>Date.now();
            const level: QueueLevel = (fs?.waitMin??0)<5?"S":(fs?.waitMin??0)<=15?"M":"L";
            return <div key={facility.id} className="rounded-lg border border-line bg-surface px-3 py-2.5">
              <div className="flex items-center justify-between gap-2"><button className="min-h-8 min-w-0 flex-1 text-left" onClick={()=>setSelected(facility.id)}><span className="block truncate text-sm font-semibold">{facility.name[lang]}</span><span className="block truncate text-[11px] text-muted">{facility.landmark[lang]}</span></button><div className="flex shrink-0 items-center gap-2"><span className="whitespace-nowrap font-mono text-sm font-bold">{(fs?.waitMin??0)<1?t(lang,"free"): `~${Math.round(fs?.waitMin??0)} min`}</span><span className="w-[46px] text-right text-[11px] font-semibold" style={{color:levelColor[level]}}>{level==="S"?t(lang,"small"):level==="M"?t(lang,"medium"):t(lang,"large")}</span></div></div>
              <div className="mt-2 flex items-center justify-between gap-2"><span className="whitespace-nowrap text-[11px] text-muted">{disabled?t(lang,"thanks"):t(lang,"ask")}</span><div className="flex overflow-hidden rounded-md border border-line-strong bg-surface-2">{levels.map((level,i)=><button key={level} disabled={disabled} onClick={()=>quickReport(facility.id,level)} className="min-h-11 min-w-[54px] border-l border-line-strong px-2.5 text-[12px] font-semibold text-ink-2 transition-colors first:border-l-0 hover:bg-surface-3 active:bg-surface-3 disabled:opacity-40" style={{boxShadow:`inset 0 -2px 0 ${levelColor[level]}`}}>{[t(lang,"small"),t(lang,"medium"),t(lang,"large")][i]}</button>)}</div></div>
            </div>;
          })}
          {sortedFacilities.length>5&&<details className="rounded-lg border border-line bg-surface"><summary className="min-h-11 cursor-pointer px-3 py-3 text-center text-xs font-bold">{t(lang,"seeAll",{n:sortedFacilities.length})}</summary><div className="space-y-2 px-2 pb-2">{sortedFacilities.slice(5).map(f=>{const wait=state?.facilities.find(x=>x.id===f.id)?.waitMin??0;return <button key={f.id} onClick={()=>setSelected(f.id)} className="block w-full rounded-md bg-surface-2 p-3 text-left text-xs"><b>{f.name[lang]}</b><span className="mt-1 block text-muted">{f.landmark[lang]} · {wait<1?t(lang,"free"): `~${Math.round(wait)} min`}</span></button>})}</div></details>}
        </section>
        <section className="space-y-3"><h2 className="text-[17px] font-semibold">{t(lang,"inbox")}</h2>
          {pulse.closures.slice(0,2).map((c)=><article key={c.id} className="flex gap-3 rounded-lg border border-line bg-surface p-3"><CheckCircle2 className="mt-0.5 shrink-0 text-neon" size={19}/><p className="text-sm">{c.text[lang]}</p></article>)}
          {pulse.recommendations.map((r)=><article key={r.id} className="flex gap-3 rounded-lg border border-line bg-surface p-3"><MapPin className="text-info" size={19}/><p className="text-sm">{r.text[lang]} <span className="text-muted">{t(lang,"rec")}</span></p></article>)}
          {pulse.notices.map((n)=><article key={n.id} className={`rounded-lg border p-3 text-sm ${n.critical?"border-crit/50 bg-crit/10":"border-line bg-surface"}`}>{n.critical&&<b className="mb-1 block text-[10px] tracking-widest text-crit">{t(lang,"official")}</b>}{n.text[lang]}</article>)}
          {!pulse.closures.length&&!pulse.recommendations.length&&!pulse.notices.length&&<div className="rounded-lg border border-line bg-surface p-4 text-sm text-muted">{t(lang,"inboxEmpty")}</div>}
        </section>
        <footer className="flex flex-col items-center gap-1 pb-5 text-xs text-muted"><button onClick={()=>setSheet("odds")} className="min-h-11 px-3 underline underline-offset-4">{t(lang,"odds")}</button><button onClick={()=>setSheet("data")} className="min-h-11 px-3 underline underline-offset-4">{t(lang,"myData")}</button></footer>
      </main>
    </>}
    {createPortal(<AnimatePresence>{overlay && pulse.question && <motion.div key={pulse.question.id} data-testid="lockscreen" data-question-id={pulse.question.id} className="fixed inset-0 z-50 flex min-h-dvh flex-col overflow-y-auto bg-gradient-to-b from-navy via-navy-2 to-bg-deep px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(12px,env(safe-area-inset-top))]" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}>
      <div className="pointer-events-none absolute inset-0 opacity-20"><svg className="h-full w-full" viewBox="0 0 400 850" preserveAspectRatio="none"><path d="M0 300H110l20-20 18 42 17-70 20 48h215" fill="none" stroke="var(--color-info)" strokeWidth="1"/></svg></div>
      <div className="relative flex justify-between text-xs text-ink-2"><span>{new Date().toLocaleTimeString(localeByLang[lang], {hour:"2-digit",minute:"2-digit",hourCycle:"h23"})}　● ● ●</span><span>▰ 98%</span></div>
      <div className="relative mt-[9vh] text-center"><div className="display text-[86px]" style={{lineHeight:1.15}}>{new Date().toLocaleTimeString(localeByLang[lang], {hour:"2-digit",minute:"2-digit",hourCycle:"h23"})}</div><p className="mt-2 text-base text-ink-2">{new Date().toLocaleDateString(localeByLang[lang],{weekday:"long",month:"long",day:"numeric"})}</p></div>
      <motion.article initial={reduce?false:{y:"-120%"}} animate={{y:0}} transition={{type:"spring",stiffness:380,damping:30}} className="relative mt-12 rounded-xl border border-white/10 bg-surface/75 p-4 shadow-2xl backdrop-blur-xl">
        <div className="flex items-center gap-2"><PulseMark size={24}/><span className="text-[11px] font-extrabold tracking-[0.16em]">PULSE</span><span className="text-xs text-muted">· {t(lang,"now")}</span><button aria-label={t(lang,"close")} onClick={()=>{setOverlay(false);pulse.dismissQuestion();}} className="ml-auto grid h-12 w-12 place-items-center rounded-full text-muted"><X size={18}/></button></div>
        {!answered ? <><h2 className="mt-3 text-base font-bold">{t(lang,"questionTitle",{artist:pulse.question.triggeredBy?.artist ?? "Lil Dunăre"})}</h2><p className="mt-1 text-sm leading-5 text-ink-2">{(pulse.question.ask ?? pulse.question.text)[lang]}</p><div className="mt-4 flex flex-col gap-2">{levels.map((level,i)=><motion.button whileTap={{scale:.96}} key={level} onClick={()=>answer(level)} className="flex min-h-14 items-center justify-between rounded-md border border-white/10 bg-white/5 px-4 text-left"><span className="font-bold">{[t(lang,"small"),t(lang,"medium"),t(lang,"large")][i]}</span><span className="text-xs text-muted">{[t(lang,"timeSmall"),t(lang,"timeMedium"),t(lang,"timeLarge")][i]}</span><span className="h-2.5 w-2.5 rounded-full" style={{background:levelColor[level]}}/></motion.button>)}</div><button onClick={()=>{setOverlay(false);pulse.dismissQuestion();}} className="mt-2 min-h-12 w-full text-sm text-muted">{t(lang,"unknown")}</button></> : <motion.div initial={{scale:.9,opacity:0}} animate={{scale:1,opacity:1}} className="py-8 text-center"><div className="mx-auto grid h-12 w-12 place-items-center rounded-full text-on-neon" style={{background:levelColor[answerLevel??"S"]}}><Check size={26}/></div><p className="mt-3 text-base font-bold">{t(lang,"thankYou",{n:ackCount})}</p></motion.div>}
      </motion.article>
    </motion.div>}</AnimatePresence>, document.body)}
    <AnimatePresence>{(sheet||toast)&&<>
      {sheet&&<div className="fixed inset-0 z-40 flex items-end bg-black/70" onClick={()=>setSheet(null)}><motion.section initial={{y:"100%"}} animate={{y:0}} exit={{y:"100%"}} onClick={e=>e.stopPropagation()} className="max-h-[80dvh] w-full overflow-y-auto rounded-t-xl border border-line bg-surface p-5 pb-[max(24px,env(safe-area-inset-bottom))]"><div className="mb-4 flex items-center justify-between"><h2 className="display py-0.5 text-2xl" style={{lineHeight:1.25}}>{sheet==="language"?t(lang,"language"):sheet==="odds"?t(lang,"odds"):t(lang,"myData")}</h2><button className="grid h-12 w-12 place-items-center" onClick={()=>setSheet(null)}><X/></button></div>{sheet==="language"?<div className="grid grid-cols-2 gap-2">{(Object.entries(langNames) as [Lang,string][]).map(([id,name])=><button key={id} onClick={()=>{setLang(id);pulse.updateProfile({lang:id});setSheet(null);}} className={`min-h-12 rounded-md border px-3 text-left ${lang===id?"border-neon bg-neon/10 text-neon":"border-line bg-surface-2"}`}>{name}<span className="ml-2 text-[10px] uppercase">{id}</span></button>)}</div>:sheet==="odds"?<><p className="mb-4 text-sm text-ink-2">{t(lang,"everySpin")}</p>{(state?.wheelOdds??[]).map(p=><div key={p.prizeId} className="flex justify-between border-b border-line py-3 text-sm"><span>{p.name[lang]}</span><span className="font-mono text-muted">{p.pct.toFixed(2)}%</span></div>)}<p className="mt-3 text-xs text-muted">Odds reflect currently available prizes.</p></>:<><div className="rounded-md border border-line bg-surface-2 p-4"><p className="text-[10px] font-bold tracking-widest text-muted">{t(lang,"pseudonym")}</p><p className="mt-1 break-all font-mono text-sm">{me?.deviceId}</p><p className="mt-4 text-sm">{t(lang,"opsConsent")}: {me?.consentOps?"✓":"—"}</p><p className="mt-1 text-sm">{t(lang,"marketing")}: {me?.consentMarketing?"✓":"—"}</p></div><button className="mt-4 min-h-12 w-full rounded-md border border-crit text-crit" onClick={()=>{["pulse.deviceId","pulse.profile","pulse.closures","pulse.outbox","pulse.lang"].forEach(key=>localStorage.removeItem(key));window.location.reload();}}>{t(lang,"delete")}</button></>}</motion.section></div>}
      {toast&&<motion.div initial={{y:-50,opacity:0}} animate={{y:0,opacity:1}} exit={{opacity:0}} className="fixed left-3 right-3 top-[calc(env(safe-area-inset-top)+12px)] z-[60] flex items-center gap-3 rounded-lg border border-neon/40 bg-navy p-4 shadow-xl"><CheckCircle2 className="shrink-0 text-neon" size={18}/><p className="text-sm">{toast}</p></motion.div>}
    </>}</AnimatePresence>
  </div>;
}

function Onboarding({step,lang,setLang,ticket,setTicket,marketing,setMarketing,onNext}:{step:number;lang:Lang;setLang:(v:Lang)=>void;ticket:TicketType;setTicket:(v:TicketType)=>void;marketing:boolean;setMarketing:(v:boolean)=>void;onNext:()=>void}) {
  const tickets: TicketType[] = ["GA","GOLDEN","VIP","CAMPING"];
  return <main className="flex min-h-dvh items-center justify-center bg-bg px-5 py-8" style={{paddingTop:"max(24px, env(safe-area-inset-top))",paddingBottom:"max(24px, env(safe-area-inset-bottom))"}}><div className="w-full max-w-md">
    <div className="mb-8 flex justify-center"><Logo animated size={56}/></div><p className="mb-7 text-center text-sm text-muted">{t(lang,"tagline")}</p>
    <div className="mb-6 flex justify-center gap-2">{[0,1,2].map(n=><span key={n} className={`h-1 w-10 rounded-full ${n<=step?"bg-neon":"bg-surface-3"}`}/>)}</div>
    {step===0&&<><h1 className="display mb-4 py-0.5 text-3xl" style={{lineHeight:1.25}}>{t(lang,"language")}</h1><div className="grid grid-cols-2 gap-3">{Object.entries(langNames).map(([id,name])=><button key={id} data-testid={`onboarding-language-${id}`} onClick={()=>setLang(id as Lang)} className={`min-h-[76px] rounded-lg border p-3 text-lg font-bold ${lang===id?"border-neon bg-neon-dim text-neon":"border-line bg-surface"}`}>{name}</button>)}</div></>}
    {step===1&&<><h1 className="display mb-2 py-0.5 text-3xl" style={{lineHeight:1.25}}>{t(lang,"ticket")}</h1><p className="mb-4 text-sm text-muted">{t(lang,"ticketHint")}</p><div className="grid grid-cols-2 gap-3">{tickets.map((id)=><button key={id} onClick={()=>setTicket(id)} className={`min-h-[76px] rounded-lg border p-3 text-left ${ticket===id?"border-neon bg-neon-dim":"border-line bg-surface"}`}><span className="block font-bold">{ticketNames[lang][id]}</span><span className="text-xs text-muted">{id}</span></button>)}</div></>}
    {step===2&&<><h1 className="display mb-4 py-0.5 text-3xl" style={{lineHeight:1.25}}>{t(lang,"consent")}</h1><div className="space-y-3"><div className="rounded-lg border border-neon/40 bg-surface p-4"><div className="flex items-center justify-between gap-3"><div><b className="text-sm">{t(lang,"opsConsent")}</b><p className="mt-1 text-xs text-muted">{t(lang,"opsDetail")}</p></div><span className="flex items-center gap-2 rounded-full bg-neon-dim px-3 py-2 text-[10px] font-extrabold tracking-wider text-neon"><ShieldCheck size={15}/>{t(lang,"opsOn")}</span></div></div><button onClick={()=>setMarketing(!marketing)} className="flex min-h-20 w-full items-center justify-between rounded-lg border border-line bg-surface p-4 text-left"><span><b className="text-sm">{t(lang,"marketing")}</b><span className="mt-1 block text-xs text-muted">{t(lang,"marketingDetail")}</span></span><span className={`h-7 w-12 rounded-full p-1 ${marketing?"bg-neon":"bg-surface-3"}`}><span className={`block h-5 w-5 rounded-full bg-ink transition-transform ${marketing?"translate-x-5":""}`}/></span></button></div><p className="mt-4 text-center text-xs text-muted">{t(lang,"privacy")}</p></>}
    <button data-testid="onboarding-next" onClick={onNext} className="mt-7 min-h-14 w-full rounded-md bg-neon px-5 font-extrabold text-on-neon shadow-[var(--glow-neon)]">{step===2?t(lang,"enter"):<span className="inline-flex items-center gap-2">{t(lang,"continue")} <ChevronRight size={18}/></span>}</button>
  </div></main>;
}

function VenueMap({state,lang,selected,onSelect}:{state:PublicState;lang:Lang;selected:string|null;onSelect:(id:string)=>void}) {
  const waitById=Object.fromEntries(state.facilities.map(f=>[f.id,f.waitMin]));
  const color=(wait:number)=>wait<4?"var(--color-ok)":wait<8?"var(--color-ok-2)":wait<14?"var(--color-warn)":wait<20?"var(--color-hot)":"var(--color-crit)";
  const labelLayout:Record<string,{x:number;y:number;anchor:"start"|"middle"|"end"}>={
    gate_a:{x:66,y:338,anchor:"start"},gate_b:{x:540,y:40,anchor:"start"},gate_c:{x:990,y:300,anchor:"end"},gate_gc:{x:500,y:455,anchor:"middle"},
    wc_lidl:{x:366,y:148,anchor:"start"},wc_rink:{x:760,y:218,anchor:"middle"},wc_beach:{x:250,y:458,anchor:"middle"},wc_ring:{x:90,y:262,anchor:"middle"},
    bar_beach:{x:350,y:573,anchor:"end"},bar_central:{x:680,y:292,anchor:"middle"},bar_ring:{x:255,y:292,anchor:"middle"},food_court:{x:830,y:368,anchor:"middle"},
  };
  return <svg viewBox="0 0 1000 640" className="block w-full" role="img" aria-label={t(lang,"map")}>
    <defs><radialGradient id="ground"><stop stopColor="var(--color-navy)"/><stop offset="1" stopColor="var(--color-bg-deep)"/></radialGradient><filter id="blur"><feGaussianBlur stdDeviation="24"/></filter></defs>
    <rect width="1000" height="640" fill="url(#ground)"/><rect y={SEA_Y} width="1000" height="50" fill="var(--color-navy-2)"/>
    {[0,1,2].map(i=><path key={i} d={`M0 ${596+i*14} Q180 ${585+i*14} 350 ${596+i*14} T700 ${596+i*14} T1000 ${596+i*14}`} fill="none" stroke="var(--color-info)" opacity=".15"/>)}
    {STAGES.map(s=><g key={s.id}><rect x={s.x-85} y={s.y-18} width="170" height="36" rx="8" fill="var(--color-surface-2)" stroke="var(--color-line-strong)"/><text x={s.x} y={s.y+8} fill="var(--color-ink-2)" textAnchor="middle" fontSize="26" fontWeight="700" fontFamily="var(--font-sans)">{s.name}</text></g>)}
    {FACILITIES.map(f=>{const wait=waitById[f.id]??0;return wait>3?<circle key={`heat-${f.id}`} cx={f.x} cy={f.y} r={(40+wait*4)*1.8} fill={color(wait)} opacity=".22" filter="url(#blur)"/>:null})}
    {LANDMARKS.filter(l=>l.id==="lidl"||l.id==="rink").map(l=>{const width=l.id==="lidl"?104:180;const lx=l.id==="lidl"?415:860;const ly=l.id==="lidl"?74:84;return <g key={l.id} opacity=".78"><rect x={lx-width/2} y={ly-16} width={width} height="32" rx="8" fill="var(--color-surface-2)" stroke="var(--color-line)"/><text x={lx} y={ly+6} fill="var(--color-muted)" textAnchor="middle" fontSize="20" fontWeight="600">{l.label[lang]}</text></g>})}
    {FACILITIES.map(f=>{const wait=waitById[f.id]??0;const r=Math.max(14,Math.min(61,(8+Math.sqrt(wait)*.9)*1.8));const label=labelLayout[f.id]??{x:f.x,y:f.y+r+19,anchor:"middle" as const};return <g key={f.id} onClick={()=>onSelect(f.id)} className="cursor-pointer"><circle cx={f.x} cy={f.y} r={r+5} fill="none" stroke={selected===f.id?"var(--color-neon)":color(wait)} strokeWidth={selected===f.id?3:1.5} opacity=".65"/><circle cx={f.x} cy={f.y} r={r+2} fill="none" stroke={color(wait)} strokeWidth="1.5" opacity=".65" className={wait>3?"animate-ping-slow":""} style={{transformBox:"fill-box",transformOrigin:"center"}}/><circle cx={f.x} cy={f.y} r={r} fill={color(wait)} fillOpacity=".88" stroke="var(--color-bg)" strokeWidth="4"/><circle cx={f.x} cy={f.y} r="5" fill="var(--color-bg)"/><text x={label.x} y={label.y} textAnchor={label.anchor} fill="var(--color-ink-2)" fontSize="26" fontWeight="700" paintOrder="stroke" stroke="var(--color-bg)" strokeWidth="4">{f.short}</text></g>})}
    <circle cx="510" cy="335" r="14" fill="var(--color-neon)" stroke="white" strokeWidth="3"><animate attributeName="r" values="7;11;7" dur="2s" repeatCount="indefinite"/></circle>
    <text x="510" y="305" textAnchor="middle" fill="var(--color-ink)" fontSize="26" fontWeight="700" paintOrder="stroke" stroke="var(--color-bg)" strokeWidth="4">{t(lang,"yourPlace")}</text>
  </svg>;
}

function FacilitySheet({id,state,lang,onClose,onReport,disabled}:{id:string;state:PublicState;lang:Lang;onClose:()=>void;onReport:(id:string,l:QueueLevel)=>void;disabled:boolean}) {
  const f=FACILITIES.find(x=>x.id===id)!;const wait=state.facilities.find(x=>x.id===id)?.waitMin??0;
  return <section className="fixed inset-x-3 bottom-3 z-30 rounded-xl border border-line bg-surface p-4 shadow-2xl"><div className="flex items-start justify-between"><div><p className="text-xs text-muted">{f.kind.toUpperCase()}</p><h3 className="mt-1 font-bold">{f.name[lang]}</h3><p className="font-mono text-sm text-neon">{wait<1?t(lang,"free"): `~${Math.round(wait)} min`}</p></div><button onClick={onClose} className="grid h-12 w-12 place-items-center"><X/></button></div><p className="mt-3 text-xs text-muted">{t(lang,"ask")}</p><div className="mt-2 flex gap-2">{levels.map((l,i)=><button disabled={disabled} key={l} onClick={()=>onReport(id,l)} className="min-h-12 flex-1 rounded-md border border-line bg-surface-2 text-sm font-bold disabled:opacity-40" style={{color:levelColor[l]}}>{[t(lang,"small"),t(lang,"medium"),t(lang,"large")][i]}</button>)}</div></section>;
}
function ECG(){return <div className="grid h-44 place-items-center"><svg viewBox="0 0 300 40" className="w-4/5 text-neon" aria-label="Loading"><path d="M0 22H112l12-1 14-17 15 33 14-24 10 9H300" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="320" className="animate-[ecg-draw_1.2s_ease-out_infinite]"/></svg></div>}
