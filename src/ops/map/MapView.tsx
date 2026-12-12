import { lazy, Suspense, useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";
import { useLocation } from "react-router-dom";
import { FACILITIES, LANDMARKS, MAP_H, MAP_W, SEA_Y, STAGES, ZONES } from "@shared/venue";
import type { FacilityState, IncidentCluster } from "@shared/types";
import { cx, heatGradient, tone } from "../kit/primitives";

const RealMap = lazy(() => import("./RealMap").then((module) => ({ default: module.RealMap })));

export type MapMode = "real" | "schema";

export function SchematicMapView({
  facilities,
  onPick,
  selected,
  heat = true,
  labels = true,
  showLandmarks = false,
  compact = false,
}: {
  facilities: FacilityState[];
  onPick?: (id: string) => void;
  selected?: string;
  heat?: boolean;
  labels?: boolean;
  showLandmarks?: boolean;
  compact?: boolean;
}) {
  const reduce = useReducedMotion();
  const states = Object.fromEntries(facilities.map((f) => [f.id, f]));
  return (
    <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className="block h-full w-full rounded-md bg-bg-deep" role="img" aria-label="Harta live a festivalului">
      <defs>
        <radialGradient id="sand"><stop stopColor="var(--color-navy)" stopOpacity=".72" /><stop offset="1" stopColor="var(--color-bg-deep)" /></radialGradient>
        <radialGradient id="heat-ok"><stop stopColor="var(--color-ok)" stopOpacity=".32" /><stop offset="1" stopColor="var(--color-ok)" stopOpacity="0" /></radialGradient>
        <radialGradient id="heat-ok-2"><stop stopColor="var(--color-ok-2)" stopOpacity=".32" /><stop offset="1" stopColor="var(--color-ok-2)" stopOpacity="0" /></radialGradient>
        <radialGradient id="heat-warn"><stop stopColor="var(--color-warn)" stopOpacity=".34" /><stop offset="1" stopColor="var(--color-warn)" stopOpacity="0" /></radialGradient>
        <radialGradient id="heat-hot"><stop stopColor="var(--color-hot)" stopOpacity=".36" /><stop offset="1" stopColor="var(--color-hot)" stopOpacity="0" /></radialGradient>
        <radialGradient id="heat-crit"><stop stopColor="var(--color-crit)" stopOpacity=".40" /><stop offset="1" stopColor="var(--color-crit)" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="1000" height="640" fill="url(#sand)" />
      <rect y={SEA_Y} width="1000" height="50" fill="var(--color-navy-2)" />
      {[600, 615, 630].map((y) => (
        <path key={y} d={`M0 ${y} Q140 ${y - 9} 280 ${y} T560 ${y} T840 ${y} T1120 ${y}`} fill="none" stroke="var(--color-info)" strokeOpacity=".14" />
      ))}
      {!compact && <text x="500" y="623" textAnchor="middle" fill="var(--color-muted)" fontSize="11" letterSpacing="3">MAREA NEAGRĂ</text>}
      {!compact && ZONES.map((z) => (
        <g key={z.id}>
          <rect x={z.rect.x + 5} y={z.rect.y + 5} width={z.rect.w - 10} height={z.rect.h - 10} fill="none" stroke="var(--color-line-strong)" strokeOpacity=".35" strokeDasharray="5 8" />
          {labels && <text x={z.rect.x + 17} y={z.id === "north" || z.id === "center" ? z.rect.y + 22 : z.rect.y + z.rect.h - 14} fill="var(--color-muted)" opacity=".75" fontSize="10.5" letterSpacing="2">{z.name.ro.toUpperCase()}</text>}
        </g>
      ))}
      {heat && facilities.map((f) => {
        const meta = FACILITIES.find((x) => x.id === f.id)!;
        return f.waitMin > 3 && <circle key={`h${f.id}`} cx={meta.x} cy={meta.y} r={36 + f.waitMin * 3.6} fill={heatGradient(f.waitMin)} style={{ mixBlendMode: "screen" }} />;
      })}
      {STAGES.map((s) => {
        const playing = s.id === "main";
        return (
          <g key={s.id}>
            <rect x={s.x - 55} y={s.y - 14} width="110" height="28" rx="7" fill="var(--color-surface-2)" stroke={playing ? "var(--color-neon)" : "var(--color-line-strong)"} />
            <text x={s.x} y={s.y + 5} fill="var(--color-ink)" fontSize="12.5" fontWeight="700" textAnchor="middle">{s.name}</text>
            {playing && [0, 1, 2].map((n) => <rect key={n} x={s.x + 42 + n * 4} y={s.y - 9 - (n % 2) * 3} width="2" height={5 + (n % 2) * 4} fill="var(--color-neon)" />)}
          </g>
        );
      })}
      {showLandmarks && LANDMARKS.map((item) => (
        <g key={item.id}>
          <rect x={item.x - 4} y={item.y - 10} width="8" height="8" rx="2" fill="var(--color-info)" opacity=".75" />
          <text x={item.x + 8} y={item.y - 3} fill="var(--color-muted)" fontSize="10.5">{item.label.ro}</text>
        </g>
      ))}
      {FACILITIES.map((meta) => {
        const f = states[meta.id];
        if (!f) return null;
        const r = Math.max(7, Math.min(24, 6.5 + Math.sqrt(Math.max(0, f.waitMin)) * 2.2));
        const elevated = f.waitMin >= 5;
        return (
          <g key={f.id} onClick={() => onPick?.(f.id)} className={onPick ? "cursor-pointer" : ""}>
            {(f.waitMin >= 8 || f.status === "critical") && !reduce && (
              <circle cx={meta.x} cy={meta.y} r={r + 4} fill="none" stroke={tone(f.waitMin)} strokeWidth="1.75" opacity=".75">
                <animate attributeName="r" values={`${r + 2};${r + 16}`} dur={f.status === "critical" ? "1.2s" : "2.4s"} repeatCount="indefinite" />
                <animate attributeName="opacity" values=".75;0" dur="2.4s" repeatCount="indefinite" />
              </circle>
            )}
            <circle
              cx={meta.x}
              cy={meta.y}
              r={r}
              fill={f.status === "closed" ? "var(--color-surface-3)" : tone(f.waitMin)}
              fillOpacity={f.waitMin < 4 ? ".75" : ".94"}
              stroke={f.status === "closed" ? "var(--color-crit)" : selected === f.id ? "var(--color-neon)" : "var(--color-bg)"}
              strokeWidth={selected === f.id ? 3.5 : 2}
            />
            {f.status === "closed" && (
              <g stroke="var(--color-crit)" strokeWidth="3" strokeLinecap="round">
                <path d={`M${meta.x - 4} ${meta.y - 4} l8 8`} />
                <path d={`M${meta.x + 4} ${meta.y - 4} l-8 8`} />
              </g>
            )}
            {labels && (
              <text x={meta.x} y={meta.y + r + 14} textAnchor="middle" fill={elevated ? "var(--color-ink)" : "var(--color-ink-2)"} stroke="var(--color-bg)" strokeWidth="3" paintOrder="stroke" fontSize="11" fontWeight={elevated ? "700" : "600"}>
                {elevated ? `${meta.short} · ${Math.round(f.waitMin)}m` : meta.short}
              </text>
            )}
            <title>{meta.name.ro} · {f.status === "closed" ? "ÎNCHISĂ · " : ""}{f.waitMin.toFixed(1)} min</title>
          </g>
        );
      })}
    </svg>
  );
}

function readModeFromLocation(search: string): MapMode | null {
  const override = new URLSearchParams(search).get("map");
  return override === "real" || override === "schema" ? override : null;
}

function initialMode(search: string): MapMode {
  const override = readModeFromLocation(search);
  if (override) return override;
  try {
    const saved = localStorage.getItem("pulse.map.mode");
    return saved === "schema" ? "schema" : "real";
  } catch {
    return "real";
  }
}

export function MapView({
  facilities,
  onPick,
  selected,
  heat = true,
  labels = true,
  showLandmarks = false,
  compact = false,
  clusters = [],
  festivalMinute = 0,
  mode: controlledMode,
  onModeChange,
}: {
  facilities: FacilityState[];
  onPick?: (id: string) => void;
  selected?: string;
  heat?: boolean;
  labels?: boolean;
  showLandmarks?: boolean;
  compact?: boolean;
  clusters?: IncidentCluster[];
  festivalMinute?: number;
  mode?: MapMode;
  onModeChange?: (mode: MapMode) => void;
}) {
  const location = useLocation();
  const [internalMode, setInternalMode] = useState<MapMode>(() => initialMode(location.search));
  const mode = controlledMode ?? internalMode;

  const setMode = (next: MapMode) => {
    if (onModeChange) onModeChange(next);
    else setInternalMode(next);
  };

  useEffect(() => {
    const override = readModeFromLocation(location.search);
    if (override) setMode(override);
  }, [location.search]);

  useEffect(() => {
    try { localStorage.setItem("pulse.map.mode", mode); } catch { /* Storage can be disabled. */ }
  }, [mode]);

  const maxWait = Math.max(0, ...facilities.map((facility) => facility.waitMin));

  return (
    <div className="relative h-full w-full">
      {mode === "real" ? (
        <Suspense fallback={<div className="absolute inset-0 animate-pulse bg-bg-deep" />}>
          <RealMap
            facilities={facilities}
            selected={selected}
            onPick={onPick}
            maxWait={maxWait}
            clusters={clusters}
            festivalMinute={festivalMinute}
            heat={heat}
            labels={labels}
            showLandmarks={showLandmarks}
            onFailure={() => setMode("schema")}
          />
        </Suspense>
      ) : (
        <div className="absolute inset-0">
          <SchematicMapView
            facilities={facilities}
            onPick={onPick}
            selected={selected}
            heat={heat}
            labels={labels}
            showLandmarks={showLandmarks}
            compact={compact}
          />
        </div>
      )}
      {!onModeChange && (
        <button
          onClick={() => setMode(mode === "real" ? "schema" : "real")}
          className="absolute right-3 top-3 z-30 flex overflow-hidden rounded-md border border-line-strong bg-bg/85 font-mono text-[10.5px] backdrop-blur-md"
        >
          <span className={cx("px-2.5 py-1 transition-colors", mode === "real" ? "bg-surface-3 font-semibold text-ink" : "text-muted")}>Hartă</span>
          <span className={cx("border-l border-line-strong px-2.5 py-1 transition-colors", mode === "schema" ? "bg-surface-3 font-semibold text-ink" : "text-muted")}>Schemă</span>
        </button>
      )}
    </div>
  );
}
