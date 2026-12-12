import { beforeEach, describe, expect, it } from "vitest";
import { setVenue } from "../../venue";
import { createManualState, eventEntries, type ManualEntry } from "../manual";
import { organizerStats, partnerStats, partnersFor, raportBase, reportStats, standSpots, REPORT_DATA_MIN_PHONES, type RaportReportRow } from "../raportStats";

const e = (placeId: string, t: number, min: number, max: number): ManualEntry => ({ id: `${placeId}-${t}-${min}`, venueId: "beach_please", placeId, t, min, max, source: "typed" });
let n = 0; const ids = () => `id${n++}`;

describe("raport stats", () => {
  beforeEach(() => { setVenue("beach_please"); });

  it("returns nothing without entries", () => {
    expect(raportBase([], {}, 100)).toBeNull();
  });

  it("minutes before a place's first entry are no data, never 0", () => {
    // WC Berărie: 11 cabins x 0.5 per min = 5.5 people per minute
    const base = raportBase([e("wc_berarie", 60, 0, 0), e("food_kfc", 90, 40, 60)], {}, 100)!;
    const kfc = base.series.find((s) => s.place.id === "food_kfc")!;
    const at = (t: number) => base.times.indexOf(t);
    expect(kfc.wait[at(70)]).toBeNull();
    expect(kfc.people[at(70)]).toBeNull();
    expect(kfc.people[at(95)]).toEqual({ lo: 40, mid: 50, hi: 60 });
    const stats = organizerStats(base, { from: base.t0, to: base.t1 });
    // the evening's longest-wait line has data from 60 on (WC at 0 min), KFC joins at 90
    expect(stats.maxWait[0]).not.toBeNull();
    expect(stats.coverage.withData).toBe(2);
  });

  it("finds the longest wait, the busiest stage moment and places that went red", () => {
    // KFC: 12 tills x 0.7 = 8.4 per min -> 120-150 people is ~14-18 min (red), WC Berărie at 20 people is ~4 min
    const entries = [e("food_kfc", 0, 10, 20), e("food_kfc", 30, 120, 150), e("food_kfc", 60, 10, 20), e("wc_berarie", 0, 20, 20), e("stage:main", 0, 10000, 15000), e("stage:main", 40, 30000, 40000)];
    const base = raportBase(entries, {}, 60)!;
    const s = organizerStats(base, { from: 0, to: 60 });
    expect(s.longest?.id).toBe("food_kfc");
    expect(s.longest?.t).toBe(30);
    expect(s.longest!.wait.mid).toBeGreaterThan(10);
    expect(s.busiest).toMatchObject({ id: "stage:main", t: 40, people: { lo: 30000, hi: 40000 } });
    expect(s.red).toEqual({ n: 1, of: 2 });
    const kfc = s.places.find((p) => p.id === "food_kfc")!;
    expect(kfc.redMin).toBeGreaterThan(0);
    expect(kfc.buckets.length).toBe(5);
    expect(s.avgWait).toBeGreaterThan(0);
  });

  it("a range only counts the minutes inside it", () => {
    const entries = [e("food_kfc", 0, 120, 150), e("food_kfc", 30, 120, 150), e("food_kfc", 31, 0, 0), e("food_kfc", 120, 0, 0)];
    const base = raportBase(entries, {}, 120)!;
    expect(organizerStats(base, { from: 0, to: 120 }).red.n).toBe(1);
    expect(organizerStats(base, { from: 60, to: 120 }).red.n).toBe(0);
  });

  it("says what a button press did and when the worst place was green again", () => {
    const state = createManualState();
    state.entries.push(e("stage:main", 0, 40000, 50000));
    state.entries.push(...eventEntries({ kind: "set_ended", size: "big", anchorId: "stage:main", t: 100 }, state, ids));
    const base = raportBase(state.entries, {}, 160)!;
    const s = organizerStats(base, { from: base.t0, to: base.t1 });
    const ev = s.events.find((x) => x.kind === "set_ended")!;
    expect(ev.places.length).toBeGreaterThan(3);
    expect(ev.worst!.peak).toBeGreaterThan(5);
    expect(ev.worst!.peakT).toBeGreaterThan(100);
    expect(ev.backUnder5).not.toBeNull();
    expect(ev.backUnder5!).toBeGreaterThan(ev.worst!.peakT);
  });

  it("a headliner shows when its set ends by itself", () => {
    const state = createManualState();
    state.entries.push(...eventEntries({ kind: "headliner_start", size: "big", anchorId: "stage:main", t: 100 }, state, ids));
    const base = raportBase(state.entries, {}, 200)!;
    expect(base.events.map((x) => x.kind)).toEqual(["headliner_start", "headliner_ended"]);
    expect(base.events[1]!.t).toBe(160);
  });

  it("partner page: Lidl is the store and the Lidl bar, hours without data stay empty", () => {
    const lidl = partnersFor().find((p) => p.id === "lidl")!;
    expect(lidl.placeIds).toEqual(["shop_lidl", "bar_lidl"]);
    const entries = [e("shop_lidl", 70, 20, 40), e("bar_lidl", 70, 10, 10), e("food_kfc", 0, 10, 10), e("stage:third", 70, 3000, 5000)];
    const base = raportBase(entries, {}, 130)!;
    const p = partnerStats(base, lidl, { from: 0, to: 130 });
    expect(p.hasData).toBe(true);
    expect(p.peak).toMatchObject({ lo: 30, hi: 50 });
    // 18:00-19:00 has no Lidl data, 19:00-20:00 has
    expect(p.hours[0]!.people).toBeNull();
    expect(p.hours[1]!.people?.mid).toBe(40);
    expect(p.hours[1]!.area?.stages).toBe(4000);
    expect(p.compare.festival).toBeDefined();
    expect(p.waits.map((w) => w.id)).toEqual(["shop_lidl", "bar_lidl"]);
  });

  it("stand spots rank areas by people in line per service point", () => {
    const base = raportBase([e("food_kfc", 0, 80, 80), e("food_lamici", 0, 10, 10)], {}, 30)!;
    const spots = standSpots(base, { from: 0, to: 30 });
    expect(spots[0]!.zoneId).toBe("center");
    expect(spots.every((s) => s.perPoint > 0)).toBe(true);
  });

  it("participant reports count as data only from 10 different phones; staff counts at once", () => {
    const rows: RaportReportRow[] = [];
    for (let i = 0; i < REPORT_DATA_MIN_PHONES - 1; i++) rows.push({ phone: i, staff: false, placeId: "wc_arena", kind: "queue_l", t: 50, status: "pending" });
    rows.push({ phone: 0, staff: false, placeId: "wc_arena", kind: "queue_l", t: 70, status: "pending" }); // same phone again
    rows.push({ phone: 99, staff: true, placeId: "bar_bus", kind: "closed", t: 60, status: "confirmed", by: "staff" });
    rows.push({ phone: 5, staff: false, placeId: "food_kfc", kind: "queue_m", t: 60, status: "confirmed", by: "estimate" });
    rows.push({ phone: 6, staff: false, placeId: "food_kfc", kind: "queue_m", t: 61, status: "dismissed" });
    let s = reportStats(rows);
    expect(s.places.find((p) => p.placeId === "wc_arena")).toMatchObject({ phones: 9, counts: false });
    expect(s.places.find((p) => p.placeId === "bar_bus")?.counts).toBe(true);
    expect(s.total).toBe(12);
    expect(s.queueReports).toBe(0); // no organizer data given
    const withData = reportStats(rows, undefined, (id) => id === "food_kfc" ? 8 : id === "wc_arena" ? 2 : undefined);
    // wc_arena: 10 "long line" reports vs 2 min -> disagree; kfc "medium" vs 8 min -> agrees (the dismissed one is left out)
    expect(withData.queueReports).toBe(11);
    expect(withData.matchedData).toBe(1);
    rows.push({ phone: 42, staff: false, placeId: "wc_arena", kind: "queue_m", t: 80, status: "pending" });
    s = reportStats(rows);
    expect(s.places.find((p) => p.placeId === "wc_arena")).toMatchObject({ phones: 10, counts: true });
    expect(reportStats(rows, { from: 0, to: 55 }).total).toBe(9);
  });
});
