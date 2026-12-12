import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useMotionValue, useMotionValueEvent, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { Link, useLocation } from "react-router-dom";
import { Activity, Check, CheckCircle2, ChevronRight, Clock3, Disc3, EyeOff, Grid3x3, MapPin, ShieldCheck, Trash2, Users, WifiOff, X } from "lucide-react";
import { FACILITIES, LINEUP, STAGES, VENUES, VENUE_IDS, ZONES } from "@shared/venue";
import { FestivalMap } from "@/ui/map/FestivalMap";
import { useVenue } from "@/lib/useVenue";
import type { Lang, LineupSlot, PublicState, QueueLevel, TicketType } from "@shared/types";
import { BorderBeam } from "@/components/magicui/border-beam";
import { Marquee } from "@/components/magicui/marquee";
import { NumberTicker } from "@/components/magicui/number-ticker";
import { Particles } from "@/components/magicui/particles";
import { ShimmerButton } from "@/components/magicui/shimmer-button";
import { formatClock } from "@shared/time";
import { Logo, PulseMark } from "@/ui/Logo";
import { shouldUseMock, useMockPublicPulse, usePublicPulse } from "./data";
import { copy, detectLanguage, t } from "./i18n";
import Wheel from "./Wheel";
import type { PublicPulse } from "@/lib/usePublicPulse";
import { getDeviceId, getStoredProfile } from "@/lib/device";
import { enablePush } from "@/lib/push";
import type { PlaceReading } from "@shared/engine/manual";
import { wheelProgress } from "@shared/engine/wheel";
import { rangeText, waitText } from "@/ui/map/crowd";

const levels: QueueLevel[] = ["S", "M", "L"];
const levelColor = { S: "var(--color-ok)", M: "var(--color-warn)", L: "var(--color-crit)" };
const langNames: Record<Lang, string> = { ro: "Română", en: "English", bg: "Български", hu: "Magyar" };
const localeByLang: Record<Lang, string> = { ro: "ro-RO", en: "en", bg: "bg-BG", hu: "hu-HU" };
const ticketNames: Record<Lang,Record<TicketType,string>> = {
  ro: { GA:"Acces general", GA_PLUS:"Acces general Plus", GOLDEN:"Golden Circle", VIP:"VIP", UVIP:"Ultra VIP", UVIP_GOLDEN:"Ultra VIP + Golden Circle", CAMPING:"Camping" },
  en: { GA:"General Access", GA_PLUS:"General Access Plus", GOLDEN:"Golden Circle", VIP:"VIP", UVIP:"Ultra VIP", UVIP_GOLDEN:"Ultra VIP + Golden Circle", CAMPING:"Camping" },
  bg: { GA:"Общ достъп", GA_PLUS:"Общ достъп Плюс", GOLDEN:"Golden Circle", VIP:"VIP", UVIP:"Ultra VIP", UVIP_GOLDEN:"Ultra VIP + Golden Circle", CAMPING:"Къмпинг" },
  hu: { GA:"Általános belépő", GA_PLUS:"Általános belépő Plus", GOLDEN:"Golden Circle", VIP:"VIP", UVIP:"Ultra VIP", UVIP_GOLDEN:"Ultra VIP + Golden Circle", CAMPING:"Kemping" },
};

export default function PublicApp() {
  useVenue();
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
  const [shareLocation, setShareLocation] = useState(false);
  const [step, setStep] = useState(pulse.onboarded ? 3 : 0);
  const [overlay, setOverlay] = useState(false);
  const [answered, setAnswered] = useState(false);
  const [answerLevel, setAnswerLevel] = useState<QueueLevel | null>(null);
  const [ackCount, setAckCount] = useState(42);
  const [selected, setSelected] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"odds" | "data" | "language" | "location" | null>(null);
  const [cooldowns, setCooldowns] = useState<Record<string, number>>({});
  const cooldownsRef = useRef<Record<string, number>>({});
  const pendingReportsRef = useRef(0);
  const [toast, setToast] = useState<{ text: string; wheelCta?: boolean } | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const [hereId, setHereId] = useState<string | null>(null);
  const [popup, setPopup] = useState<PublicPulse["recommendations"][number] | null>(null);
  const seenPopups = useRef(new Set<string>());
  const previousOutbox = useRef(pulse.outboxCount);
  const previewing = !!pulse.liveVenueId && pulse.venueId !== pulse.liveVenueId;
  useEffect(() => { setSelected(null); }, [pulse.venueId]);

  const flash = (text: string, ms = 2600, wheelCta = false) => {
    window.clearTimeout(toastTimer.current);
    setToast({ text, wheelCta });
    toastTimer.current = window.setTimeout(() => setToast(null), ms);
  };
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  useEffect(() => { if (pulse.state?.me.lang && pulse.state.me.lang !== lang) setLang(pulse.state.me.lang); }, [pulse.state?.me.lang]);
  useEffect(() => { if (pulse.onboarded) setStep(3); }, [pulse.onboarded]);
  useEffect(() => { if (pulse.onboarded) void enablePush(lang); }, [pulse.onboarded, lang]);
  useEffect(() => {
    if (previousOutbox.current > 0 && pulse.outboxCount === 0 && pulse.connected) flash(t(lang, "synced"), 2200);
    previousOutbox.current = pulse.outboxCount;
  }, [pulse.outboxCount, pulse.connected, lang]);
  useEffect(() => { if (pulse.lastAck) setAckCount(pulse.lastAck.confirmations); }, [pulse.lastAck]);
  useEffect(() => { if (pulse.question && step === 3) {
    setOverlay(true); setAnswered(false); if (navigator.vibrate) navigator.vibrate([30, 40, 30]);
    if ("Notification" in window && Notification.permission === "granted" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.ready.then((registration) => registration.active?.postMessage({ type: "SHOW_PULSE_QUESTION", questionId: pulse.question?.id, facilityId: pulse.question?.facilityId, title: t(lang,"notificationTitle"), body: pulse.question?.text[lang], levels: { S: t(lang,"small"), M: t(lang,"medium"), L: t(lang,"large") }, deviceId: getDeviceId() }));
    }
  } }, [pulse.question?.id, step, lang]);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    const handler = (event: MessageEvent) => {
      if (event.data?.type === "PULSE_ANSWERED") { setOverlay(true); setAnswered(true); setAnswerLevel(event.data.level); window.setTimeout(() => { setOverlay(false); setAnswered(false); pulse.dismissQuestion(); }, 1600); return; }
      if (event.data?.type === "PULSE_ANSWER" && ["S", "M", "L"].includes(event.data.level)) {
        setOverlay(true); setAnswered(true); setAnswerLevel(event.data.level);
        pulse.report(event.data.facilityId || "wc_berarie", event.data.level, event.data.questionId);
        window.setTimeout(() => { setOverlay(false); setAnswered(false); pulse.dismissQuestion(); }, 1600);
      }
    };
    navigator.serviceWorker.addEventListener("message", handler);
    return () => navigator.serviceWorker.removeEventListener("message", handler);
  }, [pulse]);
  useEffect(() => {
    if (!pulse.closures.length) return;
    const c = pulse.closures[0]; flash(c.text[lang], 6000);
    if (navigator.vibrate) navigator.vibrate([20, 35, 20]);
  }, [pulse.closures, lang]);
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      for (const [k, until] of Object.entries(cooldownsRef.current)) {
        if (until <= now) delete cooldownsRef.current[k];
      }
      setCooldowns((current) => Object.fromEntries(Object.entries(current).filter(([, until]) => until > now)));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const state = pulse.state;
  const manual = state?.manual;
  const setHere = (id: string | null) => { setHereId(id); pulse.here(id); };
  useEffect(() => { const r = pulse.recommendations.find((x) => x.popup && !seenPopups.current.has(x.id)); if (r) { seenPopups.current.add(r.id); setPopup(r); if (navigator.vibrate) navigator.vibrate([30, 40, 30]); } }, [pulse.recommendations]);
  useEffect(() => { setHereId(null); }, [pulse.venueId]);
  const me = state?.me;
  const langCopy = copy[lang];
  const reputationIndex = me?.reputation === "nou" ? 0 : me?.reputation === "localnic" ? 1 : me?.reputation === "veteran" ? 2 : 3;
  const sortedFacilities = useMemo(() => [...FACILITIES].sort((a, b) => manual ? ((manual.places[b.id]?.wait?.mid ?? -1) - (manual.places[a.id]?.wait?.mid ?? -1)) : (state?.facilities.find((f) => f.id === b.id)?.waitMin ?? 0) - (state?.facilities.find((f) => f.id === a.id)?.waitMin ?? 0)), [state?.facilities, manual]);
  const reports = me?.validatedReports ?? 0;
  const spins = me?.spinsAvailable ?? 0;
  const wheelMeta = state?.wheelMeta ?? { enabled: true, thresholds: [5, 10] as [number, number], spinsPerDayCap: 2 };
  const codesPaused = wheelMeta.codeGenerationEnabled === false;
  const maxCodesTotal = wheelMeta.maxCodesTotal ?? 0;
  const codesRemaining = wheelMeta.codesRemaining ?? null;
  const codesExhausted = maxCodesTotal > 0 && codesRemaining === 0;
  const canSpinCode = wheelMeta.enabled && !codesPaused && !codesExhausted;
  const progress = wheelProgress(reports, me?.spinsUsedToday ?? 0, spins, wheelMeta);
  useEffect(() => { pendingReportsRef.current = 0; }, [reports]);
  const prevSpins = useRef(spins);
  useEffect(() => {
    if (step === 3 && spins > prevSpins.current) {
      flash(t(lang, "spinUnlockedToast"), 3600, true);
      if (navigator.vibrate) navigator.vibrate([25, 40, 25]);
    }
    prevSpins.current = spins;
  }, [spins, step, lang]);
  const next = state?.nextWave;
  const nextSlot = state?.lineup.find((s) => s.id === next?.slotId);

  const startApp = async () => {
    pulse.updateProfile({ lang, ticket, consentOps: true, consentMarketing: marketing, consentLocation: shareLocation, zoneId: "center" });
    if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission().then((p) => { if (p === "granted") void enablePush(lang); });
    else void enablePush(lang);
    setStep(3);
  };
  const answer = (level: QueueLevel) => {
    if (answered) return;
    setAnswered(true);
    setAnswerLevel(level);
    if (navigator.vibrate) navigator.vibrate(12);
    pulse.report(pulse.question?.facilityId ?? "wc_berarie", level, pulse.question?.id);
    setAckCount(pulse.lastAck?.confirmations ?? 42);
    window.setTimeout(() => { setOverlay(false); setAnswered(false); pulse.dismissQuestion(); }, 1600);
  };
  const quickReport = (facilityId: string, level: QueueLevel) => {
    const now = Date.now();
    if ((cooldownsRef.current[facilityId] ?? 0) > now) return;
    cooldownsRef.current[facilityId] = now + 180000;
    pulse.report(facilityId, level);
    setCooldowns((current) => ({ ...current, [facilityId]: now + 180000 }));
    const prevProg = wheelProgress(reports + pendingReportsRef.current, me?.spinsUsedToday ?? 0, spins, wheelMeta);
    pendingReportsRef.current += 1;
    const nextProg = wheelProgress(reports + pendingReportsRef.current, me?.spinsUsedToday ?? 0, spins, wheelMeta);
    if (!prevProg.capReached && !prevProg.allEarned && prevProg.remaining === 1) {
      flash(t(lang, "spinUnlockedToast"), 3400, true);
    } else if (!prevProg.capReached && !prevProg.allEarned && prevProg.remaining > 1) {
      flash(t(lang, "spinProgressToast", { current: nextProg.current, target: nextProg.target, remaining: nextProg.remaining }), 2400);
    } else {
      flash(t(lang, "thanks"), 1800);
    }
  };
  const setLocation = (on: boolean) => { pulse.updateProfile({ consentLocation: on }); setSheet(null); flash(t(lang, on ? "locStarted" : "locStopped")); };
  const consentStep = () => { if (step === 2) void startApp(); else setStep(step + 1); };

  if (step < 3) return <Onboarding step={step} lang={lang} setLang={setLang} ticket={ticket} setTicket={setTicket} marketing={marketing} setMarketing={setMarketing} shareLocation={shareLocation} setShareLocation={setShareLocation} onNext={consentStep}/>;

  const onWheel = location.pathname.endsWith("/roata");
  const statusLine = ((pulse.feed === "sim" && !previewing) || !pulse.connected || pulse.outboxCount > 0) && <div className={`flex items-center gap-2 text-xs ${!pulse.connected?"text-warn":"text-info"}`}>{pulse.connected?<Activity size={15}/>:<WifiOff size={15}/>} {pulse.outboxCount ? `${pulse.outboxCount} ${t(lang,"queued")}` : !pulse.connected ? t(lang,"offline") : t(lang,"sim")}</div>;
  const pickFacility = (id: string) => { setSelected(id); document.getElementById("pulse-map")?.scrollIntoView({behavior:reduce?"auto":"smooth",block:"start"}); };

  return <div className="relative min-h-dvh overflow-x-clip bg-bg pb-[calc(20px+env(safe-area-inset-bottom))] text-ink">
    <div className="night-haze" aria-hidden/>
    {onWheel ? <div className="relative z-[1]"><div className="px-4 pt-[max(8px,env(safe-area-inset-top))] text-center text-[11px] font-medium text-muted">{t(lang,"strip")}</div><Wheel lang={lang} pulse={pulse} onOdds={() => setSheet("odds")}/></div> : <>
      <TopBar lang={lang} reputation={langCopy.reputation[reputationIndex]} spins={spins} progress={progress} wheelActive={canSpinCode} onLanguage={()=>setSheet("language")}/>
      <Hero lang={lang} next={next} lineup={state?.lineup ?? LINEUP} clockT={state?.clock.t}/>
      <div className="relative z-[2] mx-auto -mt-6 w-full max-w-6xl px-4 lg:-mt-10 lg:px-8">
        {statusLine && <div className="mb-3">{statusLine}</div>}
        {/* Phone: reward, map, queues, inbox in one column. Desktop: everything left, the map sticky on the right. */}
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-x-8">
          <div className="min-w-0 space-y-3 lg:col-start-1">
            <RewardStrip lang={lang} spins={spins} progress={progress} enabled={wheelMeta.enabled} codesPaused={codesPaused} codesExhausted={codesExhausted} codesRemaining={codesRemaining} maxCodesTotal={maxCodesTotal} prizesCount={me?.prizes.length ?? 0}/>
            {manual && hereId && <ManualIntro lang={lang} hereName={FACILITIES.find(f=>f.id===hereId)?.name[lang]} onStop={()=>setHere(null)}/>}
          </div>
          <section className="panel min-w-0 overflow-hidden rounded-2xl border border-line lg:sticky lg:top-20 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
            <div className="flex items-center justify-between px-4 pt-4"><h2 className="text-[17px] font-semibold">{t(lang,"map")}</h2>{previewing ? <span className="text-[11px] font-medium text-info">{t(lang,"preview")}</span> : <span className="flex items-center gap-1.5 text-[11px] font-medium text-neon"><i className="h-1.5 w-1.5 animate-live rounded-full bg-neon"/>live</span>}</div>
            <VenueSwitch pulse={pulse} lang={lang}/>
            {state ? <VenueMap state={state} lang={lang} selected={selected} onClose={()=>setSelected(null)} hereId={hereId} onHere={setHere} onReport={quickReport} cooldowns={cooldowns}/> : <ECG/>}
          </section>
          <div className="flex min-w-0 flex-col gap-5 lg:col-start-1">
            {!manual && <LocationCard lang={lang} location={state?.location} sharing={!!me?.consentLocation} demo={!previewing} onToggle={() => me?.consentLocation ? setLocation(false) : setSheet("location")} onExplain={() => setSheet("location")}/>}
            <section aria-labelledby="queues-title" className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between px-0.5"><h2 id="queues-title" className="text-[17px] font-semibold">{t(lang,"queues")}</h2>{previewing ? <span className="text-[11px] font-medium text-info">{t(lang,"preview")}</span> : <span className="flex items-center gap-1.5 text-[11px] font-medium text-neon"><i className="h-1.5 w-1.5 animate-live rounded-full bg-neon"/>live</span>}</div>
              {manual ? <ManualQueues lang={lang} places={manual.places} onPick={pickFacility} order={sortedFacilities.map(f=>f.id)} cooldowns={cooldowns} onReport={quickReport}/> : <>{sortedFacilities.slice(0,5).map((facility) => {
                const fs = state?.facilities.find((f)=>f.id===facility.id);
                return <QueueRow key={facility.id} lang={lang} name={facility.name[lang]} landmark={facility.landmark[lang]} wait={fs?.waitMin??0} disabled={(cooldowns[facility.id]??0)>Date.now()} onPick={()=>pickFacility(facility.id)} onReport={(level)=>quickReport(facility.id,level)}/>;
              })}
              {sortedFacilities.length>5&&<MoreQueues lang={lang} count={sortedFacilities.length}>{sortedFacilities.slice(5).map(f=>{const wait=state?.facilities.find(x=>x.id===f.id)?.waitMin??0;const lv=levelOf(wait);return <CompactQueueRow key={f.id} lang={lang} name={f.name[lang]} subtitle={f.landmark[lang]} stripeColor={levelColor[lv]} readout={wait<1?t(lang,"free"):`~${Math.round(wait)} min`} disabled={(cooldowns[f.id]??0)>Date.now()} onPick={()=>pickFacility(f.id)} onReport={(level)=>quickReport(f.id,level)}/>;})}</MoreQueues>}</>}
            </section>
            <section className="space-y-2.5"><h2 className="px-0.5 text-[17px] font-semibold">{t(lang,"inbox")}</h2>
              <AnimatePresence initial={false}>
              {pulse.closures.slice(0,2).map((c)=><motion.article layout key={c.id} initial={reduce?false:{opacity:0,y:-8,scale:.98}} animate={{opacity:1,y:0,scale:1}} className="relative flex gap-3 overflow-hidden rounded-xl border border-neon/25 bg-neon/[.05] p-3.5"><CheckCircle2 className="mt-0.5 shrink-0 text-neon" size={19}/><p className="text-sm leading-relaxed">{c.text[lang]}</p></motion.article>)}
              </AnimatePresence>
              {pulse.recommendations.map((r)=><article key={r.id} className="panel flex gap-3 rounded-xl border border-line p-3.5"><MapPin className="mt-0.5 shrink-0 text-info" size={19}/><p className="text-sm leading-relaxed">{r.text[lang]} <span className="text-muted">{t(lang,"rec")}</span></p></article>)}
              {pulse.notices.map((n)=><article key={n.id} className={`rounded-xl border p-3.5 text-sm leading-relaxed ${n.critical?"border-crit/50 bg-crit/10":"panel border-line"}`}>{n.critical&&<b className="mb-1 block text-[11px] font-bold text-crit">{t(lang,"official")}</b>}{n.text[lang]}</article>)}
              {!pulse.closures.length&&!pulse.recommendations.length&&!pulse.notices.length&&<div className="rounded-xl border border-dashed border-line-strong p-4 text-sm leading-relaxed text-muted">{t(lang,"inboxEmpty")}</div>}
            </section>
          </div>
        </div>
        <footer className="mt-8 flex flex-col items-center gap-1 pb-5 text-xs text-muted"><button onClick={()=>setSheet("odds")} className="min-h-11 px-3 underline decoration-line-strong underline-offset-4 hover:text-ink">{t(lang,"odds")}</button><button onClick={()=>setSheet("data")} className="min-h-11 px-3 underline decoration-line-strong underline-offset-4 hover:text-ink">{t(lang,"myData")}</button></footer>
      </div>
    </>}
    {createPortal(<AnimatePresence>{overlay && pulse.question && <motion.div key={pulse.question.id} data-testid="lockscreen" data-question-id={pulse.question.id} className="fixed inset-0 z-50 flex min-h-dvh flex-col overflow-y-auto bg-gradient-to-b from-navy via-bg to-bg-deep px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(12px,env(safe-area-inset-top))]" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}>
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden><span className="stage-beam animate-beam-sway left-[4%]" style={{"--beam-from":"-14deg","--beam-to":"4deg"} as CSSProperties}/><span className="stage-beam animate-beam-sway right-[2%] [animation-delay:-4s]" style={{"--beam-from":"10deg","--beam-to":"-6deg"} as CSSProperties}/></div>
      <div className="relative flex justify-between text-xs text-ink-2"><span>{new Date().toLocaleTimeString(localeByLang[lang], {hour:"2-digit",minute:"2-digit",hourCycle:"h23"})}　● ● ●</span><span>▰ 98%</span></div>
      <div className="relative mt-[9vh] text-center"><div className="display text-[86px]" style={{lineHeight:1.15}}>{new Date().toLocaleTimeString(localeByLang[lang], {hour:"2-digit",minute:"2-digit",hourCycle:"h23"})}</div><p className="mt-2 text-base text-ink-2">{new Date().toLocaleDateString(localeByLang[lang],{weekday:"long",month:"long",day:"numeric"})}</p></div>
      <motion.article initial={reduce?false:{y:"-120%",rotateX:24,opacity:0}} animate={{y:0,rotateX:0,opacity:1}} style={{transformPerspective:900}} transition={{type:"spring",stiffness:300,damping:28}} className="relative mx-auto mt-12 w-full max-w-md rounded-2xl border border-white/10 bg-surface/75 p-4 shadow-2xl backdrop-blur-xl">
        {!reduce && !answered && <BorderBeam size={90} duration={5} colorFrom="var(--color-neon)" colorTo="var(--color-stage)" borderWidth={1.5}/>}
        <div className="flex items-center gap-2"><PulseMark size={24}/><span className="text-[12px] font-bold">Pulse</span><span className="text-xs text-muted">· {t(lang,"now")}</span><button aria-label={t(lang,"close")} onClick={()=>{setOverlay(false);pulse.dismissQuestion();}} className="ml-auto grid h-12 w-12 place-items-center rounded-full text-muted"><X size={18}/></button></div>
        {!answered ? <><h2 className="mt-3 text-base font-bold">{t(lang,"questionTitle",{artist:pulse.question.triggeredBy?.artist ?? (LINEUP.find(s=>s.id==="m2")?.artist??"")})}</h2><p className="mt-1 text-sm leading-5 text-ink-2">{(pulse.question.ask ?? pulse.question.text)[lang]}</p><div className="mt-4 flex flex-col gap-2">{levels.map((level,i)=><motion.button whileTap={{scale:.96}} key={level} onClick={()=>answer(level)} className="group flex min-h-14 items-center justify-between rounded-xl border border-white/10 bg-white/5 px-4 text-left transition-colors hover:bg-white/10"><span className="font-bold">{[t(lang,"small"),t(lang,"medium"),t(lang,"large")][i]}</span><span className="text-xs text-muted">{[t(lang,"timeSmall"),t(lang,"timeMedium"),t(lang,"timeLarge")][i]}</span><span className="h-2.5 w-2.5 rounded-full transition-transform group-hover:scale-150" style={{background:levelColor[level],boxShadow:`0 0 12px ${levelColor[level]}`}}/></motion.button>)}</div><button onClick={()=>{setOverlay(false);pulse.dismissQuestion();}} className="mt-2 min-h-12 w-full text-sm text-muted">{t(lang,"unknown")}</button></> : <motion.div initial={{scale:.9,opacity:0}} animate={{scale:1,opacity:1}} className="py-8 text-center"><motion.div initial={reduce?false:{scale:0,rotate:-90}} animate={{scale:1,rotate:0}} transition={{type:"spring",stiffness:400,damping:18}} className="mx-auto grid h-14 w-14 place-items-center rounded-full text-on-neon" style={{background:levelColor[answerLevel??"S"],boxShadow:`0 0 32px -4px ${levelColor[answerLevel??"S"]}`}}><Check size={28}/></motion.div><p className="mt-3 text-base font-bold">{t(lang,"thankYou",{n:ackCount})}</p></motion.div>}
      </motion.article>
    </motion.div>}</AnimatePresence>, document.body)}
    <AnimatePresence>{sheet&&<Sheet key="sheet" title={sheet==="language"?t(lang,"language"):sheet==="odds"?t(lang,"odds"):sheet==="location"?(me?.consentLocation?t(lang,"locWhat"):t(lang,"locPromptTitle")):t(lang,"myData")} closeLabel={t(lang,"close")} onClose={()=>setSheet(null)}>
      {sheet==="location"?<LocationPrompt lang={lang} sharing={!!me?.consentLocation} onAllow={()=>setLocation(true)} onStop={()=>setLocation(false)} onClose={()=>setSheet(null)}/>:sheet==="language"?<div className="grid grid-cols-2 gap-2">{(Object.entries(langNames) as [Lang,string][]).map(([id,name])=><button key={id} onClick={()=>{setLang(id);pulse.updateProfile({lang:id});setSheet(null);}} className={`min-h-12 rounded-xl border px-3 text-left transition-colors ${lang===id?"border-neon bg-neon/10 text-neon":"border-line bg-surface-2 hover:border-line-strong"}`}>{name}<span className="ml-2 text-[11px] text-muted">{id}</span></button>)}</div>:sheet==="odds"?<><p className="mb-3 text-sm text-ink-2">{t(lang,"everySpin")}</p>{maxCodesTotal>0&&<p className="mb-3 rounded-xl border border-line bg-surface-2 px-3 py-2 font-mono text-xs text-ink-2">{codesExhausted?t(lang,"wheelCodesExhausted",{max:maxCodesTotal}):t(lang,"wheelCodesLeft",{n:codesRemaining??0,max:maxCodesTotal})}</p>}{(state?.wheelOdds??[]).map(p=><div key={p.prizeId} className="flex items-center justify-between gap-3 border-b border-line py-3 text-sm"><span className="min-w-0 flex-1">{p.name[lang]}{p.remaining!==undefined&&<span className="ml-2 font-mono text-[11px] text-muted">· {p.remaining===null?t(lang,"oddsUnlimited"):p.remaining===0?t(lang,"oddsExhausted"):t(lang,"oddsRemaining",{n:p.remaining})}</span>}</span><span className="flex shrink-0 items-center gap-2"><span className="h-1 w-16 overflow-hidden rounded-full bg-surface-3"><i className="block h-full rounded-full bg-stage" style={{width:`${Math.min(100,p.pct*2)}%`}}/></span><span className="w-14 text-right font-mono text-muted">{p.pct.toFixed(2)}%</span></span></div>)}<p className="mt-3 text-xs text-muted">Odds reflect currently available prizes.</p></>:<><div className="rounded-xl border border-line bg-surface-2 p-4"><p className="text-[11px] font-semibold text-muted">{t(lang,"pseudonym")}</p><p className="mt-1 break-all font-mono text-sm">{me?.deviceId}</p><p className="mt-4 text-sm">{t(lang,"opsConsent")}: {me?.consentOps?"✓":"—"}</p><p className="mt-1 text-sm">{t(lang,"marketing")}: {me?.consentMarketing?"✓":"—"}</p><p className="mt-1 text-sm">{t(lang,"locData")}: {me?.consentLocation?`✓ ${ZONES.find(z=>z.id===state?.location?.zoneId)?.name[lang]??""}`:"—"}</p></div>{me?.consentLocation&&<button className="mt-3 min-h-12 w-full rounded-xl border border-line-strong text-ink-2 transition-colors hover:text-ink" onClick={()=>setLocation(false)}>{t(lang,"locStop")}</button>}<button className="mt-4 min-h-12 w-full rounded-xl border border-crit text-crit transition-colors hover:bg-crit/10" onClick={()=>{pulse.updateProfile({consentLocation:false});["pulse.deviceId","pulse.profile","pulse.closures","pulse.outbox","pulse.lang"].forEach(key=>localStorage.removeItem(key));window.location.reload();}}>{t(lang,"delete")}</button></>}
    </Sheet>}</AnimatePresence>
    <AnimatePresence>{popup&&<motion.div key="alt-popup" data-testid="alt-popup" initial={reduce?false:{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 p-3 pb-[max(16px,env(safe-area-inset-bottom))] backdrop-blur-sm sm:items-center" onClick={()=>setPopup(null)}>
      <motion.article initial={reduce?false:{y:40,scale:.97}} animate={{y:0,scale:1}} transition={{type:"spring",stiffness:380,damping:30}} onClick={(e)=>e.stopPropagation()} className="relative w-full max-w-md overflow-hidden rounded-2xl border border-neon/40 bg-surface p-5 shadow-2xl">
        {!reduce && <BorderBeam size={90} duration={5} colorFrom="var(--color-neon)" colorTo="var(--color-stage)" borderWidth={1.5}/>}
        <div className="flex items-center gap-2"><PulseMark size={24}/><span className="text-[12px] font-bold">Pulse</span><span className="text-xs text-muted">· {t(lang,"now")}</span><button aria-label={t(lang,"close")} onClick={()=>setPopup(null)} className="ml-auto grid h-10 w-10 place-items-center rounded-full text-muted"><X size={18}/></button></div>
        <h2 className="mt-3 text-[19px] font-bold leading-snug">{MANUAL_T.altTitle[lang]}</h2>
        <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2">{popup.text[lang]}</p>
        <div className="mt-4 flex gap-2"><button onClick={()=>{pickFacility(popup.facilityId);setHere(null);setPopup(null);}} className="min-h-12 flex-1 rounded-xl bg-neon font-extrabold text-on-neon">{MANUAL_T.altGo[lang]}</button><button onClick={()=>setPopup(null)} className="min-h-12 rounded-xl border border-line-strong px-4 font-semibold">{MANUAL_T.altStay[lang]}</button></div>
      </motion.article>
    </motion.div>}</AnimatePresence>
    <AnimatePresence>{toast&&<motion.div key="toast" initial={reduce?false:{y:-50,opacity:0,scale:.96}} animate={{y:0,opacity:1,scale:1}} exit={{opacity:0,y:-20}} transition={{type:"spring",stiffness:420,damping:32}} className="fixed left-3 right-3 top-[calc(env(safe-area-inset-top)+12px)] z-[60] mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-neon/40 bg-navy/95 p-4 shadow-xl backdrop-blur"><CheckCircle2 className="shrink-0 text-neon" size={18}/><p className="min-w-0 flex-1 text-sm">{toast.text}</p>{toast.wheelCta&&<Link to="/p/roata" onClick={()=>setToast(null)} className="shrink-0 rounded-lg bg-neon px-3 py-1.5 text-xs font-extrabold text-on-neon">{t(lang,"spin")}</Link>}</motion.div>}</AnimatePresence>
  </div>;
}

const levelOf = (wait: number): QueueLevel => wait < 5 ? "S" : wait <= 15 ? "M" : "L";

type WheelProgress = ReturnType<typeof wheelProgress>;

/** Sticky top bar: transparent over the hero, frosted once you scroll. */
function TopBar({lang,reputation,spins,progress,wheelActive,onLanguage}:{lang:Lang;reputation:string;spins:number;progress:WheelProgress;wheelActive:boolean;onLanguage:()=>void}) {
  const { scrollY } = useScroll();
  const [solid, setSolid] = useState(false);
  useMotionValueEvent(scrollY, "change", (y) => setSolid(y > 40));
  const badge = !wheelActive ? "—" : spins > 0 ? String(spins) : progress.capReached ? "✓" : `${progress.current}/${progress.target}`;
  return <header className={`fixed inset-x-0 top-0 z-30 transition-[background-color,border-color,backdrop-filter] duration-300 ${solid?"glass border-b border-line":"border-b border-transparent"}`}>
    <div className={`overflow-hidden text-center text-[11px] font-medium text-muted transition-[height,opacity] duration-300 ${solid?"h-0 opacity-0":"h-auto pt-[max(8px,env(safe-area-inset-top))] opacity-100"}`}>{t(lang,"strip")}</div>
    <div className={`mx-auto flex max-w-6xl items-center justify-between px-4 lg:px-8 ${solid?"py-2 pt-[max(8px,env(safe-area-inset-top))]":"py-3"}`}>
      <Logo size={24}/>
      <div className="flex items-center gap-2">
        <Link to="/p/roata" data-testid="nav-wheel" className={`flex min-h-10 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-bold transition-colors ${spins > 0 && wheelActive ? "border-neon bg-neon text-on-neon shadow-[0_0_20px_-6px_var(--color-neon)]" : "border-line-strong bg-surface/60 text-ink hover:border-ink-2"}`}>
          <Disc3 size={15} className={spins > 0 && wheelActive ? "animate-[spin_3s_linear_infinite]" : "text-neon"}/>
          <span>{t(lang,"wheelMenu")}</span>
          <span className={`rounded-full px-1.5 py-0.5 font-mono text-[10.5px] leading-none ${spins > 0 && wheelActive ? "bg-on-neon/15 text-on-neon" : "bg-surface-3 text-ink-2"}`}>{badge}</span>
        </Link>
        <span className="hidden rounded-full border border-stage/40 bg-stage/10 px-2.5 py-1 text-[11px] font-semibold text-stage-soft sm:inline">{reputation.charAt(0)+reputation.slice(1).toLowerCase()}</span>
        <button aria-label={t(lang,"language")} onClick={onLanguage} className="grid min-h-11 min-w-11 place-items-center rounded-xl border border-line-strong bg-surface/50 px-3 font-mono text-[12px] font-semibold text-ink backdrop-blur transition-colors hover:border-ink-2">{lang.toUpperCase()}</button>
      </div>
    </div>
  </header>;
}

/**
 * Hero poster: the act on the main stage, lit by two swaying stage beams.
 * Scroll = parallax (beams lag, name lifts and recedes). Pointer / phone tilt = the name turns in 3D.
 */
function Hero({lang,next,lineup,clockT}:{lang:Lang;next:PublicState["nextWave"]|undefined;lineup:LineupSlot[];clockT?:number}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const beamsY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 160]);
  const nameY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : -70]);
  const nameScale = useTransform(scrollYProgress, [0, 1], [1, reduce ? 1 : .86]);
  const fade = useTransform(scrollYProgress, [0, .85], [1, reduce ? 1 : 0]);
  const mx = useMotionValue(0), my = useMotionValue(0);
  const rotY = useSpring(useTransform(mx, [-.5, .5], [-14, 14]), { stiffness: 120, damping: 18 });
  const rotX = useSpring(useTransform(my, [-.5, .5], [10, -10]), { stiffness: 120, damping: 18 });
  useEffect(() => {
    if (reduce || typeof DeviceOrientationEvent === "undefined") return;
    // Android/desktop give orientation without a prompt; iOS needs a permission we don't ask for here.
    const on = (e: DeviceOrientationEvent) => { if (e.gamma == null || e.beta == null) return; mx.set(Math.max(-.5, Math.min(.5, e.gamma / 50))); my.set(Math.max(-.5, Math.min(.5, (e.beta - 45) / 60))); };
    window.addEventListener("deviceorientation", on);
    return () => window.removeEventListener("deviceorientation", on);
  }, [reduce, mx, my]);
  const onMove = (e: ReactPointerEvent) => { if (reduce || e.pointerType !== "mouse") return; const r = e.currentTarget.getBoundingClientRect(); mx.set((e.clientX - r.left) / r.width - .5); my.set((e.clientY - r.top) / r.height - .5); };
  const ended = (next?.inMin ?? 0) < 0;
  const artist = next?.artist ?? (LINEUP.find(s=>s.id==="m2")?.artist ?? "");
  const inMin = next?.inMin ?? 10;
  const mm = String(Math.floor(inMin % 60)).padStart(2,"0"), ss = String(Math.floor((inMin % 1) * 60)).padStart(2,"0");
  const upcoming = useMemo(() => [...lineup].filter((s) => clockT === undefined || s.end > clockT).sort((a, b) => a.start - b.start).slice(0, 10), [lineup, clockT]);
  const stageName = (id: string) => STAGES.find((s) => s.id === id)?.name ?? "";
  return <section ref={ref} onPointerMove={onMove} onPointerLeave={() => { mx.set(0); my.set(0); }} className="relative isolate overflow-hidden bg-gradient-to-b from-navy via-[#0a1230] to-bg pb-14 pt-[calc(env(safe-area-inset-top)+92px)] lg:pb-20 lg:pt-32">
    <motion.div aria-hidden style={{ y: beamsY }} className="pointer-events-none absolute inset-0 -z-10">
      <span className="stage-beam animate-beam-sway left-[-6%]" style={{"--beam-from":"-16deg","--beam-to":"2deg"} as CSSProperties}/>
      <span className="stage-beam animate-beam-sway left-[34%] opacity-70 [animation-delay:-3s]" style={{"--beam-from":"-6deg","--beam-to":"8deg", background:"linear-gradient(180deg, color-mix(in srgb, var(--color-neon) 22%, transparent), color-mix(in srgb, var(--color-neon) 5%, transparent) 55%, transparent 80%)"} as CSSProperties}/>
      <span className="stage-beam animate-beam-sway right-[-6%] [animation-delay:-6s]" style={{"--beam-from":"14deg","--beam-to":"-3deg"} as CSSProperties}/>
      <Particles className="absolute inset-0" quantity={reduce ? 0 : 46} staticity={60} ease={70} size={0.5} color="#c39bff" refresh={false}/>
    </motion.div>
    <motion.div style={{ opacity: fade }} className="mx-auto max-w-6xl px-4 lg:px-8">
      <p className="text-[13px] font-medium text-stage-soft">{ended ? t(lang,"ended").charAt(0) + t(lang,"ended").slice(1).toLowerCase() : t(lang,"next")}</p>
      <div className="perspective-near mt-2 w-fit max-w-full">
        <motion.h1 style={{ y: nameY, scale: nameScale, rotateX: rotX, rotateY: rotY }} className="preserve-3d relative origin-left" aria-label={artist}>
          <span aria-hidden className="display absolute inset-0 block select-none text-transparent [-webkit-text-stroke:1.5px_rgb(162_89_255_/_.65)]" style={{ transform: "translateZ(-50px) translate(6px, 6px)", fontSize: "clamp(56px, 17vw, 152px)", lineHeight: 0.95 }}>{artist}</span>
          <span className="display relative block break-words text-ink [text-shadow:0_0_40px_rgb(162_89_255_/_.35)]" style={{ transform: "translateZ(30px)", fontSize: "clamp(56px, 17vw, 152px)", lineHeight: 0.95 }}>{artist}</span>
        </motion.h1>
      </div>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
        {ended
          ? <span className="font-mono text-[15px] font-semibold text-neon">{t(lang,"endedAgo",{n:Math.max(1,Math.floor(Math.abs(next?.inMin ?? 0)))}).toLowerCase()}</span>
          : <div className="ml-auto text-right"><span className="block text-[12px] text-muted">{t(lang,"ends")}</span><strong className="font-mono text-[34px] font-semibold leading-none text-neon [text-shadow:0_0_24px_color-mix(in_srgb,var(--color-neon)_35%,transparent)]">{mm}:{ss}</strong></div>}
      </div>
    </motion.div>
    {upcoming.length > 1 && <div className="relative mt-8 border-y border-line bg-bg/40 backdrop-blur-sm lg:mt-12">
      <Marquee pauseOnHover className="py-2.5 [--duration:52s] [--gap:2.25rem]" aria-label={t(lang,"tonight")}>
        {upcoming.map((slot) => <span key={slot.id} className="flex items-baseline gap-2 whitespace-nowrap"><span className="font-mono text-[11px] text-muted">{formatClock(slot.start)}</span><span className="display text-[18px] text-ink" style={{lineHeight:1.2}}>{slot.artist}</span><span className="text-[11px] text-stage-soft">{stageName(slot.stageId)}</span></span>)}
      </Marquee>
    </div>}
  </section>;
}

/** Progress to the next wheel spin, or the spin button once one is unlocked. Always clickable to open the Wheel. */
function RewardStrip({lang,spins,progress,enabled,codesPaused,codesExhausted,codesRemaining,maxCodesTotal,prizesCount}:{lang:Lang;spins:number;progress:WheelProgress;enabled:boolean;codesPaused:boolean;codesExhausted:boolean;codesRemaining:number|null;maxCodesTotal:number;prizesCount:number}) {
  if (!enabled || codesPaused || codesExhausted) {
    const label = !enabled ? t(lang,"wheelPaused") : codesPaused ? t(lang,"wheelCodesPaused") : t(lang,"wheelCodesExhausted",{max:maxCodesTotal});
    return <Link to="/p/roata" data-testid="reward-strip" className="panel flex items-center gap-3 rounded-2xl border border-line px-4 py-3 text-muted transition-colors hover:border-line-strong">
      <Disc3 size={18} className="shrink-0"/>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold">{label}</div>
        {prizesCount > 0 && <div className="text-[11.5px] text-ink-2">{t(lang,"wheelSeePrizes")} ({prizesCount})</div>}
      </div>
      <ChevronRight size={16} className="shrink-0"/>
    </Link>;
  }
  if (spins > 0) {
    return <Link to="/p/roata" data-testid="reward-strip" className="block">
      <ShimmerButton background="var(--color-neon)" shimmerColor="#ffffff" borderRadius="14px" className="min-h-14 w-full justify-between border-neon px-5 text-[16px] font-extrabold text-on-neon shadow-[0_0_32px_-8px_var(--color-neon)]">
        <span className="flex items-center gap-2">{t(lang,"spin")}{spins > 1 && <span className="rounded-full bg-on-neon/15 px-2 py-0.5 font-mono text-[12px]">×{spins}</span>}</span>
        <Disc3 className="animate-[spin_3s_linear_infinite]"/>
      </ShimmerButton>
    </Link>;
  }
  if (progress.capReached) {
    return <Link to="/p/roata" data-testid="reward-strip" className="panel flex items-center gap-3 rounded-2xl border border-line px-4 py-3 transition-colors hover:border-line-strong">
      <Disc3 size={18} className="shrink-0 text-neon"/>
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px] font-semibold">{t(lang,"wheelCapReached")}</div>
        <div className="text-[11.5px] text-muted">{t(lang,"wheelSeePrizes")} ({prizesCount})</div>
      </div>
      <ChevronRight size={16} className="shrink-0 text-muted"/>
    </Link>;
  }
  const pct = Math.min(100, Math.round((progress.current / Math.max(1, progress.target)) * 100));
  return <Link to="/p/roata" data-testid="reward-strip" className="panel block rounded-2xl border border-line px-4 py-3 transition-colors hover:border-line-strong">
    <div className="flex items-center gap-3">
      <Disc3 size={17} className="shrink-0 text-neon"/>
      <span className="shrink-0 font-display text-[22px] leading-none">{progress.current}<span className="text-muted">/{progress.target}</span></span>
      {progress.target <= 10
        ? <div className="flex min-w-12 flex-1 gap-1">{Array.from({length:progress.target},(_,i)=><div key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3"><motion.div className="h-full rounded-full bg-neon" initial={false} animate={{width:i<progress.current?"100%":"0%"}} transition={{type:"spring",stiffness:200,damping:24,delay:i*.04}}/></div>)}</div>
        : <div className="h-1.5 min-w-12 flex-1 overflow-hidden rounded-full bg-surface-3"><motion.div className="h-full rounded-full bg-neon" initial={false} animate={{width:`${pct}%`}} transition={{type:"spring",stiffness:200,damping:24}}/></div>}
      <span className="shrink-0 whitespace-nowrap text-[12px] text-ink-2">{t(lang,"spinLeftShort",{n:progress.remaining})}</span>
      <ChevronRight size={16} className="shrink-0 text-muted"/>
    </div>
    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-muted">
      <span>{t(lang,"wheelSubHint")}</span>
      {maxCodesTotal > 0 && codesRemaining !== null && <span className="font-mono text-[10.5px] text-ink-2">{t(lang,"wheelCodesLeft",{n:codesRemaining,max:maxCodesTotal})}</span>}
    </div>
  </Link>;
}

function QuickAnswerBar({lang,disabled,compact=false,onReport}:{lang:Lang;disabled:boolean;compact?:boolean;onReport:(level:QueueLevel)=>void}) {
  const labels = [t(lang,"small"),t(lang,"medium"),t(lang,"large")];
  return <div className="mt-2.5 flex items-center justify-between gap-2">
    <AnimatePresence mode="wait" initial={false}><motion.span key={disabled?"thanks":"ask"} initial={{opacity:0,y:4}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-4}} className={`whitespace-nowrap text-[12px] ${disabled?"font-semibold text-neon":"text-muted"}`}>{disabled?t(lang,"thanks"):t(lang,"ask")}</motion.span></AnimatePresence>
    <div className="flex gap-1 rounded-xl border border-line-strong bg-bg/50 p-1">{levels.map((lv,i)=><motion.button key={lv} whileTap={disabled?undefined:{scale:.92}} disabled={disabled} onClick={()=>onReport(lv)} className={`relative rounded-lg text-[12.5px] font-semibold text-ink-2 transition-colors hover:bg-surface-3 hover:text-ink disabled:opacity-40 ${compact?"min-h-9 min-w-[46px] px-2":"min-h-10 min-w-[54px] px-2.5"}`}><span className="absolute inset-x-3 bottom-1 h-0.5 rounded-full" style={{background:levelColor[lv]}}/>{labels[i]}</motion.button>)}</div>
  </div>;
}

/** One queue: tap the name to find it on the map; tap Mică/Medie/Mare to report. */
function QueueRow({lang,name,landmark,wait,disabled,onPick,onReport}:{lang:Lang;name:string;landmark:string;wait:number;disabled:boolean;onPick:()=>void;onReport:(level:QueueLevel)=>void}) {
  const level = levelOf(wait);
  const labels = [t(lang,"small"),t(lang,"medium"),t(lang,"large")];
  return <article className="panel relative overflow-hidden rounded-2xl border border-line py-3 pl-4 pr-3">
    <span aria-hidden className="absolute inset-y-3 left-0 w-1 rounded-r-full" style={{background:levelColor[level],boxShadow:`0 0 14px ${levelColor[level]}`}}/>
    <div className="flex items-center justify-between gap-3">
      <button className="min-h-8 min-w-0 flex-1 text-left" onClick={onPick}><span className="block truncate text-[14.5px] font-semibold">{name}</span><span className="block truncate text-[12px] text-muted">{landmark}</span></button>
      <div className="shrink-0 text-right"><span className="block whitespace-nowrap font-mono text-[17px] font-semibold leading-none">{wait<1?t(lang,"free"):<>~<NumberTicker value={Math.round(wait)}/> min</>}</span><span className="mt-1 block text-[11.5px] font-semibold" style={{color:levelColor[level]}}>{labels[["S","M","L"].indexOf(level)]}</span></div>
    </div>
    <QuickAnswerBar lang={lang} disabled={disabled} onReport={onReport}/>
  </article>;
}

function CompactQueueRow({lang,name,subtitle,stripeColor,readout,disabled,onPick,onReport}:{lang:Lang;name:string;subtitle:string;stripeColor:string;readout:string;disabled:boolean;onPick:()=>void;onReport:(level:QueueLevel)=>void}) {
  return <div className="rounded-xl border border-line bg-surface-2/70 p-3">
    <button onClick={onPick} className="flex w-full items-center gap-3 text-left text-xs transition-colors hover:opacity-90">
      <i className="h-8 w-1 shrink-0 rounded-full" style={{background:stripeColor}}/>
      <span className="min-w-0 flex-1"><b className="block truncate text-[13px]">{name}</b><span className="mt-0.5 block truncate text-muted">{subtitle}</span></span>
      <span className="shrink-0 font-mono text-[12px] font-semibold text-ink-2">{readout}</span>
    </button>
    <QuickAnswerBar lang={lang} disabled={disabled} compact onReport={onReport}/>
  </div>;
}

function MoreQueues({lang,count,children}:{lang:Lang;count:number;children:ReactNode}) {
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();
  return <div className="panel overflow-hidden rounded-2xl border border-line">
    <button onClick={()=>setOpen(v=>!v)} aria-expanded={open} className="flex min-h-12 w-full items-center justify-center gap-2 px-3 text-[13px] font-semibold"><motion.span animate={{rotate:open?90:0}}><ChevronRight size={16}/></motion.span>{t(lang,"seeAll",{n:count})}</button>
    <AnimatePresence initial={false}>{open&&<motion.div initial={reduce?false:{height:0,opacity:0}} animate={{height:"auto",opacity:1}} exit={{height:0,opacity:0}} transition={{duration:reduce?0:.28,ease:[0.16,1,0.3,1]}} className="overflow-hidden"><div className="space-y-1.5 px-2 pb-2">{children}</div></motion.div>}</AnimatePresence>
  </div>;
}

/** Bottom sheet on phones (drag down to close), centred dialog on desktop. */
function Sheet({title,closeLabel,onClose,children}:{title:string;closeLabel:string;onClose:()=>void;children:ReactNode}) {
  const reduce = useReducedMotion();
  return <motion.div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 backdrop-blur-[2px] sm:items-center sm:p-6" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onClick={onClose}>
    <motion.section role="dialog" aria-label={title} initial={reduce?false:{y:"100%"}} animate={{y:0}} exit={{y:"100%"}} transition={{type:"spring",stiffness:380,damping:38}} drag={reduce?false:"y"} dragConstraints={{top:0,bottom:0}} dragElastic={{top:0,bottom:.6}} onDragEnd={(_,info)=>{if(info.offset.y>110||info.velocity.y>600)onClose();}} onClick={e=>e.stopPropagation()} className="max-h-[82dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-line bg-surface p-5 pb-[max(24px,env(safe-area-inset-bottom))] sm:rounded-3xl">
      <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-strong sm:hidden" aria-hidden/>
      <div className="mb-4 flex items-center justify-between"><h2 className="display py-0.5 text-2xl" style={{lineHeight:1.25}}>{title}</h2><button aria-label={closeLabel} className="grid h-12 w-12 place-items-center rounded-full hover:bg-surface-2" onClick={onClose}><X/></button></div>
      {children}
    </motion.section>
  </motion.div>;
}

function Onboarding({step,lang,setLang,ticket,setTicket,marketing,setMarketing,shareLocation,setShareLocation,onNext}:{step:number;lang:Lang;setLang:(v:Lang)=>void;ticket:TicketType;setTicket:(v:TicketType)=>void;marketing:boolean;setMarketing:(v:boolean)=>void;shareLocation:boolean;setShareLocation:(v:boolean)=>void;onNext:()=>void}) {
  const tickets: TicketType[] = ["GA","GA_PLUS","GOLDEN","VIP","UVIP","UVIP_GOLDEN","CAMPING"];
  const reduce = useReducedMotion();
  const choice = (on: boolean) => `relative min-h-[76px] rounded-2xl border p-3 text-left transition-colors ${on?"border-neon/70 bg-neon/[.08]":"border-line bg-surface/70 hover:border-line-strong"}`;
  return <main className="relative isolate flex min-h-dvh items-center justify-center overflow-hidden bg-bg px-5 py-8" style={{paddingTop:"max(24px, env(safe-area-inset-top))",paddingBottom:"max(24px, env(safe-area-inset-bottom))"}}>
    <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden>
      <div className="absolute inset-0 bg-gradient-to-b from-navy via-bg to-bg"/>
      <span className="stage-beam animate-beam-sway left-[-10%]" style={{"--beam-from":"-18deg","--beam-to":"0deg"} as CSSProperties}/>
      <span className="stage-beam animate-beam-sway right-[-10%] [animation-delay:-5s]" style={{"--beam-from":"16deg","--beam-to":"-2deg"} as CSSProperties}/>
      <Particles className="absolute inset-0" quantity={reduce ? 0 : 36} staticity={70} size={0.5} color="#c39bff"/>
    </div>
    <div className="w-full max-w-md">
      <div className="mb-6 flex justify-center"><Logo animated size={56}/></div>
      <div className="mb-6 flex justify-center gap-2" aria-hidden>{[0,1,2].map(n=><span key={n} className="h-1 w-10 overflow-hidden rounded-full bg-surface-3"><motion.i className="block h-full bg-neon" initial={false} animate={{width:n<=step?"100%":"0%"}} transition={{duration:reduce?0:.4,ease:[0.16,1,0.3,1]}}/></span>)}</div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} initial={reduce?false:{opacity:0,x:40,rotateY:-12}} animate={{opacity:1,x:0,rotateY:0}} exit={reduce?undefined:{opacity:0,x:-40,rotateY:12}} transition={{duration:.32,ease:[0.16,1,0.3,1]}} style={{transformPerspective:1000}}>
          {step===0&&<><h1 className="display mb-4 py-0.5 text-4xl" style={{lineHeight:1.15}}>{t(lang,"language")}</h1><div className="grid grid-cols-2 gap-3">{Object.entries(langNames).map(([id,name])=><motion.button whileTap={{scale:.97}} key={id} data-testid={`onboarding-language-${id}`} onClick={()=>setLang(id as Lang)} className={`${choice(lang===id)} text-center text-lg font-bold ${lang===id?"text-neon":""}`}>{name}</motion.button>)}</div></>}
          {step===1&&<><h1 className="display mb-4 py-0.5 text-4xl" style={{lineHeight:1.15}}>{t(lang,"ticket")}</h1><div className="grid grid-cols-2 gap-3">{tickets.map((id)=><motion.button whileTap={{scale:.97}} key={id} onClick={()=>setTicket(id)} className={choice(ticket===id)}><span className="block font-bold">{ticketNames[lang][id]}</span><span className="text-xs text-muted">{id}</span>{ticket===id&&<motion.span layoutId="ticket-check" className="absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full bg-neon text-on-neon"><Check size={13}/></motion.span>}</motion.button>)}</div></>}
          {step===2&&<><h1 className="display mb-4 py-0.5 text-4xl" style={{lineHeight:1.15}}>{t(lang,"consent")}</h1><div className="space-y-3"><div className="rounded-2xl border border-neon/40 bg-surface/80 p-4"><div className="flex items-center justify-between gap-3"><div><b className="text-sm">{t(lang,"opsConsent")}</b><p className="mt-1 text-xs text-muted">{t(lang,"opsDetail")}</p></div><span className="flex items-center gap-2 rounded-full bg-neon-dim px-3 py-2 text-[11px] font-bold text-neon"><ShieldCheck size={15}/>{t(lang,"opsOn")}</span></div></div><button data-testid="onboarding-location" onClick={()=>setShareLocation(!shareLocation)} role="switch" aria-checked={shareLocation} className="flex min-h-20 w-full items-center justify-between gap-3 rounded-2xl border border-line bg-surface/80 p-4 text-left"><span><b className="text-sm">{t(lang,"locTitle")} <span className="font-normal text-muted">· {t(lang,"locOptional")}</span></b><span className="mt-1 block text-xs text-muted">{t(lang,"locDetail")}</span></span><Switch on={shareLocation}/></button><button onClick={()=>setMarketing(!marketing)} role="switch" aria-checked={marketing} className="flex min-h-20 w-full items-center justify-between rounded-2xl border border-line bg-surface/80 p-4 text-left"><span><b className="text-sm">{t(lang,"marketing")}</b><span className="mt-1 block text-xs text-muted">{t(lang,"marketingDetail")}</span></span><span className={`flex h-7 w-12 shrink-0 rounded-full p-1 transition-colors ${marketing?"justify-end bg-neon":"justify-start bg-surface-3"}`}><motion.span layout transition={{type:"spring",stiffness:500,damping:32}} className="block h-5 w-5 rounded-full bg-ink"/></span></button></div><p className="mt-4 text-center text-xs text-muted">{t(lang,"privacy")}</p></>}
        </motion.div>
      </AnimatePresence>
      <ShimmerButton data-testid="onboarding-next" onClick={onNext} background="var(--color-neon)" shimmerColor="#ffffff" borderRadius="14px" className="mt-7 min-h-14 w-full border-neon px-5 font-extrabold text-on-neon shadow-[0_0_32px_-10px_var(--color-neon)]">{step===2?t(lang,"enter"):<span className="inline-flex items-center gap-2">{t(lang,"continue")} <ChevronRight size={18}/></span>}</ShimmerButton>
    </div>
  </main>;
}

function Switch({on}:{on:boolean}){return <span className={`flex h-7 w-12 shrink-0 rounded-full p-1 transition-colors ${on?"justify-end bg-neon":"justify-start bg-surface-3"}`}><motion.span layout transition={{type:"spring",stiffness:500,damping:32}} className="block h-5 w-5 rounded-full bg-ink"/></span>;}

/** Opt-in location: off until the participant turns it on, one tap to turn off, and it says what is shared. */
function LocationCard({lang,location,sharing,demo,onToggle,onExplain}:{lang:Lang;location:PublicState["location"];sharing:boolean;demo:boolean;onToggle:()=>void;onExplain:()=>void}) {
  const zone=ZONES.find(z=>z.id===location?.zoneId)?.name[lang];
  const n=(location?.zoneSharing??0).toLocaleString(localeByLang[lang]);
  return <section data-testid="location-card" className={`panel rounded-2xl border p-4 transition-colors ${sharing?"border-neon/45":"border-line"}`}>
    <div className="flex items-center gap-3">
      <span className={`relative grid h-10 w-10 shrink-0 place-items-center rounded-full ${sharing?"bg-neon/15 text-neon":"bg-surface-3 text-muted"}`}><MapPin size={19}/>{sharing&&<i className="absolute right-1 top-1 h-2 w-2 animate-live rounded-full bg-neon"/>}</span>
      <div className="min-w-0 flex-1"><b className="block text-[15px] leading-tight">{sharing?t(lang,"locOn"):t(lang,"locOff")}</b><span className="mt-0.5 block text-xs leading-snug text-muted">{sharing?(zone?(location?.zoneSuppressed?t(lang,"locZoneFew",{zone}):t(lang,"locZone",{zone,n})):t(lang,"locStarted")):t(lang,"locOffHint")}</span></div>
      <button data-testid="location-toggle" role="switch" aria-checked={sharing} aria-label={t(lang,"locTitle")} onClick={onToggle} className="grid min-h-12 min-w-12 place-items-center"><Switch on={sharing}/></button>
    </div>
    <div className="mt-1.5 flex flex-col items-start gap-0.5 pl-[52px] text-[11px]"><button onClick={onExplain} className="min-h-8 font-semibold text-info underline decoration-info/40 underline-offset-4">{t(lang,"locWhat")}</button>{sharing&&demo&&<span className="text-muted">{t(lang,"locSim")}</span>}</div>
  </section>;
}

function LocationPrompt({lang,sharing,onAllow,onStop,onClose}:{lang:Lang;sharing:boolean;onAllow:()=>void;onStop:()=>void;onClose:()=>void}) {
  const points:[typeof MapPin,"locP1"|"locP2"|"locP3"|"locP4"|"locP5"][]=[[MapPin,"locP1"],[Grid3x3,"locP2"],[Users,"locP3"],[Trash2,"locP4"],[EyeOff,"locP5"]];
  return <div data-testid="location-prompt">
    <ul className="space-y-3">{points.map(([Icon,key])=><li key={key} className="flex gap-3 text-sm leading-snug"><Icon size={17} className="mt-0.5 shrink-0 text-neon"/><span>{t(lang,key)}</span></li>)}</ul>
    {sharing?<button data-testid="location-stop" onClick={onStop} className="mt-5 min-h-12 w-full rounded-xl border border-line-strong font-semibold transition-colors hover:bg-surface-3">{t(lang,"locStop")}</button>
      :<div className="mt-5 flex flex-col gap-2"><button data-testid="location-allow" onClick={onAllow} className="min-h-12 w-full rounded-xl bg-neon font-extrabold text-on-neon">{t(lang,"locAllow")}</button><button onClick={onClose} className="min-h-12 w-full text-sm text-muted">{t(lang,"locNotNow")}</button></div>}
  </div>;
}

function VenueMap({state,lang,selected,onClose,hereId,onHere,onReport,cooldowns}:{state:PublicState;lang:Lang;selected:string|null;onClose:()=>void;hereId?:string|null;onHere?:(id:string|null)=>void;onReport?:(facilityId:string,level:QueueLevel)=>void;cooldowns?:Record<string,number>}) {
  // The real Beach, Please! / NIBIRU map (vector, works offline). Tapping any point shows how crowded it is right now.
  return <div id="pulse-map" className="map-frame h-[min(62vh,460px)] w-full scroll-mt-20 lg:h-[min(70vh,620px)]"><FestivalMap facilities={state.facilities} selected={selected} onInfoClose={onClose} socialProof={state.socialProof} festivalMinute={state.clock.t} lang={lang} variant="phone" showBadge={false} manual={state.manual?.places} hereId={state.manual?hereId:undefined} onHere={state.manual?onHere:undefined} onReport={onReport} cooldowns={cooldowns}/></div>;
}

/** Beach, Please! / NIBIRU layout switch. The live event comes from the organisers; the other one opens as a preview. */
function VenueSwitch({pulse,lang}:{pulse:PublicPulse;lang:Lang}) {
  return <div className="px-4 pb-3 pt-2">
    <div role="radiogroup" aria-label={t(lang,"layout")} className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-bg/50 p-1">
      {VENUE_IDS.map(id=>{const on=pulse.venueId===id,live=pulse.liveVenueId===id;return <button key={id} role="radio" aria-checked={on} onClick={()=>{if(!on)pulse.chooseVenue(id);}} className={`relative z-0 flex min-h-11 min-w-0 flex-col items-center justify-center rounded-lg px-2 text-center transition-colors ${on?"text-on-neon":"text-ink-2 hover:text-ink"}`}>
        {on&&<motion.span layoutId="p-venue-pill" transition={{type:"spring",stiffness:420,damping:34}} className="absolute inset-0 -z-10 rounded-lg bg-neon shadow-[0_0_20px_-6px_var(--color-neon)]"/>}
        <span className="flex max-w-full items-center gap-1.5 truncate text-[13px] font-extrabold">{live&&<i className={`h-1.5 w-1.5 shrink-0 rounded-full ${on?"bg-on-neon":"bg-neon"}`}/>}{VENUES[id].name}</span>
        <span className={`max-w-full truncate text-[10.5px] ${on?"opacity-80":"text-muted"}`}>{VENUES[id].tagline[lang]}</span>
      </button>;})}
    </div>
    {pulse.liveVenueId&&pulse.venueId!==pulse.liveVenueId&&<p className="mt-1.5 text-[11.5px] leading-snug text-muted">{t(lang,"previewHint",{venue:VENUES[pulse.liveVenueId].name})}</p>}
  </div>;
}

function ECG(){return <div className="grid h-44 place-items-center"><svg viewBox="0 0 300 40" className="w-4/5 text-neon" aria-label="Loading"><path d="M0 22H112l12-1 14-17 15 33 14-24 10 9H300" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="320" className="animate-[ecg-draw_1.2s_ease-out_infinite]"/></svg></div>}

const MANUAL_T = {
  intro: { ro: "Timpi de așteptare de la organizatori", en: "Wait times from the organizers", bg: "Време за чакане от организаторите", hu: "Várakozási idők a szervezőktől" },
  introBody: { ro: "Atinge un loc pe hartă și apasă „Sunt aici”. Dacă aștepți prea mult, îți arătăm o alternativă mai rapidă.", en: "Tap a place on the map and press \u201cI'm here\u201d. If you wait too long, we show you a faster alternative.", bg: "Докоснете място на картата и натиснете „Тук съм“. Ако чакате твърде дълго, ще ви покажем по-бърза алтернатива.", hu: "Koppints egy helyre a térképen, és nyomd meg: „Itt vagyok”. Ha túl sokáig vársz, mutatunk egy gyorsabb lehetőséget." },
  here: { ro: "Ești la", en: "You're at", bg: "Вие сте при", hu: "Itt vagy:" },
  stop: { ro: "Oprește", en: "Stop", bg: "Спри", hu: "Leállít" },
  noData: { ro: "fără date", en: "no data", bg: "няма данни", hu: "nincs adat" },
  inLine: { ro: "la coadă", en: "in line", bg: "на опашка", hu: "sorban" },
  altTitle: { ro: "Există o variantă mai rapidă", en: "There's a faster option", bg: "Има по-бърз вариант", hu: "Van gyorsabb lehetőség" },
  altGo: { ro: "Arată pe hartă", en: "Show on the map", bg: "Покажи на картата", hu: "Mutasd a térképen" },
  altStay: { ro: "Rămân", en: "I'll stay", bg: "Оставам", hu: "Maradok" },
  more: { ro: "Fără date încă", en: "No data yet", bg: "Още няма данни", hu: "Még nincs adat" },
} as const;

function ManualIntro({lang,hereName,onStop}:{lang:Lang;hereName?:string;onStop:()=>void}) {
  return <section className="panel rounded-2xl border border-line p-4">
    <div className="flex items-center gap-2"><MapPin size={18} className="text-neon"/><b className="text-[15px]">{MANUAL_T.intro[lang]}</b></div>
    {hereName ? <div className="mt-2 flex items-center gap-2 rounded-xl border border-neon/40 bg-neon/[.06] p-2.5 text-sm"><i className="h-2 w-2 animate-live rounded-full bg-neon"/><span className="min-w-0 flex-1 truncate">{MANUAL_T.here[lang]} <b>{hereName}</b></span><button onClick={onStop} className="min-h-9 rounded-lg border border-line-strong px-3 text-xs font-semibold">{MANUAL_T.stop[lang]}</button></div> : null}
  </section>;
}

function ManualQueues({lang,places,order,cooldowns,onPick,onReport}:{lang:Lang;places:Record<string,PlaceReading>;order:string[];cooldowns:Record<string,number>;onPick:(id:string)=>void;onReport:(facilityId:string,level:QueueLevel)=>void}) {
  const withData = order.filter((id) => places[id]?.wait);
  const without = order.filter((id) => !places[id]?.wait);
  const primaryIds = withData.length >= 5 ? withData : [...withData, ...without.slice(0, 5 - withData.length)];
  const restIds = order.filter((id) => !primaryIds.includes(id));
  const color = (s: PlaceReading["status"]) => s === "critical" ? "var(--color-crit)" : s === "busy" ? "var(--color-warn)" : "var(--color-ok)";
  return <>
    {!withData.length && <div className="rounded-xl border border-dashed border-line-strong p-4 text-sm text-muted">{MANUAL_T.more[lang]}</div>}
    {primaryIds.map((id) => {
      const f = FACILITIES.find((x) => x.id === id)!;
      const r = places[id];
      const hasWait = !!r?.wait;
      const stripe = hasWait ? color(r.status) : "var(--color-line-strong)";
      const disabled = (cooldowns[id] ?? 0) > Date.now();
      return <article key={id} data-testid="manual-queue" className="panel relative overflow-hidden rounded-2xl border border-line py-3 pl-4 pr-3">
        <span aria-hidden className="absolute inset-y-3 left-0 w-1 rounded-r-full" style={{background:stripe}}/>
        <button onClick={() => onPick(id)} className="flex w-full items-center justify-between gap-3 text-left">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14.5px] font-semibold">{f.name[lang]}</span>
            <span className="block truncate text-[12px] text-muted">{hasWait ? `${rangeText(r.min, r.max, lang)} ${MANUAL_T.inLine[lang]}` : f.landmark[lang]}</span>
          </span>
          <span className="shrink-0 font-mono text-[14px] font-bold" style={{color:hasWait?color(r.status):"var(--color-muted)"}}>{hasWait ? waitText(r.wait!) : MANUAL_T.noData[lang]}</span>
        </button>
        <QuickAnswerBar lang={lang} disabled={disabled} onReport={(lv) => onReport(id, lv)}/>
      </article>;
    })}
    {restIds.length > 0 && <MoreQueues lang={lang} count={order.length}>{restIds.map((id) => {
      const f = FACILITIES.find((x) => x.id === id)!;
      const r = places[id];
      const hasWait = !!r?.wait;
      return <CompactQueueRow key={id} lang={lang} name={f.name[lang]} subtitle={hasWait ? `${rangeText(r.min, r.max, lang)} ${MANUAL_T.inLine[lang]}` : f.landmark[lang]} stripeColor={hasWait ? color(r.status) : "var(--color-line-strong)"} readout={hasWait ? waitText(r.wait!) : MANUAL_T.noData[lang]} disabled={(cooldowns[id] ?? 0) > Date.now()} onPick={() => onPick(id)} onReport={(lv) => onReport(id, lv)}/>;
    })}</MoreQueues>}
  </>;
}
