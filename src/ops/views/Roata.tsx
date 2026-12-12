import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Plus, Search, ShieldAlert, XCircle } from "lucide-react";
import { formatClock } from "@shared/time";
import { normalizeCodeLength, sanitizeCodePrefix } from "@shared/engine/wheel";
import type { IssuedCode } from "@shared/types";
import { ArcadeWheel, type ArcadeWheelHandle, type WheelPhase } from "@/ui/ArcadeWheel";
import { TIER_STYLE, getPrizeTier } from "@/public/wheelConfig";
import { useOpsPulse } from "../data";
import { Card, cx, Eyebrow } from "../kit/primitives";
import { CountUp } from "../kit/CountUp";
import { BudgetGauge } from "../kit/BudgetGauge";
import { useOpsLang } from "../i18n";

const L = {
  ro: { waiting: "Se așteaptă următorul spin", title: "Roata Pulse", sub: "raportări validate → recompense", active: "Roata activă", codeGen: "Generare coduri", spins: "Coduri / Spinuri azi", awarded: "premii acordate", redeemedCount: (n: number) => `${n} revendicate`, ofTotal: (n: number) => `din ${n} coduri`, costBudget: "Cost azi · buget", of: (n: string) => `din ${n} lei`, budget: "buget", costSpin: "Cost estimat / spin", eligible: "șanse eligibile, live", deviceCap: "Plafon dispozitiv", perDay: "spinuri / zi",
    oddsTitle: "Probabilități și stoc", oddsSub: "Modifică greutatea pentru a regla șansele live.", thresholds: (a: number, b: number) => `Praguri: ${a} · bonus la ${b}`, cols: ["Premiu", "Partener", "Greutate", "Șansă", "Stoc", "Câștigate / plafon", "Cost"], guaranteed: "GARANTAT · COST 0", weight: "Greutate", stock: "Stoc", dailyCap: "Plafon zilnic", unlimited: "∞ nelimitat",
    wheel: "Roată live", spinning: "se învârte…", idle: "în așteptare", lastWin: "Ultimul câștig", settings: "Setări roată", answersPerSpin: "Răspunsuri pentru un spin", dailyBudget: "Buget zilnic (lei)", perDevice: "Spinuri / zi / dispozitiv", codePrefix: "Prefix cod", codeLength: "Lungime cod", codeFormat: (ex: string) => `Format: ${ex}`, maxCodes: "Limită totală coduri (0 = nelimitat)", openParticipantWheel: "Deschide roata participanților ↗", rules: "Regulament public ↗", locale: "ro-RO",
    codesTitle: "Validare și emitere coduri", codesActive: (n: number, max: number) => max > 0 ? `${n} / ${max} active` : `${n} active`, checkPlaceholder: (ex: string) => `Introdu codul (ex. ${ex})`, checkBtn: "Verifică", redeemBtn: "Validează", markRedeemedBtn: "Marchează revendicat",
    statusValid: "Cod valid — nefolosit", statusRedeemedNow: "Revendicat acum ✓", statusAlreadyRedeemed: "Cod deja revendicat", statusRevoked: "Cod anulat", statusInvalid: "Cod invalid",
    sourceSpin: "Spin", sourceManual: "Manual", issuedAt: (t: string) => `emis la ${t}`, redeemedAt: (t: string) => `revendicat la ${t}`,
    manualIssueLabel: "Emitere manuală", generateBtn: "Generează cod", issuedOk: (tok: string) => `Cod emis: ${tok}`,
    issueErrors: { codes_paused: "Generarea de coduri este oprită.", codes_exhausted: "Limita totală de coduri a fost atinsă.", out_of_stock: "Stoc epuizat pentru acest premiu.", prize_cap: "Plafonul zilnic pentru acest premiu a fost atins.", budget_exceeded: "Bugetul zilnic nu acoperă costul premiului.", unknown_prize: "Premiu invalid.", offline: "Server offline." } as Record<string, string>,
    filters: { all: "Toate", valid: "Valide", redeemed: "Revendicate" }, noCodes: "Niciun cod emis încă.",
    colToken: "Cod", colPrize: "Premiu", colSource: "Sursă", colIssued: "Emis", colStatus: "Stare", colActions: "Acțiuni",
    badgeValid: "Valid", badgeRedeemed: (t: string) => `Revendicat ${t}`, badgeRevoked: "Anulat", actionClaim: "Revendică", actionRevoke: "Anulează" },
  en: { waiting: "Waiting for the next spin", title: "Pulse wheel", sub: "validated reports → rewards", active: "Wheel on", codeGen: "Code generation", spins: "Codes / Spins today", awarded: "prizes given", redeemedCount: (n: number) => `${n} redeemed`, ofTotal: (n: number) => `of ${n} codes`, costBudget: "Cost today · budget", of: (n: string) => `of ${n} lei`, budget: "budget", costSpin: "Expected cost / spin", eligible: "eligible odds, live", deviceCap: "Device cap", perDay: "spins / day",
    oddsTitle: "Odds and stock", oddsSub: "Change a weight to tune the live odds.", thresholds: (a: number, b: number) => `Thresholds: ${a} · bonus at ${b}`, cols: ["Prize", "Partner", "Weight", "Chance", "Stock", "Won / cap", "Cost"], guaranteed: "GUARANTEED · COST 0", weight: "Weight", stock: "Stock", dailyCap: "Daily cap", unlimited: "∞ unlimited",
    wheel: "Live wheel", spinning: "spinning…", idle: "waiting", lastWin: "Last win", settings: "Wheel settings", answersPerSpin: "Answers per spin", dailyBudget: "Daily budget (lei)", perDevice: "Spins / day / device", codePrefix: "Code prefix", codeLength: "Code length", codeFormat: (ex: string) => `Format: ${ex}`, maxCodes: "Total code limit (0 = unlimited)", openParticipantWheel: "Open participant wheel ↗", rules: "Public rules ↗", locale: "en-GB",
    codesTitle: "Code validation & issuance", codesActive: (n: number, max: number) => max > 0 ? `${n} / ${max} active` : `${n} active`, checkPlaceholder: (ex: string) => `Enter code (e.g. ${ex})`, checkBtn: "Check", redeemBtn: "Redeem", markRedeemedBtn: "Mark claimed",
    statusValid: "Valid code — unclaimed", statusRedeemedNow: "Claimed now ✓", statusAlreadyRedeemed: "Already claimed", statusRevoked: "Code revoked", statusInvalid: "Invalid code",
    sourceSpin: "Spin", sourceManual: "Manual", issuedAt: (t: string) => `issued at ${t}`, redeemedAt: (t: string) => `claimed at ${t}`,
    manualIssueLabel: "Manual issuance", generateBtn: "Generate code", issuedOk: (tok: string) => `Issued code: ${tok}`,
    issueErrors: { codes_paused: "Code generation is paused.", codes_exhausted: "Total code limit reached.", out_of_stock: "Prize is out of stock.", prize_cap: "Prize daily cap reached.", budget_exceeded: "Daily budget exceeded.", unknown_prize: "Unknown prize.", offline: "Server offline." } as Record<string, string>,
    filters: { all: "All", valid: "Valid", redeemed: "Claimed" }, noCodes: "No codes issued yet.",
    colToken: "Code", colPrize: "Prize", colSource: "Source", colIssued: "Issued", colStatus: "Status", colActions: "Actions",
    badgeValid: "Valid", badgeRedeemed: (t: string) => `Claimed ${t}`, badgeRevoked: "Revoked", actionClaim: "Claim", actionRevoke: "Revoke" },
};

export function Wheel({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
  const wheel = pulse.world!.wheel;
  const lang = useOpsLang();
  const t = L[lang];
  const eligible = wheel.prizes.filter((p) => p.isFallback || (p.stock > 0 && p.wonToday < p.dailyCap && wheel.spentTodayLei + p.unitCostLei <= wheel.dailyBudgetLei));
  const weightTotal = eligible.reduce((n, p) => n + p.weight, 0) || 1;
  const odds = wheel.prizes.map((p) => {
    const probability = eligible.some((x) => x.id === p.id) ? (p.weight / weightTotal) * 100 : 0;
    return {
      ...p,
      probability,
      color: TIER_STYLE[getPrizeTier({ id: p.id, pct: probability })].accent,
    };
  });
  const cost = odds.reduce((n, p) => n + (p.probability / 100) * p.unitCostLei, 0);
  const spins = wheel.prizes.reduce((n, p) => n + p.wonToday, 0);

  const oddsKey = odds.map((o) => `${o.id}:${o.probability.toFixed(3)}`).join(",");
  const liveSlices = useMemo(
    () => odds.filter((p) => p.probability > 0).map((p) => ({ id: p.id, name: p.name, pct: p.probability })),
    [oddsKey], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const opsWheelRef = useRef<ArcadeWheelHandle | null>(null);
  const [phase, setPhase] = useState<WheelPhase>("idle");
  const [winningIndex, setWinningIndex] = useState<number | null>(null);
  const [shockwaveKey, setShockwaveKey] = useState(0);
  const resetTimerRef = useRef<number | undefined>(undefined);
  const wonKey = wheel.prizes.map((p) => p.wonToday).join(",");
  const prev = useRef(wonKey);

  useEffect(() => () => window.clearTimeout(resetTimerRef.current), []);

  useEffect(() => {
    if (prev.current === wonKey) return;
    const old = prev.current.split(",").map(Number);
    prev.current = wonKey;
    const idx = wheel.prizes.findIndex((p, i) => p.wonToday > (old[i] ?? 0));
    if (idx < 0) return;
    const prizeId = wheel.prizes[idx]!.id;
    const sliceIdx = liveSlices.findIndex((s) => s.id === prizeId);
    if (sliceIdx < 0) return;

    window.clearTimeout(resetTimerRef.current);
    setPhase("spinning");
    setWinningIndex(null);
    opsWheelRef.current?.spinTo(sliceIdx, {
      durationMs: 4200,
      onComplete: () => {
        setPhase("won");
        setWinningIndex(sliceIdx);
        setShockwaveKey((k) => k + 1);
        resetTimerRef.current = window.setTimeout(() => {
          setPhase("idle");
          setWinningIndex(null);
        }, 1800);
      },
    });
  }, [wonKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const lastWin = pulse.world!.recentFeed.find((x) => x.type === "spin")?.text ?? t.waiting;
  const codes = pulse.world!.wheelCodes ?? [];
  const activeCodes = codes.filter((c) => !c.revoked).length;
  const redeemedTotal = codes.filter((c) => !c.revoked && c.redeemedAt !== undefined).length;
  const maxCodesTotal = wheel.maxCodesTotal ?? 0;
  const codeGenOn = wheel.codeGenerationEnabled !== false;
  const prefix = sanitizeCodePrefix(wheel.codePrefix);
  const codeLen = normalizeCodeLength(wheel.codeLength);
  const exampleCode = `${prefix}-${"X".repeat(codeLen)}`;

  const [prefixDraft, setPrefixDraft] = useState(prefix);
  useEffect(() => { setPrefixDraft(prefix); }, [prefix]);

  const [codeInput, setCodeInput] = useState("");
  const [banner, setBanner] = useState<{ kind: "valid" | "redeemed_now" | "already_redeemed" | "revoked" | "invalid"; code?: IssuedCode } | null>(null);
  const [issuePrizeId, setIssuePrizeId] = useState(wheel.prizes[0]?.id ?? "");
  const [issueNotice, setIssueNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [filter, setFilter] = useState<"all" | "valid" | "redeemed">("all");

  const validCodes = codes.filter((c) => !c.revoked && c.redeemedAt === undefined);
  const redeemedCodes = codes.filter((c) => !c.revoked && c.redeemedAt !== undefined);
  const filteredCodes = filter === "valid" ? validCodes : filter === "redeemed" ? redeemedCodes : codes;

  const handleLookup = async () => {
    const token = codeInput.trim();
    if (!token) return;
    const res = await pulse.lookupCode(token);
    setBanner({
      kind: res.status === "redeemed" ? "already_redeemed" : res.status,
      code: res.code,
    });
  };
  const handleRedeem = async (tokenOverride?: string) => {
    const token = (tokenOverride ?? codeInput).trim();
    if (!token) return;
    const res = await pulse.redeemCode(token);
    setBanner({ kind: res.status, code: res.code });
    if (tokenOverride) setCodeInput(tokenOverride);
  };
  const handleRevoke = async (token: string) => {
    const res = await pulse.revokeCode(token);
    if (res.ok && banner?.code?.token === token) setBanner({ kind: "revoked", code: res.code });
  };
  const handleIssue = async () => {
    const id = issuePrizeId || wheel.prizes[0]?.id;
    if (!id) return;
    const res = await pulse.issueCode(id);
    if (res.ok) {
      setIssueNotice({ ok: true, text: t.issuedOk(res.code.token) });
      setBanner({ kind: "valid", code: res.code });
      setCodeInput(res.code.token);
    } else {
      setIssueNotice({ ok: false, text: t.issueErrors[res.reason] ?? res.reason });
    }
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="display text-[32px] leading-none lg:text-[40px]">{t.title}</h1>
          <span className="font-mono text-xs text-muted">{t.sub}</span>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-xs text-ink-2">
            <input type="checkbox" checked={wheel.enabled} onChange={(e) => pulse.updateWheel({ enabled: e.target.checked })} className="accent-neon" />
            {t.active}
          </label>
          <label className="flex items-center gap-2 text-xs text-ink-2">
            <input type="checkbox" checked={codeGenOn} onChange={(e) => pulse.updateWheel({ codeGenerationEnabled: e.target.checked })} className="accent-neon" />
            {t.codeGen}
          </label>
        </div>
      </header>

      {/* Single Horizontal KPI Bar */}
      <div className="grid grid-cols-2 gap-y-3 lg:grid-cols-4 lg:gap-y-0 lg:divide-x divide-line panel rounded-xl border border-line py-3">
        <div className="px-4">
          <Eyebrow>{t.spins}</Eyebrow>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-[24px] font-semibold leading-none tabular-nums"><CountUp value={activeCodes || spins} /></span>
            {maxCodesTotal > 0 ? <span className="font-mono text-[10.5px] text-muted">{t.ofTotal(maxCodesTotal)}</span> : <span className="font-mono text-[10.5px] text-muted">{t.awarded}</span>}
          </div>
          <div className="mt-1 font-mono text-[10px] text-muted">{t.redeemedCount(redeemedTotal)}</div>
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
        <div className="col-span-12 lg:col-span-8 space-y-4">
          <Card className="overflow-hidden p-0">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div>
                <h2 className="h-section">{t.oddsTitle}</h2>
              </div>
              <div className="font-mono text-[11px] text-muted">{t.thresholds(wheel.thresholds[0], wheel.thresholds[1])}</div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="label-mono border-b border-line bg-surface-2/60">
                  <tr>
                    {t.cols.map((x) => (
                      <th key={x} className="px-3 py-3">{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {odds.map((p) => {
                    const capPct = p.isFallback ? 0 : Math.min(100, (p.wonToday / Math.max(1, p.dailyCap)) * 100);
                    return (
                      <tr key={p.id} className="border-t border-line transition hover:bg-surface-2">
                        <td className="px-3 py-3 font-semibold text-ink">
                          <span className="mr-2 inline-block h-2 w-2 rounded-full align-middle" style={{ background: p.color }} />
                          {p.name[lang]}
                          {p.isFallback && <div className="mt-0.5 font-mono text-[9.5px] text-neon">{t.guaranteed}</div>}
                        </td>
                        <td className="px-3 text-muted">{p.partner ?? "—"}</td>
                        <td className="px-3">
                          <input
                            aria-label={`${t.weight} ${p.name[lang]}`}
                            type="number"
                            min="0"
                            value={p.weight}
                            onChange={(e) => pulse.updateWheel({ prizes: wheel.prizes.map((x) => ({ ...x, weight: x.id === p.id ? Math.max(0, +e.target.value) : x.weight })) })}
                            className="w-16 rounded border border-line bg-surface-2 p-2 text-right font-mono"
                          />
                        </td>
                        <td className="px-3 font-mono text-neon"><CountUp value={p.probability} format="pct1" /></td>
                        <td className="px-3">
                          {p.isFallback ? (
                            <span className="font-mono text-xs text-muted">{t.unlimited}</span>
                          ) : (
                            <input
                              aria-label={`${t.stock} ${p.name[lang]}`}
                              type="number"
                              min="0"
                              value={p.stock}
                              onChange={(e) => pulse.updateWheel({ prizes: wheel.prizes.map((x) => ({ ...x, stock: x.id === p.id ? Math.max(0, +e.target.value) : x.stock })) })}
                              className="w-24 rounded border border-line bg-surface-2 p-2 text-right font-mono"
                            />
                          )}
                        </td>
                        <td className="px-3 font-mono">
                          {p.isFallback ? (
                            <span>{p.wonToday} / ∞</span>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <span className="tabular-nums text-ink-2">{p.wonToday} /</span>
                              <input
                                aria-label={`${t.dailyCap} ${p.name[lang]}`}
                                type="number"
                                min="0"
                                value={p.dailyCap}
                                onChange={(e) => pulse.updateWheel({ prizes: wheel.prizes.map((x) => ({ ...x, dailyCap: x.id === p.id ? Math.max(0, Math.round(+e.target.value || 0)) : x.dailyCap })) })}
                                className="w-16 rounded border border-line bg-surface-2 p-1.5 text-right font-mono text-ink"
                              />
                              <div className="h-1.5 w-10 overflow-hidden rounded-full bg-surface-3">
                                <div
                                  className={cx("h-full rounded-full", capPct >= 100 ? "bg-crit" : capPct >= 80 ? "bg-warn" : "bg-neon")}
                                  style={{ width: `${capPct}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="px-3 font-mono">{p.unitCostLei} lei</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="h-section">{t.codesTitle}</h2>
              <span className="font-mono text-[11px] text-muted">{t.codesActive(activeCodes, maxCodesTotal)}</span>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                data-testid="code-lookup-input"
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                onKeyDown={(e) => { if (e.key === "Enter") void handleLookup(); }}
                placeholder={t.checkPlaceholder(exampleCode)}
                className="min-w-[180px] flex-1 rounded-lg border border-line-strong bg-surface-2 px-3 py-2 font-mono text-sm uppercase text-ink placeholder:normal-case placeholder:text-muted"
              />
              <button data-testid="code-lookup-btn" onClick={() => void handleLookup()} className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink-2">
                <Search size={14} />{t.checkBtn}
              </button>
              <button data-testid="code-redeem-btn" onClick={() => void handleRedeem()} className="inline-flex items-center gap-1.5 rounded-lg bg-neon px-4 py-2 text-xs font-extrabold text-on-neon hover:bg-neon-soft">
                <CheckCircle2 size={14} />{t.redeemBtn}
              </button>
            </div>

            {banner && (
              <div
                data-testid="code-lookup-banner"
                className={cx(
                  "flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 text-xs",
                  banner.kind === "valid" || banner.kind === "redeemed_now"
                    ? "border-neon/50 bg-neon/[.08] text-ink"
                    : banner.kind === "already_redeemed"
                      ? "border-warn/50 bg-warn/10 text-ink"
                      : "border-crit/50 bg-crit/10 text-ink",
                )}
              >
                <div className="flex items-start gap-2.5">
                  {banner.kind === "valid" || banner.kind === "redeemed_now"
                    ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-neon" />
                    : banner.kind === "already_redeemed"
                      ? <ShieldAlert size={16} className="mt-0.5 shrink-0 text-warn" />
                      : <XCircle size={16} className="mt-0.5 shrink-0 text-crit" />}
                  <div>
                    <div className="font-bold">
                      {banner.kind === "valid" ? t.statusValid : banner.kind === "redeemed_now" ? t.statusRedeemedNow : banner.kind === "already_redeemed" ? t.statusAlreadyRedeemed : banner.kind === "revoked" ? t.statusRevoked : t.statusInvalid}
                    </div>
                    {banner.code && (
                      <div className="mt-0.5 text-ink-2">
                        <span className="font-mono font-bold text-ink">{banner.code.token}</span>
                        {" · "}
                        <span>{banner.code.prizeName[lang]}</span>
                        {" · "}
                        <span className="text-muted">
                          {banner.code.source === "manual" ? t.sourceManual : t.sourceSpin}
                          {" · "}
                          {t.issuedAt(formatClock(banner.code.issuedAt))}
                          {banner.code.redeemedAt !== undefined ? ` · ${t.redeemedAt(formatClock(banner.code.redeemedAt))}` : ""}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
                {banner.kind === "valid" && banner.code && (
                  <button onClick={() => void handleRedeem(banner.code!.token)} className="rounded-lg bg-neon px-3 py-1.5 font-extrabold text-on-neon hover:bg-neon-soft">
                    {t.markRedeemedBtn}
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
              <span className="text-xs font-semibold text-muted">{t.manualIssueLabel}</span>
              <select
                aria-label={t.manualIssueLabel}
                value={issuePrizeId}
                onChange={(e) => setIssuePrizeId(e.target.value)}
                className="min-w-[180px] flex-1 rounded-lg border border-line bg-surface-2 px-2.5 py-2 text-xs text-ink"
              >
                {wheel.prizes.map((p) => (
                  <option key={p.id} value={p.id}>{p.name[lang]}</option>
                ))}
              </select>
              <button data-testid="code-issue-btn" onClick={() => void handleIssue()} disabled={!codeGenOn} className="inline-flex items-center gap-1.5 rounded-lg border border-neon/40 bg-neon/10 px-3.5 py-2 text-xs font-bold text-neon hover:bg-neon/20 disabled:opacity-40">
                <Plus size={14} />{t.generateBtn}
              </button>
              {issueNotice && (
                <span className={cx("w-full text-xs font-mono", issueNotice.ok ? "text-neon" : "text-crit")}>{issueNotice.text}</span>
              )}
            </div>

            <div className="space-y-2 border-t border-line pt-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {([
                  ["all", t.filters.all, codes.length],
                  ["valid", t.filters.valid, validCodes.length],
                  ["redeemed", t.filters.redeemed, redeemedCodes.length],
                ] as const).map(([key, label, count]) => (
                  <button
                    key={key}
                    onClick={() => setFilter(key)}
                    className={cx("rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors", filter === key ? "border-neon bg-neon/15 text-neon" : "border-line text-muted hover:text-ink")}
                  >
                    {label} ({count})
                  </button>
                ))}
              </div>
              {filteredCodes.length === 0 ? (
                <p className="py-3 text-center text-xs text-muted">{t.noCodes}</p>
              ) : (
                <div className="max-h-64 overflow-auto rounded-lg border border-line">
                  <table className="w-full min-w-[560px] text-left text-xs">
                    <thead className="label-mono border-b border-line bg-surface-2/60">
                      <tr>
                        <th className="px-2.5 py-2">{t.colToken}</th>
                        <th className="px-2.5 py-2">{t.colPrize}</th>
                        <th className="px-2.5 py-2">{t.colSource}</th>
                        <th className="px-2.5 py-2">{t.colIssued}</th>
                        <th className="px-2.5 py-2">{t.colStatus}</th>
                        <th className="px-2.5 py-2 text-right">{t.colActions}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCodes.map((c) => {
                        const unclaimed = !c.revoked && c.redeemedAt === undefined;
                        return (
                          <tr key={c.token} className="border-t border-line hover:bg-surface-2/60">
                            <td className="px-2.5 py-2 font-mono font-bold text-ink">{c.token}</td>
                            <td className="px-2.5 py-2 text-ink-2">{c.prizeName[lang]}</td>
                            <td className="px-2.5 py-2 text-muted">{c.source === "manual" ? t.sourceManual : t.sourceSpin}</td>
                            <td className="px-2.5 py-2 font-mono text-muted">{formatClock(c.issuedAt)}</td>
                            <td className="px-2.5 py-2">
                              {c.revoked ? (
                                <span className="rounded-full bg-crit/15 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-crit">{t.badgeRevoked}</span>
                              ) : c.redeemedAt !== undefined ? (
                                <span className="rounded-full bg-ok/15 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-ok">{t.badgeRedeemed(formatClock(c.redeemedAt))}</span>
                              ) : (
                                <span className="rounded-full bg-neon/15 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-neon">{t.badgeValid}</span>
                              )}
                            </td>
                            <td className="px-2.5 py-2 text-right">
                              {unclaimed && (
                                <div className="inline-flex gap-1.5">
                                  <button onClick={() => void handleRedeem(c.token)} className="rounded border border-neon/40 bg-neon/10 px-2 py-1 text-[11px] font-bold text-neon hover:bg-neon/20">
                                    {t.actionClaim}
                                  </button>
                                  <button onClick={() => void handleRevoke(c.token)} className="rounded border border-line-strong px-2 py-1 text-[11px] text-muted hover:border-crit/50 hover:text-crit">
                                    {t.actionRevoke}
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </Card>
        </div>

        <div className="col-span-12 lg:col-span-4 space-y-4">
          <Card className="flex flex-col items-center p-4">
            <div className="flex w-full items-center justify-between">
              <h2 className="h-section">{t.wheel}</h2>
              <span className="font-mono text-[10.5px] text-muted">{phase === "spinning" ? t.spinning : t.idle}</span>
            </div>
            <div className="mt-4 w-full">
              <ArcadeWheel
                ref={opsWheelRef}
                idPrefix="ops"
                prizes={liveSlices}
                lang={lang}
                phase={phase}
                winningIndex={winningIndex}
                shockwaveKey={shockwaveKey}
                idleSpin={true}
                soundEnabled={false}
                hapticsEnabled={false}
                centerMode="brand"
                sizeClassName="max-w-[290px]"
              />
            </div>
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
              {t.answersPerSpin}
              <input
                type="number"
                min="1"
                max="20"
                value={wheel.thresholds[0]}
                onChange={(e) => {
                  const n = Math.max(1, Math.min(20, Math.round(+e.target.value || 1)));
                  pulse.updateWheel({ thresholds: [n, n * 2] });
                }}
                className="mt-1 w-full rounded border border-line bg-surface-2 p-2 font-mono text-ink"
              />
            </label>
            <label className="mt-3 block text-xs text-muted">
              {t.dailyBudget}
              <input
                type="number"
                min="0"
                step="50"
                value={wheel.dailyBudgetLei}
                onChange={(e) => pulse.updateWheel({ dailyBudgetLei: Math.max(0, +e.target.value || 0) })}
                className="mt-1 w-full rounded border border-line bg-surface-2 p-2 font-mono text-ink"
              />
            </label>
            <label className="mt-3 block text-xs text-muted">
              {t.perDevice}
              <input
                type="number"
                min="1"
                value={wheel.spinsPerDayCap}
                onChange={(e) => pulse.updateWheel({ spinsPerDayCap: Math.max(1, Math.round(+e.target.value || 1)) })}
                className="mt-1 w-full rounded border border-line bg-surface-2 p-2 font-mono text-ink"
              />
            </label>
            <div className="mt-4 space-y-3 border-t border-line pt-3">
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-xs text-muted">
                  {t.codePrefix}
                  <input
                    type="text"
                    maxLength={8}
                    value={prefixDraft}
                    onChange={(e) => {
                      const next = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
                      setPrefixDraft(next);
                      if (next.length >= 2) pulse.updateWheel({ codePrefix: next });
                    }}
                    onBlur={() => {
                      const safe = sanitizeCodePrefix(prefixDraft);
                      setPrefixDraft(safe);
                      if (safe !== prefix) pulse.updateWheel({ codePrefix: safe });
                    }}
                    className="mt-1 w-full rounded border border-line bg-surface-2 p-2 font-mono uppercase text-ink"
                  />
                </label>
                <label className="block text-xs text-muted">
                  {t.codeLength}
                  <select
                    value={codeLen}
                    onChange={(e) => pulse.updateWheel({ codeLength: normalizeCodeLength(+e.target.value) })}
                    className="mt-1 w-full rounded border border-line bg-surface-2 p-2 font-mono text-ink"
                  >
                    {[4, 5, 6, 8].map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="font-mono text-[10.5px] text-muted">{t.codeFormat(exampleCode)}</div>
              <label className="block text-xs text-muted">
                {t.maxCodes}
                <input
                  type="number"
                  min="0"
                  value={maxCodesTotal}
                  onChange={(e) => pulse.updateWheel({ maxCodesTotal: Math.max(0, Math.round(+e.target.value || 0)) })}
                  className="mt-1 w-full rounded border border-line bg-surface-2 p-2 font-mono text-ink"
                />
              </label>
            </div>
            <Link to="/p/roata" className="mt-3 inline-block text-xs text-neon hover:underline">{t.openParticipantWheel}</Link>
          </Card>
        </div>
      </div>
    </div>
  );
}
