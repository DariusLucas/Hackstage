import { describe, expect, it } from "vitest";
import { MAP_H, MAP_W, SEA_Y, toLngLat, VENUE_BEARING, VENUE_GEO } from "./venue";

const metres = ([lng, lat]: [number, number], [lng0, lat0]: [number, number]) => ({
  east: (lng - lng0) * 111_320 * Math.cos(lat0 * Math.PI / 180),
  north: (lat - lat0) * 111_320,
});
const bearing = (v: { east: number; north: number }) => (Math.atan2(v.east, v.north) * 180 / Math.PI + 360) % 360;

describe("venue geographic transform", () => {
  it("maps the venue center to its configured anchor", () => {
    expect(toLngLat(MAP_W / 2, MAP_H / 2)).toEqual([VENUE_GEO.anchor.lng, VENUE_GEO.anchor.lat]);
  });
  it("puts the schematic sea edge east of the venue, towards the Black Sea", () => {
    const center = toLngLat(MAP_W / 2, MAP_H / 2);
    const sea = metres(toLngLat(MAP_W / 2, SEA_Y), center);
    expect(sea.east).toBeGreaterThan(0);
    // local "down" points at the sea: roughly east (within 45 degrees)
    const down = metres(toLngLat(MAP_W / 2, MAP_H), toLngLat(MAP_W / 2, 0));
    expect(Math.abs(bearing(down) - 90)).toBeLessThan(45);
  });
  it("is a rotation, not a mirror: local up faces the configured bearing and local right is 90 degrees clockwise of it", () => {
    const up = metres(toLngLat(MAP_W / 2, 0), toLngLat(MAP_W / 2, MAP_H));
    const right = metres(toLngLat(MAP_W, MAP_H / 2), toLngLat(0, MAP_H / 2));
    expect(bearing(up)).toBeCloseTo(VENUE_BEARING, 1);
    expect((bearing(right) - bearing(up) + 360) % 360).toBeCloseTo(90, 1);
  });
  it("keeps the real-world footprint at the configured size", () => {
    const across = metres(toLngLat(MAP_W, MAP_H / 2), toLngLat(0, MAP_H / 2));
    const deep = metres(toLngLat(MAP_W / 2, MAP_H), toLngLat(MAP_W / 2, 0));
    expect(Math.hypot(across.east, across.north)).toBeCloseTo(VENUE_GEO.widthMeters, 0);
    expect(Math.hypot(deep.east, deep.north)).toBeCloseTo(VENUE_GEO.heightMeters, 0);
  });
});