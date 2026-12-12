export type PrizeTier = "legendary" | "epic" | "rare" | "uncommon" | "common";
export type PrizeIconKind = "crown" | "ticket" | "percent" | "drink" | "sparkles" | "award";

export function getPrizeTier(prize: { id: string; pct: number }): PrizeTier {
  if (prize.pct <= 2) return "legendary";
  if (prize.pct <= 6) return "epic";
  if (prize.pct <= 22) return "rare";
  if (prize.pct <= 34) return "uncommon";
  return "common";
}

export function getPrizeIcon(prizeId: string): PrizeIconKind {
  if (prizeId === "disc5") return "percent";
  if (prizeId === "nibiru") return "ticket";
  if (prizeId === "fast_lane") return "crown";
  if (prizeId === "drink") return "drink";
  if (prizeId === "stickers") return "sparkles";
  return "award";
}

export const TIER_STYLE: Record<
  PrizeTier,
  {
    gradFrom: string;
    gradTo: string;
    accent: string;
    text: string;
    confetti: string[];
    badgeCls: string;
    glow: string;
  }
> = {
  legendary: {
    gradFrom: "var(--color-tier-legendary)",
    gradTo: "var(--color-tier-legendary-2)",
    accent: "var(--color-tier-legendary)",
    text: "#090d1a",
    confetti: ["#ffd60a", "#ff7b00", "#fff4b8", "#ffffff"],
    badgeCls: "border-[var(--color-tier-legendary)]/55 bg-[var(--color-tier-legendary)]/20 text-[var(--color-tier-legendary)]",
    glow: "rgb(255 214 10 / 0.48)",
  },
  epic: {
    gradFrom: "var(--color-tier-epic)",
    gradTo: "var(--color-tier-epic-2)",
    accent: "var(--color-tier-epic)",
    text: "#f7f9ff",
    confetti: ["#ff3df0", "#8c2bff", "#ffd6ff", "#ffffff"],
    badgeCls: "border-[var(--color-tier-epic)]/55 bg-[var(--color-tier-epic)]/20 text-[var(--color-tier-epic)]",
    glow: "rgb(255 61 240 / 0.45)",
  },
  rare: {
    gradFrom: "var(--color-tier-rare)",
    gradTo: "var(--color-tier-rare-2)",
    accent: "var(--color-tier-rare)",
    text: "#071428",
    confetti: ["#00f2ea", "#0077ff", "#b8ffff", "#ffffff"],
    badgeCls: "border-[var(--color-tier-rare)]/55 bg-[var(--color-tier-rare)]/20 text-[var(--color-tier-rare)]",
    glow: "rgb(0 242 234 / 0.42)",
  },
  uncommon: {
    gradFrom: "var(--color-tier-uncommon)",
    gradTo: "var(--color-tier-uncommon-2)",
    accent: "var(--color-tier-uncommon)",
    text: "#04160b",
    confetti: ["#00ff66", "#56ff50", "#b6ff00", "#ffffff"],
    badgeCls: "border-[var(--color-tier-uncommon)]/55 bg-[var(--color-tier-uncommon)]/18 text-[var(--color-tier-uncommon)]",
    glow: "rgb(0 255 102 / 0.40)",
  },
  common: {
    gradFrom: "var(--color-tier-common)",
    gradTo: "var(--color-tier-common-2)",
    accent: "var(--color-stage-soft)",
    text: "#f4f6ff",
    confetti: ["#a259ff", "#c39bff", "#00ff00", "#ffffff"],
    badgeCls: "border-[var(--color-stage)]/55 bg-[var(--color-stage)]/20 text-[var(--color-stage-soft)]",
    glow: "rgb(162 89 255 / 0.40)",
  },
};

export function pegCountForSlices(sliceCount: number): number {
  return sliceCount > 0 ? sliceCount * Math.max(2, Math.round(18 / sliceCount)) : 18;
}

export function sliceIndexAtAngle(wheelDeg: number, sliceCount: number): number {
  if (sliceCount <= 0) return 0;
  const span = 360 / sliceCount;
  const pointerWheelDeg = ((-wheelDeg % 360) + 360) % 360;
  return Math.floor(pointerWheelDeg / span) % sliceCount;
}

export function pegIndexAtAngle(wheelDeg: number, pegCount: number): number {
  const spacing = 360 / Math.max(1, pegCount);
  return Math.floor(wheelDeg / spacing);
}

export function computeSpinTarget(
  currentDeg: number,
  targetIndex: number,
  sliceCount: number,
  rand: () => number = Math.random,
): number {
  const safeCount = Math.max(1, sliceCount);
  const span = 360 / safeCount;
  const clampedIdx = ((targetIndex % safeCount) + safeCount) % safeCount;
  const r1 = Math.min(0.999999, Math.max(0, rand()));
  const r2 = Math.min(0.999999, Math.max(0, rand()));
  // Land safely inside [0.22, 0.78] of the equal wedge so the pointer never rests on a divider.
  const inSlice = 0.22 + r1 * 0.56;
  const targetWheelDeg = (clampedIdx + inSlice) * span;
  const targetMod = (360 - (targetWheelDeg % 360)) % 360;
  const currentMod = ((currentDeg % 360) + 360) % 360;
  const delta = (targetMod - currentMod + 360) % 360;
  const extraTurns = (7 + Math.floor(r2 * 3)) * 360;
  return currentDeg + extraTurns + delta;
}

export function sampleSpinAngle(startDeg: number, endDeg: number, progress01: number): number {
  const p = Math.min(1, Math.max(0, progress01));
  if (p <= 0) return startDeg;
  if (p >= 1) return endDeg;

  const pullbackDeg = startDeg - 18;
  // Wind-up anticipation pull-back over the first 6%.
  if (p < 0.06) {
    return startDeg - 18 * Math.sin((p / 0.06) * Math.PI * 0.5);
  }
  // Main acceleration and long suspenseful deceleration tail with tiny forward momentum.
  if (p < 0.96) {
    const u = (p - 0.06) / 0.9;
    const ease = 1 - Math.pow(1 - u, 4.5);
    return pullbackDeg + (endDeg + 1.5 - pullbackDeg) * ease;
  }
  // Gentle cosine settle back onto the exact landing spot.
  const s = (p - 0.96) / 0.04;
  return endDeg + 1.5 * 0.5 * (1 + Math.cos(s * Math.PI));
}
