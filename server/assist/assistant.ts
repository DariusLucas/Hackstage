/**
 * The organizer assistant on the server: one model call per briefing and one per question, no tools, no agent loop.
 * Facts come from code (shared/assist/facts.ts); the model only words them; the guard checks every answer;
 * the templates take over whenever there is no key, the model is slow or busy, or an answer fails the checks.
 */
import { z } from "zod";
import { buildFactSheet, type FactInput } from "../../shared/assist/facts";
import { briefingItem, templateAnswer, templateBriefing, routeQuestion, aiOffText, presetLabel } from "../../shared/assist/templates";
import { guardText } from "../../shared/assist/guard";
import { briefingMessages, questionMessages, type ChatMessage } from "../../shared/assist/prompt";
import type { AssistAnswer, AssistStatus, Briefing, FactSheet, OpsLang, Preset } from "../../shared/assist/types";
import type { Llm, LlmUsage } from "./llm";

const BRIEFING_EVERY_MS = 45_000;
const ASK_EVERY_MS = 3_000;
const MAX_PARALLEL = 2;
const HISTORY = 6;

const BriefingOut = z.object({
  headline: z.string().min(1).max(400),
  items: z.array(z.object({ placeId: z.string(), cause: z.string().min(1).max(400), outlook: z.string().min(1).max(400) })).max(3),
});

export interface AssistantIO {
  input(): FactInput;
  briefing(lang: OpsLang, b: Briefing): void;
  chunk(to: string, p: { id: string; text: string }): void;
  done(to: string, a: AssistAnswer): void;
  status(s: AssistStatus): void;
  log?(line: string): void;
}

export interface AskInput { id: string; text: string; lang: OpsLang; preset?: Preset }

export class Assistant {
  private briefings: Partial<Record<OpsLang, Briefing>> = {};
  private signatures: Partial<Record<OpsLang, string>> = {};
  private modelSignatures: Partial<Record<OpsLang, string>> = {};
  private lastModelAt: Partial<Record<OpsLang, number>> = {};
  private briefingInFlight = new Set<OpsLang>();
  private active = 0;
  private lastAsk = new Map<string, number>();
  private history = new Map<string, ChatMessage[]>();
  readonly stats: AssistStatus;

  constructor(private llm: Llm | null, private io: AssistantIO, private now: () => number = Date.now) {
    this.stats = { mode: llm ? "model" : "template", model: llm?.model, provider: llm?.provider, mock: llm?.mock, calls: 0, tokensIn: 0, tokensCached: 0, tokensOut: 0, costUsd: 0, guardRejects: 0 };
  }

  briefing(lang: OpsLang): Briefing | undefined { return this.briefings[lang]; }

  /** Forget everything tied to the old world (venue switch, demo reset). */
  reset() { this.briefings = {}; this.signatures = {}; this.modelSignatures = {}; this.lastModelAt = {}; }

  forget(client: string) { this.history.delete(client); this.lastAsk.delete(client); }

  private facts(lang: OpsLang): FactSheet { return buildFactSheet(this.io.input(), lang); }

  /** What changes the briefing: the set of problems, their severity and status, the sets ending, disruptions. */
  static signature(f: FactSheet): string {
    return JSON.stringify([
      f.problems.slice(0, 3).map(p => [p.placeId, p.severity, p.incidentStatus ?? "-", p.waitMin >= 15 ? "crit" : "busy"]),
      f.recentSets.map(s => s.slotId), f.upcoming.filter(w => w.inMin <= 30).map(s => s.slotId), f.disruptions.length,
    ]);
  }

  /** Called about once a second for each language someone is watching. */
  tick(langs: Iterable<OpsLang>) {
    for (const lang of langs) {
      const f = this.facts(lang);
      const sig = Assistant.signature(f);
      if (sig !== this.signatures[lang] || !this.briefings[lang]) {
        this.signatures[lang] = sig;
        // the template briefing shows at once; the model's version replaces it when it arrives
        const b = templateBriefing(f);
        this.briefings[lang] = b;
        this.io.briefing(lang, b);
      }
      if (this.llm && sig !== this.modelSignatures[lang] && !this.briefingInFlight.has(lang) && this.now() - (this.lastModelAt[lang] ?? -Infinity) >= BRIEFING_EVERY_MS && this.active < MAX_PARALLEL) {
        void this.modelBriefing(f, sig);
      }
    }
  }

  private count(u: LlmUsage) {
    this.stats.calls++; this.stats.tokensIn += u.tokensIn; this.stats.tokensCached += u.tokensCached; this.stats.tokensOut += u.tokensOut;
    this.stats.costUsd += this.llm?.cost(u) ?? 0;
    this.io.status({ ...this.stats });
  }

  private async modelBriefing(f: FactSheet, sig: string) {
    const lang = f.lang, llm = this.llm!;
    this.briefingInFlight.add(lang); this.lastModelAt[lang] = this.now(); this.active++;
    const ids = f.problems.slice(0, 3).map(p => p.placeId);
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        const res = await llm.complete({ messages: briefingMessages(f, ids), json: true, maxTokens: 700, timeoutMs: 12_000 });
        this.count(res.usage);
        const parsed = BriefingOut.safeParse(safeJson(res.text));
        if (!parsed.success) { this.reject("briefing_schema", res.text); continue; }
        const head = guardText(parsed.data.headline, f);
        if (!head.ok) { this.reject("briefing_headline " + head.issues.join(","), res.text); continue; }
        // per item: keep the model's sentence only when it passes; otherwise the template sentence stays
        const items = f.problems.slice(0, 3).map(p => {
          const out = parsed.data.items.find(x => x.placeId === p.placeId);
          const cause = out && guardText(out.cause, f), outlook = out && guardText(out.outlook, f);
          if (cause && !cause.ok) this.reject("briefing_cause " + cause.issues.join(","), out!.cause);
          if (outlook && !outlook.ok) this.reject("briefing_outlook " + outlook.issues.join(","), out!.outlook);
          return briefingItem(p, f, { cause: cause?.ok ? cause.text : undefined, outlook: outlook?.ok ? outlook.text : undefined });
        });
        // drop it if the situation moved on while the model was writing
        if (this.signatures[lang] !== sig) return;
        const b: Briefing = { lang, t: f.now.t, clock: f.now.clock, source: "model", headline: head.text, calm: !f.problems.length, items };
        this.briefings[lang] = b; this.modelSignatures[lang] = sig;
        this.io.briefing(lang, b);
        return;
      }
      this.modelSignatures[lang] = sig; // two failures: the template briefing stays until the situation changes
    } catch (e) {
      this.fail(e);
    } finally {
      this.briefingInFlight.delete(lang); this.active--;
    }
  }

  private reject(what: string, text: string) {
    this.stats.guardRejects++;
    this.io.log?.(`[assist] guard rejected ${what}: ${text.slice(0, 200)}`);
    this.io.status({ ...this.stats });
  }

  private fail(e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    this.stats.lastError = msg.slice(0, 160);
    this.io.log?.(`[assist] model error: ${msg}`);
    this.io.status({ ...this.stats });
  }

  private template(f: FactSheet, q: AskInput): string {
    if (q.preset) return templateAnswer(f, q.preset);
    const route = routeQuestion(q.text, f);
    return route ? templateAnswer(f, route) : aiOffText(f.lang);
  }

  /** Answers one question from one dashboard tab (`client`). */
  async ask(client: string, q: AskInput): Promise<void> {
    const f = this.facts(q.lang);
    const reply = (text: string, source: AssistAnswer["source"], fallbackReason?: AssistAnswer["fallbackReason"]) => {
      const a: AssistAnswer = { id: q.id, text, lang: q.lang, clock: f.now.clock, source, ...(fallbackReason ? { fallbackReason } : {}) };
      this.io.done(client, a);
      return a;
    };
    const now = this.now();
    if (now - (this.lastAsk.get(client) ?? -Infinity) < ASK_EVERY_MS) { reply(this.template(f, q), "template", "rate_limit"); return; }
    this.lastAsk.set(client, now);
    const question = q.text.trim().slice(0, 500) || (q.preset ? presetLabel(f, q.preset) : "");
    if (!this.llm) {
      const routed = q.preset || routeQuestion(question, f);
      reply(this.template(f, q), "template", routed ? "no_key" : "free_text_without_ai");
      return;
    }
    if (this.active >= MAX_PARALLEL) { reply(this.template(f, q), "template", "busy"); return; }
    this.active++;
    const past = this.history.get(client) ?? [];
    try {
      let streamed = "", pending = "", streamOk = true;
      const flush = (final: boolean) => {
        // emit whole sentences that pass the checks; stop showing text as soon as one fails
        const parts = pending.split(/(?<=[.!?])\s+/);
        const ready = final ? parts : parts.slice(0, -1);
        pending = final ? "" : parts[parts.length - 1] ?? "";
        for (const s of ready) {
          if (!s.trim() || !streamOk) continue;
          const g = guardText(s, f);
          if (!g.ok) { streamOk = false; continue; }
          streamed += (streamed ? " " : "") + g.text;
          this.io.chunk(client, { id: q.id, text: streamed });
        }
      };
      const first = await this.llm.complete({ messages: questionMessages(f, question, past), maxTokens: 400, timeoutMs: 20_000, onDelta: d => { pending += d; flush(false); } });
      flush(true);
      this.count(first.usage);
      let g = guardText(first.text, f);
      if (!g.ok) {
        this.reject("answer " + g.issues.join(","), first.text);
        const retry = await this.llm.complete({ messages: [...questionMessages(f, question, past), { role: "assistant", content: first.text }, { role: "user", content: f.lang === "ro" ? "Răspunsul a încălcat regulile (numere sau ore care nu sunt în fapte, ori un sfat). Scrie-l din nou, doar din fapte, fără sfaturi." : "That answer broke the rules (numbers or times not in the facts, or advice). Write it again from the facts only, with no advice." }], maxTokens: 400, timeoutMs: 15_000 });
        this.count(retry.usage);
        g = guardText(retry.text, f);
        if (!g.ok) { this.reject("answer_retry " + g.issues.join(","), retry.text); reply(this.template(f, q), "template", "guard"); return; }
      }
      reply(g.text, "model");
      this.history.set(client, [...past, { role: "user" as const, content: question }, { role: "assistant" as const, content: g.text }].slice(-HISTORY));
    } catch (e) {
      this.fail(e);
      reply(this.template(f, q), "template", "error");
    } finally {
      this.active--;
    }
  }
}

function safeJson(text: string): unknown {
  try { return JSON.parse(text); } catch { const m = text.match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) : null; } catch { return null; } }
}
