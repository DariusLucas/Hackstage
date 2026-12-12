import { formatClock } from "@shared/time";
import type { R3 } from "@shared/engine/raportStats";
import { locale, type OpsLang } from "../i18n";

export const clock = formatClock;

/** people rounded the way you'd say them: 37 / 240 / 1.200 / 31.500 */
const roundPeople = (x: number) => x >= 10000 ? Math.round(x / 500) * 500 : x >= 1000 ? Math.round(x / 100) * 100 : x >= 100 ? Math.round(x / 10) * 10 : Math.round(x);

export function makeFmt(lang: OpsLang) {
  const loc = locale(lang);
  const n = (x: number) => Math.round(x).toLocaleString(loc);
  const people = (x: number) => roundPeople(x).toLocaleString(loc);
  const range = (r: Pick<R3, "lo" | "hi">) => { const a = roundPeople(r.lo), b = roundPeople(r.hi); return a === b ? a.toLocaleString(loc) : `${a.toLocaleString(loc)}–${b.toLocaleString(loc)}`; };
  const wait = (w: number) => w < 1 ? "<1 min" : `~${Math.round(w)} min`;
  const waitRange = (r: Pick<R3, "lo" | "hi">) => { const a = Math.round(r.lo), b = Math.round(r.hi); return a === b ? `${a} min` : `${a}–${b} min`; };
  const compact = (x: number) => x >= 1000 ? `${(x / 1000).toLocaleString(loc, { maximumFractionDigits: x % 1000 ? 1 : 0 })}k` : n(x);
  const pct = (a: number, b: number) => b ? `${Math.round((a / b) * 100)}%` : "–";
  const d1 = (x: number) => x.toLocaleString(loc, { maximumFractionDigits: 1, minimumFractionDigits: x < 10 ? 1 : 0 });
  return { n, people, range, wait, waitRange, compact, pct, d1, clock };
}
export type Fmt = ReturnType<typeof makeFmt>;

export function downloadCsv(name: string, rows: (string | number)[][]) {
  const text = "﻿" + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
