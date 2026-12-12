import { LINEUP } from "@shared/venue";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Activity, Pause, Play, X } from "lucide-react";
import type { DemoAction } from "@shared/types";
import { formatClock } from "@shared/time";
import { useOpsPulse } from "../data";
import { Card, cx, Eyebrow } from "../kit/primitives";
import { CountUp } from "../kit/CountUp";
import { publishDemoLog, useDemoLog } from "../kit/demoHotkeys";
import { locale, useOpsLang, useT } from "../i18n";
import { useAssistant } from "../assist/store";

const L = {
  ro: { phone: "Previzualizare aplicația Pulse", desk: "regie demo", title: "Ce vede juriul acum", close: "Închide", end: "Termină setul", nextSet: "următorul set", ended: (a: string) => `Set încheiat: ${a}`,
    ask: "Întreabă juriul", phones: (n: number) => `${n} telefoane conectate`, asked: "Întrebare trimisă tuturor juraților", wifiOn: "Repornește Wi-Fi", wifiOff: "Taie Wi-Fi", simNow: "acum: feed simulat", toSim: "trece pe feed simulat", wifiBack: "Wi-Fi reconectat", wifiDown: "Wi-Fi picat · SIM activ",
    reset: "Resetează", resetMeta: "înapoi la 20:05", resetAsk: "Resetezi demo-ul la ora 20:05?", resetDone: "Demo resetat", speed: "viteză", speedLog: (n: number) => `Viteză ×${n}`, resumed: "Ceas reluat", paused: "Ceas oprit", resume: "Continuă", pause: "Pauză", jumpLog: "Salt înainte de headliner", jump: "sari la headliner",
    log: "Jurnal acțiuni", empty: "Gol. Începe cu E.", rpm: "Raportări / min", validated: (n: string) => `${n}% validat`, maxWait: "Așteptare max", median: (n: number) => `${n}m mediană`, jurors: "Jurați conectați", total: (n: string) => `${n} total`, feed: "Feed live", phoneTitle: "Telefon · /p", simData: "date simulate",
    ai: "asistent", aiOff: "șabloane RO/EN, fără cheie API", aiMock: "model de test (AI_MOCK)", calls: (n: number) => `${n} ${n === 1 ? "apel" : "apeluri"}`, tokens: "tokeni", rejects: (n: number) => `${n} respinse de filtru`, today: "de la pornirea serverului" },
  en: { phone: "Pulse app preview", desk: "demo desk", title: "What the jury sees now", close: "Close", end: "End the set", nextSet: "next set", ended: (a: string) => `Set ended: ${a}`,
    ask: "Ask the jury", phones: (n: number) => `${n} phones connected`, asked: "Question sent to every juror", wifiOn: "Restore Wi-Fi", wifiOff: "Cut Wi-Fi", simNow: "now: simulated feed", toSim: "switches to simulated feed", wifiBack: "Wi-Fi back", wifiDown: "Wi-Fi down · SIM on",
    reset: "Reset", resetMeta: "back to 20:05", resetAsk: "Reset the demo to 20:05?", resetDone: "Demo reset", speed: "speed", speedLog: (n: number) => `Speed ×${n}`, resumed: "Clock resumed", paused: "Clock paused", resume: "Resume", pause: "Pause", jumpLog: "Jump to before the headliner", jump: "jump to headliner",
    log: "Action log", empty: "Empty. Start with E.", rpm: "Reports / min", validated: (n: string) => `${n}% validated`, maxWait: "Max wait", median: (n: number) => `${n}m median`, jurors: "Jurors connected", total: (n: string) => `${n} total`, feed: "Live feed", phoneTitle: "Phone · /p", simData: "simulated data",
    ai: "assistant", aiOff: "RO/EN templates, no API key", aiMock: "test model (AI_MOCK)", calls: (n: number) => `${n} ${n === 1 ? "call" : "calls"}`, tokens: "tokens", rejects: (n: number) => `${n} rejected by the guard`, today: "since the server started" },
};
const kTokens = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

// phone frame: 390x844 screen, ~34px top bezel (status-bar band with the notch), 10px side bezel, 14px chin
const SCREEN_W = 390, SCREEN_H = 844, BEZEL_TOP = 34, BEZEL_SIDE = 10, BEZEL_BOTTOM = 14;
const FRAME_W = SCREEN_W + BEZEL_SIDE * 2, FRAME_H = SCREEN_H + BEZEL_TOP + BEZEL_BOTTOM;
const SHELL_CHROME_Y = 128;

function useViewport() {
  const read = () => ({ h: window.innerHeight, w: window.innerWidth });
  const [vp, setVp] = useState(read);
  useEffect(() => { const on = () => setVp(read()); window.addEventListener("resize", on); return () => window.removeEventListener("resize", on); }, []);
  return vp;
}

function PhoneFrame({ scale, title }: { scale: number; title: string }) {
  return (
    <div style={{ width: FRAME_W * scale, height: FRAME_H * scale }} className="shrink-0">
      <div style={{ width: FRAME_W, height: FRAME_H, transform: `scale(${scale})`, transformOrigin: "top left" }} className="relative rounded-[52px] border-2 border-surface-3 bg-black shadow-xl">
        <div className="absolute inset-x-0 top-0 flex items-center justify-center" style={{ height: BEZEL_TOP }}>
          <span className="h-[18px] w-[104px] rounded-full bg-surface-2" />
          <span className="absolute left-[calc(50%+34px)] h-[8px] w-[8px] rounded-full bg-surface-3" />
        </div>
        <iframe title={title} src="/p?mock=1" className="absolute border-0 bg-bg" style={{ left: BEZEL_SIDE, top: BEZEL_TOP, width: SCREEN_W, height: SCREEN_H, borderRadius: 30 }} />
        <span className="absolute bottom-[4px] left-1/2 h-[4px] w-[120px] -translate-x-1/2 rounded-full bg-surface-3" />
      </div>
    </div>
  );
}

export function DemoPanel({ pulse, close }: { pulse: ReturnType<typeof useOpsPulse>; close?: () => void }) {
  const w = pulse.world!;
  const reduce = useReducedMotion();
  const vp = useViewport();
  const log = useDemoLog();
  const [flash, setFlash] = useState("");
  const lang = useOpsLang();
  const t = L[lang];
  const report = useT().live.report;
  const feedLine = (txt: string) => { const m = txt.match(/^Raport (\w) la (.+)$/); return m ? report(m[1]!, m[2]!) : txt; };
  const status = useAssistant().status;
  const maxWait = Math.max(0, ...w.facilities.map((f) => f.waitMin));
  const artist = w.nextWave?.artist ?? (LINEUP.find((s) => s.id === "m2")?.artist ?? "");

  const run = useCallback((action: DemoAction, label: string) => {
    pulse.demo(action);
    publishDemoLog(formatClock(w.clock.t), label);
  }, [pulse, w.clock.t]);

  const lastId = log[0]?.id, lastLabel = log[0]?.label;
  useEffect(() => {
    if (lastId === undefined) return;
    setFlash(lastLabel ?? "");
    const t = window.setTimeout(() => setFlash(""), 500);
    return () => window.clearTimeout(t);
  }, [lastId, lastLabel]);

  // Hardware-style keys: the letter is the hero (it is what the presenter actually presses), label + context under it.
  const key = (k: string, label: string, meta: string, onClick: () => void, tone: "primary" | "normal" | "danger" = "normal") => (
    <motion.button
      whileTap={reduce ? undefined : { y: 1 }}
      onClick={onClick}
      className={cx("group relative flex h-[104px] flex-col justify-between rounded-md border p-3 text-left transition-colors", flash === label ? "border-neon bg-neon/[.06]" : "border-line-strong bg-bg hover:border-ink-2")}
    >
      <span className={cx("font-mono text-[30px] font-semibold leading-none", tone === "primary" ? "text-neon" : tone === "danger" ? "text-crit" : "text-ink")}>{k}</span>
      <span>
        <span className="block text-[13px] font-semibold leading-tight text-ink">{label}</span>
        <span className="mt-0.5 block truncate font-mono text-[10.5px] text-muted">{meta}</span>
      </span>
    </motion.button>
  );

  const wifiDown = w.feed === "sim";
  const controls = (
    <Card className="p-4">
      <div className="flex items-start justify-between">
        <div>
          <span className="label-mono">{t.desk}</span>
          <h1 className="h-section mt-1 text-[19px]">{t.title}</h1>
        </div>
        {close && <button onClick={close} aria-label={t.close} className="text-muted hover:text-ink"><X size={18} /></button>}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {key("E", t.end, w.nextWave?.artist ?? t.nextSet, () => run({ type: "end_set_now" }, t.ended(artist)), "primary")}
        {key("Q", t.ask, t.phones(w.stats.humanDevices), () => run({ type: "fire_question" }, t.asked))}
        {key("W", wifiDown ? t.wifiOn : t.wifiOff, wifiDown ? t.simNow : t.toSim, () => run({ type: "wifi_down", down: !wifiDown }, wifiDown ? t.wifiBack : t.wifiDown))}
        {key("R", t.reset, t.resetMeta, () => { if (window.confirm(t.resetAsk)) run({ type: "reset" }, t.resetDone); }, "danger")}
      </div>
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3">
        <div className="flex items-center gap-2">
          <span className="label-mono">{t.speed}</span>
          <div className="flex overflow-hidden rounded-md border border-line-strong">
            {[1, 3, 10, 30].map((s) => (
              <button key={s} onClick={() => run({ type: "set_speed", speed: s }, t.speedLog(s))} className={cx("px-2.5 py-1.5 font-mono text-[11px] transition-colors", w.clock.speed === s ? "bg-ink text-bg" : "text-ink-2 hover:text-ink")}>
                ×{s}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-3 text-[12px]">
          <button className="flex items-center gap-1 text-ink-2 hover:text-ink" onClick={() => run({ type: "pause", paused: !w.clock.paused }, w.clock.paused ? t.resumed : t.paused)}>
            {w.clock.paused ? <Play size={13} /> : <Pause size={13} />}
            {w.clock.paused ? t.resume : t.pause}
          </button>
          <button className="text-ink-2 underline decoration-line-strong underline-offset-4 hover:text-ink" onClick={() => run({ type: "jump", t: 245 }, t.jumpLog)}>
            {t.jump}
          </button>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-line pt-3 font-mono text-[10.5px] text-muted">
        <span className="label-mono">{t.ai}</span>
        {status?.mode === "model" ? (
          <>
            <span className="text-ink">{status.mock ? t.aiMock : status.model}</span>
            <span>{t.calls(status.calls)}</span>
            <span>{kTokens(status.tokensIn + status.tokensOut)} {t.tokens}</span>
            <span>${status.costUsd.toFixed(status.costUsd < 1 ? 4 : 2)}</span>
            <span className={status.guardRejects ? "text-warn" : undefined}>{t.rejects(status.guardRejects)}</span>
            <span>· {t.today}</span>
          </>
        ) : (
          <span>{t.aiOff}</span>
        )}
      </div>
    </Card>
  );

  const eventLog = (limit: number) => (
    <Card className="flex min-h-0 flex-1 flex-col p-3.5">
      <div className="flex items-center justify-between">
        <h2 className="h-section">{t.log}</h2>
        <span className="font-mono text-[10.5px] text-muted">{log.length}</span>
      </div>
      <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
        <AnimatePresence initial={false}>
          {log.length ? (
            log.slice(0, limit).map((x) => (
              <motion.div key={x.id} initial={reduce ? false : { opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex gap-2 border-b border-line py-1.5 text-xs leading-4">
                <span className="font-mono text-muted">{x.time} ·</span>
                <span>{x.label}</span>
              </motion.div>
            ))
          ) : (
            <p className="py-2 text-xs text-muted">{t.empty}</p>
          )}
        </AnimatePresence>
      </div>
    </Card>
  );

  if (close) return <div className="flex flex-col gap-3">{controls}<div className="flex max-h-44">{eventLog(3)}</div></div>;

  const panelH = Math.max(580, vp.h - SHELL_CHROME_Y);
  const scale = Math.min(1, (panelH - 24 - 40) / FRAME_H);

  const stats = (
        <div className="grid grid-cols-3 divide-x divide-line panel rounded-xl border border-line py-3">
          <div className="px-3.5">
            <Eyebrow>{t.rpm}</Eyebrow>
            <div className="mt-1 whitespace-nowrap font-mono text-[20px] font-semibold leading-none tabular-nums">
              <CountUp value={w.stats.reportsPerMin} />
            </div>
            <span className="mt-1.5 block truncate font-mono text-[10.5px] text-muted">{t.validated(w.stats.validatedPct.toFixed(0))}</span>
          </div>
          <div className="px-3.5">
            <Eyebrow>{t.maxWait}</Eyebrow>
            <div className="mt-1 whitespace-nowrap font-mono text-[20px] font-semibold leading-none tabular-nums">
              <CountUp value={maxWait} format="min" />
            </div>
            <span className="mt-1.5 block truncate font-mono text-[10.5px] text-muted">{t.median(Math.round(w.stats.medianResolveMin))}</span>
          </div>
          <div className="px-3.5">
            <Eyebrow>{t.jurors}</Eyebrow>
            <div className="mt-1 whitespace-nowrap font-mono text-[20px] font-semibold leading-none tabular-nums">
              <CountUp value={w.stats.humanDevices} />
            </div>
            <span className="mt-1.5 block truncate font-mono text-[10.5px] text-muted">{t.total(w.stats.activeDevices.toLocaleString(locale(lang)))}</span>
          </div>
        </div>

  );
  const feed = (
        <Card className="flex min-h-0 flex-1 flex-col p-3.5">
          <div className="flex items-center justify-between border-b border-line pb-2.5">
            <h2 className="h-section">{t.feed}</h2>
            <span className="flex items-center gap-1.5 font-mono text-[10.5px] text-neon">
              <Activity size={12} /> {w.feed.toUpperCase()}
            </span>
          </div>
          <div className="mt-1 min-h-0 flex-1 overflow-y-auto">
            {w.recentFeed.slice(0, 24).map((x, i) => (
              // report ids can repeat once the engine trims old reports, so the position is part of the key
              <div key={`${x.id}-${i}`} className="flex gap-2 border-b border-line py-2 text-xs leading-4">
                <span className="shrink-0 font-mono text-muted">{formatClock(x.at)} ·</span>
                <span className="min-w-0 truncate text-ink-2">{feedLine(x.text)}</span>
              </div>
            ))}
          </div>
        </Card>
  );

  // Phones and small tablets: stack the controls, stats and feeds; the phone preview is skipped (you are on one).
  if (vp.w < 1024) return (
    <div className="flex flex-col gap-3 pb-4">
      {controls}
      {stats}
      <div className="flex max-h-72">{eventLog(8)}</div>
      <div className="flex h-[420px]">{feed}</div>
    </div>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1.15fr)] gap-4" style={{ height: panelH }}>
      <div className="flex min-h-0 flex-col gap-3">
        {controls}
        {eventLog(16)}
      </div>

      <Card className="flex min-h-0 flex-col items-center p-3">
        <div className="mb-2 flex w-full items-baseline justify-between gap-6">
          <Eyebrow>{t.phoneTitle}</Eyebrow>
          <span className="font-mono text-[10.5px] text-muted">{t.simData}</span>
        </div>
        <PhoneFrame scale={scale} title={t.phone} />
      </Card>

      <div className="flex min-h-0 flex-col gap-3">
        {stats}
        {feed}
      </div>
    </div>
  );
}
