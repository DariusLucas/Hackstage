# PULSE — Design System & Screen Specs

Read fully before writing UI. Tokens live in `src/styles/tokens.css` (Tailwind v4 `@theme`), so utilities like
`bg-bg`, `bg-surface`, `bg-surface-2`, `bg-navy`, `text-ink`, `text-muted`, `text-neon`, `border-line`, `font-display`,
`font-mono`, `rounded-md`, `animate-ping-slow`, `animate-live` already exist. **Never hardcode hex in components** —
exception: SVG `fill`/`stroke` may use `var(--color-…)`.

---

## 1. Brand direction

Source: beach-please.ro — near-black night (`#05070A`), pure neon green (`#00FF00`), white, logo navy (`#081631`),
condensed heavy display type, Montserrat body. Hip-hop festival energy: loud, high-contrast, confident.

Pulse = **the festival's heartbeat monitor**. Signature motifs:
- **ECG line** (see `src/ui/Logo.tsx`): appears in the wordmark, as a section divider (thin neon ECG across a card top),
  and as the "live" loader. Never decorative clutter — max one ECG per screen region.
- **Ping rings**: facility nodes on maps emit a concentric ring (`animate-ping-slow`) whose color = severity.
  Critical nodes ping faster (1.2s). OK nodes don't ping.
- **Neon only means "alive / actionable / good"**. Primary CTA, live dot, OK state, progress. Don't use neon for decoration text.
- Dark only. No light theme. Night festival, battery-friendly, projector-friendly.

Voice (RO default): short, direct, a bit street, never corporate. "Mersi! Ai salvat pe cineva de o coadă."
Numbers always concrete: "~6 min", "42 de persoane", "−9 min".

## 2. Foundations

### Color roles
| Role | Token | Use |
|---|---|---|
| Page | `bg` `#05070A` | every page background |
| Card | `surface` | cards, panels |
| Raised | `surface-2` | inputs, nested cards, chips |
| Hover/active | `surface-3` | row hover, selected nav |
| Brand panel | `navy` / `navy-2` | hero blocks, phone lock-screen wallpaper gradient, QR card |
| Hairline | `line` / `line-strong` | 1px borders (cards always have `border border-line`) |
| Text | `ink` / `ink-2` / `muted` | primary / secondary / labels |
| Accent | `neon` / `neon-soft` / `neon-dim` | CTA bg (text `on-neon`), live, success, progress |
| Severity | `ok` → `ok-2` → `warn` → `hot` → `crit` | heat scale + queue levels |
| AI | `info` (cyan) for AI suggestions; `ai` magenta only for the tiny "AI" badge | |

**Queue levels → color** (used everywhere, keep consistent):
- Mică / S / wait < 5 min → `ok` (neon green)
- Medie / M / 5–15 min → `warn` (yellow)
- Mare / L / > 15 min → `crit` (red)
- Heat interpolation for continuous wait w (minutes): 0→`ok`, 4→`ok-2`, 8→`warn`, 14→`hot`, 20+→`crit`.
  Implement once as `heatColor(waitMin)` in the consumer's local utils.

**Severity 1–4** (clusters): 1 `ok-2`, 2 `warn`, 3 `hot`, 4 `crit` + `--glow-crit`.

Contrast rules: body text `ink` on `bg`/`surface`; `muted` only ≥ 12px labels. Text on neon = `on-neon` black, weight ≥ 700.
Text on `warn` = black. Text on `crit` = white.

### Type
| Style | Font | Size / weight | Use |
|---|---|---|---|
| Mega | `font-display` (Anton) uppercase | 64–120px | A/B peak numbers, wheel prize, lock-screen time |
| H1 | display uppercase | 40–56px | screen titles ("LIVE", "PLAN B") |
| H2 | display uppercase | 24–32px | card titles |
| Eyebrow | Montserrat 700, 11–12px, `tracking-[0.14em]` uppercase, `text-muted` | labels above values |
| Body | Montserrat 500, 15–16px | |
| Small | Montserrat 500, 13px | meta |
| Data | `font-mono` 700 tabular | clocks, wait minutes, counters, tokens |

Class `.display` = display font + uppercase + tight leading. Numbers are tabular globally.

### Space, radius, elevation
- 4px grid. Card padding 16 (phone) / 20 (ops). Gaps 12/16/24.
- Radius: chips/pills `rounded-full`; buttons `rounded-md` (10px, site value); cards `rounded-lg` (16px);
  phone sheets & lock-screen notification `rounded-xl` (24px).
- Cards: `bg-surface border border-line rounded-lg` + `shadow-[var(--shadow-card)]`. Highlighted card: `--glow-neon`. Critical: `--glow-crit`.
- `.grain` class on navy/hero surfaces only.

### Motion (use `motion` package — `import { motion, AnimatePresence } from "motion/react"`)
- Default transition: 220ms `--ease-snap`. Enter: fade + 8px rise. Exit: fade.
- Number changes (waits, counters): animate with spring, never jump. Wait minutes tween over 600ms.
- Lock-screen notification: drops from top (y −120% → 0, spring stiffness 380 damping 30) + device vibrate `navigator.vibrate([30,40,30])`.
- Tap feedback on answer buttons: scale 0.94 → 1, then the whole card collapses to a neon check.
- Wheel: 4.2s spin, cubic-bezier(.12,.75,.1,1), lands exactly on the server-chosen prize; then confetti (`canvas-confetti`, colors `#00FF00 #56FF50 #FFFFFF #FFD60A`).
- Respect `prefers-reduced-motion` (tokens.css already kills animations; also skip confetti).

### Iconography
`lucide-react`, stroke 2, 18–20px. Kind icons: gate `DoorOpen`, toilet `Toilet` (fallback `Bath`), bar `Beer`,
food `UtensilsCrossed`, stage `Music2`, AI `Sparkles`, staff `Users`, loop closed `CheckCircle2`, offline `WifiOff`,
live `Radio`, wheel `Disc3`, Plan B `CloudRain`/`Clock`/`MoveRight`, report `ScrollText`, settings `SlidersHorizontal`.

### Shared components (each app builds its own copy inside its folder; same look)
- **Button**: primary = `bg-neon text-on-neon font-bold rounded-md h-12 (phone) / h-10 (ops) px-5`, hover `bg-neon-soft`,
  active scale .97. Secondary = `bg-surface-2 border border-line-strong text-ink`. Danger = `bg-crit text-white`.
  Ghost = text only. Disabled = 40% opacity. Min touch target 48×48 on phone.
- **LevelButton** (Mică/Medie/Mare): full-width row of three, h-16, colored left dot + label + sub "~2 / ~10 / 20+ min".
  Border colored by level at 40% alpha, bg `surface-2`; on press fill with level color.
- **Pill/Badge**: `rounded-full px-2.5 h-6 text-xs font-bold uppercase tracking-wider`. Variants by severity color at
  15% bg + full-color text. LIVE badge: neon dot with `animate-live` + "LIVE". SIM badge: `warn` + "SIM · FEED SIMULAT".
- **Stat tile**: eyebrow label, big mono value, delta line (`▲ 12%` in crit or `▼` in ok — for waits, down is good).
- **Facility node (map)**: circle r = 8 + sqrt(queue)*0.9 (clamp 8..34), fill heatColor at 85%, stroke `bg` 2px,
  ping ring if status ≠ ok, label `short` under it in 11px 700 `ink-2` with a 3px `bg` text-stroke (paint-order stroke).
  Selected node: neon 2px outer ring.
- **ECGDivider**: 100% width, 16px tall SVG polyline in `neon` 1.5px, 50% opacity, single spike near 30%.

---

## 3. The map (shared visual language, phone + ops)

SVG `viewBox="0 0 1000 640"`, data from `shared/venue.ts`. Layers bottom→top:
1. Ground: `bg-deep`. Sand area: radial gradient from `navy` (center top) to `bg-deep`, very subtle.
2. Sea: rect y ≥ `SEA_Y` (590) filled `navy-2` with 3 thin wavy lines (`info` at 15% opacity). Label "MAREA NEAGRĂ" eyebrow style.
3. Zones: dashed 1px `line-strong` rect outlines, zone name eyebrow in the top-left corner (ops only).
4. Crowd heat: for each facility with waitMin > 3, a radial-gradient blob (r = 40 + waitMin*4) colored heatColor at 0→35% opacity,
   `mix-blend-mode: screen`. Stage crowd blobs too (neon at 12% opacity, r by expected crowd while set is playing).
5. Stages: rounded rect 90×26, `surface-2`, neon 1px border when playing; label display 14px. Playing stage shows a tiny
   equalizer (3 bars animating).
6. Landmarks (Lidl, patinoar, roata, info, medic): 22px icon chips `surface-2` + label. **Lidl and patinoar must be visible** — the questions reference them.
7. Facility nodes (above).
8. Phone only: "you are here" dot (neon, white ring) in the user's zone centroid.

Phone map is pinch-free: fits width, tap a node → bottom sheet. Ops map fills the main panel, hover → tooltip card, click → select + side panel.

---

## 4. Public phone app — `/p` (Luna B owns `src/public/**`)

Mobile-first 360–430px wide, `min-h-dvh`, safe-area padding (`env(safe-area-inset-*)`). Must look like a native app
running inside the festival app: a slim top strip "în aplicația Beach, Please! · powered by PULSE" (muted 11px) above the header.

### 4.1 Onboarding (first visit only, 3 steps, swipe/next, ≤ 10 seconds)
1. **Limba** — big wordmark animated (`<Logo animated size={56}/>`), tagline "Sistemul nervos al festivalului." Four huge
   language tiles 2×2: "Română / English / Български / Magyar" (no flags). Auto-preselect from `navigator.language`.
2. **Biletul tău** — 4 tiles: GA "General Access", GOLDEN "Golden Circle", VIP "VIP", CAMPING "Camping". Explain: "Primești doar mesajele care contează pentru biletul tău."
3. **Consimțământ** — two separate toggles (both visibly separate cards):
   - "Operațiuni (necesar pentru Pulse)": cozi, acces, siguranță. Default ON.
   - "Marketing (opțional)": oferte parteneri. Default OFF.
   Fine print: "ID pseudonim, fără nume, fără telefon. Poți șterge oricând." CTA **"Intră în Pulse"**.
   Then request Notification permission (optional, non-blocking).

### 4.2 Home (single scroll screen)
Header: `<Logo size={22}/>` left; right: reputation chip ("NOU" → "LOCALNIC" → "VETERAN" → "LEGENDĂ") + language switch.
Connection chip under header only if offline/sim: `WifiOff` "Offline — răspunsurile se trimit când revii".

Sections, in order:
1. **Next wave card** (navy, `.grain`): eyebrow "URMEAZĂ PE SCENA MARE", display artist name, mono countdown
   "se termină în 04:12" (festival time). Sub: "Pulse te anunță unde e liber când se termină."
2. **Harta cozilor** (reciprocity reward): the map (§3) at full width in a card, plus a sorted list below: facility name,
   level pill, "~6 min", trend arrow, and a **one-tap "Mai e coadă aici?"** chip row (S/M/L mini buttons) on each row.
   Each tap = a report (counts toward progress). Disable a facility's chips for 3 real minutes after tapping it ("Mersi ✓").
3. **Progress card**: "Raportări validate 3/5", 5 segment bar (neon filled segments, pulse animation on the newest),
   text "Încă 2 până la un spin la Roata Pulse". At ≥5 the card becomes the CTA **"Învârte roata"** (neon glow).
   After 10: "Spin bonus deblocat".
4. **Inbox** ("Pulse pentru tine"): loop-closure messages (CheckCircle2 neon) and recommendations
   ("Baia de pe plajă: ~3 min. Ai 2 min de mers.") and Plan B notices (critical ones get a `crit` left border + "OFICIAL").
5. Footer links: "Regulament Roata · Șanse transparente" (opens odds sheet), "Datele mele" (shows pseudonymous ID, consents, "Șterge datele").

### 4.3 Lock-screen notification (THE demo moment)
When a `question` event arrives (or on tap of a test button `?demo=1`), show a **full-screen simulated lock screen** overlay:
- Wallpaper: vertical gradient `navy` → `bg-deep` with a faint large ECG line and grain.
- Status bar fake (time, battery) top. Huge clock in display font (the *real* device time, hh:mm), date below in 15px.
- Notification card (iOS-like, `rgba(30,35,45,.72)` + `backdrop-blur-xl`, `rounded-xl`, 14px padding):
  row: `<PulseMark size={20}/>` "PULSE" eyebrow · "acum". Title bold: "Setul Lil Dunăre s-a terminat". Body:
  "E coadă mare la baia de lângă patinoarul cu role?" Then the **expanded action area** (as if long-pressed):
  three stacked buttons **Mică · Medie · Mare** (LevelButton style but iOS-ish translucent) + small "Nu știu" text button.
- One tap → button fills with level color → check animation → card morphs into
  "Mersi! 42 de persoane au confirmat." (social proof count from server ack/`socialProof`) → overlay fades after 1.6s
  back to Home, progress card animates +1.
- Also fire a real system notification via service worker if permission granted (`public/sw.js`, `showNotification`
  with `actions: [{action:'S',title:'Mică'},{action:'M',title:'Medie'},{action:'L',title:'Mare'}]`; notificationclick posts
  the answer back to the page via `clients` → page emits `report`). The simulated overlay is the guaranteed path.

### 4.4 Loop-closure toast
`loop:closed` event → top toast (navy, neon left bar, CheckCircle2): "Ai raportat coada de la baia de lângă patinoar —
**rezolvată în 6 minute.**" + vibrate. Stays 6s, then persists in Inbox. This must feel like a reward: tiny neon burst.

### 4.5 Roata Pulse (wheel) — `/p/roata`
- Full screen, `bg`. Title display "ROATA PULSE". Wheel SVG 300px: 6 segments (one per prize), alternating `surface-2`/`navy`,
  hairline neon separators, prize name in 11px bold uppercase along the radius, pointer at top = neon triangle with glow.
- Below: "Fiecare spin câștigă. Participare gratuită." + link "Vezi șansele" → sheet listing each prize with exact % and stock state.
- CTA "ÎNVÂRTE" (neon, 56px tall). Calls `spin()`; server picks prize; client animates to land on it (≥5 full turns).
- Result: confetti, prize name in Mega type, token in mono "PLS-7KQ2" inside a dashed neon box + QR (`qrcode.react`, fg `#05070A` on white, 160px)
  "Arată codul la standul Pulse". Spins left counter. Prize goes to "Premiile mele" list.

### 4.6 Offline
Outbox in localStorage; header chip shows count "2 în așteptare". On reconnect: chips animate out, toast "Sincronizat ✓".

### 4.7 i18n
All phone strings in `src/public/i18n.ts` as `Record<Lang, Dict>` (ro, en, bg, hu — write real translations, Bulgarian in Cyrillic,
Hungarian with proper accents). Facility names/landmarks come from `shared/venue.ts`.

---

## 5. Organizer dashboard — `/ops` (Luna C owns `src/ops/**`)

Desktop 1440×900 primary, must also look great on a 1920×1080 projector (fluid; use `clamp()` for type). Min supported width 1280.

### 5.1 Shell
- **Left rail** 72px, `surface`, icons + 10px labels: LIVE, INCIDENTE, PLAN B, SIMULARE A/B, ROATA, RAPORT, DEMO.
  Active = `surface-3` bg + 3px neon left bar.
- **Top bar** 64px: `<Logo size={26}/>` + "OPS" eyebrow · festival name "Plaja Pulse — Ziua 2" · big mono festival clock
  `20:05` with speed tag "×10" · LIVE/SIM badge · stat chips: "Dispozitive 1.284 (12 jurați)", "Raportări/min 38",
  "Validat 91%", "Bucle închise 17". Right: AI status chip (`Sparkles` "AI activ" in `info`, or "AI: șabloane" muted when no API key).
- **Line-up ribbon** under top bar (48px): horizontal timeline for the 3 stages, current time needle (neon vertical line),
  slot blocks `surface-2` with artist names; the *next ending* slot glows and shows "VAL ÎN 4 MIN" tag; moved slots (Plan B)
  show striped `warn` extension.

### 5.2 LIVE (default view)
Grid: map 8 cols (left), right column 4 cols.
- **Map card** (§3) large. Overlay top-left: legend (heat scale bar 0 → 20+ min). Top-right toggles: "Căldură / Noduri / Etichete".
  Clicking a facility selects it → right column shows Facility detail (wait sparkline last 30 fest-min, confidence meter
  "Încredere 82% · senzor + 14 oameni", servers + staffBoost, recent reports).
- **Right column** (when nothing selected): "Clustere active" list sorted by severity — **Incident card**:
  - top row: severity pill (S3 "RIDICAT"), facility short name in H2, age "deschis acum 4 min", after-artist tag "după Lil Dunăre".
  - AI summary line with `Sparkles` in `info`: "Val post-set: 23 raportări (14 umane) confirmă coadă mare; senzorii estimează 19 min."
  - **Fix recomandat** block (`surface-2`, left neon bar): CE / UNDE / CINE rows; redirect chips "WC Plajă 62% · WC Lidl 38%";
    simulated effect big: "**−9 min** la vârf (simulat)".
  - Actions: **Aprobă fix** (primary) · Alocă echipă (secondary, dropdown of teams) · **Rezolvat** (ghost→ when assigned becomes primary).
  - Status timeline dots: deschis → alocat → rezolvat with times; resolved shows "rezolvat în 6 min · 9 bucle închise".
- **Bottom strip** (full width): live report ticker (feed items sliding in from left, mono time + colored dot + text),
  and 3 stat tiles: "Așteptare max", "Timp mediu rezolvare", "Întrebări trimise / plafon".
- **QR card** pinned bottom-right of map (navy, grain): QR (220px, white bg) to `${PUBLIC_URL}/p`, text "SCANEAZĂ · INTRĂ ÎN DEMO",
  "jurați conectați: 12" live count. Collapsible.

### 5.3 INCIDENTE
Table of all clusters (open + resolved): severity, facility, kind, reports (human/bot), opened, assigned, time-to-resolve, status.
Filter chips by kind/status. Row click → same incident card in a right drawer.

### 5.4 PLAN B
Left: scenario builder — three big scenario cards (icon + title): "Artist întârziat", "Poartă mutată", "Ploaie".
Each opens its form: artist select + delay slider (5–60 min); gate from/to + ticket type; rain intensity + duration. CTA "Simulează impactul".
Right: result panel:
- **Afectați per bilet**: horizontal bars GA / GOLDEN / VIP / CAMPING with counts.
- **Declanșatoare mutate**: "Val după NOVA KRASH: 23:35 → 23:55" (questions/notifications move with schedule).
- **Mesaje**: tabs RO EN BG HU; per ticket type message cards. Critical ones show lock icon + "ȘABLON PRE-APROBAT" + an
  explicit **"Aprobă (om)"** toggle; AI-adapted ones show `Sparkles` "adaptat AI".
- **Compensații** — cost calculator table: option, toggle, eligible, unit cost (lei), redemption % (editable slider), total.
  Footer total in Mega mono "4.820 lei" + "cost estimat". CTA **Trimite** (disabled until all critical messages approved).
  After send: phones receive `notice`; timeline badge "TRIMIS 20:41".

### 5.5 SIMULARE A/B (the "AI doesn't create new queues" proof)
- Header: "Aceeași mulțime. Două strategii." Kind selector (Toalete / Baruri / Porți). CTA "Rulează simularea" (replays a headliner wave).
- Two side-by-side panels, identical layout: left **NAIV · "trimite pe toți la cel mai liber"** (border `crit` 30%),
  right **PULSE · "împarte proporțional"** (border `neon` 30%).
  Each: mini map of the involved facilities with animated node sizes/colors following frames (play at 8 frames/s, scrubber below),
  a line chart (recharts, dark styled: no grid except faint horizontal lines `line`, axis text `muted` 11px, one line per facility
  colored by facility, max-wait line thicker white), and the **peak number in Mega type** ("27 MIN" red vs "11 MIN" neon).
- Naive panel shows a callout when the new queue appears: "⚠ Coadă nouă creată la WC Plajă (20:52)".
  Pulse panel callout: "Timpi egalizați · nicio coadă nouă". Under both: "Pulse nu trimite nimic dacă diferența < 4 min · reevaluează la 2 min · simulează înainte de trimitere."

### 5.6 ROATA (wheel management)
- KPIs: spins today, cost today vs daily budget (progress bar, `warn` at 80%, `crit` at 100%), **cost estimat / spin** (mono big).
- Prize table: name, partner, weight (number input), live **probability %** (computed, excluding out-of-stock/budget-capped),
  stock (input), won today / daily cap, unit cost; fallback prize row marked "garantat · cost 0".
- Donut chart of odds (recharts Pie, prize colors from a fixed 6-color list derived from tokens: neon, info, warn, ai, ok-2, ink-2).
- Toggles: wheel enabled, spins/day cap, thresholds (5 / 10) read-only. Link "Regulament public".

### 5.7 RAPORT (post-event)
- "Raport post-eveniment · Ziua 2" title, export button (window.print with print stylesheet: white bg, black text).
- **Top 10 probleme recurente**: ranked list: rank (Mega mono), facility, pattern ("după fiecare set de pe Scena Mare, 20:00–23:30"),
  peak wait, minutes critical, most affected ticket type, recommendation for next edition ("+4 cabine la WC Patinoar", "mută Bar Ring 40 m spre vest").
- Heat-over-time matrix: facilities (rows) × 15-min buckets (cols), cells heatColor. Artist end markers on the x axis.
- **Calculator ROI (ipoteză)** — inputs: cost personal/oră, minute economisite per incident, incidente/zi, cost escaladare, buget premii/zi,
  zile în sezon. Output: economie estimată vs cost, with a permanent caption "Ipoteză — se validează în pilot (NIBIRU). Nu promitem cifre."
- AI narrative (2 paragraphs, `Sparkles`) summarizing the night.

### 5.8 DEMO (director panel — presenter remote; also reachable via `D` keyboard shortcut as a floating panel anywhere in /ops)
Big buttons: "Termină setul acum" (shows which slot), "Trimite întrebare tuturor jurații", speed ×1/×10/×30/×60, pause,
jump to "înainte de headliner", **"Wi-Fi picat" toggle** (switches everyone to SIM), "Reset demo". Keyboard: `E` end set,
`Q` question, `W` wifi toggle, `R` reset (with confirm).

---

## 6. Landing — `/` (Luna C)
Single hero screen: `bg` with navy radial glow, `<Logo animated size={120}/>`, tagline display "SISTEMUL NERVOS AL FESTIVALULUI",
sub "Simte · Decide · Acționează · Închide bucla". Two big cards: "Sunt la festival →" (/p) and "Organizator →" (/ops), plus QR to /p.
Footer: "Concept pentru Beach, Please! & NIBIRU · hackstage.ai 2026".

---

## 7. Copy bank (RO canonical; translate for phone)
- Question: "Setul {artist} s-a terminat. E coadă la baia {landmark}?" / generic: "Mai e coadă {landmark}?"
- Levels: Mică (~2 min) · Medie (~10 min) · Mare (20+ min)
- Thanks: "Mersi! {n} persoane au confirmat."
- Loop: "Ai raportat coada {landmark} — rezolvată în {m} minute."
- Recommendation: "{name}: ~{w} min. Merită drumul."
- Progress: "Încă {k} până la un spin." / "Spin deblocat!" / "Spin bonus deblocat!"
- Offline: "Offline — răspunsurile se trimit când revii."
- Wheel: "Fiecare spin câștigă." "Participare gratuită, fără cumpărare."
- Dashboard severity names: 1 SCĂZUT · 2 MEDIU · 3 RIDICAT · 4 CRITIC.

## 8. Quality bar
- No layout shift on live updates (fixed-width mono numbers, reserved space).
- Every live number animates; nothing flickers at 1 Hz updates (memoize, key by id).
- Empty states designed (e.g. "Niciun cluster activ — festivalul respiră." with a flat ECG line).
- Loading = ECG line drawing animation, not spinners.
- Phone: all tap targets ≥ 48px, one-hand reachable primary actions (bottom third).
- Test at 375×812 (phone) and 1440×900 + 1920×1080 (ops).
