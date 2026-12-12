import { describe, expect, it } from "vitest";
import { resolveHotkey } from "./demoHotkeys";

describe("resolveHotkey", () => {
  it("maps keys to actions", () => {
    expect(resolveHotkey({ key: "e" }, {}, 1000)?.id).toBe("end_set");
    expect(resolveHotkey({ key: "Q" }, {}, 1000)?.id).toBe("question");
    expect(resolveHotkey({ key: "w" }, {}, 1000)?.id).toBe("wifi");
    expect(resolveHotkey({ key: "r" }, {}, 1000)?.id).toBe("reset");
    expect(resolveHotkey({ key: "d" }, {}, 1000)?.id).toBe("panel");
    expect(resolveHotkey({ key: "x" }, {}, 1000)).toBeNull();
  });
  it("ignores repeats and modifiers", () => {
    expect(resolveHotkey({ key: "e", repeat: true }, {}, 1000)).toBeNull();
    expect(resolveHotkey({ key: "r", ctrlKey: true }, {}, 1000)).toBeNull();
    expect(resolveHotkey({ key: "r", metaKey: true }, {}, 1000)).toBeNull();
    expect(resolveHotkey({ key: "r", altKey: true }, {}, 1000)).toBeNull();
  });
  it("ignores typing targets", () => {
    for (const tagName of ["INPUT", "textarea", "SELECT"]) expect(resolveHotkey({ key: "e", target: { tagName } }, {}, 1000)).toBeNull();
    expect(resolveHotkey({ key: "e", target: { tagName: "DIV", isContentEditable: true } }, {}, 1000)).toBeNull();
    expect(resolveHotkey({ key: "e", target: { tagName: "BODY" } }, {}, 1000)?.id).toBe("end_set");
  });
  it("debounces per action at 600ms", () => {
    const a = resolveHotkey({ key: "e" }, {}, 1000)!;
    expect(resolveHotkey({ key: "e" }, a.last, 1599)).toBeNull();
    expect(resolveHotkey({ key: "w" }, a.last, 1100)?.id).toBe("wifi");
    expect(resolveHotkey({ key: "e" }, a.last, 1600)?.id).toBe("end_set");
  });
});
