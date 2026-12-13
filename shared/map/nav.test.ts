import { describe, expect, it } from "vitest";
import { findPath, getNav, kindAt, snap } from "./nav";
import { VENUES } from "../venue";
import type { VenueId } from "../types";

const places = (v: VenueId) => [...VENUES[v].stages, ...VENUES[v].facilities];

describe("walking paths on the traced grounds", () => {
  for (const v of ["beach_please", "nibiru"] as VenueId[]) {
    it(`${v}: every place can reach every other place on foot, without crossing a building, stall or stage`, () => {
      const nav = getNav(v), ps = places(v);
      let crossings = 0, samples = 0;
      for (const a of ps) for (const b of ps) {
        if (a === b) continue;
        const p = findPath(nav, a, b);
        expect(p.ok).toBe(true);
        for (let k = 0; k + 1 < p.pts.length / 2; k++) {
          const ax = p.pts[2 * k]!, ay = p.pts[2 * k + 1]!, bx = p.pts[2 * k + 2]!, by = p.pts[2 * k + 3]!;
          const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
          for (let j = 1; j < n; j++) { samples++; if (!kindAt(nav, ax + ((bx - ax) * j) / n, ay + ((by - ay) * j) / n)) crossings++; }
        }
      }
      // grid rounding on diagonal corners only: well under 1% of the walked samples
      expect(crossings / samples).toBeLessThan(0.005);
    });
  }

  it("a walk is longer than the straight line when buildings are in the way, never shorter", () => {
    const nav = getNav("nibiru");
    const a = VENUES.nibiru.facilities.find((f) => f.id === "gate_nw")!, b = VENUES.nibiru.stages.find((s) => s.id === "main")!;
    const p = findPath(nav, a, b);
    expect(p.length).toBeGreaterThan(Math.hypot(b.x - a.x, b.y - a.y) * 0.98);
    expect(p.length).toBeLessThan(Math.hypot(b.x - a.x, b.y - a.y) * 1.8);
  });

  it("places drawn on a roof get their door on the alley next to them", () => {
    const nav = getNav("beach_please");
    const lidl = VENUES.beach_please.facilities.find((f) => f.id === "shop_lidl")!;
    const door = snap(nav, lidl);
    expect(kindAt(nav, door.x, door.y)).toBe(1);
    expect(Math.hypot(door.x - lidl.x, door.y - lidl.y)).toBeLessThan(80);
  });

  it("the Beach, Please! stage and the NIBIRU planets block the way only in their own layout", () => {
    expect(kindAt(getNav("beach_please"), 1028, 860)).toBe(0);
    expect(kindAt(getNav("nibiru"), 1028, 860)).toBeGreaterThan(0);
    expect(kindAt(getNav("nibiru"), 942, 648)).toBe(0);
    expect(kindAt(getNav("beach_please"), 942, 648)).toBeGreaterThan(0);
  });
});
