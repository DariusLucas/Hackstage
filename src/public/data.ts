// Keep source selection in one place. The mock stays available for deterministic demos.
import { usePublicPulse } from "@/lib/usePublicPulse";
import { useMockPublicPulse } from "./dev/mock";
export { usePublicPulse, useMockPublicPulse };
export const shouldUseMock = () => new URLSearchParams(location.search).get("mock") === "1";
