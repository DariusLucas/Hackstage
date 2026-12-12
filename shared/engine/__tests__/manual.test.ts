import { describe, expect, it, beforeEach } from "vitest";
import { setVenue } from "../../venue";
import { alternativeFor, createManualState, eventEntries, manualPlaces, parseCount, parseRange, readAll, validateEntry, valueAt, type ManualEntry } from "../manual";
import { createWorld } from "../world";

const e = (placeId: string, t: number, min: number, max: number, source: ManualEntry["source"] = "typed"): ManualEntry => ({ id: `${placeId}-${t}-${min}`, venueId: "beach_please", placeId, t, min, max, source });
let n = 0; const ids = () => `id${n++}`;

describe("manual data mode", () => {
  beforeEach(() => { setVenue("beach_please"); });

  it("reads what people type", () => {
    expect(parseCount("1000")).toBe(1000);
    expect(parseCount("1 000")).toBe(1000);
    expect(parseCount("1.000")).toBe(1000);
    expect(parseCount("1,000")).toBe(1000);
    expect(parseCount("2k")).toBe(2000);
    expect(parseCount("2,5k")).toBe(2500);
    expect(parseCount("abc")).toBeNull();
    expect(parseCount("")).toBeNull();
    expect(parseRange("200-500")).toEqual({ min: 200, max: 500 });
    expect(parseRange("500 - 200")).toEqual({ min: 200, max: 500 });
    expect(parseRange("1k-5k")).toEqual({ min: 1000, max: 5000 });
    expect(parseRange("1.000–5.000")).toEqual({ min: 1000, max: 5000 });
    expect(parseRange("350")).toEqual({ min: 350, max: 350 });
    expect(parseRange("-5")).toBeNull();
    expect(parseRange("1-2-3")).toBeNull();
    expect(parseRange("lots")).toBeNull();
  });

  it("rejects bad entries", () => {
    const ok = { placeId: "wc_arena", min: 50, max: 100, t: 130 };
    expect(validateEntry(ok, { now: 130, count: 0 })).toBeNull();
    expect(validateEntry({ ...ok, placeId: "nope" }, { now: 130, count: 0 })).toBe("unknown_place");
    expect(validateEntry({ ...ok, min: -1 }, { now: 130, count: 0 })).toBe("negative");
    expect(validateEntry({ ...ok, min: 120 }, { now: 130, count: 0 })).toBe("min_over_max");
    // WC Arena serves 7 people/min: more than 140 in line would be over 20 min
    expect(validateEntry({ ...ok, max: 140 }, { now: 130, count: 0 })).toBeNull();
    expect(validateEntry({ ...ok, max: 141 }, { now: 130, count: 0 })).toBe("too_many");
    expect(validateEntry({ ...ok, max: 10_000_000 }, { now: 130, count: 0 })).toBe("too_many");
    expect(validateEntry({ ...ok, t: 9999 }, { now: 130, count: 0 })).toBe("bad_time");
    expect(validateEntry({ ...ok, max: Number.NaN }, { now: 130, count: 0 })).toBe("not_a_number");
    expect(validateEntry(ok, { now: 130, count: 2000 })).toBe("full");
    expect(validateEntry({ ...ok, placeId: "stage:main", max: 80_000 }, { now: 130, count: 0 })).toBe("too_many");
  });

  it("no data before the first entry, a straight line between entries, holds after the last", () => {
    const list = [e("wc_arena", 100, 0, 0), e("wc_arena", 110, 200, 400)];
    expect(valueAt(list, 90)).toBeUndefined();
    expect(valueAt(list, 105)).toMatchObject({ min: 100, max: 200 });
    expect(valueAt(list, 200)).toMatchObject({ min: 200, max: 400, upcoming: false });
  });

  it("turns a line into a wait range, and Golden Circle stays short", () => {
    const state = { ...createManualState(), entries: [e("wc_arena", 100, 70, 140), e("gate_gc_w", 100, 60, 100)] };
    const r = readAll(state, 120);
    // WC Arena: 14 cabins x 0.5 people/min = 7/min
    expect(r.wc_arena!.wait).toMatchObject({ lo: 10, mid: 15, hi: 20 });
    expect(r.wc_arena!.status).toBe("critical");
    // an older scenario with a huge line is held at the realistic ceiling (~20 min)
    const old = readAll({ ...createManualState(), entries: [e("wc_arena", 100, 200, 500)] }, 120);
    expect(old.wc_arena!.wait!.hi).toBeLessThanOrEqual(20);
    expect(r.gate_gc_w!.wait!.hi).toBeLessThanOrEqual(5);
    // more cabins -> shorter wait
    const more = readAll({ ...state, units: { beach_please: { wc_arena: 28 } } }, 120);
    expect(more.wc_arena!.wait!.mid).toBeCloseTo(r.wc_arena!.wait!.mid / 2, 0);
  });

  it("a Big set ending builds lines near the stage, then drains back", () => {
    const state = createManualState();
    const added = eventEntries({ kind: "set_ended", size: "big", anchorId: "stage:main", t: 200 }, state, ids);
    expect(added.length).toBeGreaterThan(10);
    expect(new Set(added.map((x) => x.groupId)).size).toBe(1);
    expect(added.every((x) => x.source === "button")).toBe(true);
    expect(added.some((x) => x.placeId === "wc_vip")).toBe(false); // VIP-only places are not hit by a GA crowd
    state.entries.push(...added);
    const peak = readAll(state, 210), after = readAll(state, 240);
    const toilets = Object.values(peak).filter((r) => r.placeId.startsWith("wc_"));
    expect(toilets.some((r) => r.status === "critical")).toBe(true);
    expect(Object.values(after).filter((r) => r.measure === "queue").every((r) => r.mid === 0)).toBe(true);
    for (const x of added) expect(validateEntry(x, { now: 200, count: 0 })).toBeNull();
  });

  it("a headliner fills the stage, plays ~1 h, then its crowd spreads to toilets, bars and food by itself", () => {
    const state = createManualState();
    state.entries.push(...eventEntries({ kind: "headliner_start", size: "big", anchorId: "stage:main", t: 200 }, state, ids));
    const during = readAll(state, 240), after = readAll(state, 270), late = readAll(state, 300);
    expect(during["stage:main"]!.mid).toBeGreaterThanOrEqual(30000);
    expect(Object.values(during).some((r) => r.placeId.startsWith("wc_"))).toBe(false);
    expect(readAll(state, 280)["stage:main"]!.mid).toBeLessThan(during["stage:main"]!.mid / 2);
    expect(Object.values(after).filter((r) => r.placeId.startsWith("wc_")).some((r) => r.status === "critical")).toBe(true);
    expect(Object.values(late).filter((r) => r.measure === "queue").every((r) => r.mid === 0)).toBe(true);
  });

  it("a full main stage spreads the heat map to the back of the field", () => {
    const manual = createManualState();
    const w = createWorld({ manual });
    manual.entries.push(e("stage:main", 0, 55000, 60000));
    w.tick(0.25);
    const backCells = w.density!.cells.filter((c) => c.y < 560 && c.x > 900 && c.x < 1250);
    expect(backCells.length).toBeGreaterThan(5);
  });

  it("every button works for every anchor in both festivals, without invalid entries", () => {
    for (const venue of ["beach_please", "nibiru"] as const) {
      setVenue(venue);
      for (const p of manualPlaces()) for (const kind of ["set_ended", "gates_open", "headliner_start"] as const) for (const size of ["small", "medium", "big"] as const) {
        const out = eventEntries({ kind, size, anchorId: p.id, t: 150 }, createManualState(), ids, venue);
        for (const x of out) expect(validateEntry(x, { now: 150, count: 0 }), `${venue} ${kind} ${size} ${p.id} -> ${x.placeId}`).toBeNull();
      }
    }
  });

  it("an alternative must save time and still have room", () => {
    const state = { ...createManualState(), entries: [e("wc_arena", 100, 300, 400), e("wc_berarie", 100, 0, 5), e("wc_food", 100, 200, 300)] };
    const places = readAll(state, 100);
    const alt = alternativeFor("wc_arena", places, {});
    expect(alt?.to).toBe("wc_berarie");
    expect(alt!.room).toBeGreaterThan(0);
    // once its room is used up, it is not suggested any more
    expect(alternativeFor("wc_arena", places, {}, { wc_berarie: 1000 })).toBeUndefined();
    // a calm place gets no pop-up
    expect(alternativeFor("wc_berarie", places, {})).toBeUndefined();
  });

  it("the world in manual mode shows only the organizer's data", () => {
    const manual = createManualState();
    const w = createWorld({ manual });
    expect(w.facilities.every((f) => f.noData && f.queue === 0)).toBe(true);
    for (let i = 0; i < 40; i++) w.tick(0.25);
    expect(w.reports.length).toBe(0);
    expect(w.clusters.length).toBe(0);
    expect(w.density?.cells.length ?? 0).toBe(0);
    manual.entries.push(e("wc_arena", 0, 100, 140), e("stage:main", 0, 30000, 40000));
    w.tick(0.25);
    expect(w.facilities.find((f) => f.id === "wc_arena")).toMatchObject({ noData: false, queue: 120, status: "critical" });
    expect(w.snapshot().manual?.places["stage:main"]?.mid).toBe(35000);
    expect(w.density!.cells.length).toBeGreaterThan(0);
    // 300 entries stay fast
    for (let i = 0; i < 300; i++) manual.entries.push(e(manualPlaces()[i % manualPlaces().length]!.id, i, i, i * 2));
    const t0 = performance.now(); for (let i = 0; i < 20; i++) { w.tick(0.25); w.snapshot(); } expect(performance.now() - t0).toBeLessThan(1500);
  });
});

describe("presumed cause", () => {
  it("names the button behind a place's values, and the headliner's end after 60 min", async () => {
    const { createManualState, eventEntries, presumedCause, HEADLINER_SET_MIN } = await import("../manual");
    const m = createManualState(); let i = 0;
    m.entries.push(...eventEntries({ kind: "headliner_start", size: "big", anchorId: "stage:main", t: 240 }, m, () => "g" + i++));
    expect(presumedCause("stage:main", m.entries, 250)?.kind).toBe("headliner_start");
    const end = presumedCause("stage:main", m.entries, 240 + HEADLINER_SET_MIN + 5);
    expect(end?.kind).toBe("headliner_ended");
    expect(end?.at).toBe(240 + HEADLINER_SET_MIN);
    const toilet = m.entries.find((e) => e.placeId.startsWith("wc_"))!;
    expect(presumedCause(toilet.placeId, m.entries, 240 + HEADLINER_SET_MIN + 10)?.kind).toBe("headliner_ended");
    m.entries.push({ id: "x", venueId: m.entries[0]!.venueId, placeId: "food_kfc", min: 40, max: 80, t: 100, source: "typed" });
    expect(presumedCause("food_kfc", m.entries, 120)?.kind).toBe("typed");
    expect(presumedCause("food_kfc", m.entries, 90)).toBeNull();
  });
});

describe("realistic waits (Mihai: worst red case ~20 min)", () => {
  it("no button, in any size, at any anchor, ever gives a wait over 20 min (Golden Circle / VIP over 5)", async () => {
    const { setVenue } = await import("../../venue");
    const { createManualState, eventEntries, manualPlaces, readAll, MAX_WAIT_MIN, ACCESS_MAX_WAIT_MIN } = await import("../manual");
    for (const venue of ["beach_please", "nibiru"] as const) {
      setVenue(venue);
      const state = createManualState(); let i = 0;
      // everything at once: the worst evening possible
      for (const p of manualPlaces()) for (const kind of ["set_ended", "gates_open", "headliner_start"] as const) state.entries.push(...eventEntries({ kind, size: "big", anchorId: p.id, t: 150 }, state, () => "w" + i++, venue));
      for (let t = 150; t <= 260; t += 2) for (const r of Object.values(readAll(state, t, venue))) {
        if (!r.wait) continue;
        const max = manualPlaces().find((p) => p.id === r.placeId)!.group === "access" ? ACCESS_MAX_WAIT_MIN : MAX_WAIT_MIN;
        expect(r.wait.hi, `${venue} ${r.placeId} at ${t}`).toBeLessThanOrEqual(max);
      }
    }
    setVenue("beach_please");
  });

  it("Big set ended is red but under 20 at the nearest toilets, Medium is not red, Small stays green", async () => {
    const { createManualState, eventEntries, readAll } = await import("../manual");
    const peakOf = (size: "small" | "medium" | "big") => {
      const s = createManualState(); let i = 0;
      s.entries.push(...eventEntries({ kind: "set_ended", size, anchorId: "stage:main", t: 200 }, s, () => "s" + i++));
      return Object.values(readAll(s, 210)).filter((r) => r.wait);
    };
    const big = peakOf("big"), medium = peakOf("medium"), small = peakOf("small");
    expect(Math.max(...big.map((r) => r.wait!.mid))).toBeGreaterThan(10);
    expect(Math.max(...big.map((r) => r.wait!.hi))).toBeLessThanOrEqual(20);
    expect(medium.some((r) => r.status === "critical")).toBe(false);
    expect(small.every((r) => r.status === "ok")).toBe(true);
  });
});
