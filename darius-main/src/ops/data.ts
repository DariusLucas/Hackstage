import { useEffect, useState } from "react";
import { useOpsPulse as useRealOpsPulse } from "@/lib/useOpsPulse";
import { useMockOpsPulse } from "./dev/mock";

// Keep hook selection in one place; the mock also covers the real hook's offline startup window.
export const useOpsPulse = () => {
  const forceMock = new URLSearchParams(window.location.search).get("mock") === "1";
  if (forceMock) return useMockOpsPulse();
  const mock = useMockOpsPulse();
  const live = useRealOpsPulse();
  const hasLiveWorld = Boolean(live?.ready && live.world);
  const [fallbackReady, setFallbackReady] = useState(false);

  useEffect(() => {
    if (forceMock || hasLiveWorld) {
      setFallbackReady(false);
      return;
    }
    const timer = window.setTimeout(() => setFallbackReady(true), 4500);
    return () => window.clearTimeout(timer);
  }, [forceMock, hasLiveWorld]);

  if (hasLiveWorld) return live;
  if (fallbackReady) return { ...mock, feed: "sim" as const, connected: false, world: { ...mock.world!, feed: "sim" as const } };
  return live;
};
