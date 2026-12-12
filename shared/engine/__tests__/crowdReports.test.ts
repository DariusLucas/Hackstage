import { describe, expect, it } from "vitest";
import { addReport, aggregate, agrees, reviewGroup, canReport, createCrowdReports, evaluate, myReports, review, withReports, type PlaceEstimate } from "../crowdReports";
import { FACILITIES, STAGES, VENUE_ID } from "../../venue";

const place = FACILITIES.find((f) => f.kind === "toilet")!.id;
const other = FACILITIES.find((f) => f.kind === "bar")!.id;
let n = 0;
const add = (s: ReturnType<typeof createCrowdReports>, deviceId: string, placeId: string, kind: Parameters<typeof addReport>[1]["kind"], t: number, staff = false) => addReport(s, { id: `r${n++}`, venueId: VENUE_ID, deviceId, staff, placeId, kind, t });

describe("crowd reports", () => {
  it("confirms a queue report when the place's estimate agrees", () => {
    const s = createCrowdReports();
    const r = add(s, "a", place, "queue_l", 100);
    evaluate(s, 100, VENUE_ID, () => ({ band: "L", waitMin: 22 }));
    expect(r.status).toBe("confirmed");
    expect(r.confirmedBy).toBe("estimate");
  });
  it("stays pending without data, then confirms when data arrives inside the window", () => {
    const s = createCrowdReports();
    const r = add(s, "a", place, "queue_m", 100);
    let est: PlaceEstimate | undefined;
    evaluate(s, 101, VENUE_ID, () => est);
    expect(r.status).toBe("pending");
    est = { band: "M", waitMin: 9 };
    evaluate(s, 108, VENUE_ID, () => est);
    expect(r.status).toBe("confirmed");
  });
  it("marks a report unconfirmed after the window, and a wrong band does not confirm", () => {
    const s = createCrowdReports();
    const r = add(s, "a", place, "queue_l", 100);
    evaluate(s, 105, VENUE_ID, () => ({ band: "S", waitMin: 1 }));
    expect(r.status).toBe("pending");
    evaluate(s, 116, VENUE_ID, () => ({ band: "S", waitMin: 1 }));
    expect(r.status).toBe("unconfirmed");
  });
  it("two different phones reporting the same queue confirm each other; the same phone does not", () => {
    const s = createCrowdReports();
    const a = add(s, "a", place, "queue_l", 100);
    const a2 = add(s, "a", place, "queue_l", 101);
    evaluate(s, 101, VENUE_ID, () => undefined);
    expect(a.status).toBe("pending");
    const b = add(s, "b", place, "queue_l", 103);
    evaluate(s, 103, VENUE_ID, () => undefined);
    expect([a.status, a2.status, b.status]).toEqual(["confirmed", "confirmed", "confirmed"]);
    expect(b.confirmedBy).toBe("others");
  });
  it("a staff report confirms phone reports and is itself labelled staff", () => {
    const s = createCrowdReports();
    const a = add(s, "a", place, "closed", 100);
    const st = add(s, "ops-browser", place, "closed", 102, true);
    expect(st.status).toBe("confirmed");
    evaluate(s, 102, VENUE_ID, () => undefined);
    expect(a.confirmedBy).toBe("staff");
    expect(myReports(s, "ops-browser", VENUE_ID).confirmed).toBe(0);
  });
  it("every 3 confirmed reports earn one spin", () => {
    const s = createCrowdReports();
    let spins = 0;
    for (const [i, p] of [place, other, place, other, place, other].entries()) {
      add(s, "a", p, "queue_s", 100 + i * 11);
      spins += evaluate(s, 100 + i * 11, VENUE_ID, () => ({ band: "S", waitMin: 2 }))["a"] ?? 0;
    }
    expect(spins).toBe(2);
    expect(myReports(s, "a", VENUE_ID)).toMatchObject({ confirmed: 6, toward: 0 });
  });
  it("blocks repeat reports of the same place within minutes", () => {
    const s = createCrowdReports();
    add(s, "a", place, "queue_s", 100);
    expect(canReport(s, "a", place, 105, VENUE_ID)).toBe("same_place");
    expect(canReport(s, "a", other, 105, VENUE_ID)).toBeNull();
    expect(canReport(s, "a", place, 111, VENUE_ID)).toBeNull();
  });
  it("organizer confirm credits the reporter; dismiss never takes credit back", () => {
    const s = createCrowdReports();
    const r = add(s, "a", place, "help", 100);
    expect(review(s, r.id, true, 101)).toEqual({ deviceId: "a", spins: 0 });
    expect(r.status).toBe("confirmed");
    expect(review(s, r.id, false, 102)).toBeNull();
    expect(r.status).toBe("confirmed");
  });
  it("band edges have a little slack", () => {
    expect(agrees("M", { band: "S", waitMin: 4 })).toBe(true);
    expect(agrees("L", { band: "S", waitMin: 2 })).toBe(false);
  });
  it("places without entered data get a wait from recent queue reports", () => {
    const s = createCrowdReports();
    add(s, "a", place, "queue_l", 100);
    const out = withReports({}, s, 102, VENUE_ID);
    expect(out[place]?.source).toBe("reports");
    expect(out[place]?.wait?.mid).toBe(18);
    expect(out[place]?.mid).toBe(0); // never a made-up headcount
    expect(out[place]?.reports).toBe(1);
    const stage = "stage:" + STAGES[0]!.id;
    add(s, "z", stage, "packed", 101);
    expect(withReports({}, s, 102, VENUE_ID)[stage]).toMatchObject({ mid: 0, reports: 1, reported: "packed", confirmed: false, source: "reports" }); // a report, never a crowd size
    expect(withReports({}, s, 140, VENUE_ID)[place]).toBeUndefined();
  });
});

describe("aggregate", () => {
  it("counts different people per place and kind, button and push apart, most first", () => {
    const s = createCrowdReports();
    add(s, "a", place, "queue_m", 100);
    addReport(s, { id: "p1", venueId: VENUE_ID, deviceId: "b", staff: false, placeId: place, kind: "queue_m", t: 101, via: "push" });
    addReport(s, { id: "p2", venueId: VENUE_ID, deviceId: "c", staff: false, placeId: place, kind: "queue_m", t: 102, via: "push" });
    add(s, "a", place, "queue_m", 103); // same person again: counted once
    add(s, "d", other, "closed", 104);
    const g = aggregate(s, VENUE_ID, 105);
    expect(g[0]).toMatchObject({ placeId: place, kind: "queue_m", people: 3, viaButton: 1, viaPush: 2 });
    expect(g[1]).toMatchObject({ placeId: other, people: 1 });
    expect(aggregate(s, VENUE_ID, 200)).toEqual([]);
  });
});

describe("reviewGroup", () => {
  it("confirms every pending report of one place and kind at once and pays spins", () => {
    const s = createCrowdReports();
    s.confirmed["a"] = 2;
    const rs = ["a", "b", "c"].map((d) => add(s, d, place, "broken", 100));
    evaluate(s, 101, VENUE_ID, () => undefined);
    expect(rs.every((r) => r.status === "pending")).toBe(true); // problems wait for an organizer
    const keep = add(s, "e", other, "broken", 100);
    const spins = reviewGroup(s, VENUE_ID, place, "broken", true, 105);
    expect(rs.every((r) => r.status === "confirmed" && r.confirmedBy === "staff")).toBe(true);
    expect(keep.status).toBe("pending");
    expect(spins).toEqual({ a: 1 });
    expect(aggregate(s, VENUE_ID, 105).find((g) => g.placeId === place)?.pending).toBe(0);
  });
});
