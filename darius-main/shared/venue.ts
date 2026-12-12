/**
 * Fictional demo venue "Plaja Pulse" + fictional lineup. Map viewBox: 0 0 1000 640.
 * North = top. The sea is the bottom band (y > 590). Stages face north (crowd above them).
 * Artists are invented — do not replace with real artist names.
 */
import type { Facility, Landmark, LineupSlot, Stage, Zone } from "./types";

export const MAP_W = 1000;
export const MAP_H = 640;
export const SEA_Y = 590;

/**
 * Where the 1000x640 venue sits on the real map. Verified against the CARTO Dark Matter tiles.
 *
 * Site: the open sandy/fallow land just south of Costinesti resort (Schitu side, Black Sea coast, Constanta county).
 * The lake (Lacul Costinesti), the harbour basin and the town blocks are all outside the footprint; every facility
 * node and stage is on land, the three stages sit ~30-60 m from the waterline and the sea fills the bottom of the screen.
 *
 * The coast here is not straight north-south: it runs about 22 degrees east of north (NNE-SSW), so the sea normal points
 * ~112 degrees (ESE). `rotationDeg` is the compass bearing of the venue's "up" (north) edge: ~292 degrees, so the venue's
 * bottom edge (SEA_Y) follows the shoreline and the map camera uses the same bearing to keep the sea at the bottom.
 * The transform is a pure rotation (no mirroring): local right = bearing rotationDeg + 90 (NNW), local down = toward the sea.
 */
export const VENUE_GEO = {
  /** Venue centre. */
  anchor: { lat: 43.9375, lng: 28.6332 },
  widthMeters: 600,
  heightMeters: 384,
  /** Compass bearing (deg, clockwise from north) of the venue's up edge; -68 == 292. Camera bearing = this, mod 360. */
  rotationDeg: -68,
} as const;

/** Camera bearing (0-360) that puts the venue "up" at the top of the screen, i.e. the sea at the bottom. */
export const VENUE_BEARING = ((VENUE_GEO.rotationDeg % 360) + 360) % 360;

export function toLngLat(x: number, y: number): [number, number] {
  const dx = (x - MAP_W / 2) * (VENUE_GEO.widthMeters / MAP_W);
  const dy = (y - MAP_H / 2) * (VENUE_GEO.heightMeters / MAP_H);
  const angle = VENUE_GEO.rotationDeg * Math.PI / 180;
  // SVG y grows downward; rotating the venue so its "up" faces compass bearing `angle`.
  const east = dx * Math.cos(angle) - dy * Math.sin(angle);
  const north = -dx * Math.sin(angle) - dy * Math.cos(angle);
  const lat = VENUE_GEO.anchor.lat + north / 111_320;
  const lng = VENUE_GEO.anchor.lng + east / (111_320 * Math.cos(VENUE_GEO.anchor.lat * Math.PI / 180));
  return [lng, lat];
}
export const ZONES: Zone[] = [
  { id: "north", name: { ro: "Nord", en: "North", bg: "Север", hu: "Észak" }, rect: { x: 0, y: 0, w: 1000, h: 220 } },
  { id: "west", name: { ro: "Vest", en: "West", bg: "Запад", hu: "Nyugat" }, rect: { x: 0, y: 220, w: 330, h: 370 } },
  { id: "center", name: { ro: "Centru", en: "Center", bg: "Център", hu: "Központ" }, rect: { x: 330, y: 220, w: 340, h: 370 } },
  { id: "east", name: { ro: "Est", en: "East", bg: "Изток", hu: "Kelet" }, rect: { x: 670, y: 220, w: 330, h: 370 } },
];

export const STAGES: Stage[] = [
  { id: "main", name: "Scena Mare", x: 500, y: 545, capacity: 40000, zoneId: "center" },
  { id: "ring", name: "The Ring", x: 170, y: 150, capacity: 8000, zoneId: "north" },
  { id: "club", name: "Beach Club", x: 870, y: 545, capacity: 6000, zoneId: "east" },
];

const L = (ro: string, en: string, bg: string, hu: string) => ({ ro, en, bg, hu });

export const FACILITIES: Facility[] = [
  // gates
  { id: "gate_a", kind: "gate", short: "Poartă A", name: L("Poartă A (Vest)", "Gate A (West)", "Вход A (Запад)", "A kapu (Nyugat)"), landmark: L("de la Poartă A", "at Gate A", "на Вход A", "az A kapunál"), x: 40, y: 330, zoneId: "west", servers: 10, serviceRatePerServer: 6, hasPassiveSensor: true },
  { id: "gate_b", kind: "gate", short: "Poartă B", name: L("Poartă B (Nord)", "Gate B (North)", "Вход B (Север)", "B kapu (Észak)"), landmark: L("de la Poartă B", "at Gate B", "на Вход B", "a B kapunál"), x: 500, y: 30, zoneId: "north", servers: 14, serviceRatePerServer: 6, hasPassiveSensor: true },
  { id: "gate_c", kind: "gate", short: "Poartă C", name: L("Poartă C (Est)", "Gate C (East)", "Вход C (Изток)", "C kapu (Kelet)"), landmark: L("de la Poartă C", "at Gate C", "на Вход C", "a C kapunál"), x: 960, y: 330, zoneId: "east", servers: 8, serviceRatePerServer: 6, hasPassiveSensor: true },
  { id: "gate_gc", kind: "gate", short: "Acces GC", name: L("Acces Golden Circle", "Golden Circle access", "Достъп Golden Circle", "Golden Circle bejárat"), landmark: L("de la accesul Golden Circle", "at the Golden Circle entrance", "на входа за Golden Circle", "a Golden Circle bejáratnál"), x: 500, y: 410, zoneId: "center", servers: 4, serviceRatePerServer: 5, hasPassiveSensor: true, ticketsAllowed: ["GOLDEN", "VIP"] },
  // toilets — the two from the pitch: "lângă Lidl" and "lângă patinoarul cu role"
  { id: "wc_lidl", kind: "toilet", short: "WC Lidl", name: L("Toaletele de lângă Lidl", "Toilets by Lidl", "Тоалетни до Lidl", "Mosdók a Lidl mellett"), landmark: L("de lângă Lidl", "by Lidl", "до Lidl", "a Lidl mellett"), x: 330, y: 140, zoneId: "north", servers: 10, serviceRatePerServer: 0.5, hasPassiveSensor: false },
  { id: "wc_rink", kind: "toilet", short: "WC Patinoar", name: L("Toaletele de lângă patinoar", "Toilets by the roller rink", "Тоалетни до ролковата пързалка", "Mosdók a görkorcsolyapálya mellett"), landmark: L("de lângă patinoarul cu role", "by the roller rink", "до ролковата пързалка", "a görkorcsolyapálya mellett"), x: 760, y: 170, zoneId: "north", servers: 8, serviceRatePerServer: 0.5, hasPassiveSensor: false },
  { id: "wc_beach", kind: "toilet", short: "WC Plajă", name: L("Toaletele de pe plajă", "Beach toilets", "Тоалетни на плажа", "Strandi mosdók"), landmark: L("de pe plajă", "on the beach", "на плажа", "a strandon"), x: 250, y: 500, zoneId: "west", servers: 14, serviceRatePerServer: 0.5, hasPassiveSensor: false },
  { id: "wc_ring", kind: "toilet", short: "WC Ring", name: L("Toaletele de la The Ring", "Toilets at The Ring", "Тоалетни при The Ring", "Mosdók a The Ringnél"), landmark: L("de lângă The Ring", "by The Ring", "до The Ring", "a The Ring mellett"), x: 90, y: 215, zoneId: "west", servers: 6, serviceRatePerServer: 0.5, hasPassiveSensor: false },
  // bars (passive signal = POS transaction rate)
  { id: "bar_central", kind: "bar", short: "Bar Central", name: L("Barul Central", "Central Bar", "Централен бар", "Központi bár"), landmark: L("de la Barul Central", "at the Central Bar", "на Централния бар", "a Központi bárnál"), x: 680, y: 330, zoneId: "center", servers: 12, serviceRatePerServer: 1.2, hasPassiveSensor: true },
  { id: "bar_beach", kind: "bar", short: "Bar Plajă", name: L("Barul de pe plajă", "Beach Bar", "Плажен бар", "Strandbár"), landmark: L("de la barul de pe plajă", "at the Beach Bar", "на плажния бар", "a strandbárnál"), x: 380, y: 565, zoneId: "center", servers: 8, serviceRatePerServer: 1.2, hasPassiveSensor: true },
  { id: "bar_ring", kind: "bar", short: "Bar Ring", name: L("Barul de la The Ring", "Ring Bar", "Бар The Ring", "Ring bár"), landmark: L("de la barul The Ring", "at the Ring Bar", "на бара при The Ring", "a Ring bárnál"), x: 255, y: 245, zoneId: "west", servers: 6, serviceRatePerServer: 1.2, hasPassiveSensor: true },
  // food
  { id: "food_court", kind: "food", short: "Food Court", name: L("Food Court", "Food Court", "Food Court", "Food Court"), landmark: L("de la Food Court", "at the Food Court", "във Food Court", "a Food Courtnál"), x: 830, y: 330, zoneId: "east", servers: 16, serviceRatePerServer: 0.7, hasPassiveSensor: true },
];

export const LANDMARKS: Landmark[] = [
  { id: "lidl", label: L("Lidl", "Lidl", "Lidl", "Lidl"), x: 395, y: 95, icon: "store" },
  { id: "rink", label: L("Patinoar cu role", "Roller rink", "Ролкова пързалка", "Görkorcsolyapálya"), x: 860, y: 110, icon: "skate" },
  { id: "wheel", label: L("Roata Pulse", "Pulse Wheel", "Колелото Pulse", "Pulse kerék"), x: 600, y: 230, icon: "wheel" },
  { id: "info", label: L("Info", "Info", "Инфо", "Infó"), x: 420, y: 300, icon: "info" },
  { id: "medic", label: L("Punct medical", "First aid", "Първа помощ", "Elsősegély"), x: 620, y: 470, icon: "medic" },
];

/** t = festival minutes since 18:00. Demo clock starts at DEMO_START_T. */
export const DEMO_START_T = 125; // 20:05 — "Lil Dunăre" on Scena Mare ends at 135

export const LINEUP: LineupSlot[] = [
  { id: "m1", stageId: "main", artist: "Mira Sol", start: 0, end: 60, expectedCrowd: 9000 },
  { id: "m2", stageId: "main", artist: "Lil Dunăre", start: 75, end: 135, expectedCrowd: 18000 },
  { id: "m3", stageId: "main", artist: "Saint Vertigo", start: 150, end: 225, expectedCrowd: 26000 },
  { id: "m4", stageId: "main", artist: "NOVA KRASH", start: 245, end: 335, expectedCrowd: 38000, headliner: true },
  { id: "m5", stageId: "main", artist: "Bassline Republic", start: 350, end: 420, expectedCrowd: 15000 },
  { id: "r1", stageId: "ring", artist: "DJ Tărâm", start: 30, end: 95, expectedCrowd: 3500 },
  { id: "r2", stageId: "ring", artist: "Krypto 21", start: 105, end: 165, expectedCrowd: 6000 },
  { id: "r3", stageId: "ring", artist: "Vela & Rux", start: 180, end: 240, expectedCrowd: 7000 },
  { id: "r4", stageId: "ring", artist: "Neon Gospel", start: 345, end: 420, expectedCrowd: 5000 },
  { id: "c1", stageId: "club", artist: "Sunset Collective", start: 120, end: 200, expectedCrowd: 3000 },
  { id: "c2", stageId: "club", artist: "Marea Neagră Soundsystem", start: 210, end: 330, expectedCrowd: 5500 },
];

export const facilityById = (id: string) => FACILITIES.find((f) => f.id === id);
export const stageById = (id: string) => STAGES.find((s) => s.id === id);
