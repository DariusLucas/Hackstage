import { describe, expect, it, beforeEach } from "vitest";
import { FACILITIES, setVenue } from "../../venue";
import { alternativeFor, createManualState, eventEntries, manualPlaces, parseCount, parseRange, readAll, validateEntry, valueAt, type ManualEntry } from "../manual";
import { shouldAwardSpin, spinMilestones, wheelProgress } from "../wheel";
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
    const ok = { placeId: "wc_arena", min: 200, max: 500, t: 130 };
    expect(validateEntry(ok, { now: 130, count: 0 })).toBeNull();
    expect(validateEntry({ ...ok, placeId: "nope" }, { now: 130, count: 0 })).toBe("unknown_place");
    expect(validateEntry({ ...ok, min: -1 }, { now: 130, count: 0 })).toBe("negative");
    expect(validateEntry({ ...ok, min: 600 }, { now: 130, count: 0 })).toBe("min_over_max");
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
    const state = { ...createManualState(), entries: [e("wc_arena", 100, 200, 500), e("gate_gc_w", 100, 60, 100)] };
    const r = readAll(state, 120);
    // WC Arena: 14 cabins x 0.5 people/min = 7/min
    expect(r.wc_arena!.wait).toMatchObject({ lo: 28.6, hi: 71.4 });
    expect(r.wc_arena!.status).toBe("critical");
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

describe("wheel in manual mode and custom thresholds", () => {
  beforeEach(() => { setVenue("beach_please"); });

  it("persists human queue answers across ticks without overwriting manual waits, unlocks a spin, and logs spin wins", () => {
    const manual = createManualState();
    manual.entries.push(e("wc_arena", 100, 200, 300));
    const w = createWorld({ manual, demoLenient: false });
    w.tick(0.25);
    const waitBefore = w.facilities.find((f) => f.id === "wc_arena")!.waitMin;

    // 5 human answers across distinct facilities (including places without manual data)
    for (let i = 0; i < 5; i++) {
      const fid = FACILITIES[i]!.id;
      const res = w.report({ deviceId: "phone-1", facilityId: fid, level: "L", source: "human" });
      expect(res.validated).toBe(true);
    }
    // 3-minute anti-spam on the same facility
    const spam = w.report({ deviceId: "phone-1", facilityId: FACILITIES[0]!.id, level: "S", source: "human" });
    expect(spam.spam).toBe(true);

    // Ticks in manual mode keep human reports, create zero clusters, and preserve organizer waits
    for (let i = 0; i < 5; i++) w.tick(0.25);
    expect(w.reports.length).toBe(5);
    expect(w.clusters.length).toBe(0);
    expect(w.facilities.find((f) => f.id === "wc_arena")!.waitMin).toBe(waitBefore);

    const profile = w.profiles.get("phone-1")!;
    expect(profile.validatedReports).toBe(5);
    expect(profile.spinsAvailable).toBe(1);

    const spun = w.spin("phone-1");
    expect(spun.ok).toBe(true);
    if (!spun.ok) return;
    expect(spun.result.token).toMatch(/^PLS-/);
    expect(profile.spinsAvailable).toBe(0);
    expect(profile.spinsUsedToday).toBe(1);
    expect(w.wheel.prizes.find((p) => p.id === spun.prize.id)!.wonToday).toBe(1);
    expect(w.wheel.spentTodayLei).toBe(spun.prize.unitCostLei);
    const feedWin = w.snapshot().recentFeed.find((x) => x.type === "spin");
    expect(feedWin?.text).toContain(spun.result.token);
  });

  it("computes spinMilestones, shouldAwardSpin, and wheelProgress for custom thresholds and daily caps", () => {
    const cfg = { thresholds: [3, 6] as [number, number], spinsPerDayCap: 3 };
    expect(spinMilestones(cfg)).toEqual([3, 6, 9]);
    expect(shouldAwardSpin(2, 0, 0, cfg)).toBe(false);
    expect(shouldAwardSpin(3, 0, 0, cfg)).toBe(true);
    expect(shouldAwardSpin(9, 2, 1, cfg)).toBe(false); // cap already reached with used+available

    expect(wheelProgress(0, 0, 0, cfg)).toMatchObject({ current: 0, target: 3, remaining: 3, nextSpinAt: 3, capReached: false });
    expect(wheelProgress(4, 1, 0, cfg)).toMatchObject({ current: 1, target: 3, remaining: 2, nextSpinAt: 6, capReached: false });
    expect(wheelProgress(9, 3, 0, cfg)).toMatchObject({ current: 3, target: 3, remaining: 0, capReached: true, allEarned: true });
  });

  it("supports organizer code formatting, pause toggle, total cap, lookup, redeem, revoke, and manual issuance", () => {
    const manual = createManualState();
    const w = createWorld({ manual, demoLenient: true });
    w.wheel.codePrefix = "BP26";
    w.wheel.codeLength = 6;
    w.wheel.maxCodesTotal = 2;

    // Award a spin to phone-1 (demoLenient enables consecutive reports; give threshold reports)
    const threshold = w.wheel.thresholds[0];
    for (let i = 0; i < threshold; i++) {
      w.report({ deviceId: "phone-1", facilityId: FACILITIES[i % FACILITIES.length]!.id, level: "L", source: "human" });
    }
    expect(w.profiles.get("phone-1")!.spinsAvailable).toBe(1);

    // Pause blocks both participant spins and manual issuance
    w.wheel.codeGenerationEnabled = false;
    const pausedSpin = w.spin("phone-1");
    expect(pausedSpin).toMatchObject({ ok: false, reason: "codes_paused" });
    const nonFallback = w.wheel.prizes.find((p) => !p.isFallback) ?? w.wheel.prizes[0]!;
    const pausedManual = w.issueManualCode(nonFallback.id);
    expect(pausedManual).toMatchObject({ ok: false, reason: "codes_paused" });

    // Resume and spin once -> custom prefix & length, decrements codesRemaining
    w.wheel.codeGenerationEnabled = true;
    const spin1 = w.spin("phone-1");
    expect(spin1.ok).toBe(true);
    if (!spin1.ok) return;
    expect(spin1.result.token).toMatch(/^BP26-[A-Z0-9]{6}$/);

    const pubAfterSpin = w.publicState("phone-1");
    expect(pubAfterSpin.wheelMeta?.codesRemaining).toBe(1);
    expect(pubAfterSpin.wheelMeta?.maxCodesTotal).toBe(2);
    expect(pubAfterSpin.me?.prizes[0]?.token).toBe(spin1.result.token);
    expect(pubAfterSpin.me?.prizes[0]?.redeemedAt).toBeUndefined();

    // Lookup (case-insensitive and dashless) and double-redeem check
    const dashless = spin1.result.token.replace("-", "").toLowerCase();
    const looked = w.lookupCode(dashless);
    expect(looked.status).toBe("valid");
    expect(looked.code?.token).toBe(spin1.result.token);

    const unknown = w.lookupCode("NOPE-9999");
    expect(unknown.status).toBe("invalid");

    const redeem1 = w.redeemCode(dashless);
    expect(redeem1.ok).toBe(true);
    expect(redeem1.status).toBe("redeemed_now");
    expect(redeem1.code?.redeemedAt).toBeTypeOf("number");
    expect(w.profiles.get("phone-1")?.prizes[0]?.redeemedAt).toBe(redeem1.code?.redeemedAt);
    expect(w.publicState("phone-1").me?.prizes[0]?.redeemedAt).toBe(redeem1.code?.redeemedAt);

    const redeem2 = w.redeemCode(spin1.result.token);
    expect(redeem2.ok).toBe(false);
    expect(redeem2.status).toBe("already_redeemed");

    // Manual issuance fills remaining capacity (maxCodesTotal = 2)
    const stockBefore = nonFallback.stock;
    const wonBefore = nonFallback.wonToday;
    const spentBefore = w.wheel.spentTodayLei;

    const issued1 = w.issueManualCode(nonFallback.id);
    expect(issued1.ok).toBe(true);
    if (!issued1.ok) return;
    expect(issued1.code.token).toMatch(/^BP26-[A-Z0-9]{6}$/);
    expect(nonFallback.wonToday).toBe(wonBefore + 1);
    expect(nonFallback.stock).toBe(stockBefore - 1);
    expect(w.wheel.spentTodayLei).toBe(spentBefore + nonFallback.unitCostLei);

    const pubExhausted = w.publicState("phone-1");
    expect(pubExhausted.wheelMeta?.codesRemaining).toBe(0);
    expect(pubExhausted.wheelMeta?.codesIssued).toBe(2);
    expect(pubExhausted.wheelOdds?.find((o) => o.prizeId === nonFallback.id)?.remaining).toBe(
      nonFallback.dailyCap > 0
        ? Math.max(0, Math.min(nonFallback.stock, nonFallback.dailyCap - nonFallback.wonToday))
        : nonFallback.stock,
    );

    // Extra issuance is rejected while cap is reached
    const issuedOverflow = w.issueManualCode(nonFallback.id);
    expect(issuedOverflow).toMatchObject({ ok: false, reason: "codes_exhausted" });

    // Revoking the manually issued code restores stock/budget/wonToday and frees a total cap slot
    const revManual = w.revokeCode(issued1.code.token);
    expect(revManual.ok).toBe(true);
    expect(revManual.code?.revoked).toBe(true);
    expect(nonFallback.wonToday).toBe(wonBefore);
    expect(nonFallback.stock).toBe(stockBefore);
    expect(w.wheel.spentTodayLei).toBe(spentBefore);
    expect(w.lookupCode(issued1.code.token).status).toBe("revoked");
    expect(w.publicState("phone-1").wheelMeta?.codesRemaining).toBe(1);

    // Redeemed codes cannot be revoked; unclaimed spin codes can be revoked and mirror onto profile.prizes
    expect(w.revokeCode(spin1.result.token).ok).toBe(false);

    for (let i = 0; i < threshold; i++) {
      w.report({ deviceId: "phone-2", facilityId: FACILITIES[i % FACILITIES.length]!.id, level: "L", source: "human" });
    }
    const spin2 = w.spin("phone-2");
    expect(spin2.ok).toBe(true);
    if (!spin2.ok) return;
    expect(w.publicState("phone-2").wheelMeta?.codesRemaining).toBe(0);

    const revSpin = w.revokeCode(spin2.result.token);
    expect(revSpin.ok).toBe(true);
    expect(w.profiles.get("phone-2")?.prizes[0]?.revoked).toBe(true);
    expect(w.publicState("phone-2").me?.prizes[0]?.revoked).toBe(true);
    expect(w.publicState("phone-1").wheelMeta?.codesRemaining).toBe(1);
    expect(w.snapshot().wheelCodes?.length).toBe(3);
  });
});
