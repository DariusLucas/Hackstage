/**
 * Ops dashboard language: Romanian (default) or English, saved in the browser.
 * The type allows only "ro" | "en", so Bulgarian or Hungarian can't reach ops by mistake (phones keep all four).
 */
import { useSyncExternalStore } from "react";
import { asOpsLang, type OpsLang } from "@shared/assist/types";
import { FACILITIES } from "@shared/venue";

const KEY = "pulse.opsLang";
let current: OpsLang = asOpsLang(typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : "ro");
const subs = new Set<() => void>();
if (typeof document !== "undefined") document.documentElement.lang = current;

export function setOpsLang(lang: OpsLang) {
  current = asOpsLang(lang);
  try { localStorage.setItem(KEY, current); } catch { /* private mode */ }
  document.documentElement.lang = current;
  subs.forEach(f => f());
}
export const getOpsLang = () => current;
export function useOpsLang(): OpsLang {
  return useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => current, () => current);
}
export function useT() { return T[useOpsLang()]; }
export type { OpsLang };

/** Facility name in the dashboard: the short label (it is a proper name, so it stays the same in both languages). */
export const placeName = (id: string) => FACILITIES.find(f => f.id === id)?.short ?? id;
export const locale = (lang: OpsLang) => (lang === "ro" ? "ro-RO" : "en-GB");

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

const ro = {
  nav: { live: "Live", incidents: "Incidente", planb: "Plan B", ab: "A/B", wheel: "Roată", report: "Raport", demo: "Demo", abTitle: "Simulare A/B", wheelTitle: "Roata Pulse", demoTitle: "Regie demo", sections: "Secțiuni" },
  shell: {
    syncing: "Sincronizare date operaționale", qrLabel: "Cod QR pentru telefoane", qrClose: "Închide QR", phones: "Telefoane · /p",
    scan: "Scanează și intră în demo", phonesConnected: (n: number) => `${n} ${plural(n, "telefon conectat", "telefoane conectate")}`,
    reportsPerMin: "Rapoarte/min", validated: "Validat", openDemo: "Deschide regie demo", demoKey: "Regie demo (D)",
    footer: (d: string) => `Pulse Ops, ${d}. Simte, decide, acționează, închide bucla.`, language: "Limba", layout: "Amplasament",
  },
  assist: {
    name: "Asistent PULSE", ask: "Întreabă", open: "Deschide asistentul (A)", close: "Închide asistentul", collapse: "Restrânge", expand: "Asistent",
    modeModel: "AI activ", modeMock: "AI de test", modeTemplate: "Șabloane", modeOffline: "Offline · rezumat automat",
    modeModelHint: (m: string) => `Textul e scris de ${m}, verificat față de date.`, modeTemplateHint: "Fără cheie AI: textul vine din șabloane, din aceleași date.", modeOfflineHint: "Fără server: rezumat din simularea locală.",
    dataAt: (c: string) => `date de la ${c}`, calm: "Totul e liniștit", placeholder: "Întreabă despre cozi, cauze, ce urmează…", send: "Trimite",
    thinking: "Caut în date…", why: "De ce?", nearby: "Capacitate în apropiere", evidence: "Dovezi", next30: "Următoarele 30 min", cause: "Cauză",
    sure: { high: "Sigur", medium: "Probabil", low: "Incert" } as Record<string, string>, suggested: "Întrebări rapide",
    fallback: { no_key: "răspuns din șabloane (fără cheie AI)", offline: "offline: răspuns din simularea locală", busy: "AI ocupat: răspuns din șabloane", error: "AI indisponibil momentan: răspuns din șabloane", guard: "răspunsul AI n-a trecut verificarea: răspuns din șabloane", rate_limit: "prea repede: răspuns din șabloane", free_text_without_ai: "AI oprit" } as Record<string, string>,
    disclaimer: "Explică ce se întâmplă și de ce. Nu recomandă acțiuni: decizia e a organizatorilor.", clear: "Șterge conversația",
    trend: { up: "crește", down: "scade", flat: "stabil" } as Record<string, string>,
  },
  incident: {
    severity: ["", "Scăzut", "Mediu", "Ridicat", "Critic"], open: "deschis", taken: "preluat", resolved: "rezolvat",
    openFor: (status: string, m: number) => `${status} de ${m} min`, after: (a: string) => `după ${a}`,
    take: "Preluat", takeNote: "Notă (opțional): cine se ocupă, ce faceți", confirmTake: "Confirmă", cancel: "Anulează", takenBy: (n: string) => `Preluat · ${n}`,
    resolve: "Rezolvat", resolvedIn: (m: number, n: number) => `rezolvat în ${m} min · ${n} semnale confirmate`,
    redirect: "Redirecționează participanții", redirectSent: (c: string) => `Redirecționare trimisă la ${c}`,
    signals: (n: number, h: number) => `Semnale: ${n} (${h} de la oameni).`,
    severityShort: (s: number, age: number, artist?: string) => `${["", "Scăzut", "Mediu", "Ridicat", "Critic"][s]}, deschis de ${age} min${artist ? `, după ${artist}` : ""}`,
  },
  redirect: {
    title: "Redirecționează participanții", lead: "Trimite pe telefoanele participanților care au acceptat mesaje un loc mai liber de același tip. Nimic nu pleacă până nu apeși Trimite.",
    from: "De la", nearby: "Locuri apropiate de același tip, acum", split: "Împărțire planificată pentru următoarele 10 min",
    phones: (n: number) => `${n} ${plural(n, "telefon primește", "telefoane primesc")} mesajul acum`, phonesOffline: "Offline: se aplică doar în simularea locală",
    skipped: { spread_too_small: "Așteptările sunt apropiate: redirecționarea n-ar schimba mare lucru.", no_capacity: "Nu există alt loc de același tip disponibil.", cooldown: "O redirecționare tocmai a fost trimisă." } as Record<string, string>,
    send: "Trimite pe telefoane", sent: (n: number) => `Trimis pe ${n} ${plural(n, "telefon", "telefoane")}.`, sentSim: "Aplicat în simulare.", failed: "Nu s-a putut trimite.", close: "Închide", loading: "Calculez…", projected: (m: number) => `~${m} min după`,
  },
  live: {
    mainStage: "Scena mare", noSet: "Niciun set în desfășurare", setEnded: (a: string) => `${a} a terminat. Lumea pleacă de la scenă acum.`, setEnds: (a: string, m: number) => `${a} termină în ${m} min`,
    attention: "Necesită atenție", queue: (n: number) => plural(n, "coadă", "cozi"), longest: "Cea mai lungă coadă", resolvedTonight: "Rezolvate în seara asta", inAbout: (m: number) => `în ~${m} min`,
    schedule: "Program", waveRunning: "VAL ÎN DESFĂȘURARE", waveIn: (m: number) => `VAL ÎN ${m} MIN`, planBShift: "Decalaj Plan B",
    queuesOnMap: "Cozi pe hartă", legend: "așteptare 0 până la 20+ min", back: "Înapoi la listă", closeDetail: "Închide detaliu",
    confidence: "Încredere", sensor: "senzor pasiv", humansBots: (h: number, b: number) => `${h} umane + ${b} bot`, servers: "Puncte de servire", extra: "suplimentar",
    lastReport: (txt: string, m: number) => `${txt} · acum ${m} min`, noReport: "Nicio raportare recentă", oldestFirst: "cea mai veche sus",
    estimatedNoReports: "Coadă estimată, fără sesizări încă", allClear: "Nicio coadă nu are nevoie de tine acum", allUnder: (m: number) => `Toate punctele sunt sub ${m} minute de așteptare.`,
    underControl: (n: number) => `Sub control (${n})`, underControlHint: (m: number) => `Semnalate mai devreme, acum sub ${m} min. Închide-le când confirmi.`, nowAbout: (w: number, c: string) => `acum ~${w} min, semnalat la ${c}`,
    report: (lvl: string, place: string) => `Raport ${lvl} la ${place}`,
  },
};

type Dict = typeof ro;

const en: Dict = {
  nav: { live: "Live", incidents: "Incidents", planb: "Plan B", ab: "A/B", wheel: "Wheel", report: "Report", demo: "Demo", abTitle: "A/B simulation", wheelTitle: "Pulse wheel", demoTitle: "Demo control", sections: "Sections" },
  shell: {
    syncing: "Syncing live operations data", qrLabel: "QR code for phones", qrClose: "Close QR", phones: "Phones · /p",
    scan: "Scan to join the demo", phonesConnected: (n: number) => `${n} ${plural(n, "phone connected", "phones connected")}`,
    reportsPerMin: "Reports/min", validated: "Validated", openDemo: "Open demo control", demoKey: "Demo control (D)",
    footer: (d: string) => `Pulse Ops, ${d}. Sense, decide, act, close the loop.`, language: "Language", layout: "Layout",
  },
  assist: {
    name: "PULSE Assistant", ask: "Ask", open: "Open the assistant (A)", close: "Close the assistant", collapse: "Collapse", expand: "Assistant",
    modeModel: "AI on", modeMock: "Test AI", modeTemplate: "Templates", modeOffline: "Offline · auto summary",
    modeModelHint: (m: string) => `Written by ${m}, checked against the data.`, modeTemplateHint: "No AI key: text comes from templates, from the same data.", modeOfflineHint: "No server: summary from the local simulation.",
    dataAt: (c: string) => `data from ${c}`, calm: "All quiet", placeholder: "Ask about queues, causes, what's next…", send: "Send",
    thinking: "Looking at the data…", why: "Why?", nearby: "Capacity nearby", evidence: "Evidence", next30: "Next 30 min", cause: "Cause",
    sure: { high: "Sure", medium: "Likely", low: "Uncertain" }, suggested: "Quick questions",
    fallback: { no_key: "template answer (no AI key)", offline: "offline: answer from the local simulation", busy: "AI busy: template answer", error: "AI unavailable right now: template answer", guard: "the AI answer failed the checks: template answer", rate_limit: "too fast: template answer", free_text_without_ai: "AI off" },
    disclaimer: "Explains what is happening and why. It does not recommend actions: organizers decide.", clear: "Clear the conversation",
    trend: { up: "rising", down: "falling", flat: "steady" },
  },
  incident: {
    severity: ["", "Low", "Medium", "High", "Critical"], open: "open", taken: "taken", resolved: "resolved",
    openFor: (status: string, m: number) => `${status} for ${m} min`, after: (a: string) => `after ${a}`,
    take: "Taken", takeNote: "Note (optional): who is on it, what you are doing", confirmTake: "Confirm", cancel: "Cancel", takenBy: (n: string) => `Taken · ${n}`,
    resolve: "Resolved", resolvedIn: (m: number, n: number) => `resolved in ${m} min · ${n} signals confirmed`,
    redirect: "Redirect participants", redirectSent: (c: string) => `Redirect sent at ${c}`,
    signals: (n: number, h: number) => `Signals: ${n} (${h} from people).`,
    severityShort: (s: number, age: number, artist?: string) => `${["", "Low", "Medium", "High", "Critical"][s]}, open for ${age} min${artist ? `, after ${artist}` : ""}`,
  },
  redirect: {
    title: "Redirect participants", lead: "Sends a less busy place of the same kind to the phones of participants who accepted messages. Nothing goes out until you press Send.",
    from: "From", nearby: "Nearby places of the same kind, now", split: "Planned split for the next 10 min",
    phones: (n: number) => `${n} ${plural(n, "phone gets", "phones get")} the message now`, phonesOffline: "Offline: applies to the local simulation only",
    skipped: { spread_too_small: "Waits are close: a redirect would not change much.", no_capacity: "There is no other place of the same kind available.", cooldown: "A redirect was just sent." },
    send: "Send to phones", sent: (n: number) => `Sent to ${n} ${plural(n, "phone", "phones")}.`, sentSim: "Applied in the simulation.", failed: "Could not send.", close: "Close", loading: "Working it out…", projected: (m: number) => `~${m} min after`,
  },
  live: {
    mainStage: "Main stage", noSet: "No set running", setEnded: (a: string) => `${a} has finished. People are leaving the stage now.`, setEnds: (a: string, m: number) => `${a} ends in ${m} min`,
    attention: "Needs attention", queue: (n: number) => plural(n, "queue", "queues"), longest: "Longest queue", resolvedTonight: "Resolved tonight", inAbout: (m: number) => `in ~${m} min`,
    schedule: "Schedule", waveRunning: "WAVE RUNNING", waveIn: (m: number) => `WAVE IN ${m} MIN`, planBShift: "Plan B shift",
    queuesOnMap: "Queues on map", legend: "wait 0 to 20+ min", back: "Back to the list", closeDetail: "Close detail",
    confidence: "Confidence", sensor: "passive sensor", humansBots: (h: number, b: number) => `${h} people + ${b} bots`, servers: "Serving points", extra: "extra",
    lastReport: (txt: string, m: number) => `${txt} · ${m} min ago`, noReport: "No recent report", oldestFirst: "oldest on top",
    estimatedNoReports: "Estimated queue, no reports yet", allClear: "No queue needs you right now", allUnder: (m: number) => `Every place is under ${m} minutes of waiting.`,
    underControl: (n: number) => `Under control (${n})`, underControlHint: (m: number) => `Flagged earlier, now under ${m} min. Close them once you confirm.`, nowAbout: (w: number, c: string) => `now ~${w} min, flagged at ${c}`,
    report: (lvl: string, place: string) => `${lvl} report at ${place}`,
  },
};

export const T: Record<OpsLang, Dict> = { ro, en };
export type OpsDict = Dict;
