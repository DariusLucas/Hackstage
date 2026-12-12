import { useMemo, useRef, useState } from "react";
import { Download, Pause, Play, Plus, RotateCcw, Trash2, Upload, Zap } from "lucide-react";
import { formatClock } from "@shared/time";
import { EVENT_PEOPLE, GROUP_ORDER, manualPlaces, parseRange, placeById, readPlace, throughput, unitsFor, validateEntry, type EntryError, type EventKind, type EventSize, type ManualEntry, type ManualPlace } from "@shared/engine/manual";
import { waitText } from "@/ui/map/crowd";
import { useOpsPulse } from "../data";
import { cx, Card, Eyebrow } from "../kit/primitives";
import { locale, useOpsLang } from "../i18n";
import { useMT } from "../manual/text";

/** festival minute (since 18:00) <-> "HH:MM" */
export const toClock = (t: number) => formatClock(t);
export const fromClock = (hhmm: string): number | null => {
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return ((h * 60 + min) - 18 * 60 + 1440) % 1440;
};

/**
 * Simulate (manual data mode): the organizer types what they see, or presses an event button.
 * Every entry can be removed; Reset clears the current festival.
 */
export function Simulate({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
  const w = pulse.world!;
  const m = useMT();
  const lang = useOpsLang();
  const view = w.manual;
  const places = useMemo(() => manualPlaces(), [w.venueId]); // eslint-disable-line react-hooks/exhaustive-deps
  const entries = view?.entries ?? [];

  return (
    <div className="mx-auto grid max-w-[1500px] gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-3">
        <ModeCard pulse={pulse} />
        <ClockCard pulse={pulse} />
        {view?.on && <EventCard pulse={pulse} places={places} />}
        {view?.on && <AddCard pulse={pulse} places={places} />}
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        {view?.on && <EntryList pulse={pulse} entries={entries} places={places} />}
        <Card>
          <Eyebrow>{m.sourcesTitle}</Eyebrow>
          <ul className="mt-2 space-y-1.5 text-[13px] leading-snug text-ink-2">{m.sources.map((s) => <li key={s} className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-neon" />{s}</li>)}</ul>
        </Card>
      </div>
      <span className="sr-only">{locale(lang)}</span>
    </div>
  );
}

function ModeCard({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
  const m = useMT();
  const on = !!pulse.world?.manual?.on;
  return (
    <Card className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-bold">{on ? m.modeOn : m.modeOff}</div>
        <p className="mt-0.5 text-[12.5px] leading-snug text-muted">{m.modeHint}</p>
      </div>
      <button data-testid="manual-mode" role="switch" aria-checked={on} aria-label={m.modeOn} onClick={() => pulse.manual.setMode(!on)} className={cx("flex h-8 w-14 shrink-0 rounded-full p-1 transition-colors", on ? "justify-end bg-neon" : "justify-start bg-surface-3")}>
        <span className="h-6 w-6 rounded-full bg-white shadow" />
      </button>
    </Card>
  );
}

export function ClockCard({ pulse, compact = false }: { pulse: ReturnType<typeof useOpsPulse>; compact?: boolean }) {
  const m = useMT();
  const w = pulse.world!;
  const marks = useMemo(() => Array.from(new Set((w.manual?.entries ?? []).map((e) => Math.round(e.t)))), [w.manual?.entries]);
  const lo = 0, hi = 720;
  return (
    <Card className={compact ? "p-3" : ""}>
      <div className="flex flex-wrap items-center gap-2">
        <Eyebrow>{m.clock}</Eyebrow>
        <span className="font-display text-[26px] leading-none tabular-nums">{toClock(w.clock.t)}</span>
        <button onClick={() => pulse.demo({ type: "pause", paused: !w.clock.paused })} className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong px-2.5 text-[12.5px] font-semibold hover:bg-surface-3">
          {w.clock.paused ? <Play size={14} /> : <Pause size={14} />}{w.clock.paused ? m.play : m.pause}
        </button>
        <div className="ml-auto flex items-center gap-1 rounded-lg border border-line-strong p-0.5" role="radiogroup" aria-label={m.speed}>
          {[1, 3, 10].map((s) => <button key={s} role="radio" aria-checked={w.clock.speed === s} onClick={() => pulse.demo({ type: "set_speed", speed: s })} className={cx("rounded-md px-2 py-1 font-mono text-[11.5px] font-semibold", w.clock.speed === s ? "bg-neon text-on-neon" : "text-muted hover:text-ink")}>×{s}</button>)}
        </div>
      </div>
      <div className="relative mt-3">
        <input aria-label={m.clock} type="range" min={lo} max={hi} step={1} value={Math.min(hi, Math.max(lo, Math.round(w.clock.t)))} onChange={(e) => pulse.demo({ type: "jump", t: Number(e.target.value) })} className="w-full accent-[var(--color-neon)]" />
        <div className="pointer-events-none relative h-2">
          {marks.map((t) => <i key={t} className="absolute top-0 h-2 w-0.5 rounded bg-neon/70" style={{ left: `${((t - lo) / (hi - lo)) * 100}%` }} />)}
        </div>
        <div className="flex justify-between font-mono text-[10.5px] text-muted"><span>18:00</span><span>21:00</span><span>00:00</span><span>03:00</span><span>06:00</span></div>
      </div>
    </Card>
  );
}

const fmt = (n: number, lang: string) => n.toLocaleString(lang === "en" ? "en-GB" : "ro-RO");

function EventCard({ pulse, places }: { pulse: ReturnType<typeof useOpsPulse>; places: ManualPlace[] }) {
  const m = useMT();
  const lang = useOpsLang();
  const [kind, setKind] = useState<EventKind>("set_ended");
  const anchors = places.filter((p) => kind === "gates_open" ? p.group === "gate" : p.group === "stage");
  const [anchorId, setAnchorId] = useState("");
  const anchor = anchors.find((a) => a.id === anchorId) ?? anchors[0];
  const [msg, setMsg] = useState("");
  const press = async (size: EventSize) => {
    if (!anchor) return;
    const r = await pulse.manual.event({ kind, size, anchorId: anchor.id });
    setMsg(r.ok ? m.pressed(r.count ?? 0) : m.errors[(r.error as EntryError) ?? "offline"] ?? m.errors.offline);
    window.setTimeout(() => setMsg(""), 3500);
  };
  return (
    <Card>
      <div className="flex items-center gap-2"><Zap size={16} className="text-neon" /><span className="text-[15px] font-bold">{m.eventsTitle}</span></div>
      <p className="mt-1 text-[12.5px] leading-snug text-muted">{m.eventsHint}</p>
      <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup">
        {(["set_ended", "gates_open", "headliner_start"] as EventKind[]).map((k) => <button key={k} role="radio" aria-checked={kind === k} onClick={() => { setKind(k); setAnchorId(""); }} className={cx("rounded-lg border px-3 py-1.5 text-[13px] font-semibold", kind === k ? "border-neon bg-neon/10 text-neon" : "border-line-strong text-ink-2 hover:text-ink")}>{m.kinds[k]}</button>)}
      </div>
      <p className="mt-2 rounded-lg bg-surface-3 px-3 py-2 text-[12.5px] leading-snug text-ink-2">{m.kindHint[kind]}</p>
      <label className="mt-3 block text-[12px] text-muted">{m.where}
        <select data-testid="event-anchor" value={anchor?.id ?? ""} onChange={(e) => setAnchorId(e.target.value)} className="mt-1 block h-10 w-full rounded-lg border border-line-strong bg-surface px-2 text-[14px] text-ink">
          {anchors.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {(["small", "medium", "big"] as EventSize[]).map((s) => { const [a, b] = EVENT_PEOPLE[kind][s]; return (
          <button key={s} data-testid={`event-${s}`} onClick={() => void press(s)} className={cx("rounded-xl border px-2 py-2.5 text-left transition-colors", s === "big" ? "border-crit/50 hover:bg-crit/10" : s === "medium" ? "border-warn/50 hover:bg-warn/10" : "border-line-strong hover:bg-surface-3")}>
            <span className="block text-[15px] font-extrabold">{m.sizes[s]}</span>
            <span className="block font-mono text-[10.5px] text-muted">{m.sizePeople(fmt(a, lang), fmt(b, lang))}</span>
          </button>
        ); })}
      </div>
      <p aria-live="polite" className="mt-2 min-h-5 text-[12.5px] font-semibold text-neon">{msg}</p>
    </Card>
  );
}

function AddCard({ pulse, places }: { pulse: ReturnType<typeof useOpsPulse>; places: ManualPlace[] }) {
  const m = useMT();
  const lang = useOpsLang();
  const w = pulse.world!;
  const [placeId, setPlaceId] = useState("");
  const [query, setQuery] = useState("");
  const [text, setText] = useState("");
  const [time, setTime] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const place = placeById(placeId);
  const q = query.trim().toLowerCase();
  const shown = places.filter((p) => !q || p.name.toLowerCase().includes(q) || m.groups[p.group].toLowerCase().includes(q));
  const range = text.trim() ? parseRange(text) : null;
  const t = time ? fromClock(time) : Math.round(w.clock.t * 10) / 10;
  const units = w.manual?.units ?? {};
  const err: EntryError | null = !place ? null : !text.trim() ? null : !range ? "not_a_number" : t === null ? "bad_time" : validateEntry({ placeId: place.id, min: range.min, max: range.max, t }, { now: w.clock.t, count: w.manual?.entries.length ?? 0 });
  const preview = place && range && !err ? readPlace(place, [{ id: "p", venueId: w.venueId ?? "beach_please", placeId: place.id, min: range.min, max: range.max, t: 0, source: "typed" }], 0, units) : undefined;

  const submit = async (r = range) => {
    if (!place || !r || t === null) { setMsg({ ok: false, text: m.errors[!place ? "unknown_place" : "not_a_number"] }); return; }
    const res = await pulse.manual.add({ placeId: place.id, min: r.min, max: r.max, t: time ? t : undefined });
    if (res.ok) { setMsg({ ok: true, text: `${m.added}: ${place.name} · ${fmt(r.min, lang)}${r.max !== r.min ? `-${fmt(r.max, lang)}` : ""}` }); setText(""); }
    else setMsg({ ok: false, text: m.errors[(res.error as EntryError) ?? "offline"] ?? m.errors.offline });
    window.setTimeout(() => setMsg(null), 4000);
  };

  return (
    <Card>
      <div className="flex items-center gap-2"><Plus size={16} className="text-neon" /><span className="text-[15px] font-bold">{m.addTitle}</span></div>
      <label className="mt-3 block text-[12px] text-muted">{m.place}
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={m.search} className="mt-1 block h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-[14px] text-ink outline-none focus:border-neon" />
      </label>
      <div data-testid="place-list" className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-line">
        {GROUP_ORDER.map((g) => { const list = shown.filter((p) => p.group === g); if (!list.length) return null; return (
          <div key={g}>
            <div className="sticky top-0 z-[1] bg-surface-2 px-3 py-1 font-mono text-[10.5px] uppercase tracking-wider text-muted">{m.groups[g]}</div>
            <div className="flex flex-wrap gap-1.5 p-2">
              {list.map((p) => { const r = w.manual?.places[p.id]; return (
                <button key={p.id} onClick={() => setPlaceId(p.id)} className={cx("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px] font-semibold", placeId === p.id ? "border-neon bg-neon/10 text-neon" : "border-line-strong text-ink-2 hover:text-ink")}>
                  <i className={cx("h-1.5 w-1.5 rounded-full", !r ? "bg-line-strong" : r.status === "critical" ? "bg-crit" : r.status === "busy" ? "bg-warn" : "bg-ok")} />{p.name}
                </button>
              ); })}
            </div>
          </div>
        ); })}
      </div>
      {place && (
        <div className="mt-3 rounded-xl border border-line bg-surface-2/60 p-3">
          <div className="flex items-baseline justify-between gap-2"><span className="text-[15px] font-bold">{place.name}</span><span className="text-[12px] text-muted">{m.measure[place.measure]}</span></div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {place.chips.map(([a, b]) => <button key={`${a}-${b}`} data-testid="chip" onClick={() => void submit({ min: a, max: b })} className="rounded-lg border border-line-strong px-2.5 py-1.5 font-mono text-[12.5px] font-semibold hover:border-neon hover:text-neon">{fmt(a, lang)}-{fmt(b, lang)}</button>)}
          </div>
          <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
            <label className="min-w-[180px] flex-1 text-[12px] text-muted">{m.range}
              <input data-testid="range-input" value={text} onChange={(e) => setText(e.target.value)} inputMode="text" placeholder={m.rangePh} aria-invalid={!!err} className={cx("mt-1 block h-11 w-full rounded-lg border bg-surface px-3 font-mono text-[15px] text-ink outline-none", err ? "border-crit" : "border-line-strong focus:border-neon")} />
            </label>
            <label className="w-[104px] text-[12px] text-muted">{m.time}
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="mt-1 block h-11 w-full rounded-lg border border-line-strong bg-surface px-2 font-mono text-[14px] text-ink" />
            </label>
            {time && <button type="button" onClick={() => setTime("")} className="h-11 rounded-lg border border-line-strong px-2.5 text-[12px] font-semibold">{m.now}</button>}
            <button type="submit" data-testid="add-entry" disabled={!!err || !range} className="h-11 rounded-lg bg-neon px-4 text-[14px] font-extrabold text-on-neon disabled:opacity-40">{m.add}</button>
          </form>
          <p className="mt-1.5 min-h-5 text-[12.5px]">
            {err ? <span className="font-semibold text-crit">{m.errors[err]}{err === "too_many" ? ` (${m.tooManyMax(fmt(place.cap, lang))})` : ""}</span>
              : preview?.wait ? <span className="text-ink-2">{m.previewWait(waitText(preview.wait))}</span>
              : preview && place.capacity ? <span className="text-ink-2">{m.previewCrowd(Math.round((preview.mid / place.capacity) * 100))}</span> : null}
          </p>
          {place.facility && <UnitsRow pulse={pulse} place={place} />}
        </div>
      )}
      <p aria-live="polite" className={cx("mt-2 min-h-5 text-[12.5px] font-semibold", msg?.ok ? "text-neon" : "text-crit")}>{msg?.text}</p>
    </Card>
  );
}

export function UnitsRow({ pulse, place }: { pulse: ReturnType<typeof useOpsPulse>; place: ManualPlace }) {
  const m = useMT();
  const units = pulse.world?.manual?.units ?? {};
  const n = unitsFor(place, units);
  const changed = units[place.id] !== undefined;
  const set = (v: number) => pulse.manual.setUnits(place.id, Math.max(1, Math.min(500, v)));
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-line pt-2 text-[12.5px]">
      <span className="text-muted">{m.units}:</span>
      <button aria-label="-" onClick={() => set(n - 1)} className="grid h-8 w-8 place-items-center rounded-lg border border-line-strong font-bold">−</button>
      <span className="min-w-8 text-center font-mono text-[15px] font-bold">{n}</span>
      <button aria-label="+" onClick={() => set(n + 1)} className="grid h-8 w-8 place-items-center rounded-lg border border-line-strong font-bold">+</button>
      <span className="text-muted">{m.unitName[place.group]} · {Math.round(throughput(place, units) * 10) / 10} {m.perMin}</span>
      {changed && <button onClick={() => pulse.manual.setUnits(place.id, null)} className="text-[12px] font-semibold text-info underline">{m.unitsReset}</button>}
    </div>
  );
}

function EntryList({ pulse, entries, places }: { pulse: ReturnType<typeof useOpsPulse>; entries: ManualEntry[]; places: ManualPlace[] }) {
  const m = useMT();
  const lang = useOpsLang();
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const name = (id: string) => places.find((p) => p.id === id)?.name ?? id;
  const typed = entries.filter((e) => e.source === "typed").sort((a, b) => b.t - a.t);
  const groups = useMemo(() => { const map = new Map<string, ManualEntry[]>(); for (const e of entries) if (e.groupId) map.set(e.groupId, [...(map.get(e.groupId) ?? []), e]); return [...map.entries()].sort((a, b) => Math.min(...b[1].map((x) => x.t)) - Math.min(...a[1].map((x) => x.t))); }, [entries]);
  const label = (l?: string) => { const [k, s, a] = (l ?? "").split("|"); return m.groupLabel(m.kinds[k as EventKind] ?? k ?? "", m.sizes[s as EventSize] ?? s ?? "", name(a ?? "")); };

  const exportJson = () => {
    const data = { app: "pulse-manual", venueId: pulse.world?.venueId, savedAt: new Date().toISOString(), entries: entries.map(({ id: _id, venueId: _v, ...e }) => e), units: pulse.world?.manual?.units ?? {} };
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" })); a.download = `pulse-scenariu-${pulse.world?.venueId ?? ""}.json`; a.click(); URL.revokeObjectURL(a.href);
  };
  const importJson = async (f: File) => {
    try { const data = JSON.parse(await f.text()); const r = await pulse.manual.importData({ entries: data.entries ?? [], units: data.units }); setMsg(r.ok ? m.imported(r.count ?? 0) : m.errors.offline); }
    catch { setMsg(m.errors.not_a_number); }
    window.setTimeout(() => setMsg(""), 4000);
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[15px] font-bold">{m.listTitle}</span>
        <span className="font-mono text-[12px] text-muted">{entries.length}</span>
        <div className="ml-auto flex flex-wrap gap-1.5">
          <button onClick={exportJson} disabled={!entries.length} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong px-2.5 text-[12px] font-semibold disabled:opacity-40"><Download size={13} />{m.exportJson}</button>
          <button onClick={() => file.current?.click()} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong px-2.5 text-[12px] font-semibold"><Upload size={13} />{m.importJson}</button>
          <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = ""; }} />
          <button data-testid="reset-all" onClick={() => setConfirm(true)} disabled={!entries.length} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-crit/50 px-2.5 text-[12px] font-semibold text-crit disabled:opacity-40"><RotateCcw size={13} />{m.resetAll}</button>
        </div>
      </div>
      {msg && <p className="mt-1 text-[12.5px] font-semibold text-neon">{msg}</p>}
      {confirm && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-crit/50 bg-crit/10 p-2.5 text-[13px]">
          <span className="flex-1">{m.resetConfirm}</span>
          <button data-testid="reset-confirm" onClick={() => { pulse.manual.reset(); setConfirm(false); }} className="h-8 rounded-lg bg-crit px-3 font-bold text-white">{m.yesReset}</button>
          <button onClick={() => setConfirm(false)} className="h-8 rounded-lg border border-line-strong px-3 font-semibold">{m.cancel}</button>
        </div>
      )}
      {!entries.length && <p className="mt-3 rounded-lg border border-dashed border-line-strong p-4 text-[13px] text-muted">{m.listEmpty}</p>}
      <div className="mt-3 max-h-[62vh] space-y-3 overflow-y-auto pr-1">
        {typed.length > 0 && <ul data-testid="typed-list" className="divide-y divide-line rounded-lg border border-line">
          {typed.map((e) => (
            <li key={e.id} className="flex items-center gap-2 px-3 py-2 text-[13px]">
              <span className="w-12 shrink-0 font-mono text-[12px] text-muted">{toClock(e.t)}</span>
              <span className="min-w-0 flex-1 truncate font-semibold">{name(e.placeId)}</span>
              <span className="font-mono">{fmt(e.min, lang)}{e.max !== e.min ? `-${fmt(e.max, lang)}` : ""}</span>
              <button aria-label={`${m.remove} ${name(e.placeId)}`} onClick={() => pulse.manual.remove(e.id)} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-crit/10 hover:text-crit"><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>}
        {groups.map(([gid, list]) => (
          <div key={gid} className="rounded-lg border border-dashed border-info/50">
            <div className="flex items-center gap-2 px-3 py-2">
              <Zap size={13} className="text-info" />
              <span className="font-mono text-[12px] text-muted">{toClock(Math.min(...list.map((x) => x.t)))}</span>
              <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{label(list[0]?.groupLabel)}</span>
              <span className="font-mono text-[11px] text-muted">{new Set(list.map((x) => x.placeId)).size} loc.</span>
              <button data-testid="remove-group" onClick={() => pulse.manual.remove(gid)} className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12px] font-semibold text-muted hover:bg-crit/10 hover:text-crit"><Trash2 size={13} />{m.removeGroup}</button>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
