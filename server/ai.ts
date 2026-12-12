/**
 * Older AI helper. The organizer assistant lives in server/assist/.
 * adaptMessages is kept for a later Plan B feature (participant messages in four languages) and is not wired:
 * critical messages stay pre-approved templates and are never rewritten by AI.
 */
import { createLlm } from "./assist/llm";

const llm = createLlm();
export const aiEnabled = !!llm;
export const aiModel = llm ? `${llm.provider} · ${llm.model}` : undefined;

export async function adaptMessages(baseRo: string, langs: { ro: string; en: string; bg: string; hu: string }, ticket: string) {
  if (!llm) return langs;
  try {
    const res = await llm.complete({ json: true, maxTokens: 600, timeoutMs: 12_000, messages: [
      { role: "system", content: "Rewrite festival notices for one ticket type. Keep every fact, time and place. Return JSON {ro,en,bg,hu}." },
      { role: "user", content: JSON.stringify({ baseRo, langs, ticket }) },
    ] });
    const out = JSON.parse(res.text) as typeof langs;
    return out.ro && out.en && out.bg && out.hu ? out : langs;
  } catch { return langs; }
}
