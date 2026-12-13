import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion, useSpring } from "motion/react";
import { Check, Plus, Trash2 } from "lucide-react";
import { hasDefaultName } from "@shared/engine/wheel";
import type { Prize } from "@shared/types";
import type { PrizeEdit } from "@shared/engine/wheel";
import { useOpsPulse } from "../data";
import { Card, cx, Eyebrow } from "../kit/primitives";
import { CountUp } from "../kit/CountUp";
import { BudgetGauge } from "../kit/BudgetGauge";
import { useOpsLang, type OpsLang } from "../i18n";

const L = {
  ro: { waiting: "Se așteaptă următorul spin", title: "Roata Pulse", sub: "raportări validate → recompense", active: "Roata activă", spins: "Spinuri azi", awarded: "premii acordate", costBudget: "Cost azi · buget", of: (n: string) => `din ${n} lei`, budget: "buget", costSpin: "Cost estimat / spin", eligible: "șanse eligibile, live", deviceCap: "Plafon dispozitiv", perDay: "spinuri / zi",
    oddsTitle: "Probabilități și stoc", oddsSub: "Greutatea reglează șansa; stocul și plafonul pe zi reglează câte premii se dau.", thresholds: (a: number, b: number) => `Praguri: ${a} · bonus la ${b}`, cols: ["Premiu", "Partener", "Greutate", "Șansă", "Stoc", "Câștigate / plafon", "Cost", ""], name: "Nume", remove: "Șterge", sure: "Sigur?", add: "Adaugă", newName: "Nume premiu nou", partnerOpt: "Partener", guaranteed: "GARANTAT · COST 0", weight: "Greutate", stock: "Stoc", cap: "Plafon pe zi", unlimited: "∞ nelimitat",
    wheel: "Roată live", spinning: "se învârte…", idle: "în așteptare", lastWin: "Ultimul câștig", settings: "Setări roată", perDevice: "Spinuri / zi / dispozitiv", rules: "Regulament public ↗", locale: "ro-RO" },
  en: { waiting: "Waiting for the next spin", title: "Pulse wheel", sub: "validated reports → rewards", active: "Wheel on", spins: "Spins today", awarded: "prizes given", costBudget: "Cost today · budget", of: (n: string) => `of ${n} lei`, budget: "budget", costSpin: "Expected cost / spin", eligible: "eligible odds, live", deviceCap: "Device cap", perDay: "spins / day",
    oddsTitle: "Odds and stock", oddsSub: "Weight sets the chance; stock and daily cap set how many prizes go out.", thresholds: (a: number, b: number) => `Thresholds: ${a} · bonus at ${b}`, cols: ["Prize", "Partner", "Weight", "Chance", "Stock", "Won / cap", "Cost", ""], name: "Name", remove: "Remove", sure: "Sure?", add: "Add", newName: "New prize name", partnerOpt: "Partner", guaranteed: "GUARANTEED · COST 0", weight: "Weight", stock: "Stock", cap: "Daily cap", unlimited: "∞ unlimited",
    wheel: "Live wheel", spinning: "spinning…", idle: "waiting", lastWin: "Last win", settings: "Wheel settings", perDevice: "Spins / day / device", rules: "Public rules ↗", locale: "en-GB" },
};

const palette = ["var(--color-neon)", "var(--color-info)", "var(--color-warn)", "var(--color-ai)", "var(--color-ok-2)"];
const FALLBACK_COLOR = "var(--color-ink-2)";
const SHORT: Record<OpsLang, Record<string, string>> = {
  ro: { fast_lane: "Fast Lane", nibiru: "NIBIRU", disc5: "Reducere 5%", drink: "Băutură -50%", stickers: "Stickere", badge: "Badge" },
  en: { fast_lane: "Fast Lane", nibiru: "NIBIRU", disc5: "5% off", drink: "Drink -50%", stickers: "Stickers", badge: "Badge" },
};
const shortName = (p: Prize, lang: OpsLang) => (hasDefaultName(p.id, p.name[lang]) ? SHORT[lang][p.id] : undefined) ?? (p.name[lang].length > 14 ? `${p.name[lang].slice(0, 13).trim()}…` : p.name[lang]);
const polar = (cx: number, cy: number, r: number, a: number) => [cx + r * Math.cos((a - 90) * Math.PI / 180), cy + r * Math.sin((a - 90) * Math.PI / 180)] as const;
const wedge = (cx: number, cy: number, r: number, a0: number, a1: number) => { const [x0, y0] = polar(cx, cy, r, a0), [x1, y1] = polar(cx, cy, r, a1); return `M ${cx} ${cy} L ${x0} ${y0} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1} Z`; };

export function Wheel({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
  const wheel = pulse.world!.wheel;
  const reduce = useReducedMotion();
  const lang = useOpsLang();
  const t = L[lang];
  const eligible = wheel.prizes.filter((p) => p.isFallback || (p.stock > 0 && p.wonToday < p.dailyCap && wheel.spentTodayLei + p.unitCostLei <= wheel.dailyBudgetLei));
  const weightTotal = eligible.reduce((n, p) => n + p.weight, 0) || 1;
  let paletteIdx = 0;
  const odds = wheel.prizes.map((p) => ({
    ...p,
    probability: eligible.some((x) => x.id === p.id) ? (p.weight / weightTotal) * 100 : 0,
    color: p.isFallback ? FALLBACK_COLOR : palette[paletteIdx++ % palette.length]!,
  }));
  const cost = odds.reduce((n, p) => n + (p.probability / 100) * p.unitCostLei, 0);
  const spins = wheel.prizes.reduce((n, p) => n + p.wonToday, 0);
  const edit = (id: string, patch: Omit<PrizeEdit, "id">) => pulse.updateWheel({ prizes: [{ id, ...patch }] });
  const remove = (id: string) => pulse.updateWheel({ replace: true, prizes: wheel.prizes.filter((p) => p.id !== id).map((p) => ({ id: p.id })) });
  const add = (n: NewPrize) => pulse.updateWheel({ replace: true, prizes: [...wheel.prizes.map((p) => ({ id: p.id })), { id: `p-${Date.now().toString(36)}`, ...n }] });

  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const spring = useSpring(angle, { stiffness: 48, damping: 13 });
  const prev = useRef(wheel.prizes.map((p) => p.wonToday).join(","));

  useEffect(() => {
    const current = wheel.prizes.map((p) => p.wonToday).join(",");
    if (prev.current !== current) {
      const old = prev.current.split(",").map(Number);
      const idx = wheel.prizes.findIndex((p, i) => p.wonToday > (old[i] ?? 0));
      if (idx >= 0) {
        const total = odds.reduce((n, p) => n + (p.probability > 0 ? p.probability : 0), 0) || 1;
        let cursor = 0;
        for (let i = 0; i < idx; i++) cursor += (odds[i]!.probability / total) * 360;
        const span = (odds[idx]!.probability / total) * 360;
        const target = cursor + span / 2;
        setSpinning(true);
        setAngle((a) => a + 1440 + ((360 - target - (a % 360)) % 360 + 360) % 360);
        window.setTimeout(() => setSpinning(false), 4300);
      }
      prev.current = current;
    }
  }, [wheel.prizes, odds]);

  const segments = useMemo(() => {
    const values = odds.map((x) => Math.max(0, x.probability));
    const total = values.reduce((n, x) => n + x, 0) || 1;
    let cursor = 0;
    return odds.map((p, i) => {
      const a0 = (cursor / total) * 360;
      cursor += values[i]!;
      return { p, pct: (values[i]! / total) * 100, a0, a1: (cursor / total) * 360 };
    });
  }, [wheel.prizes, odds.map((o) => o.probability).join(",")]);

  const lastWin = pulse.world!.recentFeed.find((x) => x.type === "spin")?.text ?? t.waiting;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="display text-[32px] leading-none lg:text-[40px]">{t.title}</h1>
          <span className="font-mono text-xs text-muted">{t.sub}</span>
        </div>
        <label className="flex items-center gap-2 text-xs text-ink-2">
          <input type="checkbox" checked={wheel.enabled} onChange={(e) => pulse.updateWheel({ enabled: e.target.checked })} className="accent-neon" />
          {t.active}
        </label>
      </header>

      {/* Single Horizontal KPI Bar */}
      <div className="grid grid-cols-2 gap-y-3 lg:grid-cols-4 lg:gap-y-0 lg:divide-x divide-line panel rounded-xl border border-line py-3">
        <div className="px-4">
          <Eyebrow>{t.spins}</Eyebrow>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-[24px] font-semibold leading-none tabular-nums"><CountUp value={spins} /></span>
            <span className="font-mono text-[10.5px] text-muted">{t.awarded}</span>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 px-4">
          <div>
            <Eyebrow>{t.costBudget}</Eyebrow>
            <div className="mt-1 font-mono text-[20px] font-semibold leading-none tabular-nums"><CountUp value={wheel.spentTodayLei} format="lei" /></div>
            <div className="mt-1 font-mono text-[10px] text-muted">{t.of(wheel.dailyBudgetLei.toLocaleString(t.locale))}</div>
          </div>
          <BudgetGauge value={wheel.spentTodayLei} max={wheel.dailyBudgetLei} label={t.budget} />
        </div>
        <div className="px-4">
          <Eyebrow>{t.costSpin}</Eyebrow>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-[24px] font-semibold leading-none tabular-nums"><CountUp value={cost} format="lei" /></span>
            <span className="font-mono text-[10.5px] text-muted">{t.eligible}</span>
          </div>
        </div>
        <div className="px-4">
          <Eyebrow>{t.deviceCap}</Eyebrow>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-[24px] font-semibold leading-none tabular-nums"><CountUp value={wheel.spinsPerDayCap} /></span>
            <span className="font-mono text-[10.5px] text-muted">{t.perDay}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-12 items-start gap-4">
        <div className="col-span-12 lg:col-span-8">
          <Card className="overflow-hidden p-0">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div>
                <h2 className="h-section">{t.oddsTitle}</h2>
                <p className="mt-0.5 text-[11.5px] text-muted">{t.oddsSub}</p>
              </div>
              <div className="font-mono text-[11px] text-muted">{t.thresholds(wheel.thresholds[0], wheel.thresholds[1])}</div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="label-mono border-b border-line bg-surface-2/60">
                  <tr>
                    {t.cols.map((x) => (
                      <th key={x} className="px-2 py-3">{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <AnimatePresence initial={false}>
                  {odds.map((p) => {
                    const capPct = p.isFallback ? 0 : Math.min(100, (p.wonToday / Math.max(1, p.dailyCap)) * 100);
                    return (
                      <motion.tr key={p.id} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 24 }} transition={{ duration: .22 }} className="group border-t border-line transition-colors hover:bg-surface-2">
                        <td className="px-2 py-2.5 font-semibold text-ink">
                          <div className="flex items-center gap-2">
                            <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} />
                            <TextCell value={p.name[lang]} label={`${t.name} ${p.name[lang]}`} onCommit={(name) => edit(p.id, { name })} className="w-40 font-semibold" />
                          </div>
                          {p.isFallback && <div className="ml-4 mt-0.5 font-mono text-[9.5px] text-neon">{t.guaranteed}</div>}
                        </td>
                        <td className="px-2"><TextCell value={p.partner ?? ""} placeholder="—" label={`${t.cols[1]} ${p.name[lang]}`} onCommit={(partner) => edit(p.id, { partner })} allowEmpty className="w-20 text-muted" /></td>
                        <td className="px-2"><NumCell value={p.weight} label={`${t.weight} ${p.name[lang]}`} onChange={(weight) => edit(p.id, { weight })} /></td>
                        <td className="px-2 font-mono text-neon"><CountUp value={p.probability} format="pct1" /></td>
                        <td className="px-2">{p.isFallback ? <span className="font-mono text-xs text-muted">{t.unlimited}</span> : <NumCell value={p.stock} label={`${t.stock} ${p.name[lang]}`} onChange={(stock) => edit(p.id, { stock })} wide />}</td>
                        <td className="px-2 font-mono">
                          {p.isFallback ? <span>{p.wonToday} / ∞</span> : (
                            <div className="flex items-center gap-2">
                              <span className="whitespace-nowrap tabular-nums">{p.wonToday} /</span>
                              <NumCell value={p.dailyCap} label={`${t.cap} ${p.name[lang]}`} onChange={(dailyCap) => edit(p.id, { dailyCap })} />
                              <div className="hidden h-1.5 w-8 overflow-hidden rounded-full bg-surface-3 2xl:block">
                                <div className={cx("h-full rounded-full", capPct >= 100 ? "bg-crit" : capPct >= 80 ? "bg-warn" : "bg-neon")} style={{ width: `${capPct}%` }} />
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="px-2 font-mono">{p.isFallback ? "0 lei" : <span className="flex items-center gap-1"><NumCell value={p.unitCostLei} label={`${t.cols[6]} ${p.name[lang]}`} onChange={(unitCostLei) => edit(p.id, { unitCostLei })} /> lei</span>}</td>
                        <td className="w-10 pr-3 text-right">{!p.isFallback && <RemoveButton label={`${t.remove} ${p.name[lang]}`} confirm={t.sure} onRemove={() => remove(p.id)} />}</td>
                      </motion.tr>
                    );
                  })}
                  </AnimatePresence>
                </tbody>
                <tfoot>
                  <AddRow t={t} onAdd={add} />
                </tfoot>
              </table>
            </div>
          </Card>
        </div>

        <div className="col-span-12 lg:col-span-4 space-y-4">
          <Card className="flex flex-col items-center p-4">
            <div className="flex w-full items-center justify-between">
              <h2 className="h-section">{t.wheel}</h2>
              <span className="font-mono text-[10.5px] text-muted">{spinning ? t.spinning : t.idle}</span>
            </div>
            <div className="relative mt-4 w-full max-w-[280px]" style={{ aspectRatio: "1" }}>
              <div className="absolute -top-3 left-1/2 z-10 -translate-x-1/2 text-neon">▼</div>
              <div className="absolute inset-0" style={{ animation: reduce ? undefined : "wheel-idle 36s linear infinite", animationPlayState: spinning ? "paused" : "running" }}>
                <motion.svg viewBox="0 0 240 240" className="h-full w-full" style={{ rotate: spring, transformOrigin: "50% 50%" }}>
                  <circle cx="120" cy="120" r="117" fill="var(--color-bg)" stroke="var(--color-line-strong)" strokeWidth="1.5" />
                  {segments.map(({ p, pct, a0, a1 }) => {
                    if (pct <= 0) return null;
                    const mid = (a0 + a1) / 2;
                    const flip = mid > 180;
                    return (
                      <g key={p.id}>
                        <motion.path d={wedge(120, 120, 112, a0, a1)} animate={{ d: wedge(120, 120, 112, a0, a1) }} transition={{ type: "spring", stiffness: 100, damping: 18 }} fill={p.color} fillOpacity={.55} stroke="var(--color-bg)" strokeWidth="1.5" />
                        {pct >= 4 && (
                          <text x={flip ? 120 - 100 : 120 + 100} y={120} dy={3.3} textAnchor={flip ? "start" : "end"} transform={`rotate(${flip ? mid + 90 : mid - 90},120,120)`} fill="var(--color-bg)" fontSize="9.5" fontWeight="800" style={{ pointerEvents: "none" }}>
                            {shortName(p, lang)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                  <circle cx="120" cy="120" r="19" fill="var(--color-bg)" stroke="var(--color-line-strong)" strokeWidth="1.5" />
                  <text x="120" y="123.5" textAnchor="middle" fill="var(--color-neon)" fontSize="8" fontWeight="700">PULSE</text>
                </motion.svg>
              </div>
            </div>
            <style>{"@keyframes wheel-idle{to{transform:rotate(360deg)}}"}</style>
            <div className="mt-4 flex w-full items-center justify-between rounded-md border border-line bg-surface-2 px-3 py-2">
              <div>
                <Eyebrow>{t.lastWin}</Eyebrow>
                <div className="mt-1 text-xs font-semibold">{lastWin}</div>
              </div>
              <span className="text-neon">✦</span>
            </div>
          </Card>

          <Card className="p-4">
            <h2 className="h-section">{t.settings}</h2>
            <label className="mt-3 block text-xs text-muted">
              {t.perDevice}
              <input type="number" min="1" value={wheel.spinsPerDayCap} onChange={(e) => pulse.updateWheel({ spinsPerDayCap: +e.target.value })} className="mt-1 w-full rounded border border-line bg-surface-2 p-2 font-mono text-ink" />
            </label>
            <a href="/p/roata" className="mt-3 inline-block text-xs text-neon hover:underline">{t.rules}</a>
          </Card>
        </div>
      </div>
    </div>
  );
}

type NewPrize = { name: string; partner?: string; weight: number; stock: number; dailyCap: number; unitCostLei: number };
const inputCls = "rounded border border-line bg-surface-2 p-2 font-mono text-ink outline-none transition-colors focus:border-neon/60";

/** Number cell: sends every change straight away (same as before). */
function NumCell({ value, label, onChange, wide = false }: { value: number; label: string; onChange: (v: number) => void; wide?: boolean }) {
  return <input aria-label={label} type="number" min="0" value={value} onChange={(e) => onChange(Math.max(0, +e.target.value || 0))} className={cx(inputCls, "text-right", wide ? "w-[72px]" : "w-14")} />;
}

/** Text cell: edited locally, saved on Enter or when you leave the field (Esc cancels), so a half-typed name never reaches the phones. */
function TextCell({ value, label, onCommit, className = "", placeholder, allowEmpty = false }: { value: string; label: string; onCommit: (v: string) => void; className?: string; placeholder?: string; allowEmpty?: boolean }) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setDraft(value); }, [value, focused]);
  const commit = () => { const v = draft.trim(); if (v !== value && (v || allowEmpty)) onCommit(v); else setDraft(value); };
  return <input aria-label={label} value={draft} placeholder={placeholder} maxLength={60} onFocus={() => setFocused(true)} onBlur={() => { setFocused(false); commit(); }} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setDraft(value); (e.target as HTMLInputElement).blur(); } }} className={cx("rounded border border-transparent bg-transparent px-1.5 py-1 text-ink outline-none transition-colors hover:border-line focus:border-neon/60 focus:bg-surface-2", className)} />;
}

/** Two taps to remove: the first arms it ("Sure?"), it disarms after 3 s. */
function RemoveButton({ label, confirm, onRemove }: { label: string; confirm: string; onRemove: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const id = window.setTimeout(() => setArmed(false), 3000); return () => clearTimeout(id); }, [armed]);
  return <button type="button" aria-label={label} title={label} onClick={() => (armed ? onRemove() : setArmed(true))} className={cx("inline-flex h-8 items-center justify-center gap-1 rounded-md border px-2 text-[11px] font-semibold transition-colors", armed ? "border-crit/60 bg-crit/15 text-crit" : "border-transparent text-muted opacity-60 hover:border-line hover:text-crit group-hover:opacity-100")}>
    <Trash2 size={14} />{armed && confirm}
  </button>;
}

function AddRow({ t, onAdd }: { t: (typeof L)[OpsLang]; onAdd: (n: NewPrize) => void }) {
  const empty = { name: "", partner: "", weight: "", stock: "", dailyCap: "", unitCostLei: "" };
  const [f, setF] = useState(empty);
  const num = (v: string) => Math.max(0, +v || 0);
  const ok = f.name.trim().length > 0;
  const submit = () => { if (!ok) return; onAdd({ name: f.name.trim(), partner: f.partner.trim() || undefined, weight: num(f.weight), stock: num(f.stock), dailyCap: num(f.dailyCap), unitCostLei: num(f.unitCostLei) }); setF(empty); };
  const field = (k: keyof typeof empty, label: string, cls: string, type = "number") => <input aria-label={label} placeholder={type === "number" ? "0" : label} type={type} min="0" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} onKeyDown={(e) => e.key === "Enter" && submit()} className={cx(inputCls, type === "number" ? "text-right" : "font-sans", cls)} />;
  return (
    <tr className="border-t border-dashed border-line-strong bg-neon/[.03]">
      <td className="px-2 py-2.5"><div className="flex items-center gap-2"><Plus size={14} className="shrink-0 text-neon" />{field("name", t.newName, "w-40", "text")}</div></td>
      <td className="px-2">{field("partner", t.partnerOpt, "w-20", "text")}</td>
      <td className="px-2">{field("weight", t.weight, "w-14")}</td>
      <td className="px-2 font-mono text-muted">—</td>
      <td className="px-2">{field("stock", t.stock, "w-[72px]")}</td>
      <td className="px-2"><div className="flex items-center gap-2"><span className="whitespace-nowrap font-mono">0 /</span>{field("dailyCap", t.cap, "w-14")}</div></td>
      <td className="px-2"><span className="flex items-center gap-1 font-mono">{field("unitCostLei", t.cols[6], "w-14")} lei</span></td>
      <td className="pr-3 text-right">
        <button type="button" onClick={submit} disabled={!ok} title={t.add} aria-label={t.add} className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-md bg-neon px-2.5 text-[11.5px] font-bold text-on-neon transition disabled:cursor-not-allowed disabled:opacity-30 hover:shadow-[0_0_18px_-6px_var(--color-neon)]"><Check size={14} />{t.add}</button>
      </td>
    </tr>
  );
}
