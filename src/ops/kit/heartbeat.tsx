import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";

type Heartbeat = { bpm: number; beat: number };
const HeartbeatContext = createContext<Heartbeat>({ bpm: 60, beat: 0 });

export function HeartbeatProvider({ reportsPerMin, children }: { reportsPerMin: number; children: ReactNode }) {
  const reduce = useReducedMotion();
  const bpm = Math.max(60, Math.min(150, 60 + reportsPerMin * 1.5));
  const [beat, setBeat] = useState(0);
  useEffect(() => {
    if (reduce) return;
    let raf = 0;
    let previous = 0;
    let elapsed = 0;
    const frame = (now: number) => {
      if (!previous) previous = now;
      elapsed += now - previous;
      previous = now;
      const interval = 60000 / bpm;
      if (elapsed >= interval) {
        elapsed %= interval;
        setBeat((n) => n + 1);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [bpm, reduce]);
  const value = useMemo(() => ({ bpm, beat }), [bpm, beat]);
  return <HeartbeatContext.Provider value={value}>{children}</HeartbeatContext.Provider>;
}

export function useHeartbeat(reportsPerMin?: number): Heartbeat {
  const context = useContext(HeartbeatContext);
  if (reportsPerMin === undefined) return context;
  return { ...context, bpm: Math.max(60, Math.min(150, 60 + reportsPerMin * 1.5)) };
}
