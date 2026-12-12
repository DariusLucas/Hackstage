import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useNavigate } from "react-router-dom";
import { ArrowUp, ChevronsRight, MessageCircleQuestion, Sparkles, Trash2, X } from "lucide-react";
import { buildFactSheet } from "@shared/assist/facts";
import { suggestedQuestions } from "@shared/assist/templates";
import type { Briefing, BriefingItem, FactSheet, OpsLang } from "@shared/assist/types";
import { placeLabel } from "@shared/assist/facts";
import { VENUE_ID } from "@shared/venue";
import type { WorldSnapshot } from "@shared/types";
import { cx } from "../kit/primitives";
import { useOpsLang, useT } from "../i18n";
import { ask, clearTurns, focusPlace, localInput, openWhy, setDocked, setOpen, useAssistant, type Turn } from "./store";
import type { OpsPulse } from "@/lib/useOpsPulse";

// ───────────────────────── fact sheet in the browser (incident cards, suggestions) ─────────────────────────

let cache: { key: string; facts: FactSheet } | undefined;
/** The fact sheet for the current world, rebuilt at most twice per festival minute and per language. */
export function useFactSheet(world: WorldSnapshot | null | undefined): FactSheet | null {
  const lang = useOpsLang();
  const key = world ? `${lang}:${VENUE_ID}:${world.feed}:${Math.floor(world.clock.t * 2)}:${world.clusters.map(c => c.id + c.status).join(",")}` : "";
  return useMemo(() => {
    if (!world) return null;
    if (cache?.key === key) return cache.facts;
    const input = localInput(world); if (!input) return null;
    const facts = buildFactSheet(input, lang);
    cache = { key, facts };
    return facts;
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}

// ───────────────────────── text with place chips ─────────────────────────

export function PlaceChip({ id }: { id: string }) {
  const lang = useOpsLang();
  const navigate = useNavigate();
  const label = placeLabel(id, lang) ?? id;
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); focusPlace(id); if (!location.pathname.replace(/\/$/, "").endsWith("/ops")) navigate("/ops"); }}
      className="ml-0.5 inline-flex max-w-full items-center gap-1 rounded-md border border-neon/35 bg-neon/[.07] px-1.5 py-px align-baseline text-[0.95em] font-semibold leading-snug text-ink transition-colors hover:border-neon hover:bg-neon/15"
    >
      <i className="h-1.5 w-1.5 shrink-0 rounded-full bg-neon" />
      <span className="truncate">{label}</span>
    </button>
  );
}

export function RichText({ text, className }: { text: string; className?: string }) {
  const parts = text.split(/(\[\[[^\]]+\]\])/g);
  return <span className={className}>{parts.map((p, i) => { const m = p.match(/^\[\[([^\]]+)\]\]$/); return m ? <PlaceChip key={i} id={m[1]!} /> : <span key={i}>{p}</span>; })}</span>;
}

// ───────────────────────── mode badge ─────────────────────────

export function useAssistMode(pulse: Pick<OpsPulse, "feed" | "aiEnabled" | "aiModel">) {
  const t = useT().assist;
  const { status } = useAssistant();
  if (pulse.feed === "sim") return { label: t.modeOffline, hint: t.modeOfflineHint, tone: "warn" as const };
  const model = status ? status.mode === "model" : pulse.aiEnabled;
  if (!model) return { label: t.modeTemplate, hint: t.modeTemplateHint, tone: "muted" as const };
  const name = status?.model ? `${status.provider} · ${status.model}` : pulse.aiModel ?? "AI";
  return { label: status?.mock ? t.modeMock : t.modeModel, hint: t.modeModelHint(name), tone: "neon" as const };
}

export function ModeBadge({ pulse }: { pulse: Pick<OpsPulse, "feed" | "aiEnabled" | "aiModel"> }) {
  const mode = useAssistMode(pulse);
  return (
    <span title={mode.hint} className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-semibold", mode.tone === "neon" ? "border-neon/35 bg-neon/5 text-neon" : mode.tone === "warn" ? "border-warn/40 bg-warn/10 text-warn" : "border-line-strong text-muted")}>
      <i className={cx("h-1.5 w-1.5 rounded-full", mode.tone === "neon" ? "bg-neon" : mode.tone === "warn" ? "bg-warn" : "bg-muted")} />
      {mode.label}
    </span>
  );
}

// ───────────────────────── briefing ─────────────────────────

const sevColor = (s: number) => (s >= 3 ? "bg-crit" : s === 2 ? "bg-hot" : "bg-warn");
const waitColor = (w: number) => (w >= 15 ? "var(--color-crit)" : w >= 8 ? "var(--color-warn)" : "var(--color-ink)");

function BriefingItemView({ item, world, compact }: { item: BriefingItem; world: WorldSnapshot | null; compact?: boolean }) {
  const t = useT().assist;
  const live = world?.facilities.find((f) => f.id === item.placeId);
  const wait = Math.round(live?.waitMin ?? item.waitMin);
  const trend = live?.trend ?? item.trend;
  const waitOf = (id: string, fallback: number) => Math.round(world?.facilities.find((f) => f.id === id)?.waitMin ?? fallback);
  return (
    <li className="rounded-xl border border-line bg-surface-2/50 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <i className={cx("h-2 w-2 shrink-0 rounded-[2px]", sevColor(item.severity))} />
          <PlaceChip id={item.placeId} />
        </div>
        <div className="shrink-0 text-right">
          <span className="font-mono text-[17px] font-semibold tabular-nums" style={{ color: waitColor(wait) }}>{wait}</span>
          <span className="ml-1 text-[11px] text-muted">min · {t.trend[trend]}</span>
        </div>
      </div>
      <p className="mt-2 text-[13px] leading-snug text-ink"><RichText text={item.cause} /></p>
      {!compact && (
        <>
          <p className="mt-1.5 text-[12.5px] leading-snug text-ink-2"><span className="label-mono mr-1.5">{t.next30}</span><RichText text={item.outlook} /></p>
          <p className="mt-1.5 text-[11.5px] leading-snug text-muted">{item.evidence}</p>
          {!!item.nearby.length && (
            <p className="mt-1.5 text-[11.5px] leading-snug text-muted">
              {t.nearby}: {item.nearby.map((n, i) => <span key={n.placeId}>{i > 0 && ", "}<RichText text={`[[${n.placeId}]]`} /> <b className="font-mono text-ink-2">{waitOf(n.placeId, n.waitMin)} min</b></span>)}
            </p>
          )}
        </>
      )}
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className={cx("rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase", item.confidence === "high" ? "bg-neon/10 text-neon" : item.confidence === "medium" ? "bg-warn/10 text-warn" : "bg-crit/10 text-crit")}>{t.sure[item.confidence]}</span>
        <button type="button" onClick={() => openWhy(item.placeId)} className="inline-flex items-center gap-1 text-[12px] font-semibold text-ink-2 underline decoration-line-strong underline-offset-4 hover:text-neon">
          <MessageCircleQuestion size={13} />{t.why}
        </button>
      </div>
    </li>
  );
}

export function BriefingView({ briefing, world, compact = false, max = 3 }: { briefing?: Briefing; world: WorldSnapshot | null; compact?: boolean; max?: number }) {
  const t = useT().assist;
  if (!briefing) return <p className="text-[13px] text-muted">{t.thinking}</p>;
  return (
    <div>
      <p className="text-[14px] font-semibold leading-snug text-ink"><RichText text={briefing.headline} /></p>
      <p className="mt-0.5 font-mono text-[10.5px] text-muted">{t.dataAt(briefing.clock)}</p>
      {!!briefing.items.length && <ul className="mt-2.5 space-y-2">{briefing.items.slice(0, max).map((it) => <BriefingItemView key={it.placeId} item={it} world={world} compact={compact} />)}</ul>}
    </div>
  );
}

// ───────────────────────── conversation ─────────────────────────

function TurnView({ turn }: { turn: Turn }) {
  const t = useT().assist;
  return (
    <div className="space-y-1.5">
      <div className="ml-8 rounded-xl rounded-br-sm bg-surface-3 px-3 py-2 text-[13px] text-ink">{turn.question}</div>
      <div className="mr-4 rounded-xl rounded-bl-sm border border-line bg-surface-2/50 px-3 py-2 text-[13px] leading-relaxed text-ink">
        {turn.text ? <RichText text={turn.text} /> : <span className="inline-flex items-center gap-2 text-muted"><i className="h-1.5 w-1.5 animate-pulse rounded-full bg-neon" />{t.thinking}</span>}
        {!turn.streaming && (turn.clock || turn.fallbackReason) && (
          <div className="mt-1.5 font-mono text-[10px] text-muted">{turn.clock ? t.dataAt(turn.clock) : ""}{turn.fallbackReason ? ` · ${t.fallback[turn.fallbackReason] ?? ""}` : ""}</div>
        )}
      </div>
    </div>
  );
}

export function AssistantPanel({ pulse, variant, onClose }: { pulse: OpsPulse; variant: "dock" | "drawer" | "sheet"; onClose?: () => void }) {
  const t = useT().assist;
  const lang = useOpsLang();
  const a = useAssistant();
  const facts = useFactSheet(pulse.world);
  const [text, setText] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const briefing = a.briefings[lang];
  const suggestions = facts ? suggestedQuestions(facts) : [];
  useEffect(() => { const el = scroller.current; if (el && a.turns.length) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" }); }, [a.turns.length, a.turns.at(-1)?.text]);
  const submit = (e: FormEvent) => { e.preventDefault(); if (!text.trim()) return; ask(text); setText(""); };
  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center gap-2 border-b border-line px-3.5 py-2.5">
        <Sparkles size={15} className="shrink-0 text-neon" />
        <h2 className="truncate whitespace-nowrap text-[14px] font-semibold">{t.name}</h2>
        <ModeBadge pulse={pulse} />
        <div className="ml-auto flex items-center gap-1">
          {!!a.turns.length && <button type="button" onClick={clearTurns} title={t.clear} aria-label={t.clear} className="rounded-md p-1.5 text-muted hover:text-ink"><Trash2 size={14} /></button>}
          {variant === "dock"
            ? <button type="button" onClick={() => setDocked(false)} title={t.collapse} aria-label={t.collapse} className="rounded-md p-1.5 text-muted hover:text-ink"><ChevronsRight size={16} /></button>
            : <button type="button" onClick={onClose} title={t.close} aria-label={t.close} className="rounded-md p-1.5 text-muted hover:text-ink"><X size={16} /></button>}
        </div>
      </header>
      <div ref={scroller} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
        <BriefingView briefing={briefing} world={pulse.world} />
        <div>
          <div className="label-mono mb-1.5">{t.suggested}</div>
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((s) => (
              <button key={s.label} type="button" onClick={() => ask("", s.preset)} className="rounded-full border border-line-strong bg-surface-2/40 px-2.5 py-1 text-left text-[12px] text-ink-2 transition-colors hover:border-neon/60 hover:text-ink">{s.label}</button>
            ))}
          </div>
        </div>
        {a.turns.map((turn) => <TurnView key={turn.id} turn={turn} />)}
      </div>
      <form onSubmit={submit} className="shrink-0 border-t border-line p-2.5">
        <div className="flex items-center gap-2 rounded-xl border border-line-strong bg-surface-2/60 px-2.5 focus-within:border-neon/60">
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={t.placeholder} aria-label={t.placeholder} className="h-10 min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-muted" />
          <button type="submit" disabled={!text.trim()} aria-label={t.send} className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-neon text-on-neon transition disabled:opacity-30"><ArrowUp size={15} /></button>
        </div>
        <p className="mt-1.5 px-0.5 text-[10.5px] leading-snug text-muted">{t.disclaimer}</p>
      </form>
    </div>
  );
}

// ───────────────────────── chrome: drawer (desktop), sheet (mobile), launchers ─────────────────────────

export function AssistantOverlays({ pulse, onLive }: { pulse: OpsPulse; onLive: boolean }) {
  const t = useT().assist;
  const a = useAssistant();
  const reduce = useReducedMotion();
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => { const mq = window.matchMedia("(min-width: 1024px)"); const on = () => setWide(mq.matches); mq.addEventListener("change", on); return () => mq.removeEventListener("change", on); }, []);
  // desktop Live shows the docked panel instead of the drawer
  const showDrawer = a.open && wide && !(onLive && a.docked);
  const showSheet = a.open && !wide;
  return (
    <>
      {!wide && !a.open && (
        <button type="button" onClick={() => setOpen(true)} className="fixed bottom-[calc(76px+env(safe-area-inset-bottom))] right-3 z-40 inline-flex items-center gap-2 rounded-full bg-neon px-4 py-2.5 text-[13px] font-bold text-on-neon shadow-[0_8px_30px_-8px_var(--color-neon)]">
          <Sparkles size={15} />{t.ask}
        </button>
      )}
      <AnimatePresence>
        {showDrawer && (
          <motion.aside key="drawer" initial={reduce ? false : { x: 420, opacity: .4 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 420, opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 38 }}
            className="glass fixed bottom-0 right-0 top-14 z-40 w-[380px] border-l border-line shadow-2xl">
            <AssistantPanel pulse={pulse} variant="drawer" onClose={() => setOpen(false)} />
          </motion.aside>
        )}
        {showSheet && (
          <>
            <motion.div key="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} className="fixed inset-0 z-40 bg-black/50" />
            <motion.div key="sheet" initial={reduce ? false : { y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", stiffness: 380, damping: 40 }}
              className="fixed inset-x-0 bottom-0 z-50 h-[85dvh] rounded-t-2xl border-t border-line-strong bg-surface pb-[env(safe-area-inset-bottom)] shadow-2xl">
              <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-line-strong" />
              <div className="h-[calc(100%-12px)]"><AssistantPanel pulse={pulse} variant="sheet" onClose={() => setOpen(false)} /></div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

/** Top-bar button: on desktop Live it docks / undocks the panel; elsewhere it opens the drawer. */
export function AssistantButton({ onLive, children }: { onLive: boolean; children?: ReactNode }) {
  const t = useT().assist;
  const a = useAssistant();
  const active = onLive && window.matchMedia("(min-width: 1024px)").matches ? a.docked : a.open;
  const toggle = () => { if (onLive && window.matchMedia("(min-width: 1024px)").matches) setDocked(!a.docked); else setOpen(!a.open); };
  return (
    <button type="button" onClick={toggle} title={t.open} aria-pressed={active} className={cx("hidden h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors lg:inline-flex", active ? "border-neon/60 bg-neon/10 text-neon" : "border-line-strong bg-surface/60 text-ink-2 hover:text-ink")}>
      <Sparkles size={14} />{children ?? t.expand}
    </button>
  );
}

/** Hotkey A: same as the top-bar button. */
export function useAssistantHotkey(onLive: boolean) {
  const a = useAssistant();
  const ref = useRef({ onLive, a });
  ref.current = { onLive, a };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "a" || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) return;
      const { onLive: live, a: st } = ref.current;
      if (live && window.matchMedia("(min-width: 1024px)").matches) setDocked(!st.docked); else setOpen(!st.open);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
}

export type { OpsLang };
