import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const collect = (directory: string): string[] => readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
  const path = join(directory, entry.name);
  if (entry.isDirectory()) return collect(path);
  return /\.(tsx?|jsx?)$/.test(entry.name) ? [path] : [];
});

describe("Romanian UI copy", () => {
  it("does not contain common ASCII-fied Romanian words", () => {
    const files = [...collect(join(root, "src/ops")), ...collect(join(root, "src/public")), join(root, "shared/i18n.ts"), join(root, "shared/venue.ts")];
    const forbidden = [
      /\baproba\b/i, /\baloca\b/i, /\bvarf\b/i, /\bsansa\b/i, /\bcat\b/i,
      /\binca\b/i, /\bpana\b/i, /\btau\b/i, /\basteptare\b/i, /\bintarziat\b/i,
      /\bactiuni\b/i, /\braportari\b/i, /\bincredere\b/i, /\bdupa\b/i, /\bpoarta\b/i,
      /\bputernica\b/i, /\bus[oș]ara\b/i, /\brezolvat in\b/i,
    ];
    const failures = files.flatMap((file) => {
      const source = readFileSync(file, "utf8");
      const matches = forbidden.filter((pattern) => pattern.test(source)).map((pattern) => pattern.source);
      return matches.map((pattern) => `${relative(root, file)}: ${pattern}`);
    });
    expect(failures).toEqual([]);
  });
});
