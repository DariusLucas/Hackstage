/**
 * Vector redraw of the official NIBIRU / Beach, Please! site map (frame 0 0 2000 1050, see shared/venue.ts).
 * Shapes are traced by eye from the official 2026 maps; no external tiles or images are used.
 */
import { memo } from "react";
import type { VenueId } from "@shared/types";
import { MAP_H, MAP_W } from "@shared/venue";

export interface MapPalette {
  outside: string; ground: string; path: string; lawn: string; lawn2: string; tree: string; tree2: string;
  building: string; buildingDark: string; accent: string; accent2: string; sea: string; sand: string; road: string;
  text: string; textSoft: string; golden: string; night: number; chip: string; chipText: string; marker: string; markerText: string;
}

/** Colours taken from each event's own official map: NIBIRU = pastel pink & green, Beach, Please! = neon green & purple by night. */
export const PALETTES: Record<VenueId, MapPalette> = {
  nibiru: {
    outside: "#a8f294", ground: "#f7efe4", path: "#eee1cc", lawn: "#9ddf86", lawn2: "#8ed277", tree: "#86ad4c", tree2: "#a9c766",
    building: "#ee86c6", buildingDark: "#7d1a6c", accent: "#e5007e", accent2: "#a3207f", sea: "#78c1ea", sand: "#f2e4c9", road: "#d6d6d6",
    text: "#3b0b34", textSoft: "#6f4a66", golden: "#ffc93c", night: 0, chip: "#ffffff", chipText: "#3b0b34", marker: "#7d1a6c", markerText: "#ffffff",
  },
  beach_please: {
    outside: "#1f8f22", ground: "#ddd5c4", path: "#efe8d8", lawn: "#35b937", lawn2: "#2ea532", tree: "#156b1f", tree2: "#2a8f2c",
    building: "#a61fd6", buildingDark: "#2b0838", accent: "#c026ff", accent2: "#7a12a3", sea: "#1a5fb0", sand: "#cfc6b1", road: "#3a3a3a",
    text: "#14031b", textSoft: "#3c2b44", golden: "#ffd23f", night: 0.38, chip: "#111111", chipText: "#f4f4f4", marker: "#a61fd6", markerText: "#ffffff",
  },
};

// deterministic tree scatter along polylines
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function scatter(seed: number, line: [number, number][], spacing: number, jitter: number) {
  const r = rng(seed); const out: { x: number; y: number; r: number; k: number }[] = [];
  for (let i = 0; i < line.length - 1; i++) {
    const [x0, y0] = line[i]!, [x1, y1] = line[i + 1]!; const len = Math.hypot(x1 - x0, y1 - y0); const n = Math.max(1, Math.round(len / spacing));
    for (let j = 0; j < n; j++) { const t = j / n; out.push({ x: x0 + (x1 - x0) * t + (r() - .5) * jitter, y: y0 + (y1 - y0) * t + (r() - .5) * jitter, r: 6 + r() * 6, k: r() }); }
  }
  return out;
}
const pts = (p: [number, number][]) => p.map(([x, y]) => `${x},${y}`).join(" ");

const SITE: [number, number][] = [[790, 250], [850, 214], [960, 204], [1050, 214], [1200, 262], [1300, 284], [1450, 270], [1600, 262], [1700, 268], [1790, 292], [1842, 332], [1848, 480], [1836, 565], [1812, 660], [1795, 760], [1802, 860], [1812, 960], [1790, 1000], [1500, 1006], [1200, 996], [1000, 1002], [840, 996], [796, 960], [788, 600]];
/** The world keeps going past the official frame (sea, roads, fields), so panning or tilting never shows a hard edge. */
const PAD = 1600;
const SAND_EDGE = `M1856 ${-PAD} L1856 0 C1880 200 1846 420 1878 620 C1900 780 1872 900 1890 1050 L1890 ${1050 + PAD}`;
const SEA_EDGE = `M1902 ${-PAD} L1902 0 C1926 200 1892 420 1922 620 C1944 780 1914 900 1934 1050 L1934 ${1050 + PAD}`;
/** Soft edge: a stack of translucent round-joined strokes that fades a shape's colour out over `width` units. */
function feather(d: string, color: string, width: number, steps = 14) {
  return <g fill="none" stroke={color} strokeLinejoin="round" strokeLinecap="round" pointerEvents="none">
    {Array.from({ length: steps }, (_, i) => <path key={i} d={d} strokeWidth={width * (steps - i) / steps} strokeOpacity={0.085}/>)}
  </g>;
}
const PARK: [number, number][] = [[804, 486], [1000, 478], [1212, 486], [1216, 700], [1226, 836], [1200, 900], [1100, 948], [900, 962], [812, 930], [802, 700]];
const TREE_LINES: [number, number][][] = [
  [[800, 262], [850, 228], [960, 218], [1050, 228], [1200, 276], [1300, 296], [1450, 284], [1600, 276], [1700, 282], [1790, 304], [1832, 340], [1838, 480], [1826, 565], [1802, 660], [1786, 760], [1792, 860], [1800, 950]],
  [[800, 600], [800, 940], [900, 972], [1100, 960], [1210, 915]],
  [[1640, 470], [1652, 600], [1660, 760], [1670, 900]],
];

export const BaseMap = memo(function BaseMap({ venue }: { venue: VenueId }) {
  const c = PALETTES[venue];
  const bp = venue === "beach_please";
  const trees = scatter(venue === "nibiru" ? 11 : 12, TREE_LINES.flat() as [number, number][], 22, 18);
  const label = (x: number, y: number, text: string, size = 22, rotate = 0, fill = c.text) =>
    <text x={x} y={y} fontSize={size} fontWeight={600} letterSpacing={size / 8} fill={fill} textAnchor="middle" transform={rotate ? `rotate(${rotate} ${x} ${y})` : undefined} style={{ userSelect: "none" }}>{text}</text>;
  return <g aria-hidden="true">
    <defs>
      <radialGradient id={`night-${venue}`} gradientUnits="userSpaceOnUse" cx={1240} cy={546} r={1300} spreadMethod="pad"><stop offset="0" stopColor="#000" stopOpacity={0}/><stop offset=".7" stopColor="#000" stopOpacity={c.night * .6}/><stop offset="1" stopColor="#000" stopOpacity={c.night * 1.6}/></radialGradient>
      <pattern id={`checker-${venue}`} width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill={c.buildingDark}/><rect width="8" height="8" fill={c.building}/><rect x="8" y="8" width="8" height="8" fill={c.building}/></pattern>
    </defs>
    <rect x={-PAD} y={-PAD} width={MAP_W + 2 * PAD} height={MAP_H + 2 * PAD} fill={c.outside}/>
    {/* DN39, parking, heliport, bus station */}
    <rect x={38} y={-PAD} width={26} height={MAP_H + 2 * PAD} fill={c.road}/>
    {label(56, 520, "DN 39", 18, -90, c.textSoft)}
    <path d="M90 20 H660 V110 H560 V250 H90 Z" fill={c.road} opacity={.9}/>
    {Array.from({ length: 18 }, (_, i) => <rect key={`car${i}`} x={110 + (i % 9) * 52} y={i < 9 ? 34 : 160} width={22} height={34} rx={5} fill={bp ? "#0e0e0e" : "#f19ccd"} stroke={bp ? "#39ff14" : c.accent2} strokeWidth={2}/>)}
    <circle cx={400} cy={190} r={36} fill="none" stroke={bp ? "#ffffff" : c.textSoft} strokeWidth={3}/>{label(400, 200, "H", 30, 0, bp ? "#fff" : c.textSoft)}
    {[0, 1, 2].map((i) => <rect key={`bus${i}`} x={600 + i * 30} y={150 + i * 12} width={18} height={60} rx={4} transform={`rotate(35 ${609 + i * 30} ${180 + i * 12})`} fill={bp ? "#111" : "#f5b3d7"} stroke={bp ? "#39ff14" : c.accent2} strokeWidth={2}/>)}
    {label(200, 140, "PARCARE", 24)}{label(420, 245, "HELIPORT", 22)}{label(560, 135, "STAȚIE AUTOBUZ", 20)}
    {/* railway */}
    <rect x={728} y={-PAD} width={34} height={MAP_H + 2 * PAD} fill={c.sand}/>
    <line x1={738} y1={0} x2={738} y2={MAP_H} stroke="#8a7b62" strokeWidth={3}/><line x1={752} y1={0} x2={752} y2={MAP_H} stroke="#8a7b62" strokeWidth={3}/>
    {Array.from({ length: Math.ceil((MAP_H + 2 * PAD) / 15) }, (_, i) => <line key={`tie${i}`} x1={733} x2={757} y1={i * 15 - PAD} y2={i * 15 - PAD} stroke="#8a7b62" strokeWidth={2} opacity={.6}/>)}
    {label(706, 660, "CALEA FERATĂ COSTINEȘTI – CONSTANȚA", 20, -90)}
    <rect x={540} y={985} width={160} height={65} rx={30} fill={c.outside} stroke={c.textSoft} strokeOpacity={.2}/>{label(620, 1025, "GARA COSTINEȘTI", 20)}
    {/* sea and beach, with feathered shorelines so land, sand and water fade into each other */}
    <path d={`${SAND_EDGE} L${MAP_W + PAD} ${MAP_H + PAD} L${MAP_W + PAD} ${-PAD} Z`} fill={c.sand}/>
    {feather(SAND_EDGE, c.sand, 70)}
    <path d={`${SEA_EDGE} L${MAP_W + PAD} ${MAP_H + PAD} L${MAP_W + PAD} ${-PAD} Z`} fill={c.sea}/>
    {feather(SEA_EDGE, c.sea, 46)}
    {label(1960, 640, "MAREA NEAGRĂ", 20, -90, bp ? "#cfe6ff" : "#1d4e6d")}
    {/* festival ground */}
    {feather(`M${pts(SITE)} Z`, c.ground, 190)}
    <polygon points={pts(SITE)} fill={c.ground}/>
    <path d="M1300 420 C1330 380 1560 360 1640 420 C1660 520 1650 600 1620 660 C1560 690 1420 700 1360 690 Z" fill={c.path} opacity={.8}/>
    {feather(`M${pts(PARK)} Z`, c.lawn, 40)}
    <polygon points={pts(PARK)} fill={c.lawn}/>
    {/* park paths and roundabout */}
    <path d="M1004 484 C1012 560 1022 600 1028 640" stroke={c.path} strokeWidth={22} fill="none" strokeLinecap="round"/>
    <path d="M1028 640 C1100 690 1170 740 1216 790" stroke={c.path} strokeWidth={22} fill="none" strokeLinecap="round"/>
    {!bp && <path d="M1028 640 C980 760 900 880 830 990" stroke={c.path} strokeWidth={22} fill="none" strokeLinecap="round"/>}
    <circle cx={1028} cy={640} r={30} fill={c.path}/><circle cx={1028} cy={640} r={13} fill={c.lawn2}/>
    {/* central lawns with diagonal paths */}
    <path d="M1290 540 H1480 V700 H1290 Z" fill={c.lawn}/>
    <path d="M1290 540 L1480 700 M1480 540 L1290 700 M1385 540 V700" stroke={c.path} strokeWidth={14}/>
    <circle cx={1385} cy={620} r={18} fill={c.path}/>
    {[[1316, 585], [1385, 585]].map(([x, y]) => <circle key={`dome${x}`} cx={x} cy={y} r={20} fill={bp ? c.buildingDark : "#c9d98e"} stroke={c.accent2} strokeWidth={2} strokeDasharray="4 3"/>)}
    {/* north strip and food corner stall rows */}
    <rect x={1290} y={300} width={220} height={32} fill={bp ? "#7a12a3" : "#f4b6d9"} rx={4}/>
    <rect x={1210} y={300} width={80} height={32} fill={bp ? "#7a12a3" : "#f4b6d9"} rx={4}/>
    {[[1360, 430, 130], [1370, 500, 120], [1300, 512, 60], [1400, 516, 70]].map(([x, y, w]) => <rect key={`row${x}${y}`} x={x} y={y} width={w} height={18} rx={3} fill={bp ? "#7a12a3" : "#f4b6d9"}/>)}
    <path d="M1470 420 C1520 410 1560 430 1600 470 L1615 520 L1560 540 L1500 470 Z" fill={bp ? "#7a12a3" : "#f4b6d9"} opacity={.85}/>
    {/* Berăria Nibiru, hospital, roller rink */}
    <rect x={882} y={330} width={108} height={140} rx={6} fill={bp ? "#cbbfa5" : "#efe3d2"} stroke={c.textSoft} strokeOpacity={.3}/>
    <rect x={804} y={458} width={78} height={82} rx={4} fill={c.buildingDark} opacity={.85}/>
    <circle cx={910} cy={530} r={26} fill="#f08a4b" stroke="#c45a1e" strokeWidth={3}/>
    {/* amusement park */}
    <rect x={1000} y={232} width={170} height={70} rx={10} fill={bp ? "#2b0838" : "#f5d5e8"} stroke={c.accent2} strokeWidth={2}/>
    <circle cx={1055} cy={268} r={24} fill={c.building} stroke={c.accent} strokeWidth={3}/><circle cx={1120} cy={262} r={18} fill={c.accent2}/>
    <path d="M990 300 L1050 258" stroke={c.accent} strokeWidth={12} strokeLinecap="round"/>
    {/* ferris wheel */}
    <circle cx={1047} cy={464} r={22} fill="none" stroke={c.accent2} strokeWidth={3}/>{[0, 45, 90, 135].map((a) => <line key={`sp${a}`} x1={1047 - 22 * Math.cos(a * Math.PI / 180)} y1={464 - 22 * Math.sin(a * Math.PI / 180)} x2={1047 + 22 * Math.cos(a * Math.PI / 180)} y2={464 + 22 * Math.sin(a * Math.PI / 180)} stroke={c.accent2} strokeWidth={1.5}/>)}
    {/* sport courts */}
    <rect x={1176} y={408} width={52} height={44} fill="#e3a06e" stroke="#fff" strokeWidth={2}/>
    <rect x={1232} y={408} width={58} height={44} fill="#2a6fdb" stroke="#fff" strokeWidth={2}/>
    {/* Central / Essence stage */}
    <polygon points="1612,292 1700,262 1778,372 1746,404 1646,338" fill={c.building} opacity={.9}/>
    <path d="M1640 300 L1745 395 M1665 288 L1770 380" stroke={c.buildingDark} strokeWidth={5} strokeDasharray="10 6"/>
    {/* Lidl */}
    <rect x={1740} y={404} width={90} height={68} rx={4} fill={bp ? "#2b0838" : "#d9418f"}/>
    <rect x={1762} y={414} width={46} height={46} rx={4} fill="#0050aa"/><circle cx={1785} cy={437} r={18} fill="#fff200"/>
    <text x={1785} y={442} fontSize={13} fontWeight={800} textAnchor="middle" fill="#0050aa">LIDL</text>
    {/* zip lines (Tiroliana Lidl / Lidl Tower) */}
    <path d="M1119 501 L1232 608" stroke={c.buildingDark} strokeWidth={2.5}/><path d="M1577 313 L1743 514" stroke={c.buildingDark} strokeWidth={2.5}/>
    {/* Space Theatre and The Fool */}
    <path d="M1452 620 A70 70 0 0 1 1560 545 L1560 620 Z" fill={c.building} opacity={.75}/>
    {!bp && <path d="M1492 698 A50 40 0 0 1 1582 668 L1582 700 Z" fill={c.accent} opacity={.7}/>}
    {/* Nibiru Arena */}
    <path d="M1270 700 H1450 V855 H1270 Z" fill={c.path}/>
    <circle cx={1350} cy={790} r={46} fill="none" stroke={c.sand} strokeWidth={10}/>
    <polygon points="1230,870 1300,846 1400,846 1470,870 1460,930 1240,930" fill={c.building}/>
    <rect x={1262} y={880} width={176} height={18} fill={c.buildingDark}/>
    {/* Hype Play */}
    <rect x={1482} y={712} width={142} height={210} rx={6} fill={bp ? "#0c0c0c" : "#f0d8ea"}/>
    <rect x={1494} y={800} width={118} height={58} rx={4} fill={`url(#checker-${venue})`}/>
    <rect x={1510} y={818} width={86} height={22} rx={11} fill="#111"/><text x={1553} y={834} fontSize={14} fontWeight={800} textAnchor="middle" fill="#fff">hype</text>
    <circle cx={1530} cy={735} r={18} fill="none" stroke={c.accent} strokeWidth={2} strokeDasharray="3 3"/>
    <circle cx={1640} cy={858} r={24} fill="none" stroke={c.accent} strokeWidth={2} strokeDasharray="3 3"/>
    {/* east walkway lawn */}
    <path d="M1650 490 C1660 600 1660 760 1676 900 L1700 900 C1690 760 1690 600 1676 490 Z" fill={c.lawn}/>
    {bp ? <g>
      {/* Beach, Please! Stage with both Golden Circle areas in front of it, entered from the stage sides */}
      <polygon points="893,686 1016,686 1016,762 878,768" fill={c.golden} opacity={.85}/>
      <polygon points="1040,686 1163,686 1178,768 1040,762" fill={c.golden} opacity={.85}/>
      <rect x={1020} y={680} width={16} height={100} fill="#39ff14"/>
      <polygon points="832,800 940,772 1116,772 1196,800 1186,880 1100,930 956,930 842,880" fill={c.building}/>
      <rect x={930} y={800} width={196} height={26} fill={c.buildingDark}/><rect x={970} y={834} width={116} height={14} fill="#39ff14"/>
      {label(955, 742, "GOLDEN", 15, 0, "#3a2600")}{label(1101, 742, "CIRCLE", 15, 0, "#3a2600")}
      {/* VIP zone */}
      <rect x={812} y={561} width={110} height={195} rx={6} fill={c.accent} opacity={.85}/>
      <rect x={830} y={590} width={70} height={140} fill="none" stroke="#fff" strokeOpacity={.7} strokeDasharray="6 4"/>
      {label(866, 675, "VIP", 26, 0, "#fff")}
      {/* Ultra VIP boxes next to Nibiru Arena */}
      <rect x={1230} y={765} width={44} height={36} rx={4} fill={c.accent}/><rect x={1430} y={772} width={44} height={36} rx={4} fill={c.accent}/>
      <circle cx={947} cy={446} r={20} fill="#f6a5cf" stroke={c.accent2} strokeWidth={2}/>
    </g> : <g>
      {/* NIBIRU planet park (Muzeul Planetelor) */}
      {([[938, 640, 40, "#f39a2c"], [1100, 615, 38, "#e8559a"], [1185, 632, 34, "#b98b4e"], [1135, 680, 30, "#9aa4e0"], [970, 745, 26, "#d8cfbd"], [1055, 780, 40, "#8b3a3a"], [1185, 720, 22, "#3b4bb3"], [1053, 603, 16, "#cfe3dd"]] as [number, number, number, string][]).map(([x, y, r, f]) => <circle key={`pl${x}`} cx={x} cy={y} r={r} fill={f} stroke="#00000022" strokeWidth={3}/>)}
      <ellipse cx={970} cy={745} rx={44} ry={10} fill="none" stroke="#9e8f7a" strokeWidth={4}/>
      <circle cx={950} cy={880} r={52} fill="#f4a9cf"/>{[0, 30, 60, 90, 120, 150].map((a) => <line key={`cs${a}`} x1={950 - 52 * Math.cos(a * Math.PI / 180)} y1={880 - 52 * Math.sin(a * Math.PI / 180)} x2={950 + 52 * Math.cos(a * Math.PI / 180)} y2={880 + 52 * Math.sin(a * Math.PI / 180)} stroke="#fde4f1" strokeWidth={9}/>)}<circle cx={950} cy={880} r={14} fill="#e5007e"/>
      {/* VIP boxes at the Arena */}
      <rect x={1230} y={790} width={44} height={36} rx={4} fill={c.accent}/><rect x={1414} y={782} width={44} height={36} rx={4} fill={c.accent}/>
    </g>}
    {/* trees */}
    {trees.map((t, i) => <circle key={`tr${i}`} cx={t.x} cy={t.y} r={t.r} fill={t.k > .5 ? c.tree : c.tree2} opacity={.95}/>)}
    {label(1790, 640, "STR. EMIL COSTINESCU", 17, -90, c.textSoft)}
    {label(1590, 1030, "STR. HENRI COANDĂ", 18, 0, c.textSoft)}
    {label(1225, 1030, "COSTINEȘTI", 22, 0, c.textSoft)}
    {c.night > 0 && <rect x={-PAD} y={-PAD} width={MAP_W + 2 * PAD} height={MAP_H + 2 * PAD} fill={`url(#night-${venue})`} pointerEvents="none"/>}
  </g>;
});
