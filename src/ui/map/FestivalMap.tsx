/**
 * Interactive map of the real NIBIRU grounds, shared by the phone app (/p) and the ops dashboard (/ops).
 * Pure SVG: no tiles, no network. Pan (drag), zoom (wheel, pinch, buttons), a slight 3D tilt, category filters,
 * search, tap-for-info on every point from the official legend, and the live queue layer on top.
 */
import { useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Flame, Waves, Beer, Coffee, CreditCard, Crown, DoorOpen, Dumbbell, FerrisWheel, Handshake, Info, Lock, Minus, Music, Plus, Recycle, Rotate3d, Search, Shield, Shirt, ShoppingBasket, Toilet, TrainFront, Cross, Utensils, X, Maximize2 } from "lucide-react";
import type { ActiveRedirect, FacilityState, IncidentCluster, Lang, L10n, LocationDensity, Poi, PoiCategory, VenueId } from "@shared/types";
import { FACILITIES, LINEUP, MAP_H, MAP_W, POIS, SITE_VIEW, STAGES, VENUES } from "@shared/venue";
import { DENSITY_COLORS, CrowdMeter, areaCrowd, facilityCrowd, manualCrowd, stageCrowd } from "./crowd";
import type { ManualEntry, PlaceReading } from "@shared/engine/manual";
import { computeFlows, flowNodes } from "@shared/engine/flows";
import { FlowLayer } from "./FlowLayer";
import { useVenue } from "@/lib/useVenue";
import { BaseMap, PALETTES } from "./basemap";

type LiveFacility = Pick<FacilityState, "id" | "waitMin" | "status"> & Partial<Pick<FacilityState, "queue" | "trend">>;
type View = { x: number; y: number; w: number; h: number };

const L = (ro: string, en: string, bg: string, hu: string): L10n => ({ ro, en, bg, hu });

interface Item { id: string; kind: "poi" | "facility" | "stage"; cat: PoiCategory; name: string; label?: L10n; x: number; y: number; code?: string; detail?: string; vip?: boolean }

type FilterId = "stages" | "music" | "entrances" | "vip" | "toilets" | "bars" | "food" | "lidl" | "medical" | "info" | "money" | "lockers" | "deposit" | "experiences" | "sport" | "fashion" | "partners" | "transport";
const FILTERS: { id: FilterId; label: L10n; icon: ReactNode; match: (i: Item) => boolean }[] = [
  { id: "stages", label: L("Scene", "Stages", "Сцени", "Színpadok"), icon: <Music size={13}/>, match: (i) => i.cat === "stage" },
  { id: "entrances", label: L("Intrări", "Entrances", "Входове", "Bejáratok"), icon: <DoorOpen size={13}/>, match: (i) => i.cat === "entrance" && !i.vip },
  { id: "vip", label: L("VIP & Golden Circle", "VIP & Golden Circle", "VIP & Golden Circle", "VIP & Golden Circle"), icon: <Crown size={13}/>, match: (i) => i.cat === "vip" || !!i.vip },
  { id: "toilets", label: L("Toalete", "Toilets", "Тоалетни", "Mosdók"), icon: <Toilet size={13}/>, match: (i) => i.cat === "toilet" },
  { id: "bars", label: L("Baruri", "Bars", "Барове", "Bárok"), icon: <Beer size={13}/>, match: (i) => i.cat === "bar" },
  { id: "food", label: L("Mâncare & cafea", "Food & coffee", "Храна и кафе", "Étel és kávé"), icon: <Utensils size={13}/>, match: (i) => i.cat === "food" || i.cat === "cafe" },
  { id: "lidl", label: L("Lidl", "Lidl", "Lidl", "Lidl"), icon: <ShoppingBasket size={13}/>, match: (i) => /lidl/i.test(i.name) },
  { id: "medical", label: L("Medical", "First aid", "Медицинска помощ", "Elsősegély"), icon: <Cross size={13}/>, match: (i) => i.cat === "medical" },
  { id: "info", label: L("Info & siguranță", "Info & safety", "Инфо и охрана", "Infó és biztonság"), icon: <Info size={13}/>, match: (i) => i.cat === "info" || i.cat === "safety" },
  { id: "money", label: L("Top-up & ATM", "Top-up & ATM", "Top-up & ATM", "Top-up & ATM"), icon: <CreditCard size={13}/>, match: (i) => i.cat === "money" },
  { id: "music", label: L("Music spots", "Music spots", "Music spots", "Music spots"), icon: <Music size={13}/>, match: (i) => i.cat === "music" },
  { id: "experiences", label: L("Experiențe", "Experiences", "Преживявания", "Élmények"), icon: <FerrisWheel size={13}/>, match: (i) => i.cat === "experience" },
  { id: "sport", label: L("Sport", "Sports", "Спорт", "Sport"), icon: <Dumbbell size={13}/>, match: (i) => i.cat === "sport" },
  { id: "fashion", label: L("Fashion & shop", "Fashion & shops", "Мода и магазини", "Divat és üzletek"), icon: <Shirt size={13}/>, match: (i) => i.cat === "fashion" || (i.cat === "shop" && !/lidl/i.test(i.name)) },
  { id: "partners", label: L("Parteneri", "Partners", "Партньори", "Partnerek"), icon: <Handshake size={13}/>, match: (i) => i.cat === "partner" },
  { id: "lockers", label: L("Lockere", "Lockers", "Шкафчета", "Csomagmegőrző"), icon: <Lock size={13}/>, match: (i) => i.cat === "locker" },
  { id: "deposit", label: L("Garanție-returnare", "Deposit return", "Връщане на опаковки", "Visszaváltás"), icon: <Recycle size={13}/>, match: (i) => i.cat === "deposit" },
  { id: "transport", label: L("Parcare & transport", "Parking & transport", "Паркинг и транспорт", "Parkolás és közlekedés"), icon: <TrainFront size={13}/>, match: (i) => i.cat === "transport" },
];
const DEFAULT_FILTERS: FilterId[] = ["stages", "entrances", "vip", "toilets", "bars", "food", "lidl", "medical", "info", "money"];

const CAT_LABEL: Record<PoiCategory, L10n> = {
  stage: L("Scenă", "Stage", "Сцена", "Színpad"), music: L("Music spot", "Music spot", "Music spot", "Music spot"), entrance: L("Intrare", "Entrance", "Вход", "Bejárat"),
  vip: L("Zonă cu acces special", "Restricted area", "Зона с ограничен достъп", "Korlátozott zóna"), toilet: L("Toalete", "Toilets", "Тоалетни", "Mosdók"), bar: L("Bar", "Bar", "Бар", "Bár"),
  food: L("Food Corner", "Food Corner", "Food Corner", "Food Corner"), cafe: L("Cafenea / bar", "Café / bar", "Кафе / бар", "Kávézó / bár"), shop: L("Magazin", "Shop", "Магазин", "Üzlet"),
  medical: L("Medical", "First aid", "Медицинска помощ", "Elsősegély"), info: L("Informații", "Information", "Информация", "Információ"), money: L("Plăți", "Payments", "Плащания", "Fizetés"),
  locker: L("Lockere", "Lockers", "Шкафчета", "Csomagmegőrző"), deposit: L("Garanție-returnare", "Deposit return", "Връщане на опаковки", "Visszaváltás"),
  experience: L("Experiență", "Experience", "Преживяване", "Élmény"), sport: L("Sport", "Sports", "Спорт", "Sport"), fashion: L("Fashion Street", "Fashion Street", "Fashion Street", "Fashion Street"),
  partner: L("Partener", "Partner", "Партньор", "Partner"), transport: L("Transport", "Transport", "Транспорт", "Közlekedés"), safety: L("Siguranță", "Safety", "Охрана", "Biztonság"),
};
const UI = {
  search: L("Caută (ex. KFC, Taco Bell)", "Search (e.g. KFC, Taco Bell)", "Търси (напр. KFC)", "Keresés (pl. KFC)"),
  all: L("Toate", "All", "Всички", "Mind"), none: L("Niciunul", "None", "Нищо", "Egyik sem"),
  code: L("Pe harta oficială", "On the official map", "На официалната карта", "A hivatalos térképen"),
  wait: L("Așteptare acum", "Wait now", "Чакане сега", "Várakozás most"), free: L("liber", "free", "свободно", "szabad"),
  tickets: L("Acces", "Access", "Достъп", "Belépés"), estimated: L("cifre estimate", "estimated figures", "приблизителни данни", "becsült adatok"),
  tilt: L("Înclinare 3D", "3D tilt", "3D наклон", "3D döntés"), reset: L("Recentrează", "Recentre", "Центрирай", "Középre"),
};

const waitColor = (w: number) => w >= 15 ? "var(--color-crit)" : w >= 8 ? "var(--color-hot)" : w >= 5 ? "var(--color-warn)" : w >= 2 ? "var(--color-ok-2)" : "var(--color-ok)";
const catOfFacility = (kind: string): PoiCategory => kind === "gate" ? "entrance" : kind === "toilet" ? "toilet" : kind === "bar" ? "bar" : kind === "food" ? "food" : kind === "shop" ? "shop" : "money";
const ICONS: Partial<Record<PoiCategory, typeof Beer>> = { toilet: Toilet, bar: Beer, food: Utensils, cafe: Coffee, shop: ShoppingBasket, medical: Cross, info: Info, money: CreditCard, locker: Lock, deposit: Recycle, experience: FerrisWheel, sport: Dumbbell, fashion: Shirt, partner: Handshake, transport: TrainFront, safety: Shield, entrance: DoorOpen, vip: Crown, music: Music };

function fitView(base: View, aspect: number): View {
  // aspect = height / width of the container; keep the centre, grow the shorter side
  const cx = base.x + base.w / 2, cy = base.y + base.h / 2;
  let w = base.w, h = base.w * aspect;
  if (h < base.h) { h = base.h; w = h / aspect; }
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}
/** Deepest zoom, in screen px per map unit: past this the drawing is just blown up, so we stop here. */
const MAX_PX_PER_UNIT = 2.5;
/**
 * The SVG is drawn a bit larger than its box so the 3D tilt never shows a bare edge. It must stay a bounded box
 * (no overflow: visible): a 3D-transformed layer with a huge paint area is rasterised at low resolution by the
 * browser, which is what made the zoomed map and its text blurry.
 */
const BLEED = { x: .15, top: .15, bottom: .1 };
/** The 3D tilt, shared by the CSS transform and by `project`, which places the flat label layer on top of it. */
const TILT = { deg: 18, rad: 18 * Math.PI / 180, scale: 1.09, shiftY: -.02, originX: .5, originY: .6, perspective: 1400 };
const clampView = (v: View, minW = 160): View => {
  const w = Math.min(Math.max(v.w, minW), MAP_W * 1.1), h = v.h * (w / v.w);
  const x = Math.min(Math.max(v.x, -w * .3), MAP_W - w * .7), y = Math.min(Math.max(v.y, -h * .3), MAP_H - h * .7);
  return { x, y, w, h };
};

export interface FestivalMapProps {
  facilities: LiveFacility[];
  selected?: string | null;
  onPick?: (facilityId: string) => void;
  lang?: Lang;
  variant?: "ops" | "phone";
  clusters?: IncidentCluster[];
  festivalMinute?: number;
  /** Facility id -> confirmations in the last 15 minutes (phone). */
  socialProof?: Record<string, number>;
  /** Phone: tapping any point opens its info card with live crowdedness; `selected` from outside opens it too. */
  onInfoClose?: () => void;
  heat?: boolean;
  compact?: boolean;
  className?: string;
  /** Keep the map UI clear of the host page's own overlays (px). */
  insets?: { top?: number; right?: number; bottom?: number; left?: number };
  showBadge?: boolean;
  /** Ops: phone redirects the organizer sent (dashed arcs from the busy place to where people were sent). */
  redirects?: ActiveRedirect[];
  /** Ops: places the assistant named; each gets a ring so several can be shown at once. */
  highlight?: string[];
  /** Ops: aggregated opt-in locations, drawn as a blurred heat layer under the markers. Counts per cell only. */
  density?: LocationDensity;
  /** Manual data mode: readings from the organizer's entries. Places without one are drawn grey, "no data". */
  manual?: Record<string, PlaceReading>;
  /** Phone, manual mode: "I'm here" on a tapped place (drives the wait pop-up). */
  hereId?: string | null;
  onHere?: (placeId: string | null) => void;
  /** Manual mode (ops): the entries and open units, so the flow view reads exact rates from the timeline. */
  manualEntries?: ManualEntry[];
  manualUnits?: Record<string, number>;
  /** "heat" (default) or "flow": the crowd as dots streaming between places. */
  initialLayer?: MapLayer;
}
export type MapLayer = "heat" | "flow";

export function FestivalMap({ facilities, selected, onPick, lang = "ro", variant = "ops", clusters = [], festivalMinute, socialProof, onInfoClose, heat = true, compact = false, className, insets = {}, showBadge = true, redirects = [], highlight = [], density, manual, hereId, onHere, manualEntries, manualUnits, initialLayer = "heat" }: FestivalMapProps) {
  const [layer, setLayer] = useState<MapLayer>(initialLayer);
  const flowOn = layer === "flow";
  const noData = (id: string) => !!manual && !manual[id];
  const blurId = `density-blur-${useId().replace(/:/g, "")}`;
  const venue = useVenue();
  const palette = PALETTES[venue];
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 560 });
  const [view, setView] = useState<View>(() => fitView(SITE_VIEW, 560 / 800));
  const [tilt, setTilt] = useState(variant === "ops");
  const [filters, setFilters] = useState<Set<FilterId>>(() => new Set(DEFAULT_FILTERS));
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(variant === "ops");
  const [info, setInfo] = useState<Item | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ moved: number; start?: View; pinch?: number } | null>(null);
  const [shock, setShock] = useState<{ stageId: string; key: number } | null>(null);
  const lastMinute = useRef<number | undefined>(undefined);

  // keep the camera aspect equal to the container
  useEffect(() => {
    const el = host.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => { const r = e!.contentRect; if (r.width > 0 && r.height > 0) { setSize({ w: r.width, h: r.height }); setView((v) => clampView(fitView({ ...v, h: v.w * (r.height / r.width) }, r.height / r.width), r.width / MAX_PX_PER_UNIT)); } });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  // a new layout recentres the camera
  useEffect(() => { setView(fitView(SITE_VIEW, size.h / size.w)); setInfo(null); }, [venue]); // eslint-disable-line react-hooks/exhaustive-deps

  // set-end shockwave (ops)
  useEffect(() => {
    if (festivalMinute === undefined) return;
    const prev = lastMinute.current; lastMinute.current = festivalMinute;
    if (prev === undefined || festivalMinute <= prev) return;
    const ended = LINEUP.filter((s) => s.end > prev && s.end <= festivalMinute).sort((a, b) => b.end - a.end)[0];
    if (ended) setShock({ stageId: ended.stageId, key: Date.now() });
  }, [festivalMinute]);

  const items = useMemo<Item[]>(() => [
    ...STAGES.map((s) => ({ id: s.id, kind: "stage" as const, cat: "stage" as const, name: s.name, x: s.x, y: s.y, code: s.code })),
    ...FACILITIES.map((f) => ({ id: f.id, kind: "facility" as const, cat: catOfFacility(f.kind), name: f.name[lang], label: f.name, x: f.x, y: f.y, code: f.code, vip: !!f.ticketsAllowed })),
    ...POIS.map((p: Poi) => ({ id: p.id, kind: "poi" as const, cat: p.category, name: p.name, label: p.label, x: p.x, y: p.y, code: p.code, detail: p.detail, vip: !!p.ticketsAllowed && p.category !== "vip" ? true : undefined })),
  ], [venue, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = query.trim().toLowerCase();
  const matches = useMemo(() => q ? items.filter((i) => i.name.toLowerCase().includes(q) || i.label?.[lang].toLowerCase().includes(q) || i.detail?.toLowerCase().includes(q)) : [], [q, items, lang]);
  const visible = (i: Item) => (q ? matches.includes(i) : FILTERS.some((f) => filters.has(f.id) && f.match(i))) || i.id === selected || i.id === info?.id || highlight.includes(i.id);
  const states = useMemo(() => Object.fromEntries(facilities.map((f) => [f.id, f])), [facilities]);
  // phone: a selection made outside the map (e.g. from the list) opens that point's card and brings it into view
  useEffect(() => {
    if (onPick || !selected) return;
    const it = items.find((i) => i.id === selected); if (!it) return;
    setInfo(it);
    setView((v) => clampView({ ...v, x: it.x - v.w / 2, y: it.y - v.h * .2 }, minW));
  }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeInfo = () => { setInfo(null); onInfoClose?.(); };

  const pxPerUnit = size.w / view.w;
  const minW = size.w / MAX_PX_PER_UNIT;
  const atMaxZoom = view.w <= minW * 1.001;
  const u = (px: number) => px / pxPerUnit; // screen px -> map units
  const showFacilityLabels = pxPerUnit > 1;
  const showPoiLabels = pxPerUnit > 1.25;
  // the legend's small places (numbered stalls, partners, shops...) appear once zoomed in, or when searched
  const showMinorPois = pxPerUnit > .95;
  const MAJOR: PoiCategory[] = ["vip", "medical", "entrance", "info", "transport", "safety"];
  const poiShown = items.filter((i) => i.kind === "poi" && visible(i) && (showMinorPois || MAJOR.includes(i.cat) || (q && matches.includes(i)) || info?.id === i.id));
  /** Map point -> screen px inside the map box, through the same 3D tilt the map layer uses (k = local scale). */
  const project = (mx: number, my: number) => {
    const lx = (mx - view.x) * pxPerUnit, ly = (my - view.y) * pxPerUnit;
    if (!tilt) return { x: lx, y: ly, k: 1 };
    const { w: W, h: H } = size, ox = W * TILT.originX, oy = H * TILT.originY;
    const x = (lx - ox) * TILT.scale, y0 = (ly - oy + TILT.shiftY * H) * TILT.scale;
    const X = x + ox, Y = y0 * Math.cos(TILT.rad) + oy, Z = y0 * Math.sin(TILT.rad), f = TILT.perspective / (TILT.perspective - Z);
    return { x: W / 2 + (X - W / 2) * f, y: H / 2 + (Y - H / 2) * f, k: TILT.scale * f };
  };
  const projectRef = useRef(project);
  projectRef.current = project;
  // flow view: headcounts and their change, turned into standing and walking dots (shared/engine/flows.ts)
  const history = useRef<{ t: number; people: Record<string, number> }[]>([]);
  const flow = useMemo(() => {
    if (!flowOn) return null;
    const t = festivalMinute ?? 0;
    const h = history.current.filter((x) => x.t <= t && t - x.t <= 12);
    const prev = h.find((x) => t - x.t >= 1.5) ?? h[0];
    const nodes = flowNodes({ t, facilities, lineup: LINEUP, manual, entries: manualEntries, units: manualUnits, prev });
    if (!h.length || h.at(-1)!.t !== t) history.current = [...h.slice(-11), { t, people: Object.fromEntries(nodes.map((n) => [n.id, n.people])) }];
    return computeFlows(nodes);
  }, [flowOn, festivalMinute, facilities, manual, manualEntries, manualUnits, venue]); // eslint-disable-line react-hooks/exhaustive-deps
  /** small maps (phone) get smaller markers, so the map itself stays readable under them */
  const fit = Math.max(0.68, Math.min(1, size.w / 640));
  const I = { top: insets.top ?? 8, right: insets.right ?? 8, bottom: insets.bottom ?? 8, left: insets.left ?? 8 };

  // fly to first search match
  useEffect(() => { const m = matches[0]; if (!m) return; setView((v) => clampView({ ...v, x: m.x - v.w / 2, y: m.y - v.h / 2 }, minW)); }, [matches]);

  const zoomAt = (factor: number, cx?: number, cy?: number) => setView((v) => {
    const px = cx ?? v.x + v.w / 2, py = cy ?? v.y + v.h / 2;
    const w = Math.min(Math.max(v.w * factor, minW), MAP_W * 1.1), k = w / v.w;
    if (k === 1) return v;
    return clampView({ x: px - (px - v.x) * k, y: py - (py - v.y) * k, w, h: v.h * k }, minW);
  });
  const toMap = (clientX: number, clientY: number) => { const r = host.current!.getBoundingClientRect(); return { x: view.x + (clientX - r.left) / pxPerUnit, y: view.y + (clientY - r.top) / pxPerUnit }; };

  const onPointerDown = (e: ReactPointerEvent) => { pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); drag.current = { moved: 0, start: view, pinch: pointers.current.size === 2 ? dist() : undefined }; };
  const dist = () => { const [a, b] = [...pointers.current.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
  const onPointerMove = (e: ReactPointerEvent) => {
    const prev = pointers.current.get(e.pointerId); if (!prev || !drag.current) return;
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y; pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag.current.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.current.moved > 4 && pointers.current.size === 1) (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    if (pointers.current.size >= 2) { const d = dist(); if (drag.current.pinch && d) { const c = [...pointers.current.values()]; const mid = toMap((c[0]!.x + c[1]!.x) / 2, (c[0]!.y + c[1]!.y) / 2); zoomAt(drag.current.pinch / d, mid.x, mid.y); drag.current.pinch = d; } return; }
    setView((v) => clampView({ ...v, x: v.x - dx / pxPerUnit, y: v.y - dy / pxPerUnit / (tilt ? .82 : 1) }, minW));
  };
  const onPointerUp = (e: ReactPointerEvent) => { pointers.current.delete(e.pointerId); if (pointers.current.size === 0) window.setTimeout(() => { drag.current = null; }, 0); };
  const clickable = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); if ((drag.current?.moved ?? 0) > 6) return; fn(); };
  useEffect(() => {
    const el = host.current; if (!el) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); const r = el.getBoundingClientRect(); const p = { x: view.x + (e.clientX - r.left) / pxPerUnit, y: view.y + (e.clientY - r.top) / pxPerUnit }; zoomAt(Math.exp(e.deltaY * .0015), p.x, p.y); };
    el.addEventListener("wheel", wheel, { passive: false }); return () => el.removeEventListener("wheel", wheel);
  });

  const toggleFilter = (id: FilterId) => setFilters((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const dark = venue === "beach_please";
  const chipBase = dark ? "border-white/15 bg-black/70 text-white" : "border-black/10 bg-white/85 text-[#3b0b34]";
  const chipOn = dark ? "border-[#39ff14] bg-[#39ff14] text-black" : "border-[#e5007e] bg-[#e5007e] text-white";
  const layout = VENUES[venue];

  return <div className={`relative h-full w-full overflow-hidden rounded-md ${className ?? ""}`} style={{ background: palette.night ? `linear-gradient(rgba(0,0,0,${palette.night * 1.6}), rgba(0,0,0,${palette.night * 1.6})), ${palette.outside}` : palette.outside }}>
    <div ref={host} className="absolute inset-0 touch-none select-none" style={{ perspective: tilt ? TILT.perspective : undefined, cursor: "grab" }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onClick={() => { if (info) closeInfo(); }}>
      <div className="absolute inset-0" style={{ transform: tilt ? `rotateX(${TILT.deg}deg) scale(${TILT.scale}) translateY(${TILT.shiftY * 100}%)` : "none", transformOrigin: `${TILT.originX * 100}% ${TILT.originY * 100}%` }}>
        <svg viewBox={`${view.x - view.w * BLEED.x} ${view.y - view.h * BLEED.top} ${view.w * (1 + 2 * BLEED.x)} ${view.h * (1 + BLEED.top + BLEED.bottom)}`} preserveAspectRatio="xMidYMid meet" className="absolute block" style={{ left: `${-BLEED.x * 100}%`, right: `${-BLEED.x * 100}%`, top: `${-BLEED.top * 100}%`, bottom: `${-BLEED.bottom * 100}%`, width: `${(1 + 2 * BLEED.x) * 100}%`, height: `${(1 + BLEED.top + BLEED.bottom) * 100}%`, overflow: "hidden", textRendering: "geometricPrecision" }} role="img" aria-label={`${layout.name} · map`}>
          <BaseMap venue={venue}/>
          {/* opt-in location density (ops): blurred cells, never individual points */}
          {!flowOn && density && density.cells.length > 0 && <g pointerEvents="none" data-testid="density-layer">
            <defs><filter id={blurId} x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation={density.cellSize * .42}/></filter></defs>
            <g filter={`url(#${blurId})`} opacity={.8}>
              {density.cells.map((c) => <rect key={`${c.x},${c.y}`} x={c.x - .5} y={c.y - .5} width={density.cellSize + 1} height={density.cellSize + 1} fill={DENSITY_COLORS[c.level]} opacity={.5 + c.level * .12}/>)}
            </g>
          </g>}
          {/* live heat */}
          {heat && !flowOn && facilities.map((f) => { const m = FACILITIES.find((x) => x.id === f.id); return m && !noData(f.id) && f.waitMin > 3 && f.status !== "closed" ? <circle key={`h${f.id}`} cx={m.x} cy={m.y} r={28 + f.waitMin * 4} fill={waitColor(f.waitMin)} opacity={.22} style={{ mixBlendMode: dark ? "screen" : "multiply" }}/> : null; })}
          {/* phone redirects the organizer sent (ops) */}
          {redirects.flatMap((r) => r.shares.map((sh) => { const a = FACILITIES.find((x) => x.id === r.fromFacilityId), b = FACILITIES.find((x) => x.id === sh.facilityId); if (!a || !b) return null; const mx = (a.x + b.x) / 2, my = Math.min(a.y, b.y) - 60; return <path key={`arc${r.fromFacilityId}${sh.facilityId}`} d={`M${a.x} ${a.y} Q${mx} ${my} ${b.x} ${b.y}`} fill="none" stroke="var(--color-info)" strokeWidth={u(1.5 + sh.share * 3)} strokeDasharray={`${u(6)} ${u(5)}`}><animate attributeName="stroke-dashoffset" from={u(22)} to="0" dur="1s" repeatCount="indefinite"/></path>; }))}
          {/* open incident clusters (ops) */}
          {clusters.filter((c) => c.status !== "resolved").map((c) => { const m = FACILITIES.find((x) => x.id === c.facilityId); return m ? <circle key={`cl${c.id}`} cx={m.x} cy={m.y} r={u(18)} fill="none" stroke="var(--color-crit)" strokeWidth={u(2)}><animate attributeName="r" values={`${u(14)};${u(34)}`} dur="1.4s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;0" dur="1.4s" repeatCount="indefinite"/></circle> : null; })}
          {/* places the assistant named (ops) */}
          {highlight.map((id) => { const it = items.find((i) => i.id === id); return it ? <g key={`hl${id}`} pointerEvents="none">
            <circle cx={it.x} cy={it.y} r={u(24)} fill="none" stroke="var(--color-neon)" strokeWidth={u(3)}><animate attributeName="r" values={`${u(18)};${u(30)};${u(18)}`} dur="1.6s" repeatCount="indefinite"/></circle>
            <text x={it.x} y={it.y - u(34)} fontSize={u(12)} fontWeight={800} textAnchor="middle" fill="#fff" stroke="#000" strokeWidth={u(3)} paintOrder="stroke">{it.kind === "facility" ? FACILITIES.find((f) => f.id === it.id)?.short ?? it.name : it.label?.[lang] ?? it.name}</text>
          </g> : null; })}
          {/* set-end shockwave */}
          {shock && (() => { const s = STAGES.find((x) => x.id === shock.stageId); return s ? <circle key={shock.key} cx={s.x} cy={s.y} r={10} fill="none" stroke={dark ? "#39ff14" : "#e5007e"} strokeWidth={u(2)}><animate attributeName="r" from="10" to="320" dur="2s" fill="freeze"/><animate attributeName="opacity" from="1" to="0" dur="2s" fill="freeze"/></circle> : null; })()}
        </svg>
      </div>
      {flow && <FlowLayer model={flow} project={projectRef} width={size.w} height={size.h} dark={dark} zoom={pxPerUnit} venue={venue}/>}
      {/* Labels and stage names are drawn flat on top, at the tilted map's projected positions, in screen pixels:
          text never goes through the 3D transform or the zoom, so it stays sharp and the same size at every zoom. */}
      <svg className="pointer-events-none absolute inset-0 block h-full w-full" style={{ overflow: "hidden", textRendering: "geometricPrecision" }} aria-hidden="true">
        {/* POI markers and live queue bubbles: drawn here, flat and in screen pixels, so icons stay sharp at any zoom
            (inside the tilted 3D layer the browser rasterises them at low resolution) */}
        {poiShown.map((i) => { const Icon = ICONS[i.cat]; const p = project(i.x, i.y); const hit = q && matches.includes(i); const r = (variant === "phone" ? 9 : 8) * p.k * fit * (hit ? 1.5 : 1); if (p.x < -20 || p.y < -20 || p.x > size.w + 20 || p.y > size.h + 20) return null; return <g key={i.id} onClick={clickable(() => setInfo(i))} className="pointer-events-auto cursor-pointer" data-testid="poi-marker">
          <circle cx={p.x} cy={p.y} r={r + 3} fill="transparent"/>
          <circle cx={p.x} cy={p.y + .8} r={r} fill="#000" opacity={.22}/>
          <circle cx={p.x} cy={p.y} r={r} fill={i.cat === "partner" || i.cat === "vip" ? palette.accent : palette.marker} stroke={hit ? palette.golden : "#fff"} strokeWidth={hit ? 2.5 : 1.3}/>
          {i.code ? <text x={p.x} y={p.y + r * .38} fontSize={r * (i.code.length > 1 ? .95 : 1.15)} fontWeight={700} textAnchor="middle" fill={palette.markerText} pointerEvents="none">{i.code}</text>
            : Icon ? <Icon x={p.x - r * .62} y={p.y - r * .62} width={r * 1.24} height={r * 1.24} color={palette.markerText} strokeWidth={2.4} pointerEvents="none"/> : null}
        </g>; })}
        {FACILITIES.map((m) => { const f = states[m.id]; const it = items.find((i) => i.id === m.id && i.kind === "facility")!; if (!f || !visible(it)) return null; const p = project(m.x, m.y); if (p.x < -30 || p.y < -30 || p.x > size.w + 30 || p.y > size.h + 30) return null; const Icon = ICONS[it.cat]; const r = Math.max(10, Math.min(22, 9 + Math.sqrt(f.waitMin) * 3)) * (variant === "phone" ? 1.05 : 1) * p.k * fit; const sel = selected === m.id; const closed = f.status === "closed"; const hit = q && matches.includes(it); const pick = clickable(() => onPick ? onPick(m.id) : setInfo(it));
          if (noData(m.id)) return <g key={m.id} onClick={pick} className="pointer-events-auto cursor-pointer" opacity={sel || hit ? 1 : .6} data-testid="facility-marker"><circle cx={p.x} cy={p.y} r={8 * p.k * fit} fill="#4b5563" stroke={sel || hit ? (dark ? "#39ff14" : palette.accent) : "#cbd5e1"} strokeWidth={sel || hit ? 3 : 1.2}/>{Icon && <Icon x={p.x - 4.6 * p.k} y={p.y - 4.6 * p.k} width={9.2 * p.k} height={9.2 * p.k} color="#e5e7eb" strokeWidth={2.4} pointerEvents="none"/>}</g>;
          return <g key={m.id} onClick={pick} className="pointer-events-auto cursor-pointer" data-testid="facility-marker">
            {f.status !== "ok" && !closed && <circle cx={p.x} cy={p.y} r={r} fill="none" stroke={waitColor(f.waitMin)} strokeWidth={2}><animate attributeName="r" values={`${r};${r + 14}`} dur={f.status === "critical" ? "1.2s" : "2.4s"} repeatCount="indefinite"/><animate attributeName="opacity" values=".9;0" dur={f.status === "critical" ? "1.2s" : "2.4s"} repeatCount="indefinite"/></circle>}
            <circle cx={p.x} cy={p.y + 1} r={r} fill="#000" opacity={.25}/>
            <circle cx={p.x} cy={p.y} r={r} fill={closed ? "#555" : waitColor(f.waitMin)} stroke={sel || hit ? (dark ? "#39ff14" : palette.accent) : "#fff"} strokeWidth={sel || hit ? 3.5 : 2}/>
            {Icon && <Icon x={p.x - r * .55} y={p.y - r * .55} width={r * 1.1} height={r * 1.1} color="#111" strokeWidth={2.4} pointerEvents="none"/>}
            {closed && <path d={`M${p.x - r * .6} ${p.y - r * .6} L${p.x + r * .6} ${p.y + r * .6} M${p.x + r * .6} ${p.y - r * .6} L${p.x - r * .6} ${p.y + r * .6}`} stroke="var(--color-crit)" strokeWidth={3}/>}
          </g>; })}
        {/* labels: most important first, a label that would overlap one already placed is left out (zoom in to see it) */}
        {(() => {
          type Lbl = { key: string; x: number; y: number; text: string; size: number; weight: number; prio: number };
          const cands: Lbl[] = [];
          for (const m of FACILITIES) { const f = states[m.id]; const it = items.find((i) => i.id === m.id && i.kind === "facility")!; if (!f || !visible(it)) continue; const sel = selected === m.id; const closed = f.status === "closed"; const hit = !!q && matches.includes(it); if (noData(m.id) && !sel) continue; if (!(showFacilityLabels || sel || hit || f.status === "critical" || closed)) continue; const p = project(m.x, m.y); const r = Math.max(10, Math.min(22, 9 + Math.sqrt(f.waitMin) * 3)) * (variant === "phone" ? 1.05 : 1) * p.k * fit; cands.push({ key: `l${m.id}`, x: p.x, y: p.y + r + 12, text: `${m.short} · ${noData(m.id) ? "–" : closed ? "×" : f.waitMin < 1 ? UI.free[lang] : `${Math.round(f.waitMin)}′`}`, size: variant === "phone" ? 11.5 : 11, weight: 700, prio: sel || hit ? 0 : f.status === "critical" ? 1 : 2 }); }
          for (const i of poiShown) { if (!(showPoiLabels || (q && matches.includes(i)) || info?.id === i.id)) continue; const p = project(i.x, i.y); const hit = !!q && matches.includes(i); cands.push({ key: `l${i.id}`, x: p.x, y: p.y + (variant === "phone" ? 9 : 8) * (hit ? 1.5 : 1) * p.k * fit + 11, text: i.label?.[lang] ?? i.name, size: 10.5, weight: 600, prio: hit || info?.id === i.id ? 0 : MAJOR.includes(i.cat) ? 3 : 4 }); }
          cands.sort((a, b) => a.prio - b.prio);
          const placed: [number, number, number, number][] = [];
          const out: Lbl[] = [];
          for (const c of cands) {
            if (c.x < -60 || c.y < -20 || c.x > size.w + 60 || c.y > size.h + 20) continue;
            const w = c.text.length * c.size * .56 + 4, x0 = c.x - w / 2, y0 = c.y - c.size, x1 = c.x + w / 2, y1 = c.y + 3;
            if (c.prio > 0 && placed.some(([a, b, cc, d]) => x0 < cc && x1 > a && y0 < d && y1 > b)) continue;
            placed.push([x0, y0, x1, y1]); out.push(c);
          }
          return out.map((c) => <text key={c.key} x={c.x} y={c.y} fontSize={c.size} fontWeight={c.weight} textAnchor="middle" fill={palette.text} stroke={palette.ground} strokeWidth={3.2} strokeLinejoin="round" paintOrder="stroke">{c.text}</text>);
        })()}
        {/* busiest places by shared locations (ops): a number and people/m², never who */}
        {density && !compact && density.hotspots.slice(0, 7).map((h) => { const p = project(h.x, h.y); const y = p.y - (h.kind === "stage" ? 30 : 24 * p.k + 6); const loc = lang === "en" ? "en-GB" : "ro-RO"; const label = `~${h.estimated.toLocaleString(loc)} · ${h.peakPpm.toLocaleString(loc)}/m²`; const w = label.length * 6.1 + 22; return <g key={`hs${h.id}`} data-testid="density-hotspot">
          <rect x={p.x - w / 2} y={y - 10} width={w} height={20} rx={10} fill="rgba(8,10,20,.82)" stroke={DENSITY_COLORS[h.level]} strokeWidth={1.4}/>
          <circle cx={p.x - w / 2 + 10} cy={y} r={4} fill={DENSITY_COLORS[h.level]}/>
          <text x={p.x - w / 2 + 18} y={y + 3.8} fontSize={10.5} fontWeight={700} fill="#fff" fontFamily="JetBrains Mono, ui-monospace, monospace">{label}</text>
        </g>; })}
        {/* stages */}
        {STAGES.map((s) => { const it = items.find((i) => i.kind === "stage" && i.id === s.id)!; if (!visible(it)) return null; const playing = LINEUP.some((x) => x.stageId === s.id && festivalMinute !== undefined && x.start <= festivalMinute && x.end > festivalMinute); const named = pxPerUnit > .5 || info?.id === s.id; const fs = compact ? 11 : 12.5; const w = named ? s.name.length * fs * .66 + 34 : 26; const { x, y } = project(s.x, s.y); return <g key={s.id} onClick={clickable(() => setInfo(it))} className="pointer-events-auto cursor-pointer">
          <rect x={x - w / 2} y={y - 13} width={w} height={26} rx={13} fill={palette.buildingDark} stroke={playing ? (dark ? "#39ff14" : palette.golden) : "#fff"} strokeWidth={playing ? 2.5 : 1.2}/>
          <circle cx={x - w / 2 + 13} cy={y} r={9} fill={palette.accent}/><text x={x - w / 2 + 13} y={y + 3.8} fontSize={11} fontWeight={800} textAnchor="middle" fill="#fff">{s.code}</text>
          {named && <text x={x - w / 2 + 26} y={y + 4.3} fontSize={fs} fontWeight={700} fill="#fff">{s.name}</text>}
        </g>; })}
      </svg>
    </div>

    {/* layout badge */}
    {!compact && showBadge && <div className={`pointer-events-none absolute rounded-md border px-2.5 py-1.5 ${chipBase}`} style={{ left: I.left, top: I.top }}><div className="text-[12px] font-extrabold leading-none tracking-wide">{layout.name}</div><div className="mt-1 text-[9.5px] leading-none opacity-75">{layout.tagline[lang]}</div></div>}
    {/* heat map / people flow switch, and what a dot means */}
    {!compact && <div className="absolute flex flex-col items-start gap-1.5" style={{ left: I.left, top: I.top + (showBadge ? 46 : 0), maxWidth: `calc(100% - ${I.left + I.right + 48}px)` }}>
      <div role="radiogroup" aria-label={FLOW_UI.layer[lang]} className={`flex overflow-hidden rounded-md border text-[11.5px] font-bold ${chipBase}`}>
        {(["heat", "flow"] as const).map((id) => <button key={id} role="radio" aria-checked={layer === id} data-testid={`map-layer-${id}`} onClick={() => setLayer(id)} className={`flex h-8 items-center gap-1.5 px-2.5 ${layer === id ? chipOn : ""}`}>{id === "heat" ? <Flame size={13}/> : <Waves size={13}/>}{FLOW_UI[id][lang]}</button>)}
      </div>
      {flow && <div data-testid="flow-legend" className={`rounded-md border px-2.5 py-1.5 text-[11px] leading-snug ${chipBase}`}>
        {flow.empty ? <span className="opacity-85">{FLOW_UI.empty[lang]}</span> : <>
          <div className="flex items-center gap-1.5 font-bold"><span className="inline-block h-2 w-2 rounded-full" style={{ background: dark ? "#00ff00" : "#12b312" }}/>{FLOW_UI.perDot[lang].replace("{n}", flow.perDot.toLocaleString(lang === "en" ? "en-GB" : "ro-RO"))}</div>
          <div className="mt-0.5 font-mono text-[10.5px] opacity-85">{FLOW_UI.counts[lang].replace("{s}", fmtK(flow.standing, lang)).replace("{w}", fmtK(flow.walking, lang))}</div>
          {variant === "ops" && <div className="mt-0.5 text-[10px] opacity-65">{FLOW_UI.note[lang]}</div>}
        </>}
      </div>}
    </div>}
    {/* camera controls */}
    <div className={`absolute flex flex-col overflow-hidden rounded-md border ${chipBase}`} style={{ right: I.right === 8 ? 8 : 8, top: I.top }}>
      <button aria-label="zoom in" disabled={atMaxZoom} className="grid h-8 w-8 place-items-center disabled:opacity-35" onClick={() => zoomAt(.75)}><Plus size={15}/></button>
      <button aria-label="zoom out" className="grid h-8 w-8 place-items-center border-t border-current/10" onClick={() => zoomAt(1.33)}><Minus size={15}/></button>
      <button aria-label={UI.reset[lang]} title={UI.reset[lang]} className="grid h-8 w-8 place-items-center border-t border-current/10" onClick={() => setView(fitView(SITE_VIEW, size.h / size.w))}><Maximize2 size={14}/></button>
      <button aria-label={UI.tilt[lang]} title={UI.tilt[lang]} className={`grid h-8 w-8 place-items-center border-t border-current/10 ${tilt ? chipOn : ""}`} onClick={() => setTilt((t) => !t)}><Rotate3d size={15}/></button>
      {variant === "phone" && <button aria-label="search" className={`grid h-8 w-8 place-items-center border-t border-current/10 ${searchOpen ? chipOn : ""}`} onClick={() => { setSearchOpen((s) => !s); setQuery(""); }}><Search size={14}/></button>}
    </div>
    {/* filters + search */}
    {!compact && <div className="absolute flex flex-col gap-1.5" style={{ left: I.left, right: I.right, bottom: I.bottom }}>
      {searchOpen && <label className={`flex h-9 items-center gap-2 rounded-md border px-2.5 text-[12.5px] ${chipBase}`} style={{ maxWidth: 340 }}><Search size={14} className="shrink-0 opacity-70"/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={UI.search[lang]} className="min-w-0 flex-1 bg-transparent outline-none placeholder:opacity-60"/>{query && <button onClick={() => setQuery("")} aria-label="clear"><X size={14}/></button>}{q && <span className="shrink-0 font-mono text-[10.5px] opacity-70">{matches.length}</span>}</label>}
      <div className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">
        <button className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold ${chipBase}`} onClick={() => setFilters((s) => s.size === FILTERS.length ? new Set() : new Set(FILTERS.map((f) => f.id)))}>{filters.size === FILTERS.length ? UI.none[lang] : UI.all[lang]}</button>
        {FILTERS.map((f) => <button key={f.id} onClick={() => toggleFilter(f.id)} className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${filters.has(f.id) ? chipOn : chipBase}`}>{f.icon}{f.label[lang]}</button>)}
      </div>
    </div>}
    {/* tap-for-info card */}
    {info && <InfoCard item={info} lang={lang} dark={dark} live={states[info.id]} states={states} t={festivalMinute} proof={socialProof?.[info.id]} onClose={closeInfo} venue={venue} bottom={(compact ? 8 : searchOpen ? 92 : 50) + I.bottom - 8} manual={manual} hereId={hereId} onHere={onHere}/>}
  </div>;
}

function InfoCard({ item, lang, dark, live, states, t, proof, onClose, venue, bottom, manual, hereId, onHere }: { item: Item; lang: Lang; dark: boolean; live?: LiveFacility; states: Record<string, LiveFacility>; t?: number; proof?: number; onClose: () => void; venue: VenueId; bottom: number; manual?: Record<string, PlaceReading>; hereId?: string | null; onHere?: (placeId: string | null) => void }) {
  const stage = item.kind === "stage" ? STAGES.find((s) => s.id === item.id) : undefined;
  const facility = item.kind === "facility" ? FACILITIES.find((f) => f.id === item.id) : undefined;
  const poi = item.kind === "poi" ? POIS.find((p) => p.id === item.id) : undefined;
  const allowed = facility?.ticketsAllowed ?? poi?.ticketsAllowed;
  const sets = stage ? LINEUP.filter((x) => x.stageId === stage.id) : [];
  const hhmm = (t: number) => { const m = ((18 * 60 + Math.round(t)) % 1440); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
  return <div onClick={(e) => e.stopPropagation()} className={`absolute left-2 z-20 w-[min(320px,calc(100%-16px))] rounded-lg border p-3 overflow-y-auto overscroll-contain shadow-2xl ${dark ? "border-white/15 bg-[#121212]/95 text-white" : "border-black/10 bg-white/95 text-[#3b0b34]"}`} style={{ bottom, maxHeight: `calc(100% - ${bottom + 10}px)` }}>
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-widest opacity-60">{CAT_LABEL[item.cat][lang]}{item.code ? ` · ${UI.code[lang]}: ${item.code}` : ""}</p><h3 className="mt-0.5 text-[15px] font-bold leading-tight">{item.label?.[lang] ?? item.name}</h3></div>
      <button onClick={onClose} aria-label="close" className="grid h-7 w-7 shrink-0 place-items-center opacity-70"><X size={15}/></button>
    </div>
    {(() => { if (manual && (facility || stage)) return <CrowdMeter crowd={manualCrowd(manual[facility ? facility.id : `stage:${stage!.id}`], lang, stage?.capacity)} lang={lang} dark={dark}/>; const crowd = live ? facilityCrowd(item.id, live, lang, proof) : stage && t !== undefined ? stageCrowd(stage.id, t, lang) : !stage && Object.keys(states).length ? areaCrowd(item.x, item.y, states, lang) : null; return crowd && <CrowdMeter crowd={crowd} lang={lang} dark={dark}/>; })()}
    {onHere && facility && <button onClick={() => onHere(hereId === facility.id ? null : facility.id)} className={`mt-2 min-h-10 w-full rounded-md border text-[13px] font-bold ${hereId === facility.id ? "border-transparent bg-[var(--color-neon)] text-[var(--color-on-neon)]" : dark ? "border-white/25" : "border-black/20"}`}>{hereId === facility.id ? HERE.on[lang] : HERE.set[lang]}</button>}
    {allowed && <p className="mt-1 text-[11.5px] opacity-80">{UI.tickets[lang]}: {allowed.map((t) => t.replace("UVIP_GOLDEN", "Ultra VIP + Golden Circle").replace("UVIP", "Ultra VIP").replace("GOLDEN", "Golden Circle")).join(", ")}</p>}
    {item.detail && <p className="mt-1.5 text-[11.5px] leading-snug opacity-80">{item.detail}</p>}
    {sets.length > 0 && <ul className="mt-2 space-y-0.5 text-[12px]">{sets.map((x) => <li key={x.id} className="flex justify-between gap-2"><span className="truncate font-semibold">{x.artist}</span><span className="shrink-0 font-mono opacity-70">{hhmm(x.start)}–{hhmm(x.end)}</span></li>)}<li className="pt-1 text-[10px] opacity-55">{venue === "beach_please" ? "Beach, Please! 2027" : "NIBIRU 2026"} · {UI.estimated[lang]} (ore)</li></ul>}
  </div>;
}

const fmtK = (n: number, lang: Lang) => n >= 10000 ? `${Math.round(n / 1000)}k` : n.toLocaleString(lang === "en" ? "en-GB" : "ro-RO");
const FLOW_UI = {
  layer: L("Strat hartă", "Map layer", "Слой", "Térképréteg"),
  heat: L("Hartă termică", "Heat map", "Топлинна карта", "Hőtérkép"),
  flow: L("Flux oameni", "People flow", "Поток хора", "Embeáramlás"),
  perDot: L("1 punct ≈ {n} oameni", "1 dot ≈ {n} people", "1 точка ≈ {n} души", "1 pont ≈ {n} ember"),
  counts: L("{s} pe loc · {w} în mers", "{s} in place · {w} walking", "{s} на място · {w} в движение", "{s} helyben · {w} úton"),
  note: L("Estimare din cifrele introduse, nu urmărire de persoane", "Estimated from the entered numbers, never tracking people", "Оценка от въведените данни, без проследяване", "Becslés a megadott számokból, nem követés"),
  empty: L("Încă nu sunt cifre. Introdu date sau apasă un eveniment.", "No numbers yet. Enter data or press an event.", "Още няма данни.", "Még nincs adat."),
};
const HERE = { set: { ro: "Sunt aici", en: "I'm here", bg: "Тук съм", hu: "Itt vagyok" }, on: { ro: "Ești aici · apasă ca să oprești", en: "You're here · tap to stop", bg: "Тук сте · докоснете за спиране", hu: "Itt vagy · koppints a leállításhoz" } } as const;
