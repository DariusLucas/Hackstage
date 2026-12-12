/**
 * Waze-style report: tap the button, pick the place, pick what you see, send. Used on the phone (/p) and on /ops,
 * where reports are labelled as staff. Nothing ever prompts people to report.
 */
import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Ban, Check, ChevronLeft, Clock3, LifeBuoy, Megaphone, Search, ShieldCheck, Users, Wrench, X } from "lucide-react";
import type { Lang } from "@shared/types";
import { manualPlaces, type ManualPlace, type PlaceGroup } from "@shared/engine/manual";
import { ISSUE_KINDS, QUEUE_KINDS, REPORTS_PER_SPIN, spinDots, type MyReports, type ReportKind } from "@shared/engine/crowdReports";
import { ZONES } from "@shared/venue";

type L4 = Record<Lang, string>;
const L = (ro: string, en: string, bg: string, hu: string): L4 => ({ ro, en, bg, hu });

export const REPORT_T = {
  button: L("Raportează", "Report", "Сигнал", "Jelentés"),
  title: L("Raportează", "Report", "Подай сигнал", "Jelentés"),
  staffTitle: L("Raport staff", "Staff report", "Сигнал от екипа", "Személyzeti jelentés"),
  where: L("Unde?", "Where?", "Къде?", "Hol?"),
  what: L("Ce vezi?", "What do you see?", "Какво виждате?", "Mit látsz?"),
  search: L("Caută un loc", "Search a place", "Търсене на място", "Hely keresése"),
  near: L("Lângă tine", "Near you", "Близо до вас", "A közeledben"),
  all: L("Toate locurile", "All places", "Всички места", "Minden hely"),
  none: L("Niciun loc găsit", "No place found", "Няма намерено място", "Nincs ilyen hely"),
  queue: L("Coadă", "Line", "Опашка", "Sor"),
  issue: L("Problemă", "Problem", "Проблем", "Probléma"),
  send: L("Trimite", "Send", "Изпрати", "Küldés"),
  sending: L("Se trimite…", "Sending…", "Изпращане…", "Küldés…"),
  sent: L("Mulțumim, raport trimis", "Thanks, report sent", "Благодарим, сигналът е изпратен", "Köszönjük, elküldve"),
  staffSent: L("Raport de staff trimis", "Staff report sent", "Сигналът на екипа е изпратен", "Személyzeti jelentés elküldve"),
  progress: (n: number, lang: Lang) => ({ ro: `${n}/${REPORTS_PER_SPIN} confirmate`, en: `${n}/${REPORTS_PER_SPIN} confirmed`, bg: `${n}/${REPORTS_PER_SPIN} потвърдени`, hu: `${n}/${REPORTS_PER_SPIN} megerősítve` })[lang],
  pending: (n: number, lang: Lang) => ({ ro: `${n} în verificare`, en: `${n} being checked`, bg: `${n} се проверяват`, hu: `${n} ellenőrzés alatt` })[lang],
  spin: L("Rotire la roată", "Wheel spin", "Завъртане на колелото", "Szerencsekerék-pörgetés"),
  done: L("Gata", "Done", "Готово", "Kész"),
  again: L("Alt raport", "Another report", "Нов сигнал", "Újabb jelentés"),
  close: L("Închide", "Close", "Затвори", "Bezárás"),
  errors: {
    offline: L("Fără conexiune. Încearcă din nou când revii online.", "No connection. Try again when you're back online.", "Няма връзка. Опитайте отново, когато сте онлайн.", "Nincs kapcsolat. Próbáld újra, ha újra online vagy."),
    preview: L("Treci înapoi la festivalul live ca să raportezi.", "Switch back to the live festival to report.", "Върнете се към фестивала на живо, за да подадете сигнал.", "Válts vissza az élő fesztiválra a jelentéshez."),
    same_place: L("Ai raportat deja aici. Mai poți peste câteva minute.", "You already reported here. You can again in a few minutes.", "Вече подадохте сигнал тук. Опитайте след няколко минути.", "Itt már jelentettél. Pár perc múlva újra lehet."),
    too_soon: L("Prea repede. Mai așteaptă câteva secunde.", "Too fast. Wait a few seconds.", "Твърде бързо. Изчакайте няколко секунди.", "Túl gyors. Várj pár másodpercet.", ),
    unknown_place: L("Alege un loc din listă.", "Pick a place from the list.", "Изберете място от списъка.", "Válassz helyet a listából."),
  } as Record<string, L4>,
  kinds: {
    queue_s: L("Mică", "Short", "Кратка", "Rövid"),
    queue_m: L("Medie", "Medium", "Средна", "Közepes"),
    queue_l: L("Mare", "Long", "Дълга", "Hosszú"),
    closed: L("Închis / nu servește", "Closed / not serving", "Затворено / не обслужва", "Zárva / nem szolgál ki"),
    broken: L("Murdar sau stricat", "Dirty or broken", "Мръсно или повредено", "Piszkos vagy elromlott"),
    packed: L("Înghesuială", "Too crowded", "Твърде претъпкано", "Túl zsúfolt"),
    help: L("E nevoie de ajutor", "Help needed", "Нужна е помощ", "Segítség kell"),
  } as Record<ReportKind, L4>,
  queueKinds: {
    queue_s: L("Coadă mică", "Short line", "Кратка опашка", "Rövid sor"),
    queue_m: L("Coadă medie", "Medium line", "Средна опашка", "Közepes sor"),
    queue_l: L("Coadă mare", "Long line", "Дълга опашка", "Hosszú sor"),
  } as Record<string, L4>,
  status: {
    pending: L("în verificare", "checking", "проверява се", "ellenőrzés"),
    confirmed: L("confirmat", "confirmed", "потвърден", "megerősítve"),
    unconfirmed: L("neconfirmat", "not confirmed", "непотвърден", "nem megerősített"),
    dismissed: L("respins", "dismissed", "отхвърлен", "elutasítva"),
  } as Record<string, L4>,
  groups: {
    stage: L("Scene", "Stages", "Сцени", "Színpadok"), gate: L("Intrări", "Entrances", "Входове", "Bejáratok"), access: L("Golden Circle și VIP", "Golden Circle and VIP", "Golden Circle и VIP", "Golden Circle és VIP"),
    toilet: L("Toalete", "Toilets", "Тоалетни", "Mosdók"), food: L("Mâncare", "Food", "Храна", "Étel"), shop: L("Magazin", "Shop", "Магазин", "Bolt"), bar: L("Baruri", "Bars", "Барове", "Bárok"), topup: L("Reîncărcare", "Top-up", "Зареждане", "Feltöltés"),
  } as Record<PlaceGroup, L4>,
};

export const reportKindLabel = (k: ReportKind, lang: Lang) => (REPORT_T.queueKinds[k] ?? REPORT_T.kinds[k])[lang];
export const placeLabel = (p: ManualPlace | undefined, lang: Lang) => p ? (p.facility?.name[lang] ?? p.name) : "";

const KIND_STYLE: Record<ReportKind, { color: string; Icon: typeof Clock3 }> = {
  queue_s: { color: "var(--color-ok)", Icon: Clock3 }, queue_m: { color: "var(--color-warn)", Icon: Clock3 }, queue_l: { color: "var(--color-crit)", Icon: Clock3 },
  closed: { color: "var(--color-info)", Icon: Ban }, broken: { color: "var(--color-info)", Icon: Wrench }, packed: { color: "var(--color-warn)", Icon: Users }, help: { color: "var(--color-crit)", Icon: LifeBuoy },
};
export const kindColor = (k: ReportKind) => KIND_STYLE[k].color;

export type SendResult = { ok: boolean; error?: string; mine?: MyReports };

/** The round Waze-style button. */
export function ReportButton({ lang, onClick, className = "" }: { lang: Lang; onClick: () => void; className?: string }) {
  return <button type="button" data-testid="report-button" onClick={onClick} aria-label={REPORT_T.button[lang]} className={`inline-flex items-center gap-2 rounded-full bg-neon font-extrabold text-on-neon shadow-[0_10px_30px_-8px_var(--color-neon)] transition-transform active:scale-95 ${className}`}>
    <Megaphone size={19} strokeWidth={2.4} /><span>{REPORT_T.button[lang]}</span>
  </button>;
}

export function ReportSheet({ lang, staff, nearIds = [], mine, spins = 0, onSend, onClose }: { lang: Lang; staff?: boolean; nearIds?: string[]; mine?: MyReports; /** spins waiting to be used */ spins?: number; onSend: (placeId: string, kind: ReportKind) => Promise<SendResult>; onClose: () => void }) {
  const reduce = useReducedMotion();
  const places = useMemo(() => manualPlaces(), []);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [kind, setKind] = useState<ReportKind | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SendResult | null>(null);
  const place = places.find((p) => p.id === placeId);
  const progress = result?.mine ?? mine;

  const norm = (s: string) => s.toLocaleLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const filtered = useMemo(() => {
    const n = norm(q.trim());
    return n ? places.filter((p) => norm(`${placeLabel(p, lang)} ${p.name} ${REPORT_T.groups[p.group][lang]} ${ZONES.find((z) => z.id === p.zoneId)?.name[lang] ?? ""}`).includes(n)) : places;
  }, [q, places, lang]);
  const near = q ? [] : nearIds.map((id) => places.find((p) => p.id === id)).filter((p): p is ManualPlace => !!p).slice(0, 4);
  const groups = (Object.keys(REPORT_T.groups) as PlaceGroup[]).map((g) => [g, filtered.filter((p) => p.group === g && !near.includes(p))] as const).filter(([, list]) => list.length);
  const issueKinds = place?.measure === "crowd" ? ISSUE_KINDS.filter((k) => k === "packed" || k === "help") : ISSUE_KINDS;
  const queueKinds = place?.measure === "crowd" ? [] : QUEUE_KINDS;

  const send = async () => {
    if (!placeId || !kind || busy) return;
    setBusy(true); setError("");
    const r = await onSend(placeId, kind).catch(() => ({ ok: false, error: "offline" }) as SendResult);
    setBusy(false);
    if (!r.ok) { setError((REPORT_T.errors[r.error ?? "offline"] ?? REPORT_T.errors.offline!)[lang]); return; }
    if (navigator.vibrate) navigator.vibrate(15);
    setResult(r);
  };
  const again = () => { setResult(null); setPlaceId(null); setKind(null); setQ(""); setError(""); };

  const PlaceBtn = ({ p }: { p: ManualPlace }) => <button type="button" data-testid={`report-place-${p.id}`} onClick={() => { setPlaceId(p.id); setKind(null); setError(""); }} className="flex min-h-12 w-full items-center gap-3 rounded-xl bg-surface-2/70 px-3 py-2.5 text-left transition-colors hover:bg-surface-3">
    <span className="min-w-0 flex-1"><b className="block truncate text-[14px] font-semibold">{placeLabel(p, lang)}</b><span className="block truncate text-[11.5px] text-muted">{ZONES.find((z) => z.id === p.zoneId)?.name[lang] ?? ""}</span></span>
  </button>;

  const KindBtn = ({ k }: { k: ReportKind }) => { const { color, Icon } = KIND_STYLE[k]; const on = kind === k; return <button type="button" data-testid={`report-kind-${k}`} aria-pressed={on} onClick={() => { setKind(k); setError(""); }} className={`flex min-h-14 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-[13.5px] font-semibold transition-colors ${on ? "bg-surface-3" : "border-line bg-surface-2/60 hover:bg-surface-3"}`} style={on ? { borderColor: color, boxShadow: `inset 0 0 0 1px ${color}` } : undefined}>
    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full" style={{ background: `color-mix(in srgb, ${color} 18%, transparent)`, color }}><Icon size={16} /></span>
    <span className="min-w-0 leading-tight">{REPORT_T.kinds[k][lang]}</span>
  </button>; };

  return <motion.div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 backdrop-blur-[2px] sm:items-center sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
    <motion.section role="dialog" aria-label={staff ? REPORT_T.staffTitle[lang] : REPORT_T.title[lang]} data-testid="report-sheet" initial={reduce ? false : { y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", stiffness: 380, damping: 38 }} onClick={(e) => e.stopPropagation()} className="flex max-h-[86dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-line bg-surface pb-[max(16px,env(safe-area-inset-bottom))] text-ink sm:rounded-3xl">
      <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-line-strong sm:hidden" aria-hidden />
      <header className="flex shrink-0 items-center gap-2 px-5 pb-3 pt-3">
        {place && !result && <button type="button" aria-label={REPORT_T.where[lang]} onClick={() => { setPlaceId(null); setKind(null); setError(""); }} className="-ml-2 grid h-10 w-10 place-items-center rounded-full hover:bg-surface-2"><ChevronLeft size={20} /></button>}
        <h2 className="display min-w-0 flex-1 truncate py-0.5 text-2xl" style={{ lineHeight: 1.25 }}>{staff ? REPORT_T.staffTitle[lang] : REPORT_T.title[lang]}</h2>
        {staff && <span className="inline-flex items-center gap-1 rounded-full border border-info/50 px-2 py-0.5 text-[11px] font-bold text-info"><ShieldCheck size={12} />Staff</span>}
        {!staff && progress && !result && <Progress lang={lang} mine={progress} spins={spins} compact />}
        <button type="button" aria-label={REPORT_T.close[lang]} className="grid h-11 w-11 place-items-center rounded-full hover:bg-surface-2" onClick={onClose}><X /></button>
      </header>

      <AnimatePresence mode="wait" initial={false}>
        {result ? <motion.div key="done" initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="px-5 pb-2" data-testid="report-done">
          <div className="flex flex-col items-center py-4 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-full bg-neon text-on-neon"><Check size={28} strokeWidth={3} /></span>
            <b className="mt-3 text-[18px]">{staff ? REPORT_T.staffSent[lang] : REPORT_T.sent[lang]}</b>
            <span className="mt-1 text-[13px] text-muted">{placeLabel(place, lang)} · {kind ? reportKindLabel(kind, lang) : ""}</span>
          </div>
          {!staff && progress && <Progress lang={lang} mine={progress} spins={spins} />}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" onClick={again} className="min-h-12 rounded-xl border border-line-strong font-semibold hover:bg-surface-2">{REPORT_T.again[lang]}</button>
            <button type="button" onClick={onClose} className="min-h-12 rounded-xl bg-neon font-extrabold text-on-neon">{REPORT_T.done[lang]}</button>
          </div>
        </motion.div>
        : !place ? <motion.div key="where" initial={reduce ? false : { opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 px-5"><div className="text-[13px] font-semibold text-muted">{REPORT_T.where[lang]}</div>
            <label className="mt-2 flex h-12 items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 focus-within:border-neon/60"><Search size={17} className="shrink-0 text-muted" /><input data-testid="report-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={REPORT_T.search[lang]} className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted" /></label>
          </div>
          <div className="mt-3 min-h-0 flex-1 overflow-y-auto px-5 pb-2">
            {near.length > 0 && <div className="mb-3"><div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-neon">{REPORT_T.near[lang]}</div><div className="space-y-1.5">{near.map((p) => <PlaceBtn key={p.id} p={p} />)}</div></div>}
            {groups.map(([g, list]) => <div key={g} className="mb-3"><div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">{REPORT_T.groups[g][lang]}</div><div className="space-y-1.5">{list.map((p) => <PlaceBtn key={p.id} p={p} />)}</div></div>)}
            {!groups.length && !near.length && <p className="py-6 text-center text-[13px] text-muted">{REPORT_T.none[lang]}</p>}
          </div>
        </motion.div>
        : <motion.div key="what" initial={reduce ? false : { opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} className="min-h-0 flex-1 overflow-y-auto px-5">
          <div className="rounded-xl border border-line bg-surface-2/60 px-3 py-2.5"><b className="block truncate text-[15px]">{placeLabel(place, lang)}</b><span className="text-[11.5px] text-muted">{REPORT_T.groups[place.group][lang]}</span></div>
          <div className="mt-4 text-[13px] font-semibold text-muted">{REPORT_T.what[lang]}</div>
          {queueKinds.length > 0 && <><div className="mt-2 text-[11px] font-bold uppercase tracking-wider text-muted">{REPORT_T.queue[lang]}</div><div className="mt-1.5 grid grid-cols-3 gap-2">{queueKinds.map((k) => <KindBtn key={k} k={k} />)}</div></>}
          <div className="mt-3 text-[11px] font-bold uppercase tracking-wider text-muted">{REPORT_T.issue[lang]}</div>
          <div className="mt-1.5 grid grid-cols-2 gap-2">{issueKinds.map((k) => <KindBtn key={k} k={k} />)}</div>
          {error && <p role="alert" data-testid="report-error" className="mt-3 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-[13px] text-warn">{error}</p>}
          <button type="button" data-testid="report-send" disabled={!kind || busy} onClick={send} className="mt-4 min-h-13 w-full rounded-xl bg-neon py-3.5 text-[16px] font-extrabold text-on-neon transition-opacity disabled:opacity-40">{busy ? REPORT_T.sending[lang] : REPORT_T.send[lang]}</button>
        </motion.div>}
      </AnimatePresence>
    </motion.section>
  </motion.div>;
}

/** "2/3 confirmed" with three dots; a full row means a spin was just unlocked. */
export function Progress({ lang, mine, spins, compact }: { lang: Lang; mine: MyReports; spins: number; compact?: boolean }) {
  const filled = spinDots(mine, spins);
  const dots = <span className="flex gap-1">{Array.from({ length: REPORTS_PER_SPIN }, (_, i) => <i key={i} className={`h-2 w-2 rounded-full ${i < filled ? "bg-neon" : "bg-surface-3"}`} />)}</span>;
  if (compact) return <span data-testid="report-progress" className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line px-2 py-1 text-[11px] font-semibold text-ink-2">{dots}{filled}/{REPORTS_PER_SPIN}</span>;
  return <div data-testid="report-progress" className="rounded-xl border border-line bg-surface-2/60 px-3 py-2.5">
    <div className="flex items-center justify-between gap-2"><span className="text-[13px] font-semibold">{REPORT_T.spin[lang]}</span><span className="flex items-center gap-2 text-[12px] text-ink-2">{dots}{REPORT_T.progress(filled, lang)}</span></div>
    {mine.pending > 0 && <div className="mt-1 text-[11.5px] text-muted">{REPORT_T.pending(mine.pending, lang)}</div>}
  </div>;
}
