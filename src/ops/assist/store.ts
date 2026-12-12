/**
 * Browser side of the organizer assistant. Live: talks to the server over the socket.
 * Offline (SIM feed): writes the briefing and answers from the local simulation with the same fact sheet and templates.
 */
import { useSyncExternalStore } from "react";
import type { AssistAnswer, AssistStatus, Briefing, OpsLang, Preset } from "@shared/assist/types";
import { buildFactSheet, type FactInput } from "@shared/assist/facts";
import { aiOffText, presetLabel, routeQuestion, templateAnswer, templateBriefing } from "@shared/assist/templates";
import type { WorldSnapshot } from "@shared/types";
import { getSocket } from "@/lib/socket";
import { getLocalWorld, opsStore } from "@/lib/useOpsPulse";
import { getOpsLang, setOpsLang } from "../i18n";

export interface Turn { id: string; question: string; text: string; streaming: boolean; source?: AssistAnswer["source"]; clock?: string; fallbackReason?: AssistAnswer["fallbackReason"] }

interface State {
  briefings: Partial<Record<OpsLang, Briefing>>;
  turns: Turn[];
  status?: AssistStatus;
  /** Drawer (desktop, other views) or bottom sheet (mobile). */
  open: boolean;
  /** Desktop Live: the panel docked on the right. */
  docked: boolean;
  /** Places lit on the map (the assistant named them or an organizer tapped a chip). */
  highlight: string[];
  /** Facility to open on Live after a chip tap; `nonce` makes repeated taps count. */
  focus?: { id: string; nonce: number };
}

const DOCK_KEY = "pulse.assistDocked";
let state: State = { briefings: {}, turns: [], open: false, docked: (typeof localStorage === "undefined" ? null : localStorage.getItem(DOCK_KEY)) !== "0", highlight: [] };
const subs = new Set<() => void>();
const set = (fn: (s: State) => State) => { state = fn(state); subs.forEach(f => f()); };
export const useAssistant = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => state, () => state);

let booted = false, highlightTimer: number | undefined, localTimer: number | undefined, serial = 0;
const isLive = () => opsStore.get().feed === "live" && getSocket().connected;

/** Fact input for the browser: the local simulated world when offline, else the last snapshot from the server. */
export function localInput(world?: WorldSnapshot | null): FactInput | null {
  const sim = getLocalWorld();
  if (opsStore.get().feed === "sim" && sim) return { snapshot: sim.snapshot(), reports: sim.reports, history: sim.history };
  const w = world ?? opsStore.get().world;
  return w ? { snapshot: w, history: opsStore.get().history } : null;
}

function refreshLocalBriefing() {
  if (isLive()) return;
  const input = localInput(); if (!input) return;
  const lang = getOpsLang();
  const b = templateBriefing(buildFactSheet(input, lang));
  set(s => ({ ...s, briefings: { ...s.briefings, [lang]: b } }));
}

export function bootAssistant() {
  if (booted) return; booted = true;
  const socket = getSocket();
  socket.on("assist:briefing", b => { const x = b as Briefing; set(s => ({ ...s, briefings: { ...s.briefings, [x.lang]: x } })); });
  socket.on("assist:status", st => set(s => ({ ...s, status: st as AssistStatus })));
  socket.on("assist:chunk", p => set(s => ({ ...s, turns: s.turns.map(t => t.id === p.id && t.streaming ? { ...t, text: p.text } : t) })));
  socket.on("assist:done", a => finish(a as AssistAnswer));
  socket.on("connect", () => { socket.emit("ops:assist:lang", { lang: getOpsLang() }); });
  // the shared socket may already be connected (hello sent) before the assistant boots
  if (socket.connected) socket.emit("ops:assist:lang", { lang: getOpsLang() });
  // offline: rebuild the template briefing from the local simulation every 2 s
  localTimer = window.setInterval(refreshLocalBriefing, 2000);
  void localTimer;
}

function finish(a: AssistAnswer) {
  set(s => ({ ...s, turns: s.turns.map(t => t.id === a.id ? { ...t, text: a.text, streaming: false, source: a.source, clock: a.clock, fallbackReason: a.fallbackReason } : t) }));
  const ids = [...a.text.matchAll(/\[\[([^\]]+)\]\]/g)].map(m => m[1]!);
  if (ids.length) highlightPlaces([...new Set(ids)].slice(0, 4), 20_000);
}

export function changeLang(lang: OpsLang) {
  setOpsLang(lang);
  if (isLive()) getSocket().emit("ops:assist:lang", { lang });
  else refreshLocalBriefing();
}

export function ask(question: string, preset?: Preset) {
  const lang = getOpsLang();
  const id = `a${Date.now().toString(36)}${++serial}`;
  const input = localInput();
  const label = question.trim() || (preset && input ? presetLabel(buildFactSheet(input, lang), preset) : "");
  if (!label) return;
  set(s => ({ ...s, turns: [...s.turns, { id, question: label, text: "", streaming: true }].slice(-12) }));
  if (isLive()) {
    getSocket().emit("ops:assist:ask", { id, text: question.trim() || label, lang, ...(preset ? { preset } : {}) });
    // no answer in 25 s (server gone): answer here from the last snapshot
    window.setTimeout(() => { const t = state.turns.find(x => x.id === id); if (t?.streaming) answerLocally(id, label, lang, preset, "error"); }, 25_000);
  } else answerLocally(id, label, lang, preset, "offline");
}

function answerLocally(id: string, question: string, lang: OpsLang, preset: Preset | undefined, reason: AssistAnswer["fallbackReason"]) {
  const input = localInput(); if (!input) return;
  const f = buildFactSheet(input, lang);
  const route = preset ?? routeQuestion(question, f);
  window.setTimeout(() => finish({ id, text: route ? templateAnswer(f, route) : aiOffText(lang), lang, clock: f.now.clock, source: "template", fallbackReason: reason }), 250);
}

export function openWhy(placeId: string) {
  set(s => ({ ...s, open: true, docked: true }));
  ask("", { kind: "why", placeId });
}

export function highlightPlaces(ids: string[], ms = 15_000) {
  window.clearTimeout(highlightTimer);
  set(s => ({ ...s, highlight: ids }));
  highlightTimer = window.setTimeout(() => set(s => ({ ...s, highlight: [] })), ms);
}

export function focusPlace(id: string) {
  highlightPlaces([id]);
  set(s => ({ ...s, focus: { id, nonce: (s.focus?.nonce ?? 0) + 1 } }));
}

export const setOpen = (open: boolean) => set(s => ({ ...s, open }));
export const toggleOpen = () => set(s => ({ ...s, open: !s.open }));
export function setDocked(docked: boolean) { try { localStorage.setItem(DOCK_KEY, docked ? "1" : "0"); } catch { /* ignore */ } set(s => ({ ...s, docked })); }
export const clearTurns = () => set(s => ({ ...s, turns: [] }));
