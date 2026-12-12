/** Manual data mode store: kept on disk so a server restart does not lose what the organizer typed. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createManualState, type ManualState } from "../shared/engine/manual";

const file = process.env.MANUAL_DATA_FILE ?? resolve(dirname(fileURLToPath(import.meta.url)), "../.data/manual.json");

export function loadManual(): ManualState {
  try {
    if (!existsSync(file)) return createManualState();
    const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<ManualState>;
    return { on: raw.on ?? true, entries: Array.isArray(raw.entries) ? raw.entries : [], units: raw.units ?? {} };
  } catch (error) {
    console.warn("[manual] could not read", file, error);
    return createManualState();
  }
}

let timer: NodeJS.Timeout | undefined;
/** Debounced: many quick edits (a button press adds ~40 entries) become one write. */
export function saveManual(state: ManualState) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(state)); } catch (error) { console.warn("[manual] could not save", error); }
  }, 300);
  timer.unref?.();
}
