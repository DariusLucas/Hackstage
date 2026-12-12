import { describe, expect, it } from "vitest";
import {
  computeSpinTarget,
  getPrizeTier,
  pegCountForSlices,
  pegIndexAtAngle,
  sampleSpinAngle,
  sliceIndexAtAngle,
} from "./wheelConfig";

describe("wheelConfig physics and tiers", () => {
  it("lands cleanly inside the chosen target wedge across indices, start angles, and random bounds", () => {
    const sliceCount = 6;
    const startAngles = [0, 137.4, 2945.2];
    const seeds = [0, 0.5, 0.9999];

    for (const startDeg of startAngles) {
      for (let targetIdx = 0; targetIdx < sliceCount; targetIdx++) {
        for (const seed of seeds) {
          const finalDeg = computeSpinTarget(startDeg, targetIdx, sliceCount, () => seed);
          expect(finalDeg - startDeg).toBeGreaterThanOrEqual(2520); // >= 7 full turns
          expect(sliceIndexAtAngle(finalDeg, sliceCount)).toBe(targetIdx);
        }
      }
    }
  });

  it("produces wind-up anticipation dip followed by monotonic finish at endDeg", () => {
    const start = 120;
    const end = 3040;
    const windup = sampleSpinAngle(start, end, 0.03);
    expect(windup).toBeLessThan(start);
    expect(windup).toBeGreaterThanOrEqual(start - 18);

    expect(sampleSpinAngle(start, end, 0)).toBe(start);
    expect(sampleSpinAngle(start, end, 1)).toBe(end);

    const mid = sampleSpinAngle(start, end, 0.5);
    const late = sampleSpinAngle(start, end, 0.85);
    expect(mid).toBeGreaterThan(start);
    expect(late).toBeGreaterThan(mid);
    expect(late).toBeLessThan(end + 2);
  });

  it("computes consistent peg counts and increments pegIndexAtAngle as wheel advances", () => {
    for (const count of [1, 2, 4, 5, 6, 8, 10]) {
      const pegs = pegCountForSlices(count);
      expect(pegs).toBeGreaterThanOrEqual(12);
      expect(pegs % count).toBe(0);
    }

    const pegs6 = pegCountForSlices(6); // 18 -> 20deg spacing
    expect(pegIndexAtAngle(0, pegs6)).toBe(0);
    expect(pegIndexAtAngle(19.9, pegs6)).toBe(0);
    expect(pegIndexAtAngle(20.1, pegs6)).toBe(1);
    expect(pegIndexAtAngle(40.1, pegs6)).toBe(2);
  });

  it("maps prize odds percentages to expected rarity tiers", () => {
    expect(getPrizeTier({ id: "disc5", pct: 1 })).toBe("legendary");
    expect(getPrizeTier({ id: "nibiru", pct: 3 })).toBe("epic");
    expect(getPrizeTier({ id: "fast_lane", pct: 4 })).toBe("epic");
    expect(getPrizeTier({ id: "drink", pct: 20 })).toBe("rare");
    expect(getPrizeTier({ id: "stickers", pct: 30 })).toBe("uncommon");
    expect(getPrizeTier({ id: "badge", pct: 42 })).toBe("common");
  });
});
