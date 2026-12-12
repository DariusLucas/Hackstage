import { useSyncExternalStore } from "react";
import type { VenueId } from "../../shared/types";
import { VENUE_ID, onVenueChange } from "../../shared/venue";

/** Re-renders when the live layout (Beach, Please! / NIBIRU) changes, and returns its id. */
export function useVenue(): VenueId {
  return useSyncExternalStore((callback) => onVenueChange(() => callback()), () => VENUE_ID, () => VENUE_ID);
}
