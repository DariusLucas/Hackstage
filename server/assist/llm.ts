/**
 * Any OpenAI-compatible chat API, set by three variables: LLM_BASE_URL, LLM_API_KEY, LLM_MODEL.
 * Default: DeepSeek Flash with thinking off. Free backups: Groq or OpenRouter (see .env.example).
 * AI_MOCK=1 swaps in a fake model that never leaves the machine, for tests and screenshots.
 */
import OpenAI from "openai";
import type { ChatMessage } from "../../shared/assist/prompt";

export interface LlmUsage { tokensIn: number; tokensCached: number; tokensOut: number }
export interface LlmRequest { messages: ChatMessage[]; json?: boolean; maxTokens: number; timeoutMs: number; onDelta?: (text: string) => void }
export interface Llm {
  model: string; provider: string; mock: boolean;
  complete(req: LlmRequest): Promise<{ text: string; usage: LlmUsage }>;
  /** USD for one call, from list prices (peak for DeepSeek, 0 for free tiers unless LLM_PRICE_* is set). */
  cost(u: LlmUsage): number;
}

const DEEPSEEK = "https://api.deepseek.com";

function providerOf(baseURL: string) {
  if (baseURL.includes("deepseek")) return "DeepSeek";
  if (baseURL.includes("groq")) return "Groq";
  if (baseURL.includes("openrouter")) return "OpenRouter";
  return new URL(baseURL).host;
}

function prices(provider: string) {
  const env = (k: string) => (process.env[k] ? Number(process.env[k]) : undefined);
  // DeepSeek list prices per 1M tokens, peak (api-docs.deepseek.com, December 2026); off-peak is half.
  const base = provider === "DeepSeek" ? { in: 0.3, cached: 0.006, out: 1.2 } : { in: 0, cached: 0, out: 0 };
  return { in: env("LLM_PRICE_IN") ?? base.in, cached: env("LLM_PRICE_CACHED") ?? base.cached, out: env("LLM_PRICE_OUT") ?? base.out };
}

export function createLlm(fake?: Llm["complete"]): Llm | null {
  if (fake || process.env.AI_MOCK === "1") {
    return { model: "fake-model", provider: "AI_MOCK", mock: true, complete: fake ?? mockComplete, cost: () => 0 };
  }
  const apiKey = process.env.LLM_API_KEY;
  if (!apiKey) return null;
  const baseURL = process.env.LLM_BASE_URL || DEEPSEEK;
  const model = process.env.LLM_MODEL || "deepseek-flash";
  const provider = providerOf(baseURL);
  const client = new OpenAI({ apiKey, baseURL, maxRetries: 0 });
  const price = prices(provider);
  return {
    model, provider, mock: false,
    cost: u => ((u.tokensIn - u.tokensCached) * price.in + u.tokensCached * price.cached + u.tokensOut * price.out) / 1e6,
    async complete(req) {
      const body: Record<string, unknown> = {
        model, messages: req.messages, max_tokens: req.maxTokens, temperature: 0.2,
        ...(req.json ? { response_format: { type: "json_object" } } : {}),
        // DeepSeek thinks by default; off for speed. Other providers ignore or reject unknown fields, so only send it there.
        ...(provider === "DeepSeek" ? { thinking: { type: process.env.LLM_THINKING === "on" ? "enabled" : "disabled" } } : {}),
      };
      const signal = AbortSignal.timeout(req.timeoutMs);
      if (req.onDelta) {
        const stream = await client.chat.completions.create({ ...body, stream: true, stream_options: { include_usage: true } } as never, { signal }) as unknown as AsyncIterable<OpenAI.Chat.Completions.ChatCompletionChunk>;
        let text = ""; let usage: LlmUsage = { tokensIn: 0, tokensCached: 0, tokensOut: 0 };
        for await (const chunk of stream) {
          const d = chunk.choices?.[0]?.delta?.content ?? "";
          if (d) { text += d; req.onDelta(d); }
          if (chunk.usage) usage = readUsage(chunk.usage);
        }
        return { text, usage };
      }
      const res = await client.chat.completions.create(body as never, { signal }) as OpenAI.Chat.Completions.ChatCompletion;
      return { text: res.choices[0]?.message?.content ?? "", usage: readUsage(res.usage) };
    },
  };
}

function readUsage(u: unknown): LlmUsage {
  const x = (u ?? {}) as { prompt_tokens?: number; completion_tokens?: number; prompt_cache_hit_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
  return { tokensIn: x.prompt_tokens ?? 0, tokensCached: x.prompt_cache_hit_tokens ?? x.prompt_tokens_details?.cached_tokens ?? 0, tokensOut: x.completion_tokens ?? 0 };
}

// ───────────────────────── fake model (AI_MOCK=1) ─────────────────────────
import { FACTS_MARK } from "../../shared/assist/prompt";
import { routeQuestion, templateAnswer, causeText, outlookText, headlineText } from "../../shared/assist/templates";
import type { FactSheet } from "../../shared/assist/types";
import { STAGES } from "../../shared/venue";

/** Answers from the facts in the prompt, like a well-behaved model would. Never leaves the machine. */
export const mockComplete: Llm["complete"] = async (req) => {
  const last = req.messages[req.messages.length - 1]!.content;
  const start = last.indexOf(FACTS_MARK) + FACTS_MARK.length;
  const end = last.indexOf("\n\n", start);
  const live = JSON.parse(last.slice(start, end)) as Omit<FactSheet, "stages" | "zones" | "pois" | "notAvailable">;
  const facts = { ...live, stages: STAGES.map(s => ({ id: s.id, name: s.name, zone: "", capacity: s.capacity })), zones: [], pois: [], notAvailable: [] } as FactSheet;
  const usage = { tokensIn: Math.round(JSON.stringify(req.messages).length / 3.5), tokensCached: 0, tokensOut: 120 };
  await new Promise(r => setTimeout(r, 150));
  if (req.json) {
    const ids = JSON.parse(last.match(/exactly these placeIds, in this order: (\[.*?\])/)?.[1] ?? "[]") as string[];
    const items = ids.map(id => { const p = facts.problems.find(x => x.placeId === id)!; return { placeId: id, cause: causeText(p, facts), outlook: outlookText(p, facts) }; });
    return { text: JSON.stringify({ headline: headlineText(facts), items }), usage };
  }
  const q = last.slice(last.indexOf("):", end) + 2).trim();
  const route = routeQuestion(q, facts) ?? { kind: "now" as const };
  const text = templateAnswer(facts, route);
  if (req.onDelta) for (const word of text.split(/(?<= )/)) { req.onDelta(word); await new Promise(r => setTimeout(r, 12)); }
  return { text, usage };
};
