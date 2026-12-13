import { describe, expect, it } from "vitest";
import { computeFlows, flowNodes, perDotFor } from "../flows";
import { HEADLINER_SET_MIN, createManualState, eventEntries, readAll, type ManualEntry } from "../manual";
import { FACILITIES, LINEUP, VENUE_ID } from "../../venue";

const ids = (() => { let i = 0; return () => `e${i++}`; })();
const flowsAt = (entries: ManualEntry[], t: number) => {
  const state = { ...createManualState(), entries };
  const manual = readAll(state, t, VENUE_ID);
  return computeFlows(flowNodes({ t, facilities: [], lineup: LINEUP, manual, entries, units: {} }));
};

describe("people flow", () => {
  it("shows nothing until the organizer enters a number (no invented crowd)", () => {
    const m = flowsAt([], 100);
    expect(m.empty).toBe(true);
    expect(m.routes).toHaveLength(0);
    expect(m.standing).toBe(0);
  });

  it("a headliner that ends sends its crowd from the main stage to toilets, bars and food", () => {
    const state = createManualState();
    const entries = eventEntries({ kind: "headliner_start", size: "big", anchorId: "stage:main", t: 100 }, state, ids, VENUE_ID);
    const during = flowsAt(entries, 130);
    expect(during.standing).toBeGreaterThan(40000);
    const after = flowsAt(entries, 100 + HEADLINER_SET_MIN + 4);
    const fromMain = after.routes.filter((r) => r.from.id === "main");
    expect(fromMain.length).toBeGreaterThan(3);
    const kinds = new Set(fromMain.map((r) => FACILITIES.find((f) => f.id === r.to.id)?.kind).filter(Boolean));
    expect(kinds.has("toilet")).toBe(true);
    expect(kinds.has("bar")).toBe(true);
    // and some of the crowd heads for the exits
    expect(after.routes.some((r) => r.kind === "leave")).toBe(true);
    // people walking = sum of route rates x walk time, all positive and finite
    for (const r of after.routes) { expect(r.perMin).toBeGreaterThan(0); expect(Number.isFinite(r.walking)).toBe(true); }
  });

  it("a steady line still has people walking to it (as many as it serves)", () => {
    const toilet = FACILITIES.find((f) => f.kind === "toilet" && !f.ticketsAllowed)!;
    const entries: ManualEntry[] = [
      { id: "a", venueId: VENUE_ID, placeId: "stage:main", min: 20000, max: 20000, t: 50, source: "typed" },
      { id: "b", venueId: VENUE_ID, placeId: toilet.id, min: 40, max: 40, t: 50, source: "typed" },
    ];
    const m = flowsAt(entries, 60);
    const into = m.routes.filter((r) => r.to.id === toilet.id).reduce((a, r) => a + r.perMin, 0);
    expect(into).toBeCloseTo(Math.min(toilet.servers * toilet.serviceRatePerServer, 40), 0);
  });

  it("reports alone give a pulse colour but never a headcount", () => {
    const nodes = flowNodes({ t: 10, facilities: [], lineup: LINEUP, manual: { [FACILITIES[2]!.id]: { placeId: FACILITIES[2]!.id, measure: "queue", min: 0, max: 0, mid: 0, wait: { lo: 15, mid: 15, hi: 15 }, status: "critical", source: "reports", trend: "flat", lastT: 10, upcoming: false, reports: 4 } } });
    expect(nodes).toHaveLength(1);
    expect(nodes[0]!.people).toBe(0);
    expect(computeFlows(nodes).routes).toHaveLength(0);
  });

  it("picks a round number of people per dot", () => {
    expect(perDotFor(100)).toBe(5);
    expect(perDotFor(60000)).toBe(50);
    expect(perDotFor(90000)).toBe(100);
  });
});
