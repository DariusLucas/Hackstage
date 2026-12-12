# PULSE v2 — "The dashboard has a heartbeat"

Addendum to `docs/DESIGN.md`. All tokens, colors, type rules from DESIGN.md still apply.
Problem (architect review, 1920×1080 screenshots): the dashboard reads as a static admin panel. The ECG/pulse motif
exists only in the logo, numbers have no history, the map barely moves, only the A/B view has charts,
INCIDENTE and DEMO are mostly empty space. Goal: on the projector it must look **alive** — every few seconds
something visibly reacts to the festival — without becoming noisy.

Library: **recharts 3** (already installed — AreaChart with gradient fills, ComposedChart, RadialBarChart, Sankey,
BarChart, ReferenceLine/ReferenceArea, Brush). Do NOT add MUI or other chart libs. Motion via `motion/react`.
Every animation respects `prefers-reduced-motion` (static fallback).

Motion principles:
- **One heartbeat**: a single global beat (`useHeartbeat()`), BPM derived from activity:
  `bpm = clamp(60 + reportsPerMin * 1.5, 60, 150)`. Things that "pulse" sync to it (logo mark, live dot,
  ECG strip spikes, critical node rings). The whole UI literally beats faster when the festival is stressed.
- **Change = flash**: when a value changes, its container gets a 600 ms neon (or crit if worse) border flash +
  number count-up. Never flash more than once per second per element.
- **Data enters, never pops**: new list items slide in (y 8 → 0, opacity), removed items collapse.
- Severity escalates color AND tempo: ok calm, busy slow ping, critical fast ping + glow.

---

## 1. Shared kit — `src/ops/kit/` (build first; every view uses it)
| Component | Spec |
|---|---|
| `useHeartbeat(reportsPerMin)` | returns `{bpm, beat}`; `beat` increments each beat (requestAnimationFrame clock, not setInterval drift). Context provider at OpsApp root. |
| `useSeries(key, value, max=120)` | client ring buffer of snapshot values keyed by name (reportsPerMin, maxWait, validatedPct, activeDevices, humanDevices, openClusters, per-facility wait already in `history`). Sampled once per festival minute. Lives in a module store so views share it. |
| `<CountUp value format>` | spring-animated number (motion `useSpring`), fixed-width mono, formats: int, `pct1` (one decimal, e.g. `92.9%`), `min`, `lei`. **All percentages everywhere go through this — fixes the unrounded `VALIDAT 92.857142857142867%` bug.** |
| `<Sparkline data color>` | recharts AreaChart, no axes, 2px stroke, vertical gradient fill `color@35% → 0`, last point = 4px dot with ping. Height 28–40. |
| `<FlashBox when>` | wrapper that flashes border on change (neon better / crit worse). |
| `<EcgLine>` | SVG polyline ECG that scrolls right→left continuously; spikes inserted on each `beat` and **extra spike per incoming report** (amplitude ∝ level: S small, M mid, L big, colored by level). Stroke neon, turns warn/crit when max wait > 8 / > 15. Glow via `filter: drop-shadow`. Canvas OK if smoother. |
| `<StatTile label value series delta>` | eyebrow, CountUp value, Sparkline under it, delta chip (`▼ 3 min` neon if better). |
| `<RadialGauge value max label>` | recharts RadialBarChart 220°, track `surface-2`, bar heat-colored, center CountUp. |
| `<SectionHeader eyebrow title actions>` | consistent headers. |
| Chart theme | one `chartTheme` object: axis tick `muted` 11px mono, grid only horizontal `line`, tooltip = surface-2 card with border-line, rounded-md, mono values; cursor = 1px neon line. Use everywhere. |

## 2. Top bar + global
- **Festival heartbeat strip**: full-width `<EcgLine>` 26 px tall directly under the top bar (above the lineup ribbon),
  subtle (`opacity .85`), with a right-edge label "PULS · {bpm} BPM" in mono 10px. This is the signature element.
- Stat chips become mini StatTiles: value (CountUp) + 40×14 sparkline inline (reports/min, validated %, devices).
- The **logo mark pulses** (scale 1 → 1.08 → 1 with glow) on each beat; live dot blinks on beat (not on CSS timer).
- Clock: seconds-feel — the colon blinks on beat; speed tag `×10` unchanged.
- Rail active item: neon bar slides between items (layoutId animation).
- Route transitions: content fades/rises 8px (AnimatePresence keyed by path).

## 3. LIVE view
Layout at 1920×1080 and 1440×900, still no page scroll: map (left) | incidents column (right) | bottom strip.

### 3.0 Real map (user request: "even a real map would be cool")
- Use **MapLibre GL JS** (`maplibre-gl`, add as the ONE new dependency, pinned exactly: `maplibre-gl@6.19.0`) with the
  free **CARTO Dark Matter** vector style, no API key: `https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json`.
  Attribution required and visible (small, bottom-left, muted): "© OpenStreetMap contributors © CARTO".
  (Google Maps would need an API key + billing — not used.)
- Venue placed on a real beach: **Costinești, Constanța, Romania** (Black Sea is EAST of the beach there).
  Add `VENUE_GEO` to `shared/venue.ts` (additive): an anchor (lat/lng of the venue center, start around 43.947 N, 28.637 E —
  verify against the tiles that the venue footprint sits on the sand between town and sea, adjust), a size in meters
  (~900 m × 560 m), and a rotation, plus a pure helper `toLngLat(x, y)` converting the 1000×640 venue coords (sea = bottom)
  to real coordinates (sea = east). Map camera: `bearing` chosen so the **sea appears at the bottom of the screen** exactly
  like the SVG layout (≈ 270°), `pitch` 40°, zoom fitting the venue; slow cinematic idle drift (bearing ± 3°, 60 s loop) that pauses on interaction.
- Restyle the base map to the palette on load: water → `navy-2`, land → `bg-deep`, roads → `line-strong` at 40%,
  labels → `muted`; hide POI clutter. The festival layer must dominate.
- Festival layers (native MapLibre layers from GeoJSON, updated via `setData` on each snapshot — no re-creation):
  - **heatmap layer** weighted by facility wait (+ stage crowd while playing) with the 5-step heat ramp → the "real" thermal look;
  - **venue footprint** polygon: neon 1px dashed outline + 4% neon fill; zone outlines faint;
  - facility **circle layer** (radius by queue, color by heat, stroke bg) + symbol layer labels (Montserrat isn't in the tiles'
    glyphs — use the style's default font or render labels as HTML markers);
  - stages + landmarks (Lidl, Patinoar cu role) as HTML markers styled like the SVG chips; selected facility gets a neon ring.
- Motion overlay: a `<canvas>` absolutely positioned over the map, redrawn each frame using `map.project(lngLat)` for
  crowd-flow particles, set-end shockwaves, redirect arrows and ping rings (so they stay glued to the map on pan/zoom/pitch).
- Interactions: click facility → `flyTo` (1.2 s ease) centered + slightly zoomed, select it; click an incident card → same flyTo;
  "Recentrează" button returns to the venue view.
- **Fallback (required for the Wi-Fi-down demo)**: toggle chip "Hartă reală / Schemă" in the map header. If the style/tiles
  fail to load within 4 s, or `feed === "sim"` and tiles are unreachable, automatically switch to the existing SVG schematic map
  (with all the same motion layers drawn in SVG). Remember the choice in localStorage.
- Phone app keeps the SVG map (offline-friendly, battery) — out of scope here.
1. **Map motion**
   - **Crowd flow particles**: while a wave is active (τ 0–25 min after a slot end, use `nextWave`/lineup + facility trends),
     emit small particles (r 2–3, neon/heat colored, 60% opacity) from the stage along a gentle curved path (quadratic bezier)
     to each facility, count proportional to that facility's arrival share (cap 120 particles total, pooled; `requestAnimationFrame`).
     Baseline: sparse ambient particles from gates inward.
   - **Set-end shockwave**: when a slot ends, 2 concentric rings expand from the stage (0 → 260 units, 1.6 s, fading).
   - **Redirect arrows**: when a cluster's fix is approved / redirect active, animated dashed arrows
     (stroke-dashoffset loop) from the overloaded facility to each target, width ∝ share, label chip "39%".
   - Node rings: ping speed by status (ok none, busy 2.4 s, critical 1.2 s + glow); node radius springs on queue change.
   - Stage "playing" glow breathes on the beat; equalizer bars animate with randomized heights.
   - Hover a facility: the node lifts, a tooltip card shows Sparkline of its wait (from `history`) + confidence bar.
2. **Incident column**: top card gets a **RadialGauge** (estimated wait vs 20 min) next to the facility name and a
   wait Sparkline; fix block's "−3 MIN" counts up; approving morphs the button into "ALOCAT ✓" with a check draw animation;
   resolving: the card plays a neon sweep then collapses into the "rezolvat" list. New clusters slide in with a crit flash.
3. **Bottom strip → "Pulsul festivalului"**: replace the plain tiles row with:
   - Left (≈55%): **live ComposedChart** over the last 60 fest-min: Area = max wait (heat gradient fill), Line = reports/min
     (right axis, info color), **ReferenceLine per set end** (vertical dashed, label artist), ReferenceArea for active wave.
     Animates as new points arrive (no full re-render flicker: stable keys, `isAnimationActive` only on append).
   - Right: 3 StatTiles with sparklines: "Așteptare max", "Timp median rezolvare", "Întrebări trimise / plafon"
     (replace "istoric indisponibil" with real sparkline from useSeries).
   - The feed ticker moves into a slim auto-scrolling marquee line above the chart (items slide in from the right, colored dot).

## 4. INCIDENTE
Fill the empty space and translate: kinds/status to RO pills (`queue`→"Coadă", `access`→"Acces", `safety`→"Siguranță",
`open`→"Deschis", `assigned`→"Alocat", `resolved`→"Rezolvat"; filter chips too).
Top row of 4 StatTiles: Deschise, Rezolvate, Median rezolvare, Bucle închise (all with sparklines).
Charts row: (a) BarChart "Incidente per punct" (horizontal, heat colored by worst severity),
(b) "Timp până la rezolvare" histogram, (c) **Sankey "Fluxul semnalelor"**: Sursă (Senzori / Oameni / Boți) → Validat / Respins →
Cluster → Rezolvat (recharts Sankey, neon/info/muted links). Table below with row hover sparkline; severity as colored bar.

## 5. ROATA
- Header KPIs as StatTiles with sparklines (spins over time, cost today vs budget **RadialGauge**, cost/spin).
- Replace static donut with **a live mini wheel** (same SVG style as the phone wheel) slowly idling, which actually spins
  and lands when a real spin happens (listen to world.wheel changes: wonToday deltas), plus a "Ultimul câștig" ticker.
- RadialBarChart "Stoc rămas" per prize (stock / initial), BarChart "Câștigate azi vs plafon".
- Odds editing: when a weight changes, the probabilities column animates (CountUp) and the wheel segments resize with a spring.

## 6. PLAN B
- Delay scenario: animated **before/after mini-Gantt** of the affected stage (slots slide right by delayMin) and the moved trigger markers.
- Compensations: **waterfall/stacked bar** building the total cost per option; total in CountUp mega type.
- Messages tabs: switching language crossfades; critical approval toggles animate a lock → check.

## 7. RAPORT
- Add AreaChart "Așteptare maximă pe zone în timp" (stacked by zone, set-end reference lines), BarChart top-10 peak wait,
  and keep the heat grid (cells fade in column by column on mount, 15 ms stagger). ROI number counts up on input change.

## 8. DEMO (director)
Two columns: left = controls (existing, bigger, with keyboard hints chips `E` `Q` `W` `R`), right = **live preview**:
an `<iframe src="/p?mock=1">` inside a phone frame (rounded 44px, notch, 390×844 scaled 0.7) so the presenter sees the phone
experience on the projector, + a live event log (feed) and the EcgLine. Each button press flashes and logs "20:16 · Set încheiat: Lil Dunăre".

## 9. LANDING `/`
- Full-viewport animated background: 3–4 slow horizontal EcgLines at different depths/opacities scrolling,
  plus faint floating crowd particles; navy radial glow breathing on a 72 BPM beat.
- Live strip under the CTAs fetched from the socket (or SIM): "1.202 dispozitive · 31 raportări/min · 2 bucle închise" with CountUp.
- Cards: hover tilt (3°) + neon border trace animation.

## 10. Performance & quality bar
- 60 fps on a laptop at 1920×1080: particles + ECG in a single rAF loop per canvas/SVG; memoize map static layers;
  recharts charts get `isAnimationActive={false}` for streaming updates except deliberate entrances.
- No layout shift; no horizontal scroll; LIVE fits 1440×900 and 1920×1080 without page scroll.
- Reduced motion: no particles, no scrolling ECG (static ECG), no count-up (instant), no flashes.
- Romanian copy with correct diacritics everywhere.
