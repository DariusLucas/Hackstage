/**
 * RO / EN template writer. Used when there is no API key, when Wi-Fi is down (in the browser), and whenever the
 * model is slow, fails or breaks a rule. It writes only from the fact sheet, so it is always correct, if plainer.
 * Places are written as [[id]] tags; the dashboard turns them into map chips.
 */
import type { Briefing, BriefingItem, CauseFact, FactSheet, OpsLang, Preset, PresetKind, ProblemFact } from "./types";
import { FACILITIES, STAGES } from "../venue";

const tag = (id: string) => `[[${id}]]`;
const TREND: Record<OpsLang, Record<string, string>> = { ro: { up: "crește", down: "scade", flat: "stabil" }, en: { up: "rising", down: "falling", flat: "steady" } };
export const CONFIDENCE_LABEL: Record<OpsLang, Record<string, string>> = { ro: { high: "Sigur", medium: "Probabil", low: "Incert" }, en: { high: "Sure", medium: "Likely", low: "Uncertain" } };

const placeFor = (f: FactSheet, id: string) => f.places.find(p => p.id === id);
/** Romanian count: "1 raport", "5 rapoarte", "23 de rapoarte". */
export const roCount = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : (n % 100 >= 20 || (n > 0 && n % 100 === 0)) ? `${n} de ${many}` : `${n} ${many}`);

export function causeText(p: ProblemFact, f: FactSheet): string {
  const ro = f.lang === "ro";
  const top: CauseFact | undefined = p.causes.find(c => c.slotId);
  const place = placeFor(f, p.placeId);
  if (p.gateClosedFrom) return ro ? `Intrarea ${tag(p.gateClosedFrom)} e închisă prin Plan B, așa că oamenii intră pe aici.` : `${tag(p.gateClosedFrom)} is closed by Plan B, so people come in here instead.`;
  if (top && top.sharePct >= 25) return ro
    ? `Setul ${top.artist} (${tag(top.stageId!)}) s-a terminat la ${top.ended}; ${top.sharePct}% din sosirile din ultimele 15 min vin de acolo.`
    : `${top.artist}'s set (${tag(top.stageId!)}) ended at ${top.ended}; ${top.sharePct}% of arrivals in the last 15 min come from there.`;
  if (p.rain) return ro ? "Ploaia din Plan B crește sosirile aici." : "The Plan B rain is pushing more people here.";
  if (top && top.sharePct >= 15) return ro
    ? `Mai ales fluxul obișnuit; ${top.sharePct}% vine de la setul ${top.artist}, terminat la ${top.ended}.`
    : `Mostly the normal flow; ${top.sharePct}% comes from ${top.artist}'s set, which ended at ${top.ended}.`;
  return ro
    ? `Nu ține de un set: fluxul obișnuit e peste capacitatea estimată a locului (${roCount(place?.servingPoints ?? 0, "punct de servire", "puncte de servire")}).`
    : `Not tied to a set: the normal flow is above this place's estimated capacity (${place?.servingPoints ?? "?"} serving points).`;
}

export function outlookText(p: ProblemFact, f: FactSheet): string {
  const ro = f.lang === "ro", fc = p.forecast;
  let s: string;
  if (fc.underFiveAt) s = ro ? `Probabil scade sub 5 min pe la ${fc.underFiveAt}.` : `Should drop under 5 min by about ${fc.underFiveAt}.`;
  else if (fc.peakMin > p.waitMin + 1) s = ro ? `Mai crește, până la ~${fc.peakMin} min pe la ${fc.peakAt}.` : `Still rising, to about ${fc.peakMin} min around ${fc.peakAt}.`;
  else s = ro ? `Rămâne în jur de ${fc.in30} min în următoarele 30 min.` : `Stays around ${fc.in30} min for the next 30 min.`;
  const wave = f.upcoming.find(w => w.inMin > 0 && w.mostAffected.includes(p.placeId));
  if (wave) s += ro ? ` Următorul val: ${wave.artist} se termină la ${wave.ends}.` : ` Next wave: ${wave.artist} ends at ${wave.ends}.`;
  return s;
}

export function evidenceText(p: ProblemFact, lang: OpsLang): string {
  const e = p.evidence, ro = lang === "ro";
  const sensor = e.sensor ? (ro ? "senzor la fața locului" : "on-site sensor") : (ro ? "fără senzor" : "no sensor");
  if (!e.reports15) return ro ? `Nicio raportare în 15 min, ${sensor}; estimare din modelul de cozi.` : `No reports in 15 min, ${sensor}; estimate from the queue model.`;
  return ro
    ? `${roCount(e.reports15, "raport", "rapoarte")} în 15 min (${e.human15} de la oameni, ${e.validatedPct}% validate), ${sensor}.`
    : `${e.reports15} ${e.reports15 === 1 ? "report" : "reports"} in 15 min (${e.human15} from people, ${e.validatedPct}% validated), ${sensor}.`;
}

function nextWaveSentence(f: FactSheet): string {
  const ro = f.lang === "ro";
  const now = f.recentSets[0];
  if (now) return ro ? `Valul de după ${now.artist} (${tag(now.stageId)}, terminat la ${now.ends}) se stinge pe la ${now.fadesAt}.` : `The wave after ${now.artist} (${tag(now.stageId)}, ended ${now.ends}) fades around ${now.fadesAt}.`;
  const next = f.upcoming[0];
  if (!next) return ro ? "Niciun set nu mai urmează în seara asta." : "No more sets end tonight.";
  return ro ? `Următorul val: ${next.artist} se termină la ${next.ends}, pe ${tag(next.stageId)}.` : `Next wave: ${next.artist} ends at ${next.ends} on ${tag(next.stageId)}.`;
}

export function headlineText(f: FactSheet): string {
  const ro = f.lang === "ro", n = f.problems.length, top = f.problems[0];
  if (!top) return (ro ? "Totul e liniștit: nicio coadă peste 5 min. " : "All quiet: no queue over 5 min. ") + nextWaveSentence(f);
  return ro
    ? `${n === 1 ? "Un loc cere" : `${n} locuri cer`} atenție. Cea mai lungă coadă: ${tag(top.placeId)}, ${top.waitMin} min.`
    : `${n === 1 ? "One place needs" : `${n} places need`} attention. Longest queue: ${tag(top.placeId)}, ${top.waitMin} min.`;
}

export function briefingItem(p: ProblemFact, f: FactSheet, text?: { cause?: string; outlook?: string }): BriefingItem {
  return {
    placeId: p.placeId, severity: p.severity, waitMin: p.waitMin, trend: p.trend, incidentId: p.incidentId,
    cause: text?.cause ?? causeText(p, f), outlook: text?.outlook ?? outlookText(p, f), evidence: evidenceText(p, f.lang),
    confidence: p.confidence, nearby: p.nearby,
  };
}

/** At most 3 items, ranked by severity, then wait, then trend (the fact sheet's order). */
export function templateBriefing(f: FactSheet): Briefing {
  return { lang: f.lang, t: f.now.t, clock: f.now.clock, source: "template", headline: headlineText(f), calm: !f.problems.length, items: f.problems.slice(0, 3).map(p => briefingItem(p, f)) };
}

// ───────────────────────── answers ─────────────────────────

const short = (id: string) => FACILITIES.find(x => x.id === id)?.short ?? STAGES.find(x => x.id === id)?.name ?? id;

/** The one-tap questions under the briefing; they name the top problem when there is one. */
export function suggestedQuestions(f: FactSheet): { label: string; preset: Preset }[] {
  const ro = f.lang === "ro", top = f.problems[0];
  const out: { label: string; preset: Preset }[] = [{ label: ro ? "Ce se întâmplă acum?" : "What's happening right now?", preset: { kind: "now" } }];
  if (top) out.push({ label: ro ? `De ce e coadă la ${short(top.placeId)}?` : `Why is there a queue at ${short(top.placeId)}?`, preset: { kind: "why", placeId: top.placeId } });
  out.push({ label: ro ? "Ce urmează în 30 de minute?" : "What's coming in the next 30 minutes?", preset: { kind: "next" } });
  if (top) out.push({ label: ro ? `Unde e loc liber lângă ${short(top.placeId)}?` : `Where is there spare capacity near ${short(top.placeId)}?`, preset: { kind: "spare", placeId: top.placeId } });
  out.push({ label: ro ? "Cât de sigure sunt datele?" : "How reliable is this data?", preset: { kind: "reliable" } });
  return out;
}

export function presetLabel(f: FactSheet, preset: Preset): string {
  const ro = f.lang === "ro", name = preset.placeId ? short(preset.placeId) : "";
  switch (preset.kind) {
    case "now": return ro ? "Ce se întâmplă acum?" : "What's happening right now?";
    case "why": return ro ? `De ce e coadă la ${name}?` : `Why is there a queue at ${name}?`;
    case "next": return ro ? "Ce urmează în 30 de minute?" : "What's coming in the next 30 minutes?";
    case "spare": return ro ? `Unde e loc liber lângă ${name}?` : `Where is there spare capacity near ${name}?`;
    case "reliable": return ro ? "Cât de sigure sunt datele?" : "How reliable is this data?";
  }
}

function placeStatus(f: FactSheet, id: string): string {
  const ro = f.lang === "ro", pl = placeFor(f, id);
  if (!pl) return ro ? `Nu am date de coadă pentru ${tag(id)}.` : `I have no queue data for ${tag(id)}.`;
  return ro ? `${tag(id)} are acum ${pl.waitMin} min de așteptare, ${TREND.ro[pl.trend]}; nu e printre problemele de acum.` : `${tag(id)} has a ${pl.waitMin} min wait now, ${TREND.en[pl.trend]}; it is not one of the current problems.`;
}

function answerNow(f: FactSheet): string {
  const parts = [headlineText(f)];
  const top = f.problems.slice(0, 3);
  if (top.length) parts.push(top.map(p => `${tag(p.placeId)} ${p.waitMin} min, ${TREND[f.lang][p.trend]}`).join("; ") + ".");
  if (top[0]) parts.push(causeText(top[0], f));
  if (top.length) parts.push(nextWaveSentence(f));
  if (f.disruptions[0]) parts.push(f.disruptions[0]);
  return parts.join(" ");
}

function answerWhy(f: FactSheet, id?: string): string {
  const ro = f.lang === "ro";
  const p = f.problems.find(x => x.placeId === id) ?? (id ? undefined : f.problems[0]);
  if (!p) return id ? placeStatus(f, id) : (ro ? "Nu e nicio coadă peste 5 min acum. " : "There is no queue over 5 min right now. ") + nextWaveSentence(f);
  return [
    ro ? `${tag(p.placeId)}: ${p.waitMin} min, ${TREND.ro[p.trend]}.` : `${tag(p.placeId)}: ${p.waitMin} min, ${TREND.en[p.trend]}.`,
    causeText(p, f), evidenceText(p, f.lang),
    ro ? `Siguranța datelor: ${CONFIDENCE_LABEL.ro[p.confidence]}.` : `Data confidence: ${CONFIDENCE_LABEL.en[p.confidence]}.`,
    outlookText(p, f),
  ].join(" ");
}

function answerNext(f: FactSheet): string {
  const ro = f.lang === "ro", parts: string[] = [];
  const soon = f.upcoming.filter(w => w.inMin > 0 && w.inMin <= 30);
  if (!soon.length) parts.push(ro ? "Niciun set nu se termină în următoarele 30 min." : "No set ends in the next 30 min.");
  for (const w of soon) {
    const places = w.mostAffected.map(tag).join(", ");
    parts.push(ro
      ? `${w.artist} (${tag(w.stageId)}) se termină la ${w.ends}; sosirile ating vârful pe la ${w.peakAt}${places ? `, mai ales la ${places}` : ""}.`
      : `${w.artist} (${tag(w.stageId)}) ends at ${w.ends}; arrivals peak around ${w.peakAt}${places ? `, mostly at ${places}` : ""}.`);
  }
  if (!soon.length) {
    const recent = f.recentSets[0], later = f.upcoming.find(w => w.inMin > 30);
    if (recent) parts.push(f.lang === "ro" ? `Valul de după ${recent.artist} se stinge pe la ${recent.fadesAt}.` : `The wave after ${recent.artist} fades around ${recent.fadesAt}.`);
    if (later) parts.push(f.lang === "ro" ? `Următorul set care se termină: ${later.artist}, la ${later.ends}, pe ${tag(later.stageId)}.` : `The next set to end: ${later.artist}, at ${later.ends}, on ${tag(later.stageId)}.`);
  }
  for (const p of f.problems.slice(0, 2)) parts.push(`${tag(p.placeId)}: ${outlookText(p, f)}`);
  const delay = f.disruptions.find(d => /Plan B/.test(d));
  if (delay) parts.push(delay);
  return parts.join(" ");
}

function answerSpare(f: FactSheet, id?: string): string {
  const ro = f.lang === "ro";
  const target = id ?? f.problems[0]?.placeId;
  const pl = target ? placeFor(f, target) : undefined;
  if (!pl) {
    const toilets = f.places.filter(p => p.kind === "toilet" && !p.ticketsOnly).sort((a, b) => a.waitMin - b.waitMin).slice(0, 3);
    return (ro ? "Cele mai libere toalete acum: " : "Least busy toilets now: ") + toilets.map(p => `${tag(p.id)} ${p.waitMin} min`).join(", ") + ".";
  }
  const kin = FACILITIES.find(x => x.id === pl.id);
  const near = f.problems.find(p => p.placeId === pl.id)?.nearby ?? f.places.filter(p => p.kind === pl.kind && p.id !== pl.id && !p.ticketsOnly)
    .sort((a, b) => { const fa = FACILITIES.find(x => x.id === a.id)!, fb = FACILITIES.find(x => x.id === b.id)!; return Math.hypot(fa.x - kin!.x, fa.y - kin!.y) - Math.hypot(fb.x - kin!.x, fb.y - kin!.y); })
    .slice(0, 3).map(p => ({ placeId: p.id, waitMin: p.waitMin }));
  if (!near.length) return ro ? `Nu există alt loc de același tip lângă ${tag(pl.id)}.` : `There is no other place of the same kind near ${tag(pl.id)}.`;
  const list = near.map(n => `${tag(n.placeId)} ${n.waitMin} min`).join(", ");
  return ro
    ? `${tag(pl.id)} are ${pl.waitMin} min. Cele mai apropiate de același tip: ${list}. Capacitățile sunt estimate.`
    : `${tag(pl.id)} has ${pl.waitMin} min. Nearest of the same kind: ${list}. Capacities are estimates.`;
}

function answerReliable(f: FactSheet): string {
  const ro = f.lang === "ro", s = f.stats;
  const sensors = f.places.filter(p => p.sensor).length;
  const top = f.problems[0];
  const parts = [ro
    ? `Acum vin ${roCount(s.reportsPerMin, "raport", "rapoarte")} pe minut, ${s.validatedPct}% validate; ${s.phonesConnected === 1 ? "un telefon real e conectat" : `${roCount(s.phonesConnected, "telefon", "telefoane")} reale sunt conectate`}, restul raportorilor sunt simulați în acest demo.`
    : `${s.reportsPerMin} reports a minute are coming in, ${s.validatedPct}% validated; ${s.phonesConnected} real phones are connected, the other reporters are simulated in this demo.`,
  ro
    ? `${sensors} din ${f.places.length} de locuri au senzori; la celelalte, așteptarea e estimată din rapoarte și modelul de cozi. Capacitățile, mulțimile și orele seturilor sunt estimate.`
    : `${sensors} of ${f.places.length} places have sensors; elsewhere the wait is estimated from reports and the queue model. Capacities, crowd sizes and set times are estimates.`];
  if (top) parts.push(ro ? `Pentru ${tag(top.placeId)}: ${CONFIDENCE_LABEL.ro[top.confidence]}. ${evidenceText(top, "ro")}` : `For ${tag(top.placeId)}: ${CONFIDENCE_LABEL.en[top.confidence]}. ${evidenceText(top, "en")}`);
  return parts.join(" ");
}

/** "What should I do?": the decision stays with the organizers, so this lists the facts that matter for it. */
function answerDecide(f: FactSheet, id?: string): string {
  const ro = f.lang === "ro";
  const p = f.problems.find(x => x.placeId === id) ?? f.problems[0];
  const lead = ro ? "Decizia e a voastră; iată ce contează pentru ea." : "That decision is yours; here is what matters for it.";
  if (!p) return `${lead} ${ro ? "Nicio coadă nu e peste 5 min acum." : "No queue is over 5 min right now."} ${nextWaveSentence(f)}`;
  return `${lead} ${answerWhy(f, p.placeId)} ${answerSpare(f, p.placeId)}`;
}

export function noDataText(lang: OpsLang, topic?: string): string {
  return lang === "ro"
    ? `Nu am date despre ${topic ?? "asta"}. PULSE măsoară cozile, rapoartele participanților, programul scenelor și simularea mulțimii.`
    : `I don't have data on ${topic ?? "that"}. PULSE measures queues, crowd reports, the stage schedule and the crowd simulation.`;
}

export function templateAnswer(f: FactSheet, preset: Preset | { kind: "decide"; placeId?: string } | { kind: "nodata"; topic?: string }): string {
  switch (preset.kind) {
    case "now": return answerNow(f);
    case "why": return answerWhy(f, preset.placeId);
    case "next": return answerNext(f);
    case "spare": return answerSpare(f, preset.placeId);
    case "reliable": return answerReliable(f);
    case "decide": return answerDecide(f, preset.placeId);
    case "nodata": return noDataText(f.lang, preset.topic);
  }
}

// ───────────────────────── free text without the model ─────────────────────────

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const NO_DATA: { re: RegExp; ro: string; en: string }[] = [
  { re: /curat|murdar|igien|clean|dirty|hygien/, ro: "curățenie", en: "cleanliness" },
  { re: /staff|personal|echip|angajat|team|crew|worker/, ro: "pozițiile echipelor", en: "where staff are" },
  { re: /securit|paz|politi|bataie|fight|security|police|guard/, ro: "securitate", en: "security" },
  { re: /medic|ambulan|ranit|lesin|injur|faint|first aid|prim ajutor/, ro: "urgențe medicale", en: "medical emergencies" },
  { re: /vreme|temperatur|vant|soare|weather|wind|\bheat\b|forecast meteo/, ro: "vreme", en: "the weather" },
  { re: /stoc|epuiz|stock|sold out|run out/, ro: "stocuri", en: "stock" },
  { re: /bani|incas|vanzar|venit|money|revenue|sales|takings/, ro: "încasări", en: "takings" },
  { re: /camer|cctv|video/, ro: "camere video", en: "CCTV" },
];

/** Which template answer fits a typed question, or null when none does. */
export function routeQuestion(text: string, f: FactSheet): Preset | { kind: "decide"; placeId?: string } | { kind: "nodata"; topic?: string } | null {
  const q = norm(text);
  const place = [...FACILITIES].sort((a, b) => b.short.length - a.short.length).find(x => q.includes(norm(x.short)) || q.includes(norm(x.name[f.lang])) || q.includes(norm(x.id)));
  const placeId = place?.id;
  for (const d of NO_DATA) if (d.re.test(q)) return { kind: "nodata", topic: f.lang === "ro" ? d.ro : d.en };
  if (/ce (sa|ar trebui sa) fac|ce facem|ce sa facem|what should|what do (i|we) do|recomand|recommend|suggest|sugere|sfat|advice/.test(q)) return { kind: "decide", placeId };
  if (/de ce|why|cauz|cause|reason|motiv/.test(q)) return { kind: "why", placeId };
  if (/liber|spare|free|alternativ|langa|near|gol|empty|capacit|less busy|mai putin/.test(q)) return { kind: "spare", placeId };
  if (/urmeaz|next|viitor|coming|\b30\b|intarzi|delay|plan b|dupa|later|mai tarziu/.test(q)) return { kind: "next" };
  if (/sigur|reliab|incred|confiden|precis|accura|trust|date|data/.test(q)) return { kind: "reliable" };
  if (/acum|now|happen|situat|status|intampla|overview|rezumat|summary/.test(q)) return { kind: "now" };
  if (placeId) return { kind: "why", placeId };
  return null;
}

export function aiOffText(lang: OpsLang): string {
  return lang === "ro"
    ? "Asistentul AI e oprit acum, așa că răspund doar la întrebări despre cozi, cauze, ce urmează, locuri libere și siguranța datelor."
    : "The AI assistant is off right now, so I can only answer questions about queues, causes, what's next, spare capacity and data reliability.";
}

export type { PresetKind };
