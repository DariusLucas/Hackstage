import { describe, expect, it, vi } from "vitest";
import { createWorld } from "../../../shared/engine";
import { setVenue } from "../../../shared/venue";
import { Assistant, type AssistantIO } from "../assistant";
import { createLlm, mockComplete, type Llm } from "../llm";
import type { AssistAnswer, Briefing } from "../../../shared/assist/types";

setVenue("beach_please");
function setup(complete?: Llm["complete"], noModel = false) {
  const w = createWorld({ seed: 7, startT: 125 }); w.speed = 60; w.demo({ type: "end_set_now" });
  for (let i = 0; i < 8; i++) w.tick(1);
  const briefings: Briefing[] = [], answers: AssistAnswer[] = [], chunks: string[] = [];
  const io: AssistantIO = { input: () => ({ snapshot: w.snapshot(), reports: w.reports, history: w.history }), briefing: (_l, b) => briefings.push(b), chunk: (_t, p) => chunks.push(p.text), done: (_t, a) => answers.push(a), status: () => {} };
  let clock = 1_000_000;
  const a = new Assistant(noModel ? null : createLlm(complete ?? mockComplete), io, () => clock);
  return { w, a, briefings, answers, chunks, advance: (ms: number) => { clock += ms; } };
}
const flush = () => new Promise(r => setTimeout(r, 400));

describe("assistant", () => {
  it("shows the template briefing at once, then the model's, at most once per 45 s", async () => {
    const complete = vi.fn(mockComplete);
    const s = setup(complete);
    s.a.tick(["ro"]);
    expect(s.briefings[0]!.source).toBe("template");
    await flush();
    expect(s.briefings.at(-1)!.source).toBe("model");
    const calls = complete.mock.calls.length;
    s.w.demo({ type: "end_set_now" }); for (let i = 0; i < 6; i++) s.w.tick(1);
    s.a.tick(["ro"]); await flush();
    expect(complete.mock.calls.length).toBe(calls); // within 45 s: template only
    s.advance(46_000); s.a.tick(["ro"]); await flush();
    expect(complete.mock.calls.length).toBeGreaterThan(calls);
  });
  it("answers with the model and streams only sentences that pass the checks", async () => {
    const s = setup();
    await s.a.ask("tab1", { id: "q1", text: "De ce e coadă la WC Berărie?", lang: "ro" });
    expect(s.answers[0]!.source).toBe("model");
    expect(s.answers[0]!.text).toContain("[[wc_berarie]]");
    expect(s.chunks.length).toBeGreaterThan(0);
  });
  it("an answer with advice or invented numbers is retried once, then replaced by the template", async () => {
    const bad: Llm["complete"] = async () => ({ text: "Deschideți 4 cabine extra la [[wc_berarie]], coada e de 41 min.", usage: { tokensIn: 10, tokensCached: 0, tokensOut: 10 } });
    const s = setup(bad);
    await s.a.ask("tab1", { id: "q1", text: "Ce fac?", lang: "ro", preset: { kind: "why", placeId: "wc_berarie" } });
    expect(s.answers[0]!.source).toBe("template");
    expect(s.answers[0]!.fallbackReason).toBe("guard");
    expect(s.answers[0]!.text).not.toMatch(/Deschideți|41 min/);
    expect(s.chunks.join(" ")).not.toMatch(/Deschideți/);
    expect(s.a.stats.guardRejects).toBe(2);
  });
  it("without a key: the suggested questions get template answers and free text says AI is off", async () => {
    const s = setup(undefined, true);
    await s.a.ask("tab1", { id: "q1", text: "", lang: "en", preset: { kind: "next" } });
    expect(s.answers[0]).toMatchObject({ source: "template", fallbackReason: "no_key" });
    s.advance(5000);
    await s.a.ask("tab1", { id: "q2", text: "tell me a joke", lang: "en" });
    expect(s.answers[1]).toMatchObject({ source: "template", fallbackReason: "free_text_without_ai" });
  });
  it("a model error falls back to the template answer", async () => {
    const s = setup(async () => { throw new Error("quota"); });
    await s.a.ask("tab1", { id: "q1", text: "What's happening?", lang: "en" });
    expect(s.answers[0]).toMatchObject({ source: "template", fallbackReason: "error" });
    expect(s.a.stats.lastError).toBe("quota");
  });
  it("rate-limits one dashboard to a question every 3 s", async () => {
    const s = setup();
    await s.a.ask("tab1", { id: "q1", text: "now?", lang: "ro" });
    await s.a.ask("tab1", { id: "q2", text: "now?", lang: "ro" });
    expect(s.answers[1]!.fallbackReason).toBe("rate_limit");
  });
});
