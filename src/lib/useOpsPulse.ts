import { useEffect } from "react";
import type { CodeLookupResult, CodeRedeemResult, DemoAction, FacilityKind, IssuedCode, PlanBScenario, PostEventReport, WheelConfig, Prize, RedirectPreview, VenueId, WorldSnapshot } from "../../shared/types";
import { VENUE_ID, setVenue as setVenueLocal } from "../../shared/venue";
import { createWorld } from "../../shared/engine";
import { sanitizeCodePrefix } from "../../shared/engine/wheel";
import type { EventKind, EventSize, ManualEntry } from "../../shared/engine/manual";
import type { World } from "../../shared/engine";
import { getSocket } from "./socket";
import { makeStore } from "./store";

type History = { t: number; waits: Record<string, number> }[];
export interface OpsPulse {
  ready: boolean; feed: "live" | "sim"; connected: boolean; world: WorldSnapshot | null; history: History; publicUrl: string; aiEnabled: boolean; aiModel?: string;
  /** "Preluat": an organizer takes the incident, with an optional note. */
  assign(clusterId: string, note: string): void;
  /** "Rezolvat": closes the loop with reporters; in the simulation the queue drains. */
  resolve(clusterId: string): void;
  /** Organizer tool: what a phone redirect from this place would do. Nothing is sent. */
  previewRedirect(facilityId: string): Promise<RedirectPreview | null>;
  /** Organizer tool: send the redirect to consenting phones. */
  sendRedirect(facilityId: string): Promise<{ ok: boolean; phones: number }>;
  runPlanB(s: PlanBScenario): void; togglePlanBComp(id: string, enabled: boolean): void; approvePlanBMessage(index: number): void; sendPlanB(): void;
  updateWheel(p: Partial<Pick<WheelConfig, "dailyBudgetLei" | "spinsPerDayCap" | "enabled" | "thresholds" | "codePrefix" | "codeLength" | "maxCodesTotal" | "codeGenerationEnabled">> & { prizes?: Pick<Prize, "id" | "weight" | "stock" | "unitCostLei" | "dailyCap">[] }): void;
  lookupCode(token: string): Promise<CodeLookupResult>;
  redeemCode(token: string): Promise<CodeRedeemResult>;
  revokeCode(token: string): Promise<{ ok: boolean; code?: IssuedCode }>;
  issueCode(prizeId: string): Promise<{ ok: true; code: IssuedCode } | { ok: false; reason: string }>;
  runAb(kind: FacilityKind): void; demo(a: DemoAction): void; setVenue(id: VenueId): void; report(): Promise<PostEventReport>;
  /** Manual data mode (MVP). All of these need the server; offline they do nothing. */
  manual: {
    add(input: { placeId: string; min: number; max: number; t?: number }): Promise<{ ok: boolean; error?: string }>;
    remove(idOrGroup: string): void;
    reset(): void;
    event(input: { kind: EventKind; size: EventSize; anchorId: string; t?: number }): Promise<{ ok: boolean; count?: number; groupId?: string; error?: string }>;
    setMode(on: boolean): void;
    importData(data: { entries: Omit<ManualEntry, "id" | "venueId">[]; units?: Record<string, number> }): Promise<{ ok: boolean; count?: number }>;
  };
}

const store = makeStore<{ ready: boolean; feed: "live" | "sim"; connected: boolean; world: WorldSnapshot | null; history: History; publicUrl: string; aiEnabled: boolean; aiModel?: string }>({ ready: false, feed: "sim", connected: false, world: null, history: [], publicUrl: location.origin, aiEnabled: false });
let started = false, sim: World | undefined, timer: number | undefined;

/** The local simulated world while Wi-Fi is down (or the server is unreachable); the assistant reads its facts from it. */
export const getLocalWorld = () => sim;
export const opsStore = store;

function startTimer() {
  timer = window.setInterval(() => { sim?.tick(.25); store.set(s => ({ ...s, world: sim!.snapshot(), history: sim!.history.slice(-120) })); }, 250);
}
function beginSim() {
  if (timer !== undefined) return;
  sim = createWorld({ seed: 7, startT: store.get().world?.clock.t ?? 125 }); sim.feed = "sim";
  store.set(s => ({ ...s, feed: "sim", ready: true, world: sim!.snapshot() }));
  startTimer();
}
function endSim() { if (timer !== undefined) { clearInterval(timer); timer = undefined; } sim = undefined; }
const raw = (event: string, ...args: unknown[]) => (getSocket().emit as unknown as (e: string, ...a: unknown[]) => void)(event, ...args);
const hello = () => getSocket().emit("hello", { deviceId: "ops-browser", role: "ops", opsKey: sessionStorage.getItem("pulse.opsKey") ?? undefined });

function boot() {
  if (started) return; started = true;
  const socket = getSocket();
  window.setTimeout(() => { if (!socket.connected) beginSim(); }, 4100);
  fetch("/api/config").then(r => r.json()).then(c => store.set(s => ({ ...s, publicUrl: c.publicUrl ?? s.publicUrl, aiEnabled: !!c.aiEnabled, aiModel: c.aiModel }))).catch(() => {});
  socket.on("connect", () => { hello(); store.set(s => ({ ...s, connected: true, feed: "live" })); endSim(); });
  socket.on("disconnect", () => { store.set(s => ({ ...s, connected: false })); window.setTimeout(() => { if (!socket.connected) beginSim(); }, 4100); });
  socket.on("connect_error", () => window.setTimeout(() => { if (!socket.connected) beginSim(); }, 4100));
  socket.on("world", w => {
    if (w.venueId && w.venueId !== VENUE_ID) setVenueLocal(w.venueId);
    store.set(s => ({ ...s, ready: true, feed: "live", world: w, history: [...s.history, { t: w.clock.t, waits: Object.fromEntries(w.facilities.map(f => [f.id, f.waitMin])) }].slice(-120) }));
  });
  socket.on("demo:wifi", down => { if (down) beginSim(); else if (socket.connected) endSim(); });
  socket.on("demo:reset", () => { if (store.get().feed === "sim") { sim = createWorld({ seed: 7, startT: 125 }); sim.feed = "sim"; store.set(s => ({ ...s, world: sim!.snapshot() })); } });
}

export function useOpsPulse(): OpsPulse {
  boot();
  const s = store.use();
  useEffect(() => { if (getSocket().connected) hello(); }, []);
  const isSim = () => store.get().feed === "sim";
  const refresh = () => { if (sim) store.set(x => ({ ...x, world: sim!.snapshot() })); };
  const emit = (event: string, p?: unknown) => {
    if (isSim()) {
      if (event === "ops:demo" && (p as DemoAction)?.type === "wifi_down" && !(p as Extract<DemoAction, { type: "wifi_down" }>).down && getSocket().connected) { raw(event, p); return; }
      if (!sim) return;
      if (event === "ops:demo") sim.demo(p as DemoAction);
      else if (event === "ops:ab:run") sim.ab = undefined;
      else if (event === "ops:wheel:update" && p && typeof p === "object") {
        const update = p as Partial<Pick<WheelConfig, "dailyBudgetLei" | "spinsPerDayCap" | "enabled" | "thresholds" | "codePrefix" | "codeLength" | "maxCodesTotal" | "codeGenerationEnabled">> & { prizes?: Pick<Prize, "id" | "weight" | "stock" | "unitCostLei" | "dailyCap">[] };
        const { prizes, codePrefix, ...settings } = update;
        Object.assign(sim.wheel, settings);
        if (codePrefix !== undefined) sim.wheel.codePrefix = sanitizeCodePrefix(codePrefix);
        for (const prize of prizes ?? []) {
          const old = sim.wheel.prizes.find((x) => x.id === prize.id);
          if (old) Object.assign(old, prize);
        }
      }
      refresh(); return;
    }
    if (p === undefined) raw(event); else raw(event, p);
  };
  const ack = <T,>(event: string, p: unknown, fallback: T) => new Promise<T>(resolve => {
    const timer = window.setTimeout(() => resolve(fallback), 4000);
    raw(event, p, (r: T) => { clearTimeout(timer); resolve(r); });
  });
  return {
    ...s,
    assign: (clusterId, note) => { if (isSim()) { sim?.assignCluster(clusterId, note); refresh(); } else emit("ops:cluster:assign", { clusterId, team: note.trim() || "—" }); },
    resolve: clusterId => { if (isSim()) { sim?.resolveCluster(clusterId); refresh(); } else emit("ops:cluster:resolve", { clusterId }); },
    previewRedirect: async facilityId => isSim() ? sim?.previewRedirect(facilityId, 0) ?? null : ack<RedirectPreview | null>("ops:redirect:preview", { facilityId }, null),
    sendRedirect: async facilityId => { if (isSim()) { const r = sim?.sendRedirect(facilityId, 0); refresh(); return { ok: !!r, phones: 0 }; } return ack("ops:redirect:send", { facilityId }, { ok: false, phones: 0 }); },
    runPlanB: scenario => emit("ops:planb:run", { scenario }),
    togglePlanBComp: (compensationId, enabled) => emit("ops:planb:toggle", { compensationId, enabled }),
    approvePlanBMessage: messageIndex => emit("ops:planb:approve", { messageIndex }),
    sendPlanB: () => emit("ops:planb:send"),
    updateWheel: p => emit("ops:wheel:update", p),
    lookupCode: async token => isSim() ? sim?.lookupCode(token) ?? { status: "invalid" } : ack<CodeLookupResult>("ops:wheel:lookup", { token }, { status: "invalid" }),
    redeemCode: async token => {
      if (isSim()) { const r = sim?.redeemCode(token) ?? { ok: false, status: "invalid" as const }; refresh(); return r; }
      return ack<CodeRedeemResult>("ops:wheel:redeem", { token }, { ok: false, status: "invalid" });
    },
    revokeCode: async token => {
      if (isSim()) { const r = sim?.revokeCode(token) ?? { ok: false }; refresh(); return r; }
      return ack<{ ok: boolean; code?: IssuedCode }>("ops:wheel:revoke", { token }, { ok: false });
    },
    issueCode: async prizeId => {
      if (isSim()) { const r = sim?.issueManualCode(prizeId) ?? { ok: false as const, reason: "offline" }; refresh(); return r; }
      return ack<{ ok: true; code: IssuedCode } | { ok: false; reason: string }>("ops:wheel:issue", { prizeId }, { ok: false, reason: "offline" });
    },
    runAb: kind => emit("ops:ab:run", { kind }),
    demo: a => emit("ops:demo", a),
    setVenue: (id: VenueId) => {
      if (isSim()) { if (!setVenueLocal(id)) return; const t = sim?.t; endSim(); sim = createWorld({ seed: 7, startT: t ?? 125 }); sim.feed = "sim"; store.set(x => ({ ...x, world: sim!.snapshot(), history: [] })); startTimer(); return; }
      raw("ops:venue", { venueId: id });
    },
    manual: {
      add: input => isSim() ? Promise.resolve({ ok: false, error: "offline" }) : ack<{ ok: boolean; error?: string }>("ops:manual:add", input, { ok: false, error: "offline" }),
      remove: id => { if (!isSim()) raw("ops:manual:remove", { id }); },
      reset: () => { if (!isSim()) raw("ops:manual:reset", {}); },
      event: input => isSim() ? Promise.resolve({ ok: false, error: "offline" }) : ack<{ ok: boolean; count?: number; groupId?: string; error?: string }>("ops:manual:event", input, { ok: false, error: "offline" }),
      setMode: on => { if (!isSim()) raw("ops:manual:mode", { on }); },
      importData: data => isSim() ? Promise.resolve({ ok: false }) : ack<{ ok: boolean; count?: number }>("ops:manual:import", data, { ok: false }),
    },
    report: async () => { if (isSim()) return sim?.reportSummary() as PostEventReport; const r = await fetch("/api/report"); return await r.json() as PostEventReport; },
  };
}
