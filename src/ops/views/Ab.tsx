import { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useOpsPulse } from "../data";
import { cx, Card, Eyebrow, Btn, facilityName, tone } from "../kit/primitives";

export function Ab({ pulse }: { pulse: ReturnType<typeof useOpsPulse> }) {
  const ab = pulse.world?.ab;
  const [frame, setFrame] = useState(0);
  const [kind, setKind] = useState<"toilet" | "bar" | "gate">("toilet");
  const [playing, setPlaying] = useState(true);
  const data = ab?.frames ?? [];
  const f = data[Math.min(frame, Math.max(0, data.length - 1))];
  const colors = ["var(--color-info)", "var(--color-warn)", "var(--color-hot)", "var(--color-ok-2)"];

  useEffect(() => {
    if (!playing || !data.length) return;
    const id = window.setInterval(() => setFrame((n) => (n + 1) % data.length), 125);
    return () => clearInterval(id);
  }, [playing, data.length]);

  const series = (policy: "naive" | "pulse") => data.map((d) => ({ t: d.t, ...d[policy], max: policy === "naive" ? d.naiveMax : d.pulseMax }));

  const controls = (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <h1 className="display text-[32px] leading-none lg:text-[40px]">Aceeași mulțime. Două strategii.</h1>
      <div className="flex gap-2">
        <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="h-9 rounded-md border border-line-strong bg-surface px-3 text-xs text-ink">
          <option value="toilet">Toalete</option>
          <option value="bar">Baruri</option>
          <option value="gate">Porți</option>
        </select>
        <Btn onClick={() => pulse.runAb(kind)}>Rulează simularea</Btn>
      </div>
    </div>
  );

  if (!ab || !f) {
    return (
      <div>
        {controls}
        <Card>
          <p className="text-sm text-muted">Rulează simularea pentru a compara timpii calculați din același val de sosiri.</p>
        </Card>
      </div>
    );
  }

  const sharedY = Math.max(5, Math.ceil(Math.max(ab.summary.naivePeakMin, ab.summary.pulsePeakMin) / 5) * 5);

  const panel = (type: "naive" | "pulse") => (
    <Card className={cx(type === "naive" ? "border-crit/30" : "border-neon/30")}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <Eyebrow>{type === "naive" ? "NAIV · trimite la cel mai liber" : "PULSE · împarte proporțional"}</Eyebrow>
          <h2 className="h-section mt-1">{type === "naive" ? "Coadă nouă creată" : "Timpi egalizați"}</h2>
        </div>
        <div className={cx("display text-5xl leading-none", type === "naive" ? "text-crit" : "text-neon")}>
          {(type === "naive" ? ab.summary.naivePeakMin : ab.summary.pulsePeakMin).toFixed(1)}
          <small className="ml-1 text-base">MIN</small>
        </div>
      </div>

      <div className="mt-3 space-y-2 rounded-md bg-bg-deep p-3">
        {ab.facilityIds.map((id) => {
          const wait = f[type][id] ?? 0;
          return (
            <div key={id} className="grid grid-cols-[100px_1fr_72px] items-center gap-2">
              <span className="truncate text-xs font-semibold">{facilityName(id)}</span>
              <div className="h-2.5 overflow-hidden rounded-full bg-surface-2">
                <div className="h-full rounded-full transition-[width] duration-150" style={{ width: Math.min(100, (wait / sharedY) * 100) + "%", background: tone(wait) }} />
              </div>
              <span className="text-right font-mono text-xs tabular-nums">{wait.toFixed(1)} min</span>
            </div>
          );
        })}
      </div>

      <div className="mt-3 h-44">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={series(type)}>
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis dataKey="t" tick={{ fill: "var(--color-muted)", fontSize: 10 }} axisLine={false} tickLine={false} label={{ value: "minute după finalul setului", position: "insideBottom", fill: "var(--color-muted)", fontSize: 10, offset: -2 }} />
            <YAxis domain={[0, sharedY]} tick={{ fill: "var(--color-muted)", fontSize: 10 }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={{ background: "var(--color-surface)", border: "1px solid var(--color-line)" }} />
            {ab.facilityIds.map((id, i) => <Line key={id} type="monotone" dataKey={id} stroke={colors[i % colors.length]} dot={false} strokeWidth={2} isAnimationActive={false} />)}
            <Line type="monotone" dataKey="max" stroke="var(--color-ink)" dot={false} strokeWidth={3} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-[10.5px] text-muted">
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {ab.facilityIds.map((id, i) => (
            <span key={id} className="flex items-center gap-1">
              <i className="h-2 w-2 rounded-full" style={{ background: colors[i % colors.length] }} />
              {facilityName(id)}
            </span>
          ))}
          <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-ink" />Vârf maxim</span>
        </div>
        <span className={cx("font-mono", type === "naive" && ab.summary.naiveNewQueueAt ? "text-crit" : type === "pulse" ? "text-neon" : "text-muted")}>
          {type === "naive"
            ? (ab.summary.naiveNewQueueAt ? `⚠ Coadă nouă la ${facilityName(ab.summary.naiveNewQueueAt)}` : "Fără coadă nouă")
            : (ab.summary.pulseNewQueue ? "A apărut o coadă nouă" : "Nicio coadă nouă")}
        </span>
      </div>
    </Card>
  );

  return (
    <div className="space-y-3">
      {controls}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {panel("naive")}
        {panel("pulse")}
      </div>

      {/* Single Synchronized Playback Bar */}
      <Card className="flex flex-wrap items-center gap-4 px-4 py-3">
        <button
          type="button"
          onClick={() => setPlaying((v) => !v)}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line-strong bg-surface-2 px-3 font-mono text-[11px] text-ink transition hover:border-ink-2"
        >
          {playing ? <Pause size={13} /> : <Play size={13} />}
          {playing ? "Pauză (8 fps)" : "Redă (8 fps)"}
        </button>

        <div className="flex min-w-[200px] flex-1 items-center gap-3">
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-2">t = {f.t} min</span>
          <input
            aria-label="Cadru simulare"
            type="range"
            min="0"
            max={data.length - 1}
            value={frame}
            onChange={(e) => { setPlaying(false); setFrame(+e.target.value); }}
            className="w-full accent-neon"
          />
        </div>

        <span className="font-mono text-[10.5px] text-muted">
          Pulse nu trimite nimic dacă diferența &lt; 4 min · reevaluează la 2 min · simulează înainte de trimitere.
        </span>
      </Card>
    </div>
  );
}
