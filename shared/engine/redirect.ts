import type { ActiveRedirect, Facility, FacilityState, LineupSlot, RedirectPreview } from "../types";
import { waterfill } from "./routing";
import { capacity } from "./queue";
import { waveRate } from "./waves";

/** Places a phone redirect can send people to: same kind, open to every ticket. */
export const redirectPeers = (f: Facility, facilities: Facility[]) => facilities.filter(x => x.kind === f.kind && !x.ticketsAllowed);

/**
 * Organizer tool, never an AI suggestion: what a phone redirect from this place would do right now.
 * Nothing is sent here. `phones` is how many consenting phones would get the message.
 */
export function previewRedirect(facilityId: string, facilities: Facility[], states: FacilityState[], lineup: LineupSlot[], t: number, phones: number): RedirectPreview | null {
  const f = facilities.find(x => x.id === facilityId);
  if (!f || f.kind === "gate" || f.kind === "shop") return null;
  const peers = redirectPeers(f, facilities);
  if (!peers.some(p => p.id === f.id)) peers.push(f);
  const input = peers.map(x => {
    const st = states.find(s => s.id === x.id);
    const cap = capacity(x, st?.staffBoost ?? 0);
    const wave = Array.from({ length: 15 }, (_, m) => lineup.reduce((n, slot) => n + waveRate(slot, x, facilities, t + m), 0)).reduce((a, b) => a + b, 0) / 15;
    return { id: x.id, queue: st?.queue ?? 0, capacity: cap, arrivalRate: cap * .495 + wave };
  });
  const flow = Math.max(2, input.reduce((n, x) => n + x.arrivalRate, 0)) * .24;
  const plan = waterfill(input, flow, 10, 4, f.kind);
  plan.shares = plan.shares.filter(s => s.share > 0.005).sort((a, b) => b.share - a.share);
  const waitOf = (id: string) => states.find(s => s.id === id)?.waitMin ?? 0;
  const nearby = peers.filter(x => x.id !== f.id)
    .sort((a, b) => Math.hypot(a.x - f.x, a.y - f.y) - Math.hypot(b.x - f.x, b.y - f.y))
    .slice(0, 4).map(x => ({ facilityId: x.id, waitMin: waitOf(x.id) }));
  return { facilityId: f.id, kind: f.kind, waitMin: waitOf(f.id), plan, nearby, phones };
}

/** The redirect as it runs in the simulation for the next 10 fest-min, once the organizer pressed send. */
export function redirectFromPreview(p: RedirectPreview, t: number, phones: number): ActiveRedirect | null {
  const shares = p.plan.shares.filter(s => s.facilityId !== p.facilityId).map(s => ({ facilityId: s.facilityId, share: s.share }));
  const sum = shares.reduce((n, s) => n + s.share, 0);
  if (!shares.length || sum <= 0) return null;
  return { fromFacilityId: p.facilityId, kind: p.kind, shares: shares.map(s => ({ ...s, share: s.share / sum })), sentAt: t, until: t + 10, phones };
}
