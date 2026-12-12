/**
 * The fact sheet: everything the assistant may say, computed by code from the live (or simulated) world.
 * Pure and deterministic, so it runs on the server and in the browser (offline / SIM) alike.
 * No device ids, tickets of individual people or push data go in: only totals per place.
 */
import type { Facility, IncidentCluster, LineupSlot, Report, WorldSnapshot } from "../types";
import { FACILITIES, POIS, STAGES, VENUE, ZONES } from "../venue";
import { formatClock } from "../time";
import { capacity } from "../engine/queue";
import { waveRate } from "../engine/waves";
import { severityFor } from "../engine/clusters";
import type { CauseFact, Confidence, EvidenceFact, FactSheet, ForecastFact, OpsLang, PlaceFact, ProblemFact, WaveFact } from "./types";

export interface FactInput {
  snapshot: WorldSnapshot;
  /** Raw reports (server world or local sim). Without them, evidence falls back to incident counts. */
  reports?: Report[];
  /** Per-minute waits, oldest first (World.history or the ops store history). */
  history?: { t: number; waits: Record<string, number> }[];
}

/** People waiting this long or more count as a problem worth naming. */
export const PROBLEM_WAIT = 5;
const BASELINE = 0.495; // matches the world tick: .55 × servers × rate × (.6 + .3)
const r0 = (n: number) => Math.round(n);

const kindWord: Record<OpsLang, Record<string, string>> = {
  ro: { gate: "intrare", toilet: "toaletă", bar: "bar", food: "mâncare", shop: "magazin", topup: "top-up" },
  en: { gate: "gate", toilet: "toilet", bar: "bar", food: "food", shop: "shop", topup: "top-up" },
};
export const kindLabel = (kind: string, lang: OpsLang) => kindWord[lang][kind] ?? kind;

const NOT_AVAILABLE: Record<OpsLang, string[]> = {
  ro: ["curățenie", "pozițiile echipelor și ale staff-ului", "securitate și incidente de siguranță", "urgențe medicale", "vremea, în afară de ploaia din Plan B", "stocuri de produse", "încasări și cheltuieli la baruri", "camere video"],
  en: ["cleanliness", "where teams and staff are", "security and safety incidents", "medical emergencies", "weather, other than Plan B rain", "product stock", "bar takings and spending", "CCTV"],
};

const zoneOf = (x: number, y: number) => ZONES.find(z => x >= z.rect.x && x <= z.rect.x + z.rect.w && y >= z.rect.y && y <= z.rect.y + z.rect.h) ?? ZONES[0];

function waitAt(history: FactInput["history"], id: string, t: number): number | undefined {
  if (!history?.length) return undefined;
  let best: { t: number; waits: Record<string, number> } | undefined;
  for (const h of history) if (h.t <= t + .01 && (!best || h.t > best.t)) best = h;
  if (!best || t - best.t > 3) return undefined;
  const w = best.waits[id];
  return w === undefined ? undefined : r0(w);
}

function arrivalsAt(f: Facility, lineup: LineupSlot[], m: number, rain: boolean): { base: number; waves: Map<string, number> } {
  const waves = new Map<string, number>();
  for (const slot of lineup) { const r = waveRate(slot, f, FACILITIES, m); if (r > 1e-6) waves.set(slot.id, r); }
  let base = BASELINE * f.servers * f.serviceRatePerServer;
  if (rain) { const k = f.kind === "toilet" ? 1.2 : f.kind === "bar" || f.kind === "food" ? 1.4 : 1; base *= k; for (const [id, v] of waves) waves.set(id, v * k); }
  return { base, waves };
}

/** Share of arrivals over the last 15 minutes by the set that sent them (the rest is the normal flow). */
export function causeShares(f: Facility, lineup: LineupSlot[], t: number, rain = false): CauseFact[] {
  let base = 0; const bySlot = new Map<string, number>();
  for (let m = Math.max(0, t - 15); m <= t + 1e-9; m += 1) {
    const a = arrivalsAt(f, lineup, m, rain);
    base += a.base;
    for (const [id, v] of a.waves) bySlot.set(id, (bySlot.get(id) ?? 0) + v);
  }
  const total = base + [...bySlot.values()].reduce((x, y) => x + y, 0) || 1;
  const out: CauseFact[] = [];
  for (const [id, v] of bySlot) {
    const pct = r0(v / total * 100); if (pct < 5) continue;
    const slot = lineup.find(s => s.id === id)!;
    out.push({ slotId: id, artist: slot.artist, stage: STAGES.find(s => s.id === slot.stageId)?.name ?? slot.stageId, stageId: slot.stageId, ended: formatClock(slot.end), sharePct: pct });
  }
  out.sort((a, b) => b.sharePct - a.sharePct);
  out.push({ sharePct: Math.max(0, 100 - out.reduce((n, c) => n + c.sharePct, 0)) });
  return out;
}

/** Queue model run forward 30 minutes with the schedule's waves (no noise, no redirects). */
export function forecastWait(f: Facility, queue: number, staffBoost: number, lineup: LineupSlot[], t: number, rain = false): ForecastFact {
  const cap = Math.max(.01, capacity(f, staffBoost));
  const wait = (q: number) => Math.min(45, q / cap);
  let q = queue, underFive: number | undefined, peak = wait(q), peakT = t;
  const marks: Record<number, number> = {};
  const startWait = wait(q);
  for (let step = 1; step <= 60; step++) {
    const m = t + (step - 1) * .5;
    const a = arrivalsAt(f, lineup, m, rain);
    const arrivals = a.base + [...a.waves.values()].reduce((x, y) => x + y, 0);
    q = Math.max(0, q + (arrivals - cap) * .5);
    const w = wait(q), at = t + step * .5;
    if (w > peak) { peak = w; peakT = at; }
    if (underFive === undefined && startWait >= PROBLEM_WAIT && w < PROBLEM_WAIT) underFive = at;
    if (step % 20 === 0) marks[step / 2] = w;
  }
  return { in10: r0(marks[10]!), in20: r0(marks[20]!), in30: r0(marks[30]!), underFiveAt: underFive === undefined ? undefined : formatClock(underFive), peakMin: r0(peak), peakAt: formatClock(peakT) };
}

function evidenceFor(f: Facility, reports: Report[] | undefined, t: number, cluster: IncidentCluster | undefined, lastHumanAt: number | undefined): EvidenceFact {
  if (!reports) {
    const n = cluster?.reportCount ?? 0, h = cluster?.humanReportCount ?? 0;
    return { reports15: n, human15: h, bot15: n - h, small: 0, medium: 0, large: 0, validatedPct: 0, lastHumanMinAgo: lastHumanAt === undefined ? undefined : r0(t - lastHumanAt), sensor: f.hasPassiveSensor };
  }
  const recent = reports.filter(r => r.facilityId === f.id && t - r.at <= 15 && r.at <= t + .01);
  const human = recent.filter(r => r.source === "human").length;
  return {
    reports15: recent.length, human15: human, bot15: recent.length - human,
    small: recent.filter(r => r.level === "S").length, medium: recent.filter(r => r.level === "M").length, large: recent.filter(r => r.level === "L").length,
    validatedPct: recent.length ? r0(recent.filter(r => r.validated).length / recent.length * 100) : 0,
    lastHumanMinAgo: lastHumanAt === undefined ? undefined : r0(t - lastHumanAt), sensor: f.hasPassiveSensor,
  };
}

function confidenceFor(conf: number, ev: EvidenceFact): Confidence {
  let level = conf >= .8 ? 2 : conf >= .55 ? 1 : 0;
  if (ev.human15 >= 3 && ev.validatedPct >= 70) level++;
  return level >= 2 ? "high" : level === 1 ? "medium" : "low";
}

function waveFact(slot: LineupSlot, t: number): WaveFact {
  const stage = STAGES.find(s => s.id === slot.stageId);
  const load = FACILITIES.filter(f => f.kind === "toilet" || f.kind === "bar" || f.kind === "food").map(f => {
    let sum = 0; for (let m = slot.end; m <= slot.end + 25; m += 1) sum += waveRate(slot, f, FACILITIES, m);
    return { id: f.id, load: sum / Math.max(.01, capacity(f)) };
  }).filter(x => x.load > .05).sort((a, b) => b.load - a.load).slice(0, 3).map(x => x.id);
  return { slotId: slot.id, artist: slot.artist, stage: stage?.name ?? slot.stageId, stageId: slot.stageId, ends: formatClock(slot.end), inMin: r0(slot.end - t), expectedCrowd: slot.expectedCrowd, crowdEstimated: true, peakAt: formatClock(slot.end + 4), fadesAt: formatClock(slot.end + 25), mostAffected: load };
}

function disruptions(s: WorldSnapshot, lang: OpsLang): { lines: string[]; rain: boolean; gateTo?: { from: string; to: string } } {
  const lines: string[] = []; let rain = false; let gateTo: { from: string; to: string } | undefined;
  const p = s.planB; const t = s.clock.t;
  const short = (id: string) => FACILITIES.find(f => f.id === id)?.short ?? id;
  if (p) {
    const sent = p.status === "sent";
    const pre = lang === "ro" ? (sent ? "Plan B trimis" : "Plan B pregătit, netrimis") : (sent ? "Plan B sent" : "Plan B prepared, not sent");
    const sc = p.scenario;
    if (sc.kind === "artist_delay") {
      const slot = s.lineup.find(x => x.id === sc.slotId);
      const moved = p.movedTriggers.find(m => m.slotId === sc.slotId);
      lines.push(lang === "ro" ? `${pre}: ${slot?.artist ?? sc.slotId} întârzie ${sc.delayMin} min; setul se termină ${sent ? "acum" : "ar urma să se termine"} la ${formatClock(moved?.newEnd ?? slot?.end ?? t)}.` : `${pre}: ${slot?.artist ?? sc.slotId} is ${sc.delayMin} min late; the set ${sent ? "now ends" : "would end"} at ${formatClock(moved?.newEnd ?? slot?.end ?? t)}.`);
    } else if (sc.kind === "gate_moved") {
      if (sent) gateTo = { from: sc.fromFacilityId, to: sc.toFacilityId };
      lines.push(lang === "ro" ? `${pre}: intrarea ${short(sc.fromFacilityId)} e închisă pentru biletele ${sc.ticket}; accesul se face pe la ${short(sc.toFacilityId)}.` : `${pre}: ${short(sc.fromFacilityId)} is closed for ${sc.ticket} tickets; entry moved to ${short(sc.toFacilityId)}.`);
    } else {
      const until = p.createdAt + sc.durationMin;
      rain = sent && t < until;
      const w = lang === "ro" ? (sc.intensity === "heavy" ? "puternică" : "slabă") : sc.intensity;
      lines.push(lang === "ro" ? `${pre}: ploaie ${w}, ${sc.durationMin} min, până pe la ${formatClock(until)}.` : `${pre}: ${w} rain for ${sc.durationMin} min, until about ${formatClock(until)}.`);
    }
  }
  for (const st of s.facilities) if (st.status === "closed") lines.push(lang === "ro" ? `${short(st.id)} e închis.` : `${short(st.id)} is closed.`);
  for (const r of s.redirects ?? []) {
    const to = r.shares.map(x => `${short(x.facilityId)} ${r0(x.share * 100)}%`).join(", ");
    lines.push(lang === "ro" ? `Organizatorii au trimis la ${formatClock(r.sentAt)} o redirecționare pe telefoane de la ${short(r.fromFacilityId)} spre ${to} (${r.phones} telefoane), activă până la ${formatClock(r.until)}.` : `Organizers sent a phone redirect at ${formatClock(r.sentAt)} from ${short(r.fromFacilityId)} to ${to} (${r.phones} phones), running until ${formatClock(r.until)}.`);
  }
  return { lines, rain, gateTo };
}

export function buildFactSheet(input: FactInput, lang: OpsLang): FactSheet {
  const s = input.snapshot, t = s.clock.t;
  const lineup = s.lineup?.length ? s.lineup : VENUE.lineup;
  const dis = disruptions(s, lang);
  const places: PlaceFact[] = FACILITIES.map(f => {
    const st = s.facilities.find(x => x.id === f.id);
    return {
      id: f.id, name: f.name[lang], short: f.short, kind: f.kind, zone: zoneOf(f.x, f.y)!.name[lang],
      waitMin: r0(st?.waitMin ?? 0), wait10MinAgo: waitAt(input.history, f.id, t - 10), wait20MinAgo: waitAt(input.history, f.id, t - 20),
      trend: st?.trend ?? "flat", status: st?.status ?? "ok", confidencePct: r0((st?.confidence ?? 0) * 100), sensor: f.hasPassiveSensor,
      servingPoints: f.servers + (st?.staffBoost ?? 0), capacityEstimated: !!f.estimated, ...(f.ticketsAllowed ? { ticketsOnly: f.ticketsAllowed } : {}),
    };
  });
  const open = s.clusters.filter(c => c.status !== "resolved");
  const candidates = FACILITIES.filter(f => {
    const st = s.facilities.find(x => x.id === f.id);
    return st && st.status !== "closed" && (open.some(c => c.facilityId === f.id) || st.waitMin >= PROBLEM_WAIT);
  });
  const problems: ProblemFact[] = candidates.map(f => {
    const st = s.facilities.find(x => x.id === f.id)!;
    const c = open.find(x => x.facilityId === f.id);
    const ev = evidenceFor(f, input.reports, t, c, st.lastHumanReportAt);
    const severity = (c?.severity === 4 ? 4 : severityFor(st.waitMin, st.trend)) as 1 | 2 | 3 | 4;
    const nearby = FACILITIES.filter(x => x.kind === f.kind && x.id !== f.id && !x.ticketsAllowed)
      .sort((a, b) => Math.hypot(a.x - f.x, a.y - f.y) - Math.hypot(b.x - f.x, b.y - f.y)).slice(0, 3)
      .map(x => ({ placeId: x.id, waitMin: r0(s.facilities.find(y => y.id === x.id)?.waitMin ?? 0) }));
    return {
      placeId: f.id, rank: 0, severity, waitMin: r0(st.waitMin), trend: st.trend,
      ...(c ? { incidentId: c.id, incidentStatus: c.status, openedAt: formatClock(c.openedAt), ageMin: r0(t - c.openedAt), ...(c.assignedTo ? { takenNote: c.assignedTo } : {}) } : {}),
      causes: causeShares(f, lineup, t, dis.rain),
      ...(dis.gateTo?.to === f.id ? { gateClosedFrom: dis.gateTo.from } : {}),
      ...(dis.rain ? { rain: true } : {}),
      forecast: forecastWait(f, st.queue, st.staffBoost, lineup, t, dis.rain),
      evidence: ev, confidence: confidenceFor(st.confidence, ev), nearby,
      ...(c?.redirectedAt !== undefined ? { redirectSentAt: formatClock(c.redirectedAt) } : {}),
    };
  }).sort((a, b) => b.severity - a.severity || b.waitMin - a.waitMin || (b.trend === "up" ? 1 : 0) - (a.trend === "up" ? 1 : 0))
    .map((p, i) => ({ ...p, rank: i + 1 }));
  const series = s.series ?? [];
  const trend = series.filter(x => x.t >= t - 30 && x.t % 5 === 0).map(x => ({ at: formatClock(x.t), maxWaitMin: r0(x.maxWait), reportsPerMin: x.reportsPerMin, openIncidents: x.openClusters }));
  return {
    lang,
    now: { t: Math.round(t * 10) / 10, clock: formatClock(t), venue: VENUE.name, venueId: VENUE.id, feed: s.feed, simSpeed: s.clock.speed },
    dataNotes: { crowdSimulated: true, capacitiesEstimated: true, setTimesEstimated: true },
    stats: { reportsPerMin: s.stats.reportsPerMin, validatedPct: r0(s.stats.validatedPct), phonesConnected: s.stats.humanDevices, resolvedTonight: s.stats.loopsClosed, medianResolveMin: r0(s.stats.medianResolveMin), openIncidents: open.length },
    problems,
    incidents: s.clusters.filter(c => c.status !== "resolved" || (c.resolvedAt !== undefined && t - c.resolvedAt <= 30)).map(c => ({
      id: c.id, placeId: c.facilityId, severity: c.severity, status: c.status, openedAt: formatClock(c.openedAt), ageMin: r0(t - c.openedAt),
      ...(c.afterArtist ? { afterArtist: c.afterArtist } : {}), ...(c.resolvedAt !== undefined ? { resolvedInMin: Math.max(1, r0(c.resolvedAt - c.openedAt)) } : {}), ...(c.assignedTo ? { takenNote: c.assignedTo } : {}),
    })),
    recentSets: lineup.filter(x => x.end <= t && t - x.end <= 25).sort((a, b) => b.end - a.end).map(x => waveFact(x, t)),
    upcoming: upcomingSets(lineup, t).map(x => waveFact(x, t)),
    disruptions: dis.lines,
    places,
    trend,
    stages: STAGES.map(x => ({ id: x.id, name: x.name, zone: zoneOf(x.x, x.y)!.name[lang], capacity: x.capacity })),
    zones: ZONES.map(z => ({ id: z.id, name: z.name[lang] })),
    pois: POIS.filter(p => p.category !== "partner").map(p => ({ id: p.id, name: p.label?.[lang] ?? p.name, category: p.category, zone: zoneOf(p.x, p.y)!.name[lang] })),
    notAvailable: NOT_AVAILABLE[lang],
  };
}

/** Sets ending in the next 30 min; when none do, the next one to end, so there is always a next wave to name. */
export function upcomingSets(lineup: LineupSlot[], t: number) {
  const later = lineup.filter(x => x.end > t).sort((a, b) => a.end - b.end);
  const soon = later.filter(x => x.end - t <= 30);
  return soon.length ? soon : later.slice(0, 1);
}

/** Every place id the assistant may tag: facilities, stages and points of interest of the current venue. */
export const placeIds = () => new Set<string>([...FACILITIES.map(f => f.id), ...STAGES.map(s => s.id), ...POIS.map(p => p.id)]);

/** Display name for a tagged place. */
export function placeLabel(id: string, lang: OpsLang): string | undefined {
  const f = FACILITIES.find(x => x.id === id); if (f) return f.short;
  const s = STAGES.find(x => x.id === id); if (s) return s.name;
  const p = POIS.find(x => x.id === id); if (p) return p.label?.[lang] ?? p.name;
  return undefined;
}
