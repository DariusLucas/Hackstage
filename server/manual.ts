/** Manual data mode store: kept on disk so a server restart does not lose what the organizer typed. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createManualState, type ManualState } from "../shared/engine/manual";
import { createCrowdReports, type CrowdReportState } from "../shared/engine/crowdReports";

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

// ---------------------------------------------------------------------------------------------- crowd reports
// Kept on disk too, so the Raport has the whole evening after a restart.
const reportsFile = process.env.CROWD_DATA_FILE ?? resolve(dirname(file), "reports.json");

export function loadCrowd(): CrowdReportState {
  try {
    if (!existsSync(reportsFile)) return createCrowdReports();
    const raw = JSON.parse(readFileSync(reportsFile, "utf8")) as Partial<CrowdReportState>;
    return { reports: Array.isArray(raw.reports) ? raw.reports : [], confirmed: raw.confirmed ?? {}, spun: raw.spun ?? {} };
  } catch (error) {
    console.warn("[crowd] could not read", reportsFile, error);
    return createCrowdReports();
  }
}

let crowdTimer: NodeJS.Timeout | undefined;
let lastSig = "";
/** Debounced, and only when something changed (new report or a status change). */
export function saveCrowd(state: CrowdReportState) {
  const spun = Object.values(state.spun ?? {}).reduce((a, b) => a + b, 0);
  const sig = `${state.reports.length}:${state.reports.filter((r) => r.status !== "pending").length}:${state.reports.at(-1)?.id ?? ""}:${spun}`;
  if (sig === lastSig) return;
  lastSig = sig;
  clearTimeout(crowdTimer);
  crowdTimer = setTimeout(() => {
    try { mkdirSync(dirname(reportsFile), { recursive: true }); writeFileSync(reportsFile, JSON.stringify(state)); } catch (error) { console.warn("[crowd] could not save", error); }
  }, 500);
  crowdTimer.unref?.();
}
