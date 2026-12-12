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

function PhoneFrame({ scale }: { scale: number }) {
  return (
    <div style={{ width: FRAME_W * scale, height: FRAME_H * scale }} className="shrink-0">
      <div style={{ width: FRAME_W, height: FRAME_H, transform: `scale(${scale})`, transformOrigin: "top left" }} className="relative rounded-[52px] border-2 border-surface-3 bg-black shadow-xl">
        <div className="absolute inset-x-0 top-0 flex items-center justify-center" style={{ height: BEZEL_TOP }}>
          <span className="h-[18px] w-[104px] rounded-full bg-surface-2" />
          <span className="absolute left-[calc(50%+34px)] h-[8px] w-[8px] rounded-full bg-surface-3" />
        </div>
        <iframe title="Previzualizare aplicația Pulse" src="/p?mock=1" className="absolute border-0 bg-bg" style={{ left: BEZEL_SIDE, top: BEZEL_TOP, width: SCREEN_W, height: SCREEN_H, borderRadius: 30 }} />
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
          <span className="label-mono">regie demo</span>
          <h1 className="h-section mt-1 text-[19px]">Ce vede juriul acum</h1>
        </div>
        {close && <button onClick={close} aria-label="Închide" className="text-muted hover:text-ink"><X size={18} /></button>}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {key("E", "Termină setul", w.nextWave?.artist ?? "următorul set", () => run({ type: "end_set_now" }, `Set încheiat: ${artist}`), "primary")}
        {key("Q", "Întreabă juriul", `${w.stats.humanDevices} telefoane conectate`, () => run({ type: "fire_question" }, "Întrebare trimisă tuturor juraților"))}
        {key("W", wifiDown ? "Repornește Wi-Fi" : "Taie Wi-Fi", wifiDown ? "acum: feed simulat" : "trece pe feed simulat", () => run({ type: "wifi_down", down: !wifiDown }, wifiDown ? "Wi-Fi reconectat" : "Wi-Fi picat · SIM activ"))}
        {key("R", "Resetează", "înapoi la 20:05", () => { if (window.confirm("Resetezi demo-ul la ora 20:05?")) run({ type: "reset" }, "Demo resetat"); }, "danger")}
      </div>
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3">
        <div className="flex items-center gap-2">
          <span className="label-mono">viteză</span>
          <div className="flex overflow-hidden rounded-md border border-line-strong">
            {[1, 10, 30, 60].map((s) => (
              <button key={s} onClick={() => run({ type: "set_speed", speed: s }, `Viteză ×${s}`)} className={cx("px-2.5 py-1.5 font-mono text-[11px] transition-colors", w.clock.speed === s ? "bg-ink text-bg" : "text-ink-2 hover:text-ink")}>
                ×{s}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-3 text-[12px]">
          <button className="flex items-center gap-1 text-ink-2 hover:text-ink" onClick={() => run({ type: "pause", paused: !w.clock.paused }, w.clock.paused ? "Ceas reluat" : "Ceas oprit")}>
            {w.clock.paused ? <Play size={13} /> : <Pause size={13} />}
            {w.clock.paused ? "Continuă" : "Pauză"}
          </button>
          <button className="text-ink-2 underline decoration-line-strong underline-offset-4 hover:text-ink" onClick={() => run({ type: "jump", t: 245 }, "Salt înainte de headliner")}>
            sari la headliner
          </button>
        </div>
      </div>
    </Card>
  );

  const eventLog = (limit: number) => (
    <Card className="flex min-h-0 flex-1 flex-col p-3.5">
      <div className="flex items-center justify-between">
        <h2 className="h-section">Jurnal acțiuni</h2>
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
            <p className="py-2 text-xs text-muted">Gol. Începe cu E.</p>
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
            <Eyebrow>Raportări / min</Eyebrow>
            <div className="mt-1 whitespace-nowrap font-mono text-[20px] font-semibold leading-none tabular-nums">
              <CountUp value={w.stats.reportsPerMin} />
            </div>
            <span className="mt-1.5 block truncate font-mono text-[10.5px] text-muted">{w.stats.validatedPct.toFixed(0)}% validat</span>
          </div>
          <div className="px-3.5">
            <Eyebrow>Așteptare max</Eyebrow>
            <div className="mt-1 whitespace-nowrap font-mono text-[20px] font-semibold leading-none tabular-nums">
              <CountUp value={maxWait} format="min" />
            </div>
            <span className="mt-1.5 block truncate font-mono text-[10.5px] text-muted">{Math.round(w.stats.medianResolveMin)}m mediană</span>
          </div>
          <div className="px-3.5">
            <Eyebrow>Jurați conectați</Eyebrow>
            <div className="mt-1 whitespace-nowrap font-mono text-[20px] font-semibold leading-none tabular-nums">
              <CountUp value={w.stats.humanDevices} />
            </div>
            <span className="mt-1.5 block truncate font-mono text-[10.5px] text-muted">{w.stats.activeDevices.toLocaleString("ro-RO")} total</span>
          </div>
        </div>

  );
  const feed = (
        <Card className="flex min-h-0 flex-1 flex-col p-3.5">
          <div className="flex items-center justify-between border-b border-line pb-2.5">
            <h2 className="h-section">Feed live</h2>
            <span className="flex items-center gap-1.5 font-mono text-[10.5px] text-neon">
              <Activity size={12} /> {w.feed.toUpperCase()}
            </span>
          </div>
          <div className="mt-1 min-h-0 flex-1 overflow-y-auto">
            {w.recentFeed.slice(0, 24).map((x, i) => (
              // report ids can repeat once the engine trims old reports, so the position is part of the key
              <div key={`${x.id}-${i}`} className="flex gap-2 border-b border-line py-2 text-xs leading-4">
                <span className="shrink-0 font-mono text-muted">{formatClock(x.at)} ·</span>
                <span className="min-w-0 truncate text-ink-2">{x.text}</span>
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
          <Eyebrow>Telefon · /p</Eyebrow>
          <span className="font-mono text-[10.5px] text-muted">date simulate</span>
        </div>
        <PhoneFrame scale={scale} />
      </Card>

      <div className="flex min-h-0 flex-col gap-3">
        {stats}
        {feed}
      </div>
    </div>
  );
}
