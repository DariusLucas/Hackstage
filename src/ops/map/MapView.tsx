import type { ActiveRedirect, FacilityState, IncidentCluster, LocationDensity } from "@shared/types";
import type { ManualEntry, PlaceReading } from "@shared/engine/manual";
import { FestivalMap } from "@/ui/map/FestivalMap";
import { useOpsLang } from "../i18n";

/** Ops map: the real Beach, Please! / NIBIRU layout (vector, offline), with the live queue layer. */
export function MapView({ facilities, onPick, selected, heat = true, compact = false, clusters = [], festivalMinute, redirects, highlight, density, manual, manualEntries, manualUnits }: { manual?: Record<string, PlaceReading>; manualEntries?: ManualEntry[]; manualUnits?: Record<string, number>; density?: LocationDensity; facilities: FacilityState[]; onPick?: (id: string) => void; selected?: string; heat?: boolean; labels?: boolean; compact?: boolean; clusters?: IncidentCluster[]; festivalMinute?: number; redirects?: ActiveRedirect[]; highlight?: string[] }) {
  const lang = useOpsLang();
  return <FestivalMap insets={{ top: 52, right: 172, bottom: 8, left: 8 }} showBadge={false} facilities={facilities} onPick={onPick} selected={selected} heat={heat} compact={compact} clusters={clusters} festivalMinute={festivalMinute} variant="ops" lang={lang} redirects={redirects} highlight={highlight} density={density} manual={manual} manualEntries={manualEntries} manualUnits={manualUnits}/>;
}
