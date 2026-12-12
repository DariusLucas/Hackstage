import { describe, expect, it } from "vitest";
import { createWorld } from "../../engine";
import { FACILITIES, STAGES, LINEUP, setVenue } from "../../venue";
import { buildFactSheet } from "../facts";
import { templateBriefing, templateAnswer, suggestedQuestions, routeQuestion } from "../templates";
import { guardText, findAdvice } from "../guard";
import { asOpsLang } from "../types";

setVenue("beach_please");
const afterSetEnd = (minutes = 8) => {
  const w = createWorld({ seed: 7, startT: 125 }); w.speed = 60;
  for (let i = 0; i < 5; i++) w.addProfile(`human-${i}`, { ticket: "VIP" });
  w.demo({ type: "end_set_now" });
  for (let i = 0; i < minutes; i++) w.tick(1);
  return w;
};
const factsOf = (w: ReturnType<typeof createWorld>, lang: "ro" | "en" = "ro") => buildFactSheet({ snapshot: w.snapshot(), reports: w.reports, history: w.history }, lang);

describe("fact sheet", () => {
  it("after 'end set now' the toilet nearest that stage is a problem and that set is its biggest cause", () => {
    const w = afterSetEnd();
    const ended = LINEUP.find(s => w.endedSlots.has(s.id))!;
    const stage = STAGES.find(s => s.id === ended.stageId)!;
    const nearest = FACILITIES.filter(f => f.kind === "toilet" && !f.ticketsAllowed).sort((a, b) => Math.hypot(a.x - stage.x, a.y - stage.y) - Math.hypot(b.x - stage.x, b.y - stage.y))[0]!;
    const f = factsOf(w);
    const p = f.problems.find(x => x.placeId === nearest.id)!;
    expect(p).toBeDefined();
    expect(p.causes[0]!.slotId).toBe(ended.id);
    expect(p.causes[0]!.sharePct).toBeGreaterThanOrEqual(25);
    expect(f.recentSets[0]!.slotId).toBe(ended.id);
    expect(f.recentSets[0]!.mostAffected).toContain(nearest.id);
  });
  it("forecasts the wave fading and ranks problems worst first", () => {
    const f = factsOf(afterSetEnd(12));
    expect(f.problems.length).toBeGreaterThan(0);
    for (let i = 1; i < f.problems.length; i++) expect(f.problems[i - 1]!.severity >= f.problems[i]!.severity).toBe(true);
    const top = f.problems[0]!;
    expect(top.forecast.in30).toBeLessThanOrEqual(top.forecast.peakMin);
  });
  it("holds no device ids or individual tickets (privacy)", () => {
    const json = JSON.stringify(factsOf(afterSetEnd()));
    expect(json).not.toMatch(/human-\d|bot-\d|deviceId/);
    expect(json).not.toMatch(/"ticket"/);
  });
  it("only RO and EN reach ops: BG or HU fall back to RO", () => {
    expect(asOpsLang("en")).toBe("en");
    expect(asOpsLang("bg")).toBe("ro");
    expect(asOpsLang("hu")).toBe("ro");
    expect(asOpsLang(undefined)).toBe("ro");
  });
});

describe("templates", () => {
  it("briefing: worst place first, at most 3 items, calm line when nothing is open", () => {
    const busy = templateBriefing(factsOf(afterSetEnd()));
    expect(busy.items.length).toBeGreaterThan(0);
    expect(busy.items.length).toBeLessThanOrEqual(3);
    expect(busy.headline).toContain(`[[${busy.items[0]!.placeId}]]`);
    const quiet = createWorld({ seed: 7, startT: 30 });
    for (const st of quiet.facilities) { st.queue = 0; st.waitMin = 0; st.status = "ok"; }
    const calm = templateBriefing(buildFactSheet({ snapshot: quiet.snapshot() }, "en"));
    expect(calm.calm).toBe(true);
    expect(calm.items).toHaveLength(0);
    expect(calm.headline).toMatch(/^All quiet/);
  });
  it("every template answer passes the guard, in both languages", () => {
    const w = afterSetEnd();
    for (const lang of ["ro", "en"] as const) {
      const f = factsOf(w, lang);
      const top = f.problems[0]!.placeId;
      for (const preset of [{ kind: "now" }, { kind: "why", placeId: top }, { kind: "next" }, { kind: "spare", placeId: top }, { kind: "reliable" }, { kind: "decide" }] as const) {
        const text = templateAnswer(f, preset);
        const g = guardText(text, f);
        expect(g.issues, `${lang} ${preset.kind}: ${text}`).toEqual([]);
      }
      for (const item of templateBriefing(f).items) {
        expect(guardText(item.cause, f).ok, item.cause).toBe(true);
        expect(guardText(item.outlook, f).ok, item.outlook).toBe(true);
      }
      expect(suggestedQuestions(f)).toHaveLength(5);
    }
  });
  it("routes typed questions and says 'no data' for what PULSE does not measure", () => {
    const f = factsOf(afterSetEnd(), "ro");
    expect(routeQuestion("De ce e coadă la WC Berărie?", f)).toEqual({ kind: "why", placeId: "wc_berarie" });
    expect(routeQuestion("Ce urmează în 30 de minute?", f)).toEqual({ kind: "next" });
    expect(routeQuestion("Sunt toaletele curate?", f)?.kind).toBe("nodata");
    expect(routeQuestion("Where is security right now?", factsOf(afterSetEnd(), "en"))?.kind).toBe("nodata");
    expect(routeQuestion("Ce ar trebui să fac?", f)?.kind).toBe("decide");
    expect(templateAnswer(f, { kind: "decide" })).toMatch(/^Decizia e a voastră/);
  });
});

describe("guard", () => {
  const f = factsOf(afterSetEnd());
  const top = f.problems[0]!;
  it("keeps real places, maps a name to its id and drops unknown tags", () => {
    const g = guardText(`[[${top.placeId}]] are ${top.waitMin} min. [[WC Berărie]] și [[Toaleta Fantomă]].`, f);
    expect(g.text).toContain(`[[${top.placeId}]]`);
    expect(g.text).toContain("[[wc_berarie]]");
    expect(g.text).toContain("Toaleta Fantomă");
    expect(g.text).not.toContain("[[Toaleta Fantomă]]");
    expect(g.ok).toBe(true);
  });
  it("catches a wait, a clock time or a percentage that is not in the facts", () => {
    expect(guardText(`[[${top.placeId}]] are 37 min.`, f).ok).toBe(false);
    expect(guardText("Setul s-a terminat la 03:17.", f).ok).toBe(false);
    expect(guardText("83,5% din sosiri vin de la scenă.", { ...f, problems: [] }).ok).toBe(false);
    expect(guardText(`Coada e de ${top.waitMin} min, la ${f.now.clock}.`, f).ok).toBe(true);
  });
  it("flags advice in Romanian and English, not plain facts", () => {
    for (const s of ["Deschideți încă două cabine.", "Trimite echipa de curățenie.", "Ar trebui să mutați oameni la bar.", "Vă recomand să alocați personal.", "You should open more toilets.", "Send a team to the gate.", "I recommend redirecting people.", "Consider opening a second bar.", "Deploy security there."])
      expect(findAdvice(s), s).not.toEqual([]);
    for (const s of ["Probabil scade sub 5 min pe la 20:30.", "Coada ar trebui să scadă după 22:05.", "Organizatorii au trimis o redirecționare la 20:10.", "Accesul s-a mutat la Intrarea SE.", "3 incidente sunt deschise.", "The queue should drop by 20:30.", "Two incidents are open."])
      expect(findAdvice(s), s).toEqual([]);
  });
});
