/**
 * "How crowded is it right now?" for anything tapped on the map.
 * Facilities use their live queue; stages use the lineup (who is on now and their expected crowd);
 * every other point uses the live queues around it. The last two are estimates and say so.
 */
import type { FacilityState, L10n, Lang } from "@shared/types";
import type { PlaceReading } from "@shared/engine/manual";
import { FACILITIES, LINEUP } from "@shared/venue";
import { TrendingDown, TrendingUp, MoveRight, Users } from "lucide-react";

type Live = Pick<FacilityState, "id" | "waitMin" | "status"> & Partial<Pick<FacilityState, "trend">>;
const L = (ro: string, en: string, bg: string, hu: string): L10n => ({ ro, en, bg, hu });

export const CROWD_LEVELS: { label: L10n; color: string }[] = [
  { label: L("Liber", "Empty", "Свободно", "Üres"), color: "var(--color-ok)" },
  { label: L("Puțină lume", "Quiet", "Малко хора", "Kevesen vannak"), color: "var(--color-ok-2)" },
  { label: L("Aglomerat", "Busy", "Оживено", "Zsúfolt"), color: "var(--color-warn)" },
  { label: L("Foarte aglomerat", "Very busy", "Много оживено", "Nagyon zsúfolt"), color: "var(--color-hot)" },
  { label: L("Plin", "Packed", "Пълно", "Tele van"), color: "var(--color-crit)" },
];

/** Heat-map ramp for shared-location density (blue = few people, red = packed); reads on both map palettes. */
export const DENSITY_COLORS = ["#3b82f6", "#22d3ee", "#facc15", "#f97316", "#ef4444"] as const;

const T = {
  wait: L("așteptare", "wait", "чакане", "várakozás"),
  queue: L("în coadă", "in line", "на опашка", "sorban"),
  people: L("oameni", "people", "души", "ember"),
  rising: L("crește", "rising", "расте", "nő"), falling: L("scade", "easing", "намалява", "csökken"), steady: L("stabil", "steady", "стабилно", "stabil"),
  confirmed: L("{n} confirmări în ultimele 15 min", "{n} confirmations in the last 15 min", "{n} потвърждения за 15 мин", "{n} megerősítés az elmúlt 15 percben"),
  confirmedOne: L("o confirmare în ultimele 15 min", "1 confirmation in the last 15 min", "1 потвърждение за 15 мин", "1 megerősítés az elmúlt 15 percben"),
  live: L("Live, din cozi și rapoarte", "Live, from queues and reports", "На живо, от опашки и сигнали", "Élő, sorokból és jelzésekből"),
  stageNow: L("Acum pe scenă", "On stage now", "Сега на сцената", "Most a színpadon"),
  stageNext: L("Urmează", "Next up", "Следва", "Következik"),
  stageEst: L("Estimare din program și publicul așteptat", "Estimate from the schedule and expected crowd", "Оценка по програмата", "Becslés a program alapján"),
  areaEst: L("Estimare din cozile din jur", "Estimate from nearby queues", "Оценка по опашките наоколо", "Becslés a környező sorokból"),
  closed: L("Închis", "Closed", "Затворено", "Zárva"),
  inMin: L("în {n} min", "in {n} min", "след {n} мин", "{n} perc múlva"),
};

export interface Crowd { level: number; fill: number; headline?: string; detail?: string; trend?: "up" | "down" | "flat"; source: string; closed?: boolean; /** nothing known: no level label, empty bars */ unknown?: boolean; /** reports only: the label says who claimed what, bars are faint until confirmed */ label?: string; tentative?: boolean }

export const levelOfWait = (w: number) => w < 1 ? 0 : w < 5 ? 1 : w <= 15 ? 2 : w <= 25 ? 3 : 4;
/** organizer data: waits run 0-20 min (worst red case ~20), so the scale is tighter */
const levelOfManualWait = (w: number) => w < 1 ? 0 : w < 5 ? 1 : w <= 10 ? 2 : w <= 15 ? 3 : 4;

export function facilityCrowd(id: string, live: Live, lang: Lang, confirmations?: number): Crowd {
  const f = FACILITIES.find((x) => x.id === id);
  const people = f ? Math.round(live.waitMin * f.servers * f.serviceRatePerServer) : 0;
  const parts = [`~${Math.max(0, Math.round(live.waitMin))} min ${T.wait[lang]}`];
  if (people > 0) parts.push(`~${people} ${T.queue[lang]}`);
  return {
    level: live.status === "closed" ? 4 : levelOfWait(live.waitMin), fill: Math.min(1, Math.max(.04, live.waitMin / 30)),
    headline: parts.join(" · "), detail: confirmations ? (confirmations === 1 ? T.confirmedOne[lang] : T.confirmed[lang].replace("{n}", String(confirmations))) : undefined,
    trend: live.trend, source: T.live[lang], closed: live.status === "closed",
  };
}

const PEAK = () => Math.max(1, ...LINEUP.map((s) => s.expectedCrowd));
export function stageCrowd(stageId: string, t: number, lang: Lang): Crowd {
  const sets = LINEUP.filter((s) => s.stageId === stageId).sort((a, b) => a.start - b.start);
  const now = sets.find((s) => s.start <= t && t < s.end);
  const next = sets.find((s) => s.start > t);
  let people = 0, headline: string | undefined, trend: Crowd["trend"] = "flat";
  if (now) { const ramp = Math.min(1, (t - now.start) / 15 + .55); people = now.expectedCrowd * ramp; headline = `${T.stageNow[lang]}: ${now.artist}`; trend = ramp < 1 ? "up" : now.end - t < 10 ? "down" : "flat"; }
  else if (next && next.start - t <= 30) { people = next.expectedCrowd * (.5 - (next.start - t) / 75); headline = `${T.stageNext[lang]}: ${next.artist}, ${T.inMin[lang].replace("{n}", String(Math.round(next.start - t)))}`; trend = "up"; }
  else { const last = [...sets].reverse().find((s) => s.end <= t); if (last && t - last.end < 15) { people = last.expectedCrowd * (1 - (t - last.end) / 15) * .6; trend = "down"; } if (next) headline = `${T.stageNext[lang]}: ${next.artist}, ${T.inMin[lang].replace("{n}", String(Math.round(next.start - t)))}`; }
  const ratio = Math.max(0, people) / PEAK();
  return { level: ratio < .05 ? 0 : ratio < .25 ? 1 : ratio < .5 ? 2 : ratio < .8 ? 3 : 4, fill: Math.min(1, Math.max(.04, ratio)), headline, detail: people > 50 ? `~${(Math.round(people / 500) * 500).toLocaleString(lang === "en" ? "en-GB" : "ro-RO")} ${T.people[lang]}` : undefined, trend, source: T.stageEst[lang] };
}

const M = {
  noData: L("Fără date încă", "No data yet", "Още няма данни", "Még nincs adat"),
  fromYou: L("Din datele organizatorului", "From the organizer's data", "От данните на организатора", "A szervező adataiból"),
  forecast: L("Estimare după eveniment", "Estimate after an event", "Оценка след събитие", "Becslés esemény után"),
  fromReports: L("Din raportările oamenilor", "From people's reports", "От сигналите на хората", "Az emberek jelentéseiből"),
  present: L("prezenți", "present", "присъстващи", "jelen"),
  packed: L("Raportat: înghesuială", "Reported: too crowded", "Сигнал: претъпкано", "Jelentés: túl zsúfolt"),
  help: L("Raportat: e nevoie de ajutor", "Reported: help needed", "Сигнал: нужна е помощ", "Jelentés: segítség kell"),
};
const loc = (lang: Lang) => lang === "en" ? "en-GB" : lang === "bg" ? "bg-BG" : lang === "hu" ? "hu-HU" : "ro-RO";
const fmt = (n: number, lang: Lang) => n.toLocaleString(loc(lang));
/** "~50 min (29-71)": the middle is what people read, the range says how rough it is. */
const R = {
  confirmed: L("confirmat", "confirmed", "потвърдено", "megerősítve"),
  unconfirmed: L("neconfirmat", "not confirmed yet", "непотвърдено", "még nincs megerősítve"),
  estimate: L("estimare din raportări", "estimate from reports", "оценка от сигнали", "becslés jelentésekből"),
  kinds: { queue_s: L("coadă mică", "a short line", "кратка опашка", "rövid sort"), queue_m: L("coadă medie", "a medium line", "средна опашка", "közepes sort"), queue_l: L("coadă mare", "a long line", "дълга опашка", "hosszú sort"), packed: L("înghesuială", "crowding", "претъпкване", "zsúfoltságot"), help: L("că e nevoie de ajutor", "help needed", "нужда от помощ", "segítségkérést"), closed: L("că e închis", "closed", "затворено", "zárva"), broken: L("murdar sau stricat", "dirty or broken", "мръсно или повредено", "piszkos vagy elromlott") } as Record<string, L10n>,
};
/** "1 persoană a raportat înghesuială": a claim with its count, never a status stated as fact. */
export const reportedLine = (n: number, kind: string, lang: Lang) => { const k = (R.kinds[kind] ?? R.kinds.packed!)[lang]; return ({ ro: n === 1 ? `1 persoană a raportat ${k}` : `${n}${n % 100 >= 20 || (n >= 100 && n % 100 === 0) ? " de" : ""} persoane au raportat ${k}`, en: n === 1 ? `1 person reported ${k}` : `${n} people reported ${k}`, bg: n === 1 ? `1 човек съобщи за ${k}` : `${n} души съобщиха за ${k}`, hu: `${n} ember jelentett ${k}` })[lang]; };
export const reportsText = (n: number, lang: Lang) => ({ ro: n === 1 ? "1 raportare" : `${n} raportări`, en: n === 1 ? "1 report" : `${n} reports`, bg: n === 1 ? "1 сигнал" : `${n} сигнала`, hu: `${n} jelentés` })[lang];
/** People in line, or for a place known only from reports, how many reported it (never a made-up headcount). */
export const peopleText = (r: { min: number; max: number; source: string; reports?: number; reported?: string; confirmed?: boolean }, lang: Lang, suffix: string) => r.source === "reports" ? `${reportedLine(r.reports ?? 1, r.reported ?? "queue_m", lang)} · ${r.confirmed || (r.reports ?? 0) >= 3 ? R.confirmed[lang] : R.unconfirmed[lang]}` : `${rangeText(r.min, r.max, lang)} ${suffix}`;
export const waitText = (w: { lo: number; mid: number; hi: number }) => { const r = (x: number) => Math.max(0, Math.round(x)); return r(w.hi) - r(w.lo) <= 1 ? `~${r(w.mid)} min` : `~${r(w.mid)} min (${r(w.lo)}-${r(w.hi)})`; };
/** Display rounding: values between entries are interpolated, so "211-413" reads better as "210-410". */
const tidy = (n: number) => n >= 1000 ? Math.round(n / 100) * 100 : n >= 100 ? Math.round(n / 10) * 10 : Math.round(n);
export const rangeText = (min: number, max: number, lang: Lang) => tidy(min) === tidy(max) ? fmt(tidy(min), lang) : `${fmt(tidy(min), lang)}-${fmt(tidy(max), lang)}`;

/** Manual data mode: what a tapped place shows, from the organizer's entries only. */
export function manualCrowd(r: PlaceReading | undefined, lang: Lang, capacity?: number): Crowd {
  if (!r) return { level: 0, fill: 0.02, source: M.fromYou[lang], unknown: true };
  if (r.source === "reports") { const n = r.reports ?? 1; const sure = !!r.confirmed || n >= 3; return { level: r.measure === "queue" && r.wait ? levelOfManualWait(r.wait.mid) : n >= 5 ? 4 : n >= 2 ? 3 : 2, fill: .5, label: reportedLine(n, r.reported ?? "packed", lang), headline: r.measure === "queue" && r.wait ? `${waitText(r.wait)} ${T.wait[lang]} · ${R.estimate[lang]}` : undefined, detail: sure ? R.confirmed[lang] : R.unconfirmed[lang], source: M.fromReports[lang], tentative: !sure }; }
  const source = r.source === "typed" ? M.fromYou[lang] : M.forecast[lang];
  if (r.measure === "crowd") {
    const ratio = capacity ? r.mid / capacity : 0;
    return { level: ratio < .05 ? 0 : ratio < .3 ? 1 : ratio < .6 ? 2 : ratio < .9 ? 3 : 4, fill: Math.min(1, Math.max(.04, ratio)), headline: `${rangeText(r.min, r.max, lang)} ${M.present[lang]}`, trend: r.trend, source };
  }
  const w = r.wait!;
  return { level: levelOfManualWait(w.mid), fill: Math.min(1, Math.max(.04, w.mid / 20)), headline: `${waitText(w)} ${T.wait[lang]}`, detail: peopleText(r, lang, T.queue[lang]), trend: r.trend, source };
}

export function areaCrowd(x: number, y: number, live: Record<string, Live>, lang: Lang): Crowd {
  let sum = 0, weight = 0;
  for (const f of FACILITIES) { const s = live[f.id]; if (!s || f.ticketsAllowed || s.status === "closed") continue; const d = Math.hypot(f.x - x, f.y - y); if (d > 260) continue; const w = 1 / (40 + d); sum += s.waitMin * w; weight += w; }
  const wait = weight ? sum / weight : 0;
  return { level: levelOfWait(wait), fill: Math.min(1, Math.max(.04, wait / 30)), source: T.areaEst[lang] };
}

export function CrowdMeter({ crowd, lang, dark }: { crowd: Crowd; lang: Lang; dark: boolean }) {
  const lvl = CROWD_LEVELS[crowd.level]!;
  const Trend = crowd.trend === "up" ? TrendingUp : crowd.trend === "down" ? TrendingDown : MoveRight;
  return <div className={`mt-2 rounded-md p-2.5 ${dark ? "bg-white/[.06]" : "bg-black/[.04]"}`} role="meter" aria-valuemin={0} aria-valuemax={4} aria-valuenow={crowd.level} aria-valuetext={crowd.closed ? T.closed[lang] : lvl.label[lang]}>
    <div className="flex items-center justify-between gap-2">
      <span className="flex min-w-0 items-center gap-1.5 text-[14px] font-extrabold" style={{ color: dark && !crowd.closed && !crowd.unknown && !crowd.tentative ? lvl.color : undefined }}><Users size={15} className="shrink-0" style={{ color: crowd.closed || crowd.unknown ? undefined : lvl.color }}/>{crowd.closed ? T.closed[lang] : crowd.unknown ? M.noData[lang] : crowd.label ?? lvl.label[lang]}</span>
      {crowd.trend && <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold opacity-75"><Trend size={13}/>{crowd.trend === "up" ? T.rising[lang] : crowd.trend === "down" ? T.falling[lang] : T.steady[lang]}</span>}
    </div>
    <div className="mt-2 flex gap-1" aria-hidden="true">
      {CROWD_LEVELS.map((l, i) => <div key={i} className={`h-2 flex-1 rounded-full ${dark ? "bg-white/10" : "bg-black/10"}`}><div className="h-full rounded-full transition-opacity duration-500" style={{ background: lvl.color, opacity: !crowd.unknown && i <= crowd.level ? (crowd.tentative ? .3 : 1) : 0 }}/></div>)}
    </div>
    {crowd.headline && <p className="mt-1.5 font-mono text-[12px] font-bold">{crowd.headline}</p>}
    {crowd.detail && <p className="mt-0.5 text-[11.5px] opacity-80">{crowd.detail}</p>}
    <p className="mt-1 text-[10px] opacity-55">{crowd.source}</p>
  </div>;
}
