import type { useOpsPulse } from "../data";
import { Raport } from "../raport/Raport";

/** /ops/raport (manual mode): the Raport page, with its Organizatori and Parteneri tabs. */
export function Partners({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
  return <Raport pulse={pulse} />;
}
