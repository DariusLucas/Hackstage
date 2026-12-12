# PULSE — Architecture, Engine & Contracts

Stack (already installed — **do not add dependencies** without need; if you must, say so in your final report):
React 19 + Vite 8 + TypeScript + Tailwind v4 (`src/styles/tokens.css`), react-router-dom 7, `motion` (framer motion, import from
`motion/react`), lucide-react, recharts, qrcode.react, canvas-confetti, socket.io 4 (server + client), express 5, zod 4,
@anthropic-ai/sdk, vitest, tsx. Aliases: `@shared/*` → `shared/*`, `@/*` → `src/*`.

Run: `npm run dev` → server on :3000 (tsx watch) + Vite on :5173 (proxies `/api` and `/socket.io`).
Prod/demo: `npm run build && npm start` → single port :3000 serves `dist/` + socket.io. Public URL for the jury QR:
`npm run tunnel` (cloudflared quick tunnel) and set `PUBLIC_URL` env, or deploy to Render (Node web service, build
`npm ci && npm run build`, start `npm start`).

## Folder ownership (parallel agents — DO NOT edit outside your area)

| Path | Owner | Notes |
|---|---|---|
| `shared/types.ts`, `shared/venue.ts`, `shared/time.ts`, `src/styles/tokens.css`, `src/ui/Logo.tsx`, `src/main.tsx`, `docs/**`, configs | Architect | You may **add optional fields** to types. Never rename/remove. Note every addition in your final report. |
| `shared/engine/**`, `shared/i18n.ts` | Luna A (core) | Pure TS, no Node/DOM APIs, deterministic with seeded RNG — runs on server AND in the browser (SIM fallback). |
| `server/**` | Luna A | express + socket.io + AI. |
| `src/lib/**` | Luna A | client data hooks consumed by both UIs (contract below). |
| `src/public/**`, `public/sw.js` | Luna B (phone) | |
| `src/ops/**` | Luna C (dashboard + landing) | |

UI agents: until `src/lib` lands, develop against a local mock (`src/public/dev/mock.ts` / `src/ops/dev/mock.ts`) that
implements the same hook return type, enabled by `?mock=1`. Keep the mock (useful for screenshots) but default to the real hook.

## Client data-layer contract (`src/lib`, Luna A implements, B & C consume)

```ts
// src/lib/device.ts
export function getDeviceId(): string;              // crypto.randomUUID() persisted in localStorage "pulse.deviceId"
export function getStoredProfile(): Partial<DeviceProfile> | null;  // localStorage "pulse.profile"
export function storeProfile(p: Partial<DeviceProfile>): void;

// src/lib/socket.ts
export type PulseSocket = Socket<ServerToClient, ClientToServer>;
export function getSocket(): PulseSocket;           // singleton, io({ path: "/socket.io", transports: ["websocket","polling"] })

// src/lib/usePublicPulse.ts
export interface PublicPulse {
  ready: boolean;                       // have a PublicState (live or sim)
  feed: "live" | "sim";
  connected: boolean;
  state: PublicState | null;
  question: PulseQuestion | null;       // current unanswered question (latest wins)
  dismissQuestion(): void;
  report(facilityId: string, level: QueueLevel, questionId?: string): void; // optimistic; queues offline
  lastAck: ServerToClient["report:ack"] extends (p: infer P) => void ? P | null : never;
  closures: LoopClosure[];              // newest first (persisted in localStorage)
  recommendations: { id: string; text: L10n; facilityId: string; waitMin: number }[];
  notices: PublicState["notices"];
  outboxCount: number;
  spin(): Promise<{ ok: true; result: SpinResult; prize: Prize } | { ok: false; reason: string }>;
  updateProfile(p: Partial<Pick<DeviceProfile, "lang"|"ticket"|"zoneId"|"consentOps"|"consentMarketing">>): void;
  onboarded: boolean;                   // profile stored with consentOps decided
}
export function usePublicPulse(): PublicPulse;   // implemented with a module-level store + useSyncExternalStore

// src/lib/useOpsPulse.ts
export interface OpsPulse {
  ready: boolean;
  feed: "live" | "sim";
  connected: boolean;
  world: WorldSnapshot | null;
  history: { t: number; waits: Record<string, number> }[]; // last 120 fest-min, 1 sample / fest-min, for sparklines & report
  publicUrl: string;                    // from GET /api/config (PUBLIC_URL env or window.location.origin)
  aiEnabled: boolean;                   // from GET /api/config
  assign(clusterId: string, team: string): void;
  resolve(clusterId: string): void;
  approveFix(clusterId: string): void;
  runPlanB(s: PlanBScenario): void;
  togglePlanBComp(id: string, enabled: boolean): void;
  approvePlanBMessage(index: number): void;
  sendPlanB(): void;
  updateWheel(p: Parameters<ClientToServer["ops:wheel:update"]>[0]): void;
  runAb(kind: FacilityKind): void;
  demo(a: DemoAction): void;
  report(): Promise<PostEventReport>;   // GET /api/report
}
export function useOpsPulse(): OpsPulse;
```
`PostEventReport` type: Luna A adds it to `shared/types.ts` as an optional-field-only addition:
`{ topProblems: { rank, facilityId, pattern, peakWaitMin, criticalMinutes, topTicket, recommendation }[]; heat: { facilityId, buckets: number[] }[]; bucketStartT: number; bucketMin: 15; narrative: string; totals: {...} }`.

### SIM fallback (Wi-Fi down)
If the socket is disconnected for > 4 s, or the server sends DemoAction `wifi_down`, the hook creates a local world with
`createWorld({ seed: 7, startT: <last known t> })` from `shared/engine` and ticks it in the browser at the same speed, deriving
`WorldSnapshot`/`PublicState` locally (`feed: "sim"`). Phone reports go to the localStorage outbox `pulse.outbox` (also applied
to the local world so UI reacts). On reconnect: flush outbox with `offlineQueued: true`, switch back to `live`.
`wifi_down` demo: the server broadcasts it, then *pretends* to be gone (stops emitting for that period); clients go SIM;
toggling back resumes.

## Engine (`shared/engine/**`) — pure, deterministic

```
shared/engine/
  rng.ts        mulberry32(seed) -> () => number; pick, gaussian
  world.ts      World type (internal, richer than snapshot), createWorld, tick, snapshot(), publicState(deviceId)
  queue.ts      service/wait model
  waves.ts      line-up -> arrival surges
  signals.ts    passive estimate + human report fusion, validation
  clusters.ts   open/update/resolve clusters, severity, fix generation
  routing.ts    waterfill (Pulse) + naive policy + simulateFix
  sampler.ts    which devices get which question when
  bots.ts       simulated reporters (crowd) so the dashboard is alive with 0 humans
  wheel.ts      eligibility, odds, spin
  planb.ts      scenarios -> PlanBResult
  ab.ts         A/B side-by-side simulation
  report.ts     post-event aggregation
  index.ts      re-exports
shared/i18n.ts  question/loop/recommendation/critical templates in ro/en/bg/hu (pre-approved critical texts live here)
```

### Time & tick
- Festival time `t` in minutes. Real loop: server `setInterval` 250 ms; `dtFest = speed * 0.25 / 60` minutes where
  `speed` = festival seconds per real second (default **10**; demo buttons 1/10/30/60). Engine integrates with internal
  substeps of ≤ 0.25 fest-min for stability.
- World starts at `DEMO_START_T` (125 = 20:05). Day ends at t = 430; loop back via reset.

### Queue model (per facility, ground truth)
- `mu = (servers + staffBoost) * serviceRatePerServer` people/min. `queue += arrivals*dt - min(queue, mu*dt)`.
- `trueWait = queue / mu`. Status by wait: ok < 5, busy 5–15, critical > 15.
- Baseline arrivals: `base(f, t) = loadFactor(t) * 0.55 * mu0` (mu0 = without boost). `loadFactor` = 0.6 + 0.3 * (crowd on site / 45000).
  Gates: extra inbound arrival curve peaking around t = 60–150 (entry rush), small after 240.
- Noise: multiply arrivals by `1 + 0.08*gaussian`.

### Waves (line-up sync)
When a slot ends at `T` (uses current, possibly Plan-B-shifted `end`), crowd `N = expectedCrowd` produces extra arrivals
over τ = t − T ∈ [0, 25]: `rate(τ) = N * kindShare * proxShare(f) * g(τ)`, `g(τ) = τ e^{-τ/4} / 16` (integrates ≈ 1).
`kindShare`: toilet 0.16, bar 0.20, food 0.10, gate 0 (exits not modeled). `proxShare(f)` among same-kind facilities ∝ `1 / (dist(stage,f)+80)^1.5`, normalized.
`nextWave` = the slot with the smallest `end − t ≥ −2`.

### Passive signal & fusion (what ops *sees* — dashboard shows estimates, A/B uses truth)
- Sensor facilities (gates, bars, food): `estWait = trueWait*(1+0.05*gauss)`, confidence 0.9.
- Non-sensor (toilets): prior estimate lags truth by 3 fest-min and has ±35% noise, confidence 0.4.
- Human/bot report: level → minutes S 2.5, M 10, L 20. `est = est*(1-w) + levelMin*w`, w = 0.25 (human 0.3);
  `confidence = min(0.95, confidence + 0.08)`; confidence decays 0.02 / fest-min toward base.
- **Validation**: a report is validated if its band is within 1 band of the passive estimate's band, OR ≥ 2 other reports for that
  facility in the last 10 fest-min agree (same band). Bands: S < 5 ≤ M ≤ 15 < L. Spam guard: same device + facility within
  3 real minutes → not validated, not counted. `DEMO_LENIENT` (default true, env `DEMO_LENIENT=false` disables): human
  reports are validated unless spam (jury must reach 5 reliably). Only validated reports count toward the wheel.
- `socialProof[f]` = number of reports (human+bot) for f in last 15 fest-min.

### Bots (alive dashboard)
`bots.ts`: 1,200 simulated devices spread over zones/tickets (GA 70%, GOLDEN 11%, VIP 4%, CAMPING 15%). When a question is
sampled to bots, ~45% answer within 0.5–3 fest-min with a level drawn around the true wait (70% correct band, 25% ±1, 5% random).
Plus spontaneous reports: each fest-min, facilities with trueWait > 8 get Poisson(0.6) bot reports. `stats.activeDevices` = bots + humans.

### Sampler (notifications without spam)
At `T − 1` for each ending slot: candidate facilities = top 2 toilets + top 1 bar by `proxShare` for that stage.
For each candidate with `confidence < 0.8`: eligible devices = consentOps, zone == stage zone or adjacent (zone adjacency: north–west,
north–center, north–east, west–center, center–east), `questionsToday < 4`, not asked in last 20 fest-min. Sample
`K = min(25, ceil(0.3 * eligible))`. **Human devices**: in demo mode, *all* connected humans get the question for the best candidate
facility (cap 8 questions/evening for humans in demo). Question text from `i18n.ts` with artist + landmark. `expiresAt = t + 15`.
Stop asking a facility once confidence ≥ 0.8. `DemoAction fire_question` asks all humans immediately about the worst
non-sensor facility (or the given one) — bypasses the 20-min rule but not the 8/evening cap.

### Clusters & recommended fix
- Open a cluster for f when (est status critical) OR (≥ 3 reports M/L in last 10 fest-min). One open cluster per facility.
  `kind` queue; gate scenario → access; rain → safety.
- Severity: 1 busy; 2 critical; 3 critical + trend up + est > 25; 4 safety/access. Recompute every fest-min.
- **Fix**: `staffDelta = clamp(ceil(queue/(10*serviceRatePerServer)) − (servers+staffBoost), 0, 4)` (bring wait under ~10 min);
  `who` by kind: toilet "Echipa Sanitar {Zonă}", bar "Bar backup (2 pers.)", food "Food runner", gate "Securitate acces {Poartă}".
  `redirect` = waterfill over same-kind facilities within 380 map units (if ≥ 2). `simulatedDeltaMin` = `simulateFix()`:
  clone world, run 15 fest-min with vs without fix, return Δ of max est wait across the redirect set (negative = better).
  `what` RO imperative, e.g. "Deschide 3 cabine extra · redirecționează 35% spre WC Plajă". `requiresHumanApproval` true for access/safety.
- `ops:fix:approve` → apply `staffBoost += staffDelta` and start redirect (below); status → assigned (team = who).
- Auto-resolve when est wait < 6 for 3 consecutive fest-min after approval, or on `ops:cluster:resolve`. On resolve:
  emit `loop:closed` to every **human** device that reported that facility while the cluster was open (once per device per cluster),
  `minutesToResolve = round(resolvedAt − openedAt)` (min 1). Add FeedItem "Buclă închisă pentru 9 raportori".
  staffBoost decays back to 0 at 1 server per 5 fest-min after resolution.
- AI summary: async after open (see AI). Template fallback: "Val după {artist}: {n} raportări ({h} umane) confirmă coadă {nivel}; estimare {w} min."

### Routing — Pulse waterfill vs naive (the core IP, unit-tested)
Inputs for a set S of same-kind facilities: current queue `q_i`, capacity `r_i = mu_i`, expected flow `F` (people/min into the set
over horizon H = 10 fest-min, from waves+baseline), compliance `c = 0.4` (share of notified people who follow advice).
- **Waterfill**: find level W* (binary search) such that `Σ_i max(0, W*·r_i + r_i·H − q_i) = F·H`; allocation
  `x_i = max(0, W*·r_i + r_i·H − q_i)`; `share_i = x_i / Σx`. Projected wait `w_i' = max(0, q_i + x_i − r_i·H)/r_i`.
- Spread rule: if `max(w) − min(w) < 4` → no send (`skippedReason: spread_too_small`). Re-evaluate every 2 fest-min.
  Cooldown 2 fest-min between sends per set.
- Applying a redirect: for the next H minutes, the fraction `c·notifiedFrac` of arrivals headed to facilities in S is re-distributed
  by `share`. `notifiedFrac` = 0.6 (we only message people in zone). Recommendations to human phones (event `recommendation`)
  name the facility with the largest share among those with projected wait < current best + 2: "Toaletele de pe plajă: ~4 min."
- **Naive**: every 5 fest-min, pick `argmin(currentWait)` and send *all* notified people there (share 1.0), no capacity awareness,
  no spread rule.
- `ab.ts` `runAb(world, kind)`: clone world at a canned scenario — headliner `m4` (38,000) ends now, toilets start with
  WC Patinoar/Lidl already busy, WC Plajă near empty — run both policies 40 fest-min, dt 0.25, record frames every 1 fest-min
  (ground-truth waits). Summary: peaks; `naiveNewQueueAt` = first facility that was argmin at the first naive decision and later
  exceeds 15 min; `pulseNewQueue` = any facility in pulse run crossing 15 min that started < 5. **Tune constants so the demo
  shows: naive peak ≥ 20 min with a new queue at WC Plajă; pulse peak ≤ 12, no new queue.** Vitest asserts this.

### Wheel
Defaults (`wheel.ts`):
| id | RO name | weight | stock | unit cost lei | daily cap | notes |
|---|---|---|---|---|---|---|
| fast_lane | Fast Lane 1 zi | 4 | 60 | 5 | 15 | |
| nibiru | Intrare gratuită NIBIRU | 3 | 40 | 15 | 10 | partner NIBIRU |
| disc5 | Reducere 5% ediția viitoare | 1 | 100 | 20 | 5 | rare, capped |
| drink | Băutură partener −50% | 20 | 400 | 3 | 120 | partner "Partener băuturi" |
| stickers | Sticker pack Pulse | 30 | 1000 | 1 | 300 | |
| badge | Badge digital „Legendă" | 42 | 999999 | 0 | 999999 | `isFallback` — guarantees every spin wins |
- Eligible prizes: stock > 0, wonToday < dailyCap, spentToday + unitCost ≤ dailyBudgetLei (default 600). Probability = weight / Σ eligible weights.
  Fallback always eligible. `expectedCostPerSpin = Σ p_i·cost_i` (exposed for the dashboard via a pure helper `wheelOdds(config)`).
- Spins: `spinsAvailable` += 1 when validatedReports hits 5, += 1 bonus at 10. `spinsPerDayCap` = 2. Server uses `crypto.randomInt`
  (not the seeded RNG) for real spins; SIM mode uses Math.random. Token `PLS-` + 4 chars from `23456789ABCDEFGHJKLMNPQRSTUVWXYZ`.
- Reputation: nou (0–2 validated), localnic (3–9), veteran (10–24), legenda (25+).

### Plan B
Attendance on site by ticket: GA 32,000 · GOLDEN 5,000 · VIP 1,500 · CAMPING 6,500.
- `artist_delay {slotId, delayMin}`: shift that slot's start/end and all later slots on the same stage by delayMin →
  `movedTriggers`. Affected = expectedCrowd split by ticket mix (GA .68, GOLDEN .17, VIP .05, CAMPING .10).
  Messages: non-critical, per ticket×lang ("{artist} urcă pe scenă la {ora}. Între timp: barurile din zona {x} au cozi mici.").
  Compensations: "Voucher băutură 10 lei" (unit 10, redemption .35, eligible GOLDEN+VIP, enabled), "Fast Lane bar 1h" (unit 2, redemption .5, all, off),
  "Reducere merch 15%" (unit 6, redemption .12, all, off).
- `gate_moved {from, to, ticket}`: affected = 30% of that ticket's count (not yet entered). Messages **critical** (access) — from
  pre-approved templates in `i18n.ts` only, `approved: false` until a human toggles each. Engine effect when sent: `from` gets status
  closed for that ticket; arrivals rerouted to `to`. Compensation: "Fast Lane la intrare" (unit 0, redemption 1), "Shuttle golf-cart" (unit 25 per run → model as 0.02 per person).
- `rain {intensity, durationMin}`: affected all; messages critical (safety) templates; bar/food arrivals ×1.4, toilets ×1.2 during rain.
  Compensation: "Pelerină gratuită" (unit 4, redemption .5/.8 by intensity), "Happy hour ceai cald" (unit 3, redemption .2).
- `totalLei = eligible * unit * redemption` (rounded), sum over enabled. `ops:planb:send` refuses unless every critical message approved;
  sending emits `notice` to phones filtered by ticket, in each device's language (critical flag on).

### Post-event report (`report.ts`)
From the world's history: per facility 15-min buckets of avg est wait; criticalMinutes; peak; trigger artist (slot ending ≤ 25 min before
peak); most-affected ticket (by human+bot reporter ticket mix); recommendation by rule (toilet critical > 20 min → "+{n} cabine",
bar → "+{n} barmani în vârf", gate → "deschide {n} culoare cu 30 min înainte"). Rank by `criticalMinutes * (1 + peak/20)`. Top 10.
Narrative via AI (fallback template).

## Server (`server/**`)

```
server/
  index.ts      express app, static dist in prod (SPA fallback for /p, /ops), /api/health, /api/config, /api/report; socket.io
  hub.ts        world instance, tick loop, device registry (deviceId -> socket ids, profile), event handlers, broadcast
  ai.ts         Claude calls with template fallback
  qr.ts?        (not needed — QR rendered client-side)
```
- Rooms: `ops`, `public`. `hello` joins room; phones keyed by deviceId (multiple tabs fine). Unknown deviceId with profile → register
  as human device (zone default "center").
- Emit `world` to ops at 2 Hz (250 ms tick, every 2nd tick); `public:state` per device on change, max 2 Hz.
- Validate every client payload with zod (trust boundary). Rate-limit `report` per socket: 1 / 800 ms, 30 / min. Ignore unknown facility ids.
  `ops:*` events: require `role === "ops"` on that socket (hello). Demo-grade auth: if env `OPS_KEY` set, ops `hello` must include it
  (add optional `opsKey` field to hello payload) — default off for the demo.
- `/api/config` → `{ publicUrl: process.env.PUBLIC_URL || <request origin>, aiEnabled }`.
- Persist nothing to disk except optional JSON snapshot on SIGINT (skip if time-pressed). Everything in memory.

## AI (`server/ai.ts`)
Use the official SDK exactly like this (model + params are decided — do not change):
```ts
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

const client = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null; // aiEnabled = !!client

const ClusterOut = z.object({ summary: z.string(), what: z.string() });
const res = await client.messages.parse({
  model: "claude-opus-5-5",
  max_tokens: 2000,
  output_config: { effort: "low", format: zodOutputFormat(ClusterOut) },
  system: "Ești dispecerul de operațiuni al unui festival. Răspunzi scurt, în română, concret, fără emoji.",
  messages: [{ role: "user", content: JSON.stringify(context) }],
}, { timeout: 12_000 });
if (res.stop_reason === "refusal" || !res.parsed_output) -> use template
```
- Do not send `thinking` or `temperature` params. Catch `Anthropic.APIError` subclasses (RateLimitError, APIConnectionError, generic) → template.
- Three functions: `summarizeCluster(ctx)`, `adaptMessages(baseRo, langs, ticket)` (returns ro/en/bg/hu, **never called for critical
  messages** — those use `shared/i18n.ts` templates verbatim), `narrateReport(report)`.
- Never block the tick loop: fire-and-forget, write result into world when it arrives, cache by key, max 2 concurrent calls,
  per-cluster at most once. Without API key everything works with templates (`aiEnabled: false`).

## Testing (Luna A)
`vitest` for: waterfill math (allocations sum to F·H, equalized waits), spread rule, A/B summary assertion, wheel odds/eligibility/
every-spin-wins/budget cap, validation rule, wave integral ≈ N·kindShare, Plan B cost math, sampler caps. `npm test` must pass and
`npm run typecheck` must be clean before reporting done.
