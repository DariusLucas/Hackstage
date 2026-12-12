import { describe, expect, it } from "vitest";
import { createWorld } from "../world";
import { DENSITY_K } from "../density";

describe("opt-in location density", () => {
  it("is off by default for a new phone", () => {
    const w = createWorld({ seed: 7, noBackfill: true });
    w.addProfile("phone-a");
    w.refreshDensity();
    expect(w.publicState("phone-a").location?.sharing).toBe(false);
    expect(w.density?.realDevices).toBe(0);
  });

  it("counts a phone while it shares and forgets it the moment it stops", () => {
    const w = createWorld({ seed: 7, noBackfill: true });
    w.addProfile("phone-a", { consentLocation: true });
    w.refreshDensity();
    expect(w.density?.realDevices).toBe(1);
    expect(w.publicState("phone-a").location?.zoneId).toBeTruthy();
    w.addProfile("phone-a", { consentLocation: false });
    w.refreshDensity();
    expect(w.density?.realDevices).toBe(0);
    expect(w.locations.has("phone-a")).toBe(false);
  });

  it("never sends a cell with fewer than k phones, nor any device id", () => {
    const w = createWorld({ seed: 7, noBackfill: true });
    w.addProfile("phone-secret", { consentLocation: true });
    w.refreshDensity();
    const d = w.snapshot().density!;
    expect(d.cells.length).toBeGreaterThan(0);
    for (const c of d.cells) expect(c.n).toBeGreaterThanOrEqual(DENSITY_K);
    for (const z of d.zones) if (z.suppressed) expect(z.sharing).toBe(0);
    expect(JSON.stringify(d)).not.toContain("phone-secret");
  });
});
