import type { Facility } from "../types";
export const capacity = (f: Facility, boost = 0) => (f.servers + boost) * f.serviceRatePerServer;
export const waitFor = (queue: number, f: Facility, boost = 0) => Math.min(45, queue / Math.max(0.01, capacity(f, boost)));
export function advanceQueue(queue: number, arrivalsPerMin: number, dt: number, f: Facility, boost = 0): number { return Math.max(0, queue + arrivalsPerMin * dt - capacity(f, boost) * dt); }
export const statusForWait = (wait: number): "ok" | "busy" | "critical" => wait < 5 ? "ok" : wait <= 15 ? "busy" : "critical";
