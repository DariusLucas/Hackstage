/**
 * Organizer assistant ("Asistent PULSE"): explains what is going wrong, why, and what the schedule says comes next.
 * It never recommends fixes. Code computes every fact; a language model (or the templates) only puts them into words.
 */
import type { FacilityKind, FacilityState } from "../types";

/** The ops dashboard speaks Romanian and English only. Phones keep RO/EN/BG/HU. */
export type OpsLang = "ro" | "en";
export const OPS_LANGS: readonly OpsLang[] = ["ro", "en"];
/** Anything that is not "en" (including BG or HU by mistake) falls back to Romanian. */
export const asOpsLang = (x: unknown): OpsLang => (x === "en" ? "en" : "ro");

export type Confidence = "high" | "medium" | "low";

export interface CauseFact {
  /** Set whose end sends people here; absent for the normal background flow. */
  slotId?: string;
  artist?: string;
  stage?: string;
  stageId?: string;
  /** Clock time the set ended (HH:MM). */
  ended?: string;
  /** Share of arrivals at this place over the last 15 minutes, in percent. */
  sharePct: number;
}

export interface ForecastFact {
  /** Projected wait in 10, 20 and 30 minutes from the queue model (whole minutes). */
  in10: number; in20: number; in30: number;
  /** Clock time the wait should fall under 5 min, when that happens within 30 min. */
  underFiveAt?: string;
  /** Highest projected wait in the next 30 min and when. */
  peakMin: number; peakAt: string;
}

export interface EvidenceFact {
  reports15: number; human15: number; bot15: number;
  small: number; medium: number; large: number;
  validatedPct: number;
  lastHumanMinAgo?: number;
  sensor: boolean;
}

export interface PlaceFact {
  id: string; name: string; short: string; kind: FacilityKind; zone: string;
  waitMin: number; wait10MinAgo?: number; wait20MinAgo?: number;
  trend: FacilityState["trend"]; status: FacilityState["status"];
  confidencePct: number; sensor: boolean; servingPoints: number; capacityEstimated: boolean;
  ticketsOnly?: string[];
}

export interface ProblemFact {
  placeId: string; rank: number; severity: 1 | 2 | 3 | 4;
  waitMin: number; trend: FacilityState["trend"];
  incidentId?: string; incidentStatus?: "open" | "assigned" | "resolved"; openedAt?: string; ageMin?: number; takenNote?: string;
  /** Biggest first; the background flow is the entry without a slotId. */
  causes: CauseFact[];
  gateClosedFrom?: string; rain?: boolean;
  forecast: ForecastFact;
  evidence: EvidenceFact;
  confidence: Confidence;
  /** Same-kind places nearest first, with their wait now. Facts only, never advice. */
  nearby: { placeId: string; waitMin: number }[];
  redirectSentAt?: string;
}

export interface WaveFact {
  slotId: string; artist: string; stage: string; stageId: string;
  ends: string; inMin: number; expectedCrowd: number; crowdEstimated: true;
  /** When arrivals at nearby places peak (about 4 min after the set ends) and fade (25 min after). */
  peakAt: string; fadesAt: string;
  /** Places the wave model sends the most people to, most first. */
  mostAffected: string[];
}

export interface FactSheet {
  lang: OpsLang;
  now: { t: number; clock: string; venue: string; venueId: string; feed: "live" | "sim"; simSpeed: number };
  dataNotes: { crowdSimulated: true; capacitiesEstimated: true; setTimesEstimated: true };
  stats: { reportsPerMin: number; validatedPct: number; phonesConnected: number; resolvedTonight: number; medianResolveMin: number; openIncidents: number };
  problems: ProblemFact[];
  incidents: { id: string; placeId: string; severity: number; status: string; openedAt: string; ageMin: number; afterArtist?: string; resolvedInMin?: number; takenNote?: string }[];
  /** Sets that ended in the last 25 min: their wave is still arriving. */
  recentSets: WaveFact[];
  /** Sets ending in the next 30 min (or the next set, when none do). */
  upcoming: WaveFact[];
  disruptions: string[];
  places: PlaceFact[];
  trend: { at: string; maxWaitMin: number; reportsPerMin: number; openIncidents: number }[];
  stages: { id: string; name: string; zone: string; capacity: number }[];
  zones: { id: string; name: string }[];
  pois: { id: string; name: string; category: string; zone: string }[];
  notAvailable: string[];
}

export interface BriefingItem {
  placeId: string;
  severity: 1 | 2 | 3 | 4;
  waitMin: number;
  trend: FacilityState["trend"];
  incidentId?: string;
  cause: string;
  outlook: string;
  evidence: string;
  confidence: Confidence;
  nearby: { placeId: string; waitMin: number }[];
}

export interface Briefing {
  lang: OpsLang;
  t: number;
  clock: string;
  source: "model" | "template";
  headline: string;
  calm: boolean;
  items: BriefingItem[];
}

export type PresetKind = "now" | "why" | "next" | "spare" | "reliable";
export interface Preset { kind: PresetKind; placeId?: string }

export interface AssistAnswer {
  id: string;
  text: string;
  lang: OpsLang;
  clock: string;
  source: "model" | "template";
  /** Set when the model's answer failed the checks and the template answer was used instead. */
  fallbackReason?: "no_key" | "offline" | "busy" | "error" | "guard" | "rate_limit" | "free_text_without_ai";
}

export interface AssistStatus {
  mode: "model" | "template";
  model?: string;
  provider?: string;
  mock?: boolean;
  calls: number;
  tokensIn: number;
  tokensCached: number;
  tokensOut: number;
  costUsd: number;
  guardRejects: number;
  lastError?: string;
}
