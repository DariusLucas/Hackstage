import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import type { SeriesSample } from "@shared/types";

export type SeriesPoint = { minute: number; value: number };
const store = new Map<string, SeriesPoint[]>();
const listeners = new Set<() => void>();
let version = 0;
const notify = () => { version += 1; listeners.forEach((listener) => listener()); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); };
const snapshot = () => version;
const MinuteContext = createContext(0);
const SEED_KEYS = ["maxWait", "reportsPerMin", "validatedPct", "activeDevices", "openClusters"] as const;
let seededFrom = -1; // first sample minute of the server series that seeded the store

/** Fill (or, after a demo reset / time jump backwards, refill) the store from the server's history. Idempotent. */
function seedFromServer(series: SeriesSample[] | undefined, minute: number) {
  if (!series?.length) return;
  const first = series[0]!.t;
  const lastStored = store.get("maxWait")?.at(-1)?.minute ?? -1;
  const reset = lastStored > minute + 1;
  if (!reset && seededFrom >= 0 && store.has("maxWait")) return;
  for (const key of SEED_KEYS) {
    const points = series.map((s) => ({ minute: s.t, value: s[key] })).filter((p) => Number.isFinite(p.value));
    store.set(key, points.slice(-120));
  }
  seededFrom = first;
  version += 1; // no listener fan-out: this runs during render, before any consumer reads the store
}

export function SeriesProvider({ minute, series, children }: { minute: number; series?: SeriesSample[]; children: ReactNode }) {
  const floor = Math.floor(minute);
  seedFromServer(series, floor);
  return <MinuteContext.Provider value={floor}>{children}</MinuteContext.Provider>;
}

function useStoreRevision() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

export function useSeries(key: string, value: number, max = 120, initial?: SeriesPoint[]): number[] {
  const points = useSeriesPoints(key, value, max, initial);
  return useMemo(() => points.map((point) => point.value), [points]);
}

export function useSeriesPoints(key: string, value: number, max = 120, initial?: SeriesPoint[]): SeriesPoint[] {
  const minute = useContext(MinuteContext);
  const revision = useStoreRevision();
  useEffect(() => {
    if (!Number.isFinite(value)) return;
    let points = store.get(key) ?? [];
    let seeded = false;
    if (!points.length && initial?.length) {
      points = initial.filter((point) => Number.isFinite(point.value)).slice(-Math.max(1, max));
      store.set(key, points);
      seeded = points.length > 0;
    }
    const last = points.at(-1);
    if (last && last.minute > minute + 1) points = []; // clock went backwards (demo reset)
    if (last?.minute === minute) { if (seeded) notify(); return; }
    store.set(key, [...points, { minute, value }].slice(-Math.max(1, max)));
    notify();
  }, [key, value, max, minute]);
  return useMemo(() => {
    void revision;
    return (store.get(key) ?? []).slice(-Math.max(1, max));
  }, [key, revision, max]);
}
