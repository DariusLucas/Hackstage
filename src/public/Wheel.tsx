import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowLeft,
  CheckCircle2,
  Disc3,
  QrCode,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { formatClock } from "@shared/time";
import { wheelProgress } from "@shared/engine/wheel";
import type { Lang, Prize, SpinResult } from "@shared/types";
import type { PublicPulse } from "@/lib/usePublicPulse";
import { BorderBeam } from "@/components/magicui/border-beam";
import { ShimmerButton } from "@/components/magicui/shimmer-button";
import {
  ArcadeWheel,
  FALLBACK_PLACEHOLDER_PRIZES,
  SvgPrizeGlyph,
  fireWinConfetti,
  tierCopyKey,
  wheelSliceLabel,
  type ArcadeWheelHandle,
  type ArcadeWheelPrize,
  type WheelPhase,
} from "@/ui/ArcadeWheel";
import { t } from "./i18n";
import {
  getWheelMuted,
  playCharge,
  playWinFanfare,
  setWheelMuted,
  unlockWheelAudio,
} from "./wheelAudio";
import { TIER_STYLE, getPrizeIcon, getPrizeTier, sliceIndexAtAngle, type PrizeTier } from "./wheelConfig";

interface SpinJob {
  runId: number;
  startAngle: number;
  targetIdx: number;
  snapshot: ArcadeWheelPrize[];
  prize: Pick<Prize, "id" | "name">;
  spin: SpinResult;
  winTier: PrizeTier;
}

const FLOATING_SPARKS = Array.from({ length: 18 }, (_, i) => ({
  id: i,
  left: `${5 + ((i * 19) % 90)}%`,
  top: `${58 + ((i * 13) % 34)}%`,
  size: 4 + (i % 4) * 2,
  delay: `${(i % 6) * 0.35}s`,
  duration: `${2.1 + (i % 4) * 0.45}s`,
}));

function spinErrorMessage(lang: Lang, reason: string): string {
  if (reason === "wheel_disabled") return t(lang, "wheelErrDisabled");
  if (reason === "codes_paused") return t(lang, "wheelErrCodesPaused");
  if (reason === "codes_exhausted") return t(lang, "wheelErrCodesExhausted");
  if (reason === "daily_cap") return t(lang, "wheelErrDailyCap");
  if (reason === "locked") return t(lang, "wheelErrLocked");
  return t(lang, "wheelErrGeneric");
}

function LootRevealCard({
  lang,
  prize,
  liveSpin,
  tier,
  canSpinAgain,
  onSpinAgain,
  onClose,
}: {
  lang: Lang;
  prize: Pick<Prize, "id" | "name">;
  liveSpin: SpinResult;
  tier: PrizeTier;
  canSpinAgain: boolean;
  onSpinAgain: () => void;
  onClose: () => void;
}) {
  const reduce = useReducedMotion();
  const style = TIER_STYLE[tier];
  const icon = getPrizeIcon(prize.id);

  return (
    <motion.section
      initial={reduce ? { opacity: 0 } : { rotateY: -90, scale: 0.78, opacity: 0 }}
      animate={{ rotateY: 0, scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 205, damping: 19 }}
      className="relative w-full max-w-sm overflow-hidden rounded-3xl border bg-surface p-5 text-center"
      style={{
        borderColor: style.accent,
        boxShadow: `0 0 68px -16px ${style.glow}`,
      }}
    >
      {!reduce && (
        <BorderBeam size={130} duration={3.4} colorFrom={style.gradFrom} colorTo={style.gradTo} borderWidth={2.5} />
      )}
      <button
        onClick={onClose}
        className="absolute right-2 top-2 grid h-12 w-12 place-items-center text-muted hover:text-ink"
        aria-label={t(lang, "close")}
      >
        <X />
      </button>

      <div className="mt-1 flex justify-center">
        <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-[11px] font-extrabold tracking-widest ${style.badgeCls}`}>
          <Sparkles size={12} />
          {t(lang, tierCopyKey(tier))}
        </span>
      </div>

      <div
        className="mx-auto mt-3 grid h-14 w-14 place-items-center rounded-2xl border shadow-inner"
        style={{
          borderColor: style.accent,
          background: `linear-gradient(145deg, ${style.gradFrom}, ${style.gradTo})`,
          boxShadow: `0 0 26px -6px ${style.glow}`,
        }}
      >
        <svg width="28" height="28" viewBox="-12 -12 24 24" aria-hidden>
          <SvgPrizeGlyph kind={icon} stroke={style.text} />
        </svg>
      </div>

      <p className="mt-3 text-[12px] font-semibold uppercase tracking-wider text-muted">{t(lang, "result")}</p>
      <h2 className="display mt-1 py-0.5 text-4xl" style={{ lineHeight: 1.15 }}>
        {prize.name[lang]}
      </h2>

      <p className="mt-3 text-xs text-muted">{t(lang, "token")}</p>
      <div
        className="mt-1 rounded-md border border-dashed p-3 font-mono text-xl font-bold tracking-widest"
        style={{ borderColor: style.accent, color: style.accent }}
      >
        {liveSpin.token}
      </div>

      <div className="mx-auto mt-4 inline-block rounded-md bg-white p-2">
        <QRCodeSVG value={liveSpin.token} size={156} bgColor="white" fgColor="var(--color-bg)" />
      </div>

      {liveSpin.revoked ? (
        <p className="mt-3 rounded-xl border border-crit/40 bg-crit/15 px-3 py-2 text-sm font-bold text-crit">
          {t(lang, "codeRevoked")}
        </p>
      ) : liveSpin.redeemedAt !== undefined ? (
        <p className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-ok/40 bg-ok/15 px-3 py-2 text-sm font-bold text-ok">
          <CheckCircle2 size={16} />
          {t(lang, "codeRedeemedAt", { time: formatClock(liveSpin.redeemedAt) })}
        </p>
      ) : (
        <p className="mt-3 text-sm text-ink-2">{t(lang, "redeem")}</p>
      )}

      {canSpinAgain && (
        <button
          type="button"
          onClick={onSpinAgain}
          className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-neon bg-neon/15 font-extrabold text-neon transition hover:bg-neon/25"
        >
          <Disc3 size={18} />
          {t(lang, "spinAgain")}
        </button>
      )}
      <button onClick={onClose} className="mt-2.5 min-h-12 w-full rounded-xl bg-neon font-bold text-on-neon transition hover:bg-neon-soft">
        OK
      </button>
    </motion.section>
  );
}

export default function Wheel({ lang, pulse, onOdds }: { lang: Lang; pulse: PublicPulse; onOdds: () => void }) {
  const reduce = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState<boolean>(() => getWheelMuted());
  const [inlineActiveSliceIdx, setInlineActiveSliceIdx] = useState(0);
  const [inlinePhase, setInlinePhase] = useState<WheelPhase>("idle");

  // Fullscreen dopamine cinema overlay state
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [activeJob, setActiveJob] = useState<SpinJob | null>(null);
  const [fsPhase, setFsPhase] = useState<WheelPhase>("idle");
  const [fsActiveSliceIdx, setFsActiveSliceIdx] = useState(0);
  const [fsShockwaveKey, setFsShockwaveKey] = useState(0);
  const [impactKey, setImpactKey] = useState(0);
  const [impactFlashKey, setImpactFlashKey] = useState(0);
  const [fsRevealOpen, setFsRevealOpen] = useState(false);

  const [result, setResult] = useState<{ prize: Pick<Prize, "id" | "name">; spin: SpinResult } | null>(null);
  const [notice, setNotice] = useState("");

  const livePrizes = useMemo(
    () => pulse.state?.wheelOdds?.filter((p) => p.available).map((p) => ({ id: p.prizeId, name: p.name, pct: p.pct })) ?? [],
    [pulse.state?.wheelOdds],
  );
  const [frozenPrizes, setFrozenPrizes] = useState<ArcadeWheelPrize[] | null>(null);
  const displayPrizes = (frozenPrizes ?? livePrizes).length > 0 ? (frozenPrizes ?? livePrizes) : FALLBACK_PLACEHOLDER_PRIZES;

  const inlineWheelRef = useRef<ArcadeWheelHandle | null>(null);
  const fsWheelRef = useRef<ArcadeWheelHandle | null>(null);
  const runSeqRef = useRef(0);
  const revealTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      window.clearTimeout(revealTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!fullscreenOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [fullscreenOpen]);

  // Run the fullscreen physics spin as soon as activeJob mounts inside the portal.
  useEffect(() => {
    if (!fullscreenOpen || !activeJob) return;
    const wheel = fsWheelRef.current;
    if (!wheel) return;

    setFsPhase("spinning");
    const durationMs = reduce ? 0 : 5400;
    wheel.spinTo(activeJob.targetIdx, {
      durationMs,
      onComplete: (finalDeg) => {
        inlineWheelRef.current?.setAngle(finalDeg);
        setFsPhase("won");
        setFsActiveSliceIdx(activeJob.targetIdx);
        setFsShockwaveKey((k) => k + 1);
        setImpactKey((k) => k + 1);
        if (!reduce) setImpactFlashKey((k) => k + 1);
        playWinFanfare(activeJob.winTier);
        navigator.vibrate?.([30, 40, 30, 50, 70]);
        fireWinConfetti(activeJob.winTier, reduce);

        window.clearTimeout(revealTimerRef.current);
        revealTimerRef.current = window.setTimeout(
          () => {
            setResult({ prize: activeJob.prize, spin: activeJob.spin });
            setFsRevealOpen(true);
            setBusy(false);
            setFrozenPrizes(null);
          },
          reduce ? 90 : 750,
        );
      },
    });
  }, [fullscreenOpen, activeJob?.runId]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setWheelMuted(next);
    if (!next) unlockWheelAudio();
  };

  const spin = async () => {
    if (busy) return;
    unlockWheelAudio();
    setBusy(true);
    setNotice("");
    const snapshot = livePrizes.length > 0 ? livePrizes : FALLBACK_PLACEHOLDER_PRIZES;
    setFrozenPrizes(snapshot);

    const response = await pulse.spin();
    if (!response.ok) {
      setNotice(spinErrorMessage(lang, response.reason));
      setBusy(false);
      setFrozenPrizes(null);
      if (fullscreenOpen) {
        setFullscreenOpen(false);
        setActiveJob(null);
        setFsRevealOpen(false);
      }
      return;
    }

    const startAngle = fullscreenOpen
      ? (fsWheelRef.current?.getAngle() ?? inlineWheelRef.current?.getAngle() ?? 0)
      : (inlineWheelRef.current?.getAngle() ?? 0);
    const foundIdx = snapshot.findIndex((p) => p.id === response.prize.id);
    const targetIdx = foundIdx >= 0 ? foundIdx : 0;
    const targetItem = snapshot[targetIdx]!;
    const winTier = getPrizeTier(targetItem);

    window.clearTimeout(revealTimerRef.current);
    setInlinePhase("idle");
    setResult(null);
    setFsRevealOpen(false);
    setFsPhase("spinning");
    setFsShockwaveKey(0);
    setFsActiveSliceIdx(sliceIndexAtAngle(startAngle, snapshot.length));

    const runId = ++runSeqRef.current;
    setActiveJob({ runId, startAngle, targetIdx, snapshot, prize: response.prize, spin: response.result, winTier });
    setFullscreenOpen(true);
    playCharge();
  };

  const close = () => {
    window.clearTimeout(revealTimerRef.current);
    setResult(null);
    setFullscreenOpen(false);
    setFsRevealOpen(false);
    setFsPhase("idle");
    setActiveJob(null);
    setBusy(false);
    setFrozenPrizes(null);
    setInlinePhase("idle");
  };

  const me = pulse.state?.me;
  const spins = me?.spinsAvailable ?? 0;
  const reports = me?.validatedReports ?? 0;
  const wheelMeta = pulse.state?.wheelMeta ?? { enabled: true, thresholds: [5, 10] as [number, number], spinsPerDayCap: 2 };
  const codesPaused = wheelMeta.codeGenerationEnabled === false;
  const maxCodesTotal = wheelMeta.maxCodesTotal ?? 0;
  const codesRemaining = wheelMeta.codesRemaining ?? null;
  const codesExhausted = maxCodesTotal > 0 && codesRemaining === 0;
  const canSpin = wheelMeta.enabled && !codesPaused && !codesExhausted;
  const progress = wheelProgress(reports, me?.spinsUsedToday ?? 0, spins, wheelMeta);
  const owned = me?.prizes ?? [];
  const prizeName = (prizeId: string) =>
    pulse.state?.wheelOdds?.find((x) => x.prizeId === prizeId)?.name ?? {
      ro: prizeId,
      en: prizeId,
      bg: prizeId,
      hu: prizeId,
    };
  const pct = Math.min(100, Math.round((progress.current / Math.max(1, progress.target)) * 100));
  const liveResultSpin = result ? (owned.find((x) => x.token === result.spin.token) ?? result.spin) : null;

  const activeSlice = displayPrizes[inlineActiveSliceIdx % displayPrizes.length] ?? displayPrizes[0]!;
  const activeTier = getPrizeTier(activeSlice);
  const activeStyle = TIER_STYLE[activeTier];
  const readyToSpin = canSpin && spins > 0 && !busy;

  const fsList = activeJob?.snapshot ?? displayPrizes;
  const fsCurrentItem =
    fsPhase === "won" && activeJob ? (fsList[activeJob.targetIdx] ?? activeJob.prize) : (fsList[fsActiveSliceIdx % fsList.length] ?? fsList[0]!);
  const fsHighlightTier =
    fsPhase === "won" && activeJob
      ? activeJob.winTier
      : getPrizeTier(fsList[fsActiveSliceIdx % fsList.length] ?? fsList[0]!);
  const fsHighlightStyle = TIER_STYLE[fsHighlightTier];

  const winModalTier: PrizeTier = result
    ? getPrizeTier({
        id: result.prize.id,
        pct: pulse.state?.wheelOdds?.find((x) => x.prizeId === result.prize.id)?.pct ?? 42,
      })
    : "common";
  const winModalStyle = TIER_STYLE[winModalTier];

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-40px)] max-w-lg flex-col px-4 pb-[max(24px,env(safe-area-inset-bottom))] pt-3">
      <header className="flex items-center justify-between">
        <Link
          to="/p"
          className="grid h-12 w-12 place-items-center rounded-full border border-line-strong bg-surface/60 backdrop-blur transition-colors hover:border-ink-2"
          aria-label={t(lang, "back")}
        >
          <ArrowLeft size={20} />
        </Link>
        <LogoMini />
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? t(lang, "wheelSoundOff") : t(lang, "wheelSoundOn")}
            title={muted ? t(lang, "wheelSoundOff") : t(lang, "wheelSoundOn")}
            className="grid h-10 w-10 place-items-center rounded-full border border-line bg-surface/60 text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
          >
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} className="text-neon" />}
          </button>
          <button
            data-testid="wheel-odds"
            onClick={onOdds}
            className="min-h-10 rounded-full px-3 text-xs font-bold text-neon transition-colors hover:bg-neon/10"
          >
            {t(lang, "seeOdds")}
          </button>
        </div>
      </header>

      <h1 className="display mt-3 py-0.5 text-center text-5xl" style={{ lineHeight: 1.04 }}>
        {t(lang, "wheelTitle")}
      </h1>
      <p className="mx-auto mt-1 max-w-xs text-center text-xs text-muted">{t(lang, "everySpin")}</p>

      {/* Live pointer ticker pill tracking the idle drifting wheel */}
      <div className="mt-2.5 flex min-h-[34px] flex-wrap items-center justify-center gap-2">
        <div className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-surface/75 px-3 py-1 text-xs font-semibold backdrop-blur">
          <span
            className="h-2 w-2 rounded-full"
            style={{ background: activeStyle.accent, boxShadow: `0 0 8px ${activeStyle.accent}` }}
          />
          <span className="text-ink">{wheelSliceLabel(activeSlice.id, activeSlice.name[lang], lang)}</span>
          <span className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-extrabold tracking-wider ${activeStyle.badgeCls}`}>
            {t(lang, tierCopyKey(activeTier))}
          </span>
        </div>

        {readyToSpin && (
          <div className="inline-flex items-center gap-1.5 rounded-full border border-neon/40 bg-neon/10 px-2.5 py-1 text-[11px] font-bold text-neon">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-neon" />
            <span>{t(lang, "wheelReady")}</span>
          </div>
        )}

        {maxCodesTotal > 0 && (
          <div className="rounded-full border border-line bg-surface/60 px-2.5 py-1 font-mono text-[11px] text-ink-2">
            {codesExhausted
              ? t(lang, "wheelCodesExhausted", { max: maxCodesTotal })
              : t(lang, "wheelCodesLeft", { n: codesRemaining ?? 0, max: maxCodesTotal })}
          </div>
        )}
      </div>

      {/* Inline wheel stage with slow idle showcase rotation */}
      <div className="relative mx-auto mt-5 w-full max-w-[350px]">
        {!reduce && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-[-10%] rounded-full opacity-30"
            style={{
              background: "repeating-conic-gradient(from 0deg, rgb(255 255 255 / 0.12) 0deg 8deg, transparent 8deg 24deg)",
              maskImage: "radial-gradient(closest-side, transparent 44%, black 60%, transparent 100%)",
              WebkitMaskImage: "radial-gradient(closest-side, transparent 44%, black 60%, transparent 100%)",
              animation: "wheel-rays 22s linear infinite",
            }}
          />
        )}
        <ArcadeWheel
          ref={inlineWheelRef}
          idPrefix="inline"
          prizes={displayPrizes}
          lang={lang}
          phase={fullscreenOpen ? "idle" : inlinePhase}
          idleSpin={!fullscreenOpen}
          soundEnabled={!muted}
          centerMode="spin"
          canSpin={readyToSpin}
          busy={busy}
          spinLabel={t(lang, "spinNow")}
          sizeClassName="max-w-[350px]"
          onSpinClick={() => void spin()}
          onActiveSliceChange={(idx) => {
            if (!fullscreenOpen) setInlineActiveSliceIdx(idx);
          }}
        />
      </div>

      {/* Bottom progress, CTA, and player prize wallet */}
      <div className="mt-auto space-y-3 pt-6">
        {!wheelMeta.enabled ? (
          <div className="panel rounded-2xl border border-line p-4 text-center text-sm text-muted">{t(lang, "wheelPaused")}</div>
        ) : codesPaused ? (
          <div className="panel rounded-2xl border border-line p-4 text-center text-sm text-muted">{t(lang, "wheelCodesPaused")}</div>
        ) : codesExhausted ? (
          <div className="panel rounded-2xl border border-line p-4 text-center text-sm text-muted">{t(lang, "wheelCodesExhausted", { max: maxCodesTotal })}</div>
        ) : spins === 0 && !progress.capReached ? (
          <div data-testid="wheel-progress-card" className="panel rounded-2xl border border-line p-4">
            <div className="flex items-center gap-3">
              <span className="shrink-0 font-display text-[22px] leading-none">
                {progress.current}
                <span className="text-muted">/{progress.target}</span>
              </span>
              {progress.target <= 10 ? (
                <div className="flex min-w-12 flex-1 gap-1">
                  {Array.from({ length: progress.target }, (_, i) => (
                    <div key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
                      <div className="h-full rounded-full bg-neon transition-all" style={{ width: i < progress.current ? "100%" : "0%" }} />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="h-1.5 min-w-12 flex-1 overflow-hidden rounded-full bg-surface-3">
                  <div className="h-full rounded-full bg-neon transition-all" style={{ width: `${pct}%` }} />
                </div>
              )}
            </div>
            <p className="mt-2 text-xs text-ink-2">{t(lang, "wheelNeedAnswers", { n: progress.remaining })}</p>
            <Link
              to="/p"
              className="mt-3 inline-flex min-h-10 w-full items-center justify-center rounded-xl border border-neon/40 bg-neon/10 px-4 text-xs font-bold text-neon transition-colors hover:bg-neon/20"
            >
              {t(lang, "wheelAnswerQueues")}
            </Link>
          </div>
        ) : spins === 0 && progress.capReached ? (
          <div className="panel rounded-2xl border border-line p-3 text-center text-xs text-muted">{t(lang, "wheelCapReached")}</div>
        ) : null}

        {notice && <p className="text-center text-sm text-crit">{notice}</p>}

        <ShimmerButton
          data-testid="spin-now"
          onClick={() => void spin()}
          disabled={busy || spins < 1 || !canSpin}
          background="var(--color-neon)"
          shimmerColor="#ffffff"
          borderRadius="14px"
          className="min-h-14 w-full gap-2 border-neon text-lg font-extrabold tracking-widest text-on-neon shadow-[0_0_32px_-8px_var(--color-neon)] transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Disc3 size={21} className={busy ? "animate-spin" : ""} />
          {busy ? t(lang, "wheelSpinning") : t(lang, "spinNow")}
        </ShimmerButton>

        <p className="text-center text-xs text-muted">
          {t(lang, "spins")}: <span className="font-mono text-ink">{spins}</span> · {t(lang, "prizes")}: {owned.length}
        </p>

        {owned.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-muted">
              <span>{t(lang, "yourPrizes")}</span>
              <span>{t(lang, "tapToRedeem")}</span>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {owned.map((item) => {
                const name = prizeName(item.prizeId);
                const claimed = item.redeemedAt !== undefined;
                const revoked = !!item.revoked;
                return (
                  <button
                    key={`${item.token}-${item.at}`}
                    onClick={() => setResult({ prize: { id: item.prizeId, name }, spin: item })}
                    className={`flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                      revoked
                        ? "border-crit/40 bg-crit/10"
                        : claimed
                          ? "border-ok/40 bg-ok/10"
                          : "border-stage/40 bg-stage/10 hover:border-neon/60 hover:bg-stage/20"
                    }`}
                  >
                    <QrCode size={14} className={`shrink-0 ${revoked ? "text-crit" : claimed ? "text-ok" : "text-neon"}`} />
                    <span>
                      <b className="block text-[11.5px] text-ink">{name[lang]}</b>
                      <span className="flex items-center gap-1.5 font-mono text-[11px] text-stage-soft">
                        <span>{item.token}</span>
                        <span
                          className={`rounded px-1 py-0.5 text-[9.5px] font-bold ${
                            revoked ? "bg-crit/20 text-crit" : claimed ? "bg-ok/20 text-ok" : "bg-neon/20 text-neon"
                          }`}
                        >
                          {revoked ? t(lang, "codeRevoked") : claimed ? t(lang, "codeRedeemed") : t(lang, "codeActive")}
                        </span>
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Fullscreen dopamine spin takeover (portal) */}
      {fullscreenOpen &&
        activeJob &&
        createPortal(
          <div
            data-testid="wheel-fullscreen"
            className="fixed inset-0 z-50 flex flex-col items-center justify-between overflow-y-auto bg-bg-deep/95 px-4 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(16px,env(safe-area-inset-top))] backdrop-blur-xl"
          >
            {/* Dynamic tier spotlight */}
            <div
              aria-hidden
              className="pointer-events-none fixed inset-0 transition-all duration-300"
              style={{
                background: `radial-gradient(65% 55% at 50% 48%, ${fsHighlightStyle.glow}, transparent 75%)`,
                opacity: fsPhase === "won" ? 0.85 : 0.55,
              }}
            />

            {/* Giant rotating sunburst god-rays */}
            {!reduce && (
              <div
                aria-hidden
                className="pointer-events-none fixed left-1/2 top-1/2 h-[120vmax] w-[120vmax] -translate-x-1/2 -translate-y-1/2 opacity-45"
                style={{
                  background: `repeating-conic-gradient(from 0deg, ${fsHighlightStyle.accent} 0deg 8deg, transparent 8deg 26deg)`,
                  maskImage: "radial-gradient(closest-side, transparent 14%, black 46%, transparent 74%)",
                  WebkitMaskImage: "radial-gradient(closest-side, transparent 14%, black 46%, transparent 74%)",
                  animation: `wheel-rays ${fsPhase === "spinning" ? "5s" : "15s"} linear infinite`,
                }}
              />
            )}

            {/* Rising arcade sparks */}
            {!reduce && (
              <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
                {FLOATING_SPARKS.map((sp) => (
                  <span
                    key={sp.id}
                    className="absolute rounded-full"
                    style={{
                      left: sp.left,
                      top: sp.top,
                      width: sp.size,
                      height: sp.size,
                      background: sp.id % 2 ? fsHighlightStyle.accent : "var(--color-neon)",
                      boxShadow: `0 0 10px ${fsHighlightStyle.accent}`,
                      animation: `wheel-spark-rise ${sp.duration} ease-out ${sp.delay} infinite`,
                    }}
                  />
                ))}
              </div>
            )}

            {/* Brief win-impact screen flash */}
            {!reduce && impactFlashKey > 0 && (
              <div
                key={impactFlashKey}
                aria-hidden
                className="pointer-events-none fixed inset-0 bg-white"
                style={{ animation: "wheel-flash 320ms ease-out forwards" }}
              />
            )}

            {/* Top bar: giant passing ticker + sound toggle */}
            <div className="relative z-10 flex w-full max-w-lg items-center justify-between gap-2">
              <div
                className="inline-flex min-h-10 items-center gap-2.5 rounded-full border px-4 py-1.5 text-sm font-bold backdrop-blur"
                style={{
                  borderColor: fsHighlightStyle.accent,
                  background: "rgb(13 19 36 / 0.88)",
                  boxShadow: `0 0 22px -4px ${fsHighlightStyle.glow}`,
                }}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ background: fsHighlightStyle.accent, boxShadow: `0 0 10px ${fsHighlightStyle.accent}` }}
                />
                {fsPhase === "won" ? (
                  <>
                    <Sparkles size={14} style={{ color: fsHighlightStyle.accent }} />
                    <span style={{ color: fsHighlightStyle.accent }}>{t(lang, "wheelJackpot")}</span>
                  </>
                ) : (
                  <span className="text-ink">{wheelSliceLabel(fsCurrentItem.id, fsCurrentItem.name[lang], lang)}</span>
                )}
                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold tracking-widest ${fsHighlightStyle.badgeCls}`}>
                  {t(lang, tierCopyKey(fsHighlightTier))}
                </span>
              </div>

              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? t(lang, "wheelSoundOff") : t(lang, "wheelSoundOn")}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line-strong bg-surface/80 text-ink-2 backdrop-blur hover:text-ink"
              >
                {muted ? <VolumeX size={18} /> : <Volume2 size={18} className="text-neon" />}
              </button>
            </div>

            {/* Centerpiece: either zooming spinning wheel or Roblox loot reveal */}
            <div className="relative z-10 my-auto flex w-full max-w-lg flex-col items-center justify-center py-4">
              {fsRevealOpen && result && liveResultSpin ? (
                <div style={{ perspective: 1000 }} className="flex w-full justify-center">
                  <LootRevealCard
                    lang={lang}
                    prize={result.prize}
                    liveSpin={liveResultSpin}
                    tier={winModalTier}
                    canSpinAgain={spins > 0 && canSpin && !busy}
                    onSpinAgain={() => void spin()}
                    onClose={close}
                  />
                </div>
              ) : (
                <div
                  key={`shake-${impactKey}`}
                  className="flex w-full flex-col items-center"
                  style={{
                    animation: !reduce && impactKey > 0 && fsPhase === "won" ? "wheel-shake 340ms ease-out" : undefined,
                  }}
                >
                  <motion.div
                    initial={reduce ? false : { scale: 0.92, opacity: 0.6 }}
                    animate={
                      reduce
                        ? { scale: 1, opacity: 1 }
                        : { scale: fsPhase === "spinning" ? 1.07 : 1.02, opacity: 1 }
                    }
                    transition={
                      reduce
                        ? { duration: 0 }
                        : { duration: fsPhase === "spinning" ? 5.2 : 0.32, ease: [0.16, 1, 0.3, 1] }
                    }
                    className="w-full"
                  >
                    <ArcadeWheel
                      key={activeJob.runId}
                      ref={fsWheelRef}
                      idPrefix="fs"
                      initialAngle={activeJob.startAngle}
                      prizes={activeJob.snapshot}
                      lang={lang}
                      phase={fsPhase}
                      winningIndex={fsPhase === "won" ? activeJob.targetIdx : null}
                      shockwaveKey={fsShockwaveKey}
                      idleSpin={false}
                      soundEnabled={!muted}
                      hapticsEnabled={true}
                      centerMode="spin"
                      canSpin={false}
                      busy={fsPhase === "spinning"}
                      spinLabel={t(lang, "spinNow")}
                      sizeClassName="max-w-[min(82vw,420px)]"
                      onActiveSliceChange={setFsActiveSliceIdx}
                    />
                  </motion.div>

                  {fsPhase === "won" && (
                    <motion.div
                      initial={reduce ? { opacity: 0 } : { scale: 0.65, y: 18, opacity: 0 }}
                      animate={{ scale: 1, y: 0, opacity: 1 }}
                      transition={{ type: "spring", stiffness: 320, damping: 20 }}
                      className="mt-6 rounded-2xl border bg-surface/95 px-5 py-3 text-center backdrop-blur"
                      style={{
                        borderColor: fsHighlightStyle.accent,
                        boxShadow: `0 0 36px -6px ${fsHighlightStyle.glow}`,
                      }}
                    >
                      <div className="text-[11px] font-extrabold tracking-widest" style={{ color: fsHighlightStyle.accent }}>
                        {t(lang, tierCopyKey(activeJob.winTier))} · {t(lang, "wheelJackpot")}
                      </div>
                      <div className="display mt-1 text-3xl text-ink" style={{ lineHeight: 1.15 }}>
                        {activeJob.prize.name[lang]}
                      </div>
                    </motion.div>
                  )}
                </div>
              )}
            </div>

            <div className="relative z-10 h-4" aria-hidden />
          </div>,
          document.body,
        )}

      {/* Standalone loot reveal modal when tapping an existing prize chip */}
      {!fullscreenOpen && result && liveResultSpin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-black/82 p-5 backdrop-blur-sm"
          style={{ perspective: 1000 }}
        >
          {!reduce && (
            <div
              aria-hidden
              className="pointer-events-none absolute h-[520px] w-[520px] rounded-full opacity-50"
              style={{
                background: `repeating-conic-gradient(from 0deg, ${winModalStyle.accent} 0deg 10deg, transparent 10deg 30deg)`,
                maskImage: "radial-gradient(closest-side, black 20%, transparent 72%)",
                WebkitMaskImage: "radial-gradient(closest-side, black 20%, transparent 72%)",
                animation: "wheel-rays 14s linear infinite",
              }}
            />
          )}
          <LootRevealCard
            lang={lang}
            prize={result.prize}
            liveSpin={liveResultSpin}
            tier={winModalTier}
            canSpinAgain={false}
            onSpinAgain={() => {}}
            onClose={close}
          />
        </div>
      )}
    </main>
  );
}

function LogoMini() {
  return (
    <div className="font-display text-xl text-neon" style={{ lineHeight: 1.25 }}>
      PULSE
    </div>
  );
}
