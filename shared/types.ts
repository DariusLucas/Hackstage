/**
 * PULSE — shared contract between server, public phone app (/p) and ops dashboard (/ops).
 * Owned by the architect. Agents may ADD optional fields; never rename or remove.
 *
 * Time: all `t` / `at` values are FESTIVAL MINUTES since 18:00 of the current day
 * (t = 0 -> 18:00, t = 125 -> 20:05). Format with `formatClock(t)` from shared/time.ts.
 */

export type Lang = "ro" | "en" | "bg" | "hu";
export const LANGS: Lang[] = ["ro", "en", "bg", "hu"];
export type L10n = Record<Lang, string>;

/** Real Beach, Please! 2027 ticket types (iaBilet listing) plus camping. */
export type TicketType = "GA" | "GA_PLUS" | "GOLDEN" | "VIP" | "UVIP" | "UVIP_GOLDEN" | "CAMPING";
export const TICKETS = ["GA", "GA_PLUS", "GOLDEN", "VIP", "UVIP", "UVIP_GOLDEN", "CAMPING"] as const satisfies readonly TicketType[];

/** The two real layouts of the same grounds in Costinești: festival days vs the NIBIRU resort season. */
export type VenueId = "beach_please" | "nibiru";

export type FacilityKind = "gate" | "toilet" | "bar" | "food" | "shop" | "topup";
/** One-tap answer: Mică / Medie / Mare  (Small / Medium / Large) */
export type QueueLevel = "S" | "M" | "L";

// ───────────────────────── static venue (shared/venue.ts) ─────────────────────────

export interface Zone {
  id: string;
  name: L10n;
  /** bounding rect in map coords (viewBox 0 0 2000 1050, the official NIBIRU 2026 map frame) */
  rect: { x: number; y: number; w: number; h: number };
}

export interface Facility {
  id: string;
  kind: FacilityKind;
  name: L10n;          // "Toaletele de lângă Lidl"
  short: string;       // "WC Lidl" (dashboard label, not translated)
  landmark: L10n;      // "lângă Lidl" — used inside questions: "E coadă la baia {landmark}?"
  x: number;
  y: number;
  zoneId: string;
  servers: number;               // cabins / bar staff / gate lanes
  serviceRatePerServer: number;  // people per festival minute per server
  hasPassiveSensor: boolean;     // gate counters / POS tx rate -> high passive confidence
  ticketsAllowed?: TicketType[]; // e.g. Golden Circle gate
  /** Letter or number on the official map legend, when it has one. */
  code?: string;
  /** true when servers / service rate are our estimate (organisers do not publish them). */
  estimated?: boolean;
}

export interface Stage {
  id: string;
  name: string;
  x: number;
  y: number;
  capacity: number;
  zoneId: string;
  /** Letter on the official map legend. */
  code?: string;
}

/** Map categories used by the filter chips. */
export type PoiCategory =
  | "stage" | "music" | "entrance" | "vip" | "toilet" | "bar" | "food" | "cafe" | "shop"
  | "medical" | "info" | "money" | "locker" | "deposit" | "experience" | "sport"
  | "fashion" | "partner" | "transport" | "safety";

/** A static point of interest from the official map legend (no live queue). */
export interface Poi {
  id: string;
  category: PoiCategory;
  /** Real name as printed on the official map (brand names are not translated). */
  name: string;
  /** Optional translated name, for generic places (hospital, parking...). */
  label?: L10n;
  x: number;
  y: number;
  code?: string;
  /** Extra detail shown when tapped, e.g. the shops of Fashion Street. */
  detail?: string;
  ticketsAllowed?: TicketType[];
}

export interface LineupSlot {
  id: string;
  stageId: string;
  artist: string;
  start: number;          // festival minutes
  end: number;            // festival minutes (moves when Plan B delays an artist)
  expectedCrowd: number;  // people at stage when set ends
  headliner?: boolean;
}

// ───────────────────────── live state ─────────────────────────

export type FacilityStatus = "ok" | "busy" | "critical" | "closed";

export interface FacilityState {
  id: string;
  queue: number;        // people waiting
  waitMin: number;      // estimated wait, minutes (1 decimal)
  trend: "up" | "down" | "flat";
  confidence: number;   // 0..1 — fused passive + crowd signal
  status: FacilityStatus; // ok <5, busy 5–15, critical >15 min
  lastHumanReportAt?: number;
  staffBoost: number;   // extra servers assigned by ops (0..n)
  /** manual data mode: nobody entered anything for this place yet */
  noData?: boolean;
}

export interface Report {
  id: string;
  deviceId: string;
  facilityId: string;
  level: QueueLevel;
  at: number;
  source: "human" | "bot";
  questionId?: string;
  validated: boolean;   // cross-checked against passive estimate
  clusterId?: string;
  offlineQueued?: boolean;
  receivedAtRealMin?: number;
}

export interface RedirectShare {
  facilityId: string;
  share: number;            // 0..1 fraction of notified people sent here
  projectedWaitMin: number; // after redistribution
}

export interface RedirectPlan {
  kind: FacilityKind;
  shares: RedirectShare[];
  notifyCount: number;      // how many people receive the recommendation
  spreadBeforeMin: number;  // max-min wait before
  spreadAfterMin: number;   // projected max-min wait after
  skippedReason?: "spread_too_small" | "no_capacity" | "cooldown";
}

/** A phone redirect the organizer sent (never suggested by PULSE): people split over less busy places of the same kind. */
export interface ActiveRedirect {
  fromFacilityId: string;
  kind: FacilityKind;
  shares: { facilityId: string; share: number }[];
  sentAt: number;
  until: number;
  phones: number; // phones that received the message
}

export type IncidentKind = "queue" | "access" | "safety" | "cleanliness";

export interface IncidentCluster {
  id: string;
  facilityId: string;
  kind: IncidentKind;
  severity: 1 | 2 | 3 | 4;
  reportCount: number;
  humanReportCount: number;
  openedAt: number;
  /** open -> assigned ("Preluat": an organizer took it, with an optional note) -> resolved ("Rezolvat"). */
  status: "open" | "assigned" | "resolved";
  /** The organizer's own note when taking the incident ("Preluat"). */
  assignedTo?: string;
  resolvedAt?: number;
  /** When an organizer sent the phone redirect for this place, if they did. */
  redirectedAt?: number;
  afterArtist?: string; // set that triggered the wave
}

export interface PulseQuestion {
  id: string;
  facilityId: string;
  text: L10n;           // "Setul s-a terminat. E coadă la baia de lângă patinoar?"
  ask?: L10n;          // Question-only copy for the in-app lock screen.
  triggeredBy?: { slotId: string; artist: string };
  createdAt: number;
  expiresAt: number;
}

export type Reputation = "nou" | "localnic" | "veteran" | "legenda";

export interface DeviceProfile {
  deviceId: string;     // pseudonymous random UUID, never a name
  lang: Lang;
  ticket: TicketType;
  zoneId: string;
  consentOps: boolean;
  consentMarketing: boolean;
  /** Opt-in location sharing. Off unless the participant turns it on; can be turned off any time. */
  consentLocation?: boolean;
  validatedReports: number;
  totalReports: number;
  spinsAvailable: number;
  spinsUsedToday: number;
  questionsToday: number;
  reputation: Reputation;
  prizes: SpinResult[];
}

// ───────────────────────── opt-in location (aggregated only) ─────────────────────────

/** One grid cell of the density layer. Only cells with at least `k` sharing phones are ever sent. */
export interface DensityCell { x: number; y: number; n: number; level: 0 | 1 | 2 | 3 | 4; /** estimated people per m² */ ppm: number }

/** A named place (stage, toilets, bar, gate...) and how crowded the area right around it is. */
export interface DensityHotspot {
  id: string;
  kind: "stage" | FacilityKind;
  name: string;
  x: number;
  y: number;
  /** estimated people within the place's radius */
  estimated: number;
  /** densest spot there, people per m² */
  peakPpm: number;
  level: 0 | 1 | 2 | 3 | 4;
  trend: "up" | "down" | "flat";
}

export interface ZoneDensity {
  zoneId: string;
  /** phones sharing their location in this zone (0 when suppressed) */
  sharing: number;
  /** sharing / opt-in rate, rounded: an estimate of everyone in the zone */
  estimated: number;
  level: 0 | 1 | 2 | 3 | 4;
  trend: "up" | "down" | "flat";
  /** fewer than k phones: no number is shown so nobody can be singled out */
  suppressed: boolean;
}

/** What the organizer sees of shared locations: counts per grid cell and per zone, never a person or a trail. */
export interface LocationDensity {
  at: number;
  cellSize: number;
  k: number;
  /** assumed share of people who opt in, used to estimate the whole crowd */
  optInRate: number;
  sharing: number;
  /** of `sharing`, phones of real participants (the rest is the simulated crowd) */
  realDevices: number;
  estimatedPeople: number;
  /** map units -> metres (estimate from the official map; the organisers do not publish a scale) */
  metersPerUnit: number;
  cells: DensityCell[];
  hiddenCells: number;
  zones: ZoneDensity[];
  /** busiest named places first */
  hotspots: DensityHotspot[];
}

export interface PostEventReport {
  /** What happened, where and after which set. Patterns only: PULSE does not recommend fixes. */
  topProblems: { rank: number; facilityId: string; pattern: string; peakWaitMin: number; criticalMinutes: number; topTicket: TicketType; peakAt: number; fromT: number; toT: number; afterArtist?: string; stageName?: string }[];
  heat: { facilityId: string; buckets: number[] }[];
  bucketStartT: number;
  bucketMin: number;
  narrative: string;
  totals: { reports: number; validatedReports: number; questionsSent: number; loopsClosed: number; medianResolveMin: number };
}

export interface LoopClosure {
  id: string;
  deviceId: string;
  facilityId: string;
  clusterId: string;
  minutesToResolve: number;
  text: L10n; // "Ai raportat coada de la baia de lângă patinoar — rezolvată în 6 minute."
}

// ───────────────────────── wheel ─────────────────────────

export interface Prize {
  id: string;
  name: L10n;
  weight: number;       // relative probability
  stock: number;        // remaining units
  unitCostLei: number;
  dailyCap: number;
  wonToday: number;
  isFallback?: boolean; // always-available zero-cost prize -> "every spin wins"
  partner?: string;
}

export interface WheelConfig {
  prizes: Prize[];
  dailyBudgetLei: number;
  spentTodayLei: number;
  spinsPerDayCap: number;      // per device
  thresholds: [number, number]; // [5, 10] validated reports
  enabled: boolean;
  codePrefix?: string;            // 2-8 uppercase alphanumeric chars, default "PLS"
  codeLength?: number;            // 4-8 chars after prefix, default 4
  maxCodesTotal?: number;         // total active codes cap (0 or omitted = unlimited)
  codeGenerationEnabled?: boolean; // default true; organizers can pause new code issuance
}

export interface SpinResult {
  prizeId: string;
  token: string;  // short redeem code, e.g. "PLS-7KQ2"
  at: number;
  redeemedAt?: number; // festival minute when organizer marked it claimed
  revoked?: boolean;   // true if organizer cancelled an unclaimed code
}

export interface IssuedCode {
  token: string;
  prizeId: string;
  prizeName: L10n;
  deviceId?: string;
  source: "spin" | "manual";
  issuedAt: number;
  redeemedAt?: number;
  revoked?: boolean;
}

export interface CodeLookupResult {
  status: "valid" | "redeemed" | "revoked" | "invalid";
  code?: IssuedCode;
}

export interface CodeRedeemResult {
  ok: boolean;
  status: "redeemed_now" | "already_redeemed" | "revoked" | "invalid";
  code?: IssuedCode;
}

// ───────────────────────── Plan B ─────────────────────────

export type PlanBScenario =
  | { kind: "artist_delay"; slotId: string; delayMin: number }
  | { kind: "gate_moved"; fromFacilityId: string; toFacilityId: string; ticket: TicketType }
  | { kind: "rain"; intensity: "light" | "heavy"; durationMin: number };

export interface PlanBMessage {
  ticket: TicketType;
  lang: Lang;
  text: string;
  critical: boolean;   // critical = pre-approved template, NEVER AI-rewritten
  aiAdapted?: boolean; // true only when AI rewrote this message
  approved: boolean;
}

export interface Compensation {
  id: string;
  label: string;
  unitCostLei: number;
  redemptionRate: number; // 0..1
  eligibleCount: number;
  totalLei: number;
  enabled: boolean;
}

export interface PlanBResult {
  id: string;
  scenario: PlanBScenario;
  createdAt: number;
  affected: { ticket: TicketType; count: number }[];
  messages: PlanBMessage[];
  compensations: Compensation[];
  totalCostLei: number;
  movedTriggers: { slotId: string; oldEnd: number; newEnd: number }[];
  status: "draft" | "sent";
}

// ───────────────────────── A/B simulation ─────────────────────────

export interface AbFrame {
  t: number;
  naive: Record<string, number>; // facilityId -> waitMin
  pulse: Record<string, number>;
  naiveMax: number;
  pulseMax: number;
}

export interface AbRun {
  id: string;
  kind: FacilityKind;
  facilityIds: string[];
  frames: AbFrame[];
  summary: {
    naivePeakMin: number;
    pulsePeakMin: number;
    naiveNewQueueAt?: string; // facility id where naive created a new queue
    pulseNewQueue: boolean;
  };
}

// ───────────────────────── world snapshot (server -> ops, ~1 Hz) ─────────────────────────

export interface FeedItem {
  id: string;
  at: number;
  type: "report" | "question" | "cluster" | "resolved" | "loop" | "spin" | "planb" | "system";
  text: string; // RO, one line
}

export interface WorldSnapshot {
  /** Which real layout the world runs on. */
  venueId?: VenueId;
  clock: { t: number; speed: number; paused: boolean };
  feed: "live" | "sim";          // "sim" = Wi-Fi down / no server -> local simulated feed
  facilities: FacilityState[];
  clusters: IncidentCluster[];
  recentFeed: FeedItem[];        // newest first, max 40
  lineup: LineupSlot[];          // current (possibly shifted) schedule
  nextWave?: { slotId: string; artist: string; stageId: string; inMin: number };
  stats: {
    activeDevices: number;
    humanDevices: number;
    reportsPerMin: number;
    validatedPct: number;
    questionsSentTonight: number;
    medianResolveMin: number;
    loopsClosed: number;
  };
  wheel: WheelConfig;
  wheelCodes?: IssuedCode[];
  planB?: PlanBResult;
  ab?: AbRun;
  /** Phone redirects the organizer sent that are still running. */
  redirects?: ActiveRedirect[];
  /** Aggregated opt-in locations (heat map + zone numbers). */
  density?: LocationDensity;
  /** Manual data mode (MVP): the organizer's own entries and what they add up to. */
  manual?: import("./engine/manual").ManualView;
  /** Last 120 fest-min, one sample per fest-min (oldest first). Seeds ops charts/sparklines. */
  series?: SeriesSample[];
}

export interface SeriesSample {
  t: number;
  maxWait: number;
  reportsPerMin: number;
  validatedPct: number;
  activeDevices: number;
  openClusters: number;
}

/** Light payload for phones (server -> public, on change, max 2 Hz) */
export interface PublicState {
  venueId?: VenueId;
  clock: { t: number };
  facilities: Pick<FacilityState, "id" | "waitMin" | "status" | "trend" | "noData">[];
  nextWave?: WorldSnapshot["nextWave"];
  lineup: LineupSlot[];
  socialProof: Record<string, number>; // facilityId -> confirmations in last 15 min
  me: DeviceProfile;
  notices: { id: string; text: L10n; critical: boolean; at: number }[];
  /** Public prize odds only; never includes costs, budgets, or organizer controls. */
  wheelOdds?: { prizeId: string; name: L10n; pct: number; available: boolean; remaining?: number | null }[];
  /** Public wheel rules visible to participants: enabled flag, answer thresholds, daily spin cap, code rules. */
  wheelMeta?: {
    enabled: boolean;
    thresholds: [number, number];
    spinsPerDayCap: number;
    codePrefix?: string;
    codeGenerationEnabled?: boolean;
    maxCodesTotal?: number;
    codesIssued?: number;
    codesRemaining?: number | null;
  };
  /** This phone's own location sharing, shown back to the participant. */
  location?: { sharing: boolean; zoneId?: string; zoneSharing?: number; zoneSuppressed?: boolean; total?: number };
  /** Manual data mode: per-place readings from the organizer's entries (places without data are absent). */
  manual?: { on: true; places: Record<string, import("./engine/manual").PlaceReading> };
}

// ───────────────────────── socket.io event map ─────────────────────────

export type DemoAction =
  | { type: "end_set_now"; slotId?: string }   // default: next ending slot
  | { type: "fire_question"; facilityId?: string } // ask all human devices now
  | { type: "set_speed"; speed: number }       // festival seconds per real second
  | { type: "pause"; paused: boolean }
  | { type: "jump"; t: number }
  | { type: "wifi_down"; down: boolean }       // server stops; clients switch to sim feed
  | { type: "reset" };

export interface ClientToServer {
  hello: (p: { deviceId: string; role: "public" | "ops"; profile?: Partial<DeviceProfile>; opsKey?: string }) => void;
  "profile:update": (p: Partial<Pick<DeviceProfile, "lang" | "ticket" | "zoneId" | "consentOps" | "consentMarketing" | "consentLocation">>) => void;
  report: (p: { reportId: string; facilityId: string; level: QueueLevel; questionId?: string; clientAt: number; offlineQueued?: boolean }) => void;
  spin: (ack: (r: { ok: true; result: SpinResult; prize: Prize } | { ok: false; reason: string }) => void) => void;

  "ops:cluster:assign": (p: { clusterId: string; team: string }) => void;
  "ops:cluster:resolve": (p: { clusterId: string }) => void;
  /** Organizer tool: preview the phone redirect for a place (nothing is sent). */
  "ops:redirect:preview": (p: { facilityId: string }, ack: (r: RedirectPreview | null) => void) => void;
  /** Organizer tool: send the phone redirect the organizer just previewed. */
  "ops:redirect:send": (p: { facilityId: string }, ack: (r: { ok: boolean; phones: number }) => void) => void;
  "ops:assist:lang": (p: { lang: "ro" | "en" }) => void;
  "ops:assist:ask": (p: { id: string; text: string; lang: "ro" | "en"; preset?: { kind: string; placeId?: string } }) => void;
  "ops:planb:run": (p: { scenario: PlanBScenario }) => void;
  "ops:planb:toggle": (p: { compensationId: string; enabled: boolean }) => void;
  "ops:planb:approve": (p: { messageIndex: number }) => void;
  "ops:planb:send": () => void;
  "ops:wheel:update": (p: Partial<Pick<WheelConfig, "dailyBudgetLei" | "spinsPerDayCap" | "enabled" | "thresholds" | "codePrefix" | "codeLength" | "maxCodesTotal" | "codeGenerationEnabled">> & { prizes?: Pick<Prize, "id" | "weight" | "stock" | "unitCostLei" | "dailyCap">[] }) => void;
  "ops:wheel:lookup": (p: { token: string }, ack: (r: CodeLookupResult) => void) => void;
  "ops:wheel:redeem": (p: { token: string }, ack: (r: CodeRedeemResult) => void) => void;
  "ops:wheel:revoke": (p: { token: string }, ack: (r: { ok: boolean; code?: IssuedCode }) => void) => void;
  "ops:wheel:issue": (p: { prizeId: string }, ack: (r: { ok: true; code: IssuedCode } | { ok: false; reason: string }) => void) => void;
  "ops:ab:run": (p: { kind: FacilityKind }) => void;
  "ops:demo": (a: DemoAction) => void;
  "ops:venue": (p: { venueId: VenueId }) => void; // switch the live layout (resets the world)
}

/** What the organizer sees before sending a phone redirect. */
export interface RedirectPreview {
  facilityId: string;
  kind: FacilityKind;
  waitMin: number;
  plan: RedirectPlan;
  nearby: { facilityId: string; waitMin: number }[];
  phones: number; // consenting phones that would get the message now
}

export interface ServerToClient {
  world: (s: WorldSnapshot) => void;           // ops only
  "public:state": (s: PublicState) => void;    // phones only
  question: (q: PulseQuestion) => void;        // phones: show lock-screen notification
  "report:ack": (p: { reportId: string; validated: boolean; confirmations: number; progress: { validated: number; nextSpinAt: number }; spinUnlocked: boolean }) => void;
  "loop:closed": (c: LoopClosure) => void;     // phones: "rezolvată în 6 minute"
  recommendation: (r: { id: string; text: L10n; facilityId: string; waitMin: number }) => void; // phones: "Mergi la baia de pe plajă, ~3 min"
  notice: (n: PublicState["notices"][number]) => void; // Plan B broadcast to phones
  "demo:wifi": (down: boolean) => void;
  "demo:reset": () => void;
  "assist:briefing": (b: unknown) => void;   // ops: shared/assist/types Briefing
  "assist:chunk": (p: { id: string; text: string }) => void;
  "assist:done": (p: unknown) => void;       // ops: shared/assist/types AssistAnswer
  "assist:status": (p: unknown) => void;     // ops: shared/assist/types AssistStatus
}
