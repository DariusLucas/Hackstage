import { useEffect, useRef, useSyncExternalStore } from "react";
import { getOpsLang } from "../i18n";
import type { DemoAction } from "@shared/types";

export type HotkeyId = "end_set" | "question" | "wifi" | "reset" | "panel";
export const HOTKEY_DEBOUNCE_MS = 600;
const KEY_MAP: Record<string, HotkeyId> = { e: "end_set", q: "question", w: "wifi", r: "reset", d: "panel" };

export type KeyLike = {
  key: string; repeat?: boolean; altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean;
  target?: { tagName?: string; isContentEditable?: boolean } | null;
};
export type LastFired = Partial<Record<HotkeyId, number>>;

function isTyping(t: KeyLike["target"]) {
  if (!t) return false;
  const tag = (t.tagName ?? "").toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || t.isContentEditable === true;
}

/** Pure: maps a key event to an action id, or null when it must be ignored or is debounced. */
export function resolveHotkey(e: KeyLike, last: LastFired, now: number, debounceMs = HOTKEY_DEBOUNCE_MS): { id: HotkeyId; last: LastFired } | null {
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return null;
  const id = KEY_MAP[e.key.toLowerCase()];
  if (!id) return null;
  const prev = last[id];
  if (prev !== undefined && now - prev < debounceMs) return null;
  return { id, last: { ...last, [id]: now } };
}

// Shared demo event log (hotkeys + button clicks), read by the Demo view.
export type DemoLogEntry = { id: number; time: string; label: string };
let entries: DemoLogEntry[] = [];
let serial = 0;
const subs = new Set<() => void>();
export function publishDemoLog(time: string, label: string) {
  entries = [{ id: ++serial, time, label }, ...entries].slice(0, 12);
  subs.forEach((f) => f());
}
export function useDemoLog(): DemoLogEntry[] {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => entries, () => entries);
}

/** Single global presenter-hotkey handler. Mount exactly once, at the ops root. */
export function useDemoHotkeys(opts: { demo: (a: DemoAction) => void; clockT: number; format: (t: number) => string; artist: string; simFeed: boolean; togglePanel: () => void }) {
  const ref = useRef(opts);
  ref.current = opts;
  useEffect(() => {
    let last: LastFired = {};
    const handler = (e: KeyboardEvent) => {
      const r = resolveHotkey({ key: e.key, repeat: e.repeat, altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, target: e.target as HTMLElement | null }, last, Date.now());
      if (!r) return;
      const o = ref.current;
      last = r.last;
      if (r.id === "panel") { o.togglePanel(); return; }
      let action: DemoAction, label: string;
      const en = getOpsLang() === "en";
      if (r.id === "end_set") { action = { type: "end_set_now" }; label = en ? `Set ended: ${o.artist}` : `Set încheiat: ${o.artist}`; }
      else if (r.id === "question") { action = { type: "fire_question" }; label = en ? "Question sent to every juror" : "Întrebare trimisă tuturor juraților"; }
      else if (r.id === "wifi") { action = { type: "wifi_down", down: !o.simFeed }; label = o.simFeed ? (en ? "Wi-Fi back" : "Wi-Fi reconectat") : (en ? "Wi-Fi down · SIM on" : "Wi-Fi picat · SIM activ"); }
      else { if (!window.confirm(en ? "Reset the demo to 20:05?" : "Resetezi demo-ul la ora 20:05?")) return; action = { type: "reset" }; label = en ? "Demo reset" : "Demo resetat"; }
      o.demo(action);
      publishDemoLog(o.format(o.clockT), label);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
}
