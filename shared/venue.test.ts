import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_VENUE, FACILITIES, LINEUP, MAP_H, MAP_W, POIS, STAGES, VENUES, VENUE_ID, VENUE_IDS, setVenue } from "./venue";

afterEach(() => { setVenue(DEFAULT_VENUE); });

describe("real festival layouts", () => {
  for (const id of VENUE_IDS) {
    const v = VENUES[id];
    it(`${id}: ids are unique and every point sits inside the official map frame`, () => {
      const all = [...v.stages, ...v.facilities, ...v.pois];
      for (const kind of [v.stages, v.facilities, v.pois]) expect(new Set(kind.map((x) => x.id)).size).toBe(kind.length);
      for (const p of all) {
        expect(p.x, p.id).toBeGreaterThanOrEqual(0); expect(p.x, p.id).toBeLessThanOrEqual(MAP_W);
        expect(p.y, p.id).toBeGreaterThanOrEqual(0); expect(p.y, p.id).toBeLessThanOrEqual(MAP_H);
      }
    });
    it(`${id}: stages and live facilities are on the festival grounds (east of the railway, west of the sea)`, () => {
      for (const p of [...v.stages, ...v.facilities]) { expect(p.x, p.id).toBeGreaterThan(780); expect(p.x, p.id).toBeLessThan(1850); }
    });
    it(`${id}: every lineup slot plays on an existing stage, without overlaps on the same stage`, () => {
      for (const slot of v.lineup) expect(v.stages.some((s) => s.id === slot.stageId), slot.id).toBe(true);
      for (const stage of v.stages) {
        const sets = v.lineup.filter((s) => s.stageId === stage.id).sort((a, b) => a.start - b.start);
        sets.forEach((s, i) => { expect(s.end).toBeGreaterThan(s.start); if (i) expect(s.start).toBeGreaterThanOrEqual(sets[i - 1]!.end); });
      }
    });
    it(`${id}: zones referenced by stages and facilities exist`, () => {
      const zones = new Set(v.zones.map((z) => z.id));
      for (const p of [...v.stages, ...v.facilities]) expect(zones.has(p.zoneId), p.id).toBe(true);
    });
  }

  it("Golden Circle and the VIP zone exist only in the Beach, Please! layout", () => {
    expect(VENUES.beach_please.facilities.filter((f) => f.ticketsAllowed?.includes("GOLDEN")).map((f) => f.id)).toEqual(["gate_gc_w", "gate_gc_e"]);
    expect(VENUES.nibiru.facilities.some((f) => f.ticketsAllowed)).toBe(false);
  });

  it("uses the confirmed Beach, Please! 2027 headliners and real legend names", () => {
    const artists = VENUES.beach_please.lineup.map((s) => s.artist);
    for (const name of ["Lil Uzi Vert", "Swae Lee", "Yeat", "Ken Carson", "Trippie Redd"]) expect(artists).toContain(name);
    const names = VENUES.beach_please.pois.map((p) => p.name).concat(VENUES.beach_please.facilities.map((f) => f.short));
    for (const name of ["KFC", "Taco Bell", "Hype Play", "Dinner in the Sky", "Roller Rink by Energy Games"]) expect(names).toContain(name);
  });

  it("setVenue swaps the live bindings every importer reads", () => {
    expect(VENUE_ID).toBe("beach_please");
    expect(STAGES[0]!.name).toBe("Beach, Please! Stage");
    expect(setVenue("nibiru")).toBe(true);
    expect(VENUE_ID).toBe("nibiru");
    expect(STAGES[0]!.name).toBe("Nibiru Arena");
    expect(LINEUP.find((s) => s.headliner)?.artist).toBe("Busta Rhymes");
    expect(FACILITIES).toBe(VENUES.nibiru.facilities);
    expect(POIS).toBe(VENUES.nibiru.pois);
    expect(setVenue("nibiru")).toBe(false);
  });
});
