/**
 * Checks before any model text reaches an organizer:
 *  - every [[tag]] must be a real place of the current venue (a name is mapped to its id; anything else loses its tag),
 *  - every wait ("N min"), clock time ("HH:MM") and percentage must match a value in the fact sheet, within rounding,
 *  - no advice: a word list in Romanian and English catches recommended actions.
 * A failed check means the caller retries once and then uses the template answer.
 */
import type { FactSheet, OpsLang } from "./types";
import { FACILITIES, POIS, STAGES } from "../venue";
import { placeIds } from "./facts";

export interface GuardResult { ok: boolean; text: string; issues: string[] }

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

/** Advice in either language. Kept to phrases, so plain facts ("3 open incidents") don't trip it. */
export const ADVICE_PATTERNS: RegExp[] = [
  // Romanian (matched without diacritics)
  /\bdeschide(ti|m)?\b(?! de)/, /\btrimite(ti|m)?\b/, /\baloca(ti|m)?\b/, /\bmuta(ti|m)?\b/, /\bredirectiona(ti|m)?\b/,
  /\b(ar trebui|trebuie|e bine|merita) sa (deschid|trimit|aloc|mut|redirection|suplimen|pun|chem|adaug|merg|anunt|inchid|cer)/, /\b(ar trebui|trebuie) sa (va|vă)\b/, /\brecomand/, /\bva sfatui/, /\bsugerez\b/, /\bva sugerez\b/,
  /\bsuplimentati\b/, /\bmai multe cabine\b/, /\bcabine (extra|suplimentare)\b/, /\bechipa (de|sanitar)/, /\bpuneti\b/, /\bchemati\b/,
  // English
  /\bopen (more|extra|another|additional|backup|a second|new)\b/, /\bsend (a|the|more|some|staff|team|someone|people|cleaners|security)\b/,
  /\bdeploy\b/, /\bassign (a|the|more|staff|team|someone)\b/, /\byou (should|could|might want|may want|need to)\b/, /\bwe (should|could|need to)\b/,
  /\bi (would )?(recommend|suggest|advise)\b/, /\bconsider (opening|sending|adding|moving|redirecting|deploying)\b/,
  /\bredirect (people|participants|the crowd|attendees|fans)\b/, /\bmove (staff|people|the team)\b/, /\badd (more )?(staff|cabins|toilets|bartenders)\b/,
];

export function findAdvice(text: string): string[] {
  const t = norm(text);
  return ADVICE_PATTERNS.filter(re => re.test(t)).map(re => re.source);
}

function collect(facts: FactSheet) {
  const minutes = new Set<number>([5, 10, 15, 20, 25, 30, 45, 60]);
  const pcts = new Set<number>([0, 100]);
  const clocks = new Set<string>();
  const walk = (v: unknown, key = "") => {
    if (typeof v === "number") {
      if (/min|in\d0|peak|age|wait|duration|delay/i.test(key)) minutes.add(Math.round(v));
      if (/pct|share/i.test(key)) pcts.add(Math.round(v));
    } else if (typeof v === "string") {
      for (const m of v.matchAll(/\b(\d{1,2}):(\d{2})\b/g)) clocks.add(`${m[1]!.padStart(2, "0")}:${m[2]}`);
      if (/disruption/i.test(key)) for (const m of v.matchAll(/(\d+)\s*min/g)) minutes.add(Number(m[1]));
      if (/disruption/i.test(key)) for (const m of v.matchAll(/(\d+)%/g)) pcts.add(Number(m[1]));
    } else if (Array.isArray(v)) v.forEach(x => walk(x, key));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(facts);
  return { minutes, pcts, clocks };
}

const near = (set: Set<number>, n: number, tol: number) => [...set].some(x => Math.abs(x - n) <= tol);
const clockMin = (c: string) => { const [h, m] = c.split(":").map(Number); return h! * 60 + m!; };

/** Map a tag that holds a name ("WC Berărie") to its id; undefined when it is not a place. */
export function resolvePlace(raw: string, lang: OpsLang): string | undefined {
  const ids = placeIds(); const v = raw.trim();
  if (ids.has(v)) return v;
  const n = norm(v.replace(/^(stage|place|poi|facility):/i, ""));
  if (ids.has(n)) return n;
  return FACILITIES.find(f => norm(f.short) === n || norm(f.name[lang]) === n)?.id
    ?? STAGES.find(s => norm(s.name) === n)?.id
    ?? POIS.find(p => norm(p.name) === n || (p.label && norm(p.label[lang]) === n))?.id;
}

export function guardText(raw: string, facts: FactSheet): GuardResult {
  const issues: string[] = [];
  // plain text only: no markdown emphasis, headings or bullets
  let text = raw.replace(/\*\*|__|`/g, "").replace(/^\s*#+\s*/gm, "").replace(/^\s*[-•*]\s+/gm, "").replace(/\s+\n/g, "\n").trim();
  text = text.replace(/\[\[([^\]]{1,80})\]\]/g, (_m, inner: string) => {
    const id = resolvePlace(inner, facts.lang);
    if (id) return `[[${id}]]`;
    issues.push(`unknown_place:${inner}`);
    return inner;
  });
  const { minutes, pcts, clocks } = collect(facts);
  const plain = text.replace(/\[\[[^\]]+\]\]/g, "");
  for (const m of plain.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:de\s+)?(?:min\b|minute\b|minut\b|minutes\b|mins\b)/gi)) {
    const n = Number(m[1]!.replace(",", "."));
    if (!near(minutes, n, 1)) issues.push(`bad_minutes:${m[0]}`);
  }
  for (const m of plain.matchAll(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/g)) {
    const c = `${m[1]!.padStart(2, "0")}:${m[2]}`;
    if (!clocks.has(c) && ![...clocks].some(x => Math.abs(clockMin(x) - clockMin(c)) <= 1)) issues.push(`bad_clock:${c}`);
  }
  for (const m of plain.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)) {
    const n = Number(m[1]!.replace(",", "."));
    if (!near(pcts, n, 1)) issues.push(`bad_pct:${m[0]}`);
  }
  for (const a of findAdvice(plain)) issues.push(`advice:${a}`);
  const failing = issues.filter(i => !i.startsWith("unknown_place"));
  return { ok: failing.length === 0 && text.length > 0, text, issues };
}
