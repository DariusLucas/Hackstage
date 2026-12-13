/**
 * Vector map of the real NIBIRU grounds in Costinești (frame 0 0 2000 1050, see shared/venue.ts).
 *
 * Inside the fence everything is traced from the official "NIBIRU · Harta oficiala 2026" map
 * (scripts/map/trace_official_map.py -> shared/map/trace.ts): every alley, cobbled plaza, lawn and hedge, stall row,
 * building, court and tree canopy sits where the official map draws it. The Beach, Please! layout adds what the
 * official festival map shows on top (main stage, Golden Circle, VIP area); NIBIRU adds its planet sculptures.
 * Outside the fence (parking, railway, beach) is drawn by hand from the same map. No tiles or images are used.
 */
import { memo } from "react";
import type { VenueId } from "@shared/types";
import { MAP_H, MAP_W } from "@shared/venue";
import { FENCE, TRACE, TREES } from "@shared/map/trace";

export interface MapPalette {
  outside: string; ground: string; path: string; lawn: string; lawn2: string; lawnEdge: string; tree: string; tree2: string; tree3: string; treeShadow: string;
  building: string; buildingDark: string; stall: string; stallEdge: string; plaza: string; plazaDot: string; court: string; orange: string; pool: string; shadow: string;
  accent: string; accent2: string; sea: string; sand: string; road: string;
  text: string; textSoft: string; golden: string; night: number; chip: string; chipText: string; marker: string; markerText: string;
}

/** Colours taken from each event's own official map: NIBIRU = pastel pink & green, Beach, Please! = neon green & purple by night. */
export const PALETTES: Record<VenueId, MapPalette> = {
  nibiru: {
    outside: "#a8f294", ground: "#f8efe4", path: "#eee1cc", lawn: "#9ddf8f", lawn2: "#8ed277", lawnEdge: "#7cc66d", tree: "#8fae50", tree2: "#a9c766", tree3: "#6f8f3a", treeShadow: "#5d7a3a",
    building: "#e27ab7", buildingDark: "#7d1a6c", stall: "#f6c3e1", stallEdge: "#d993bd", plaza: "#e4ddd8", plazaDot: "#cfc6c0", court: "#3a6fb5", orange: "#e8a25a", pool: "#9fd3ec", shadow: "#5b2a4c",
    accent: "#e5007e", accent2: "#a3207f", sea: "#78c1ea", sand: "#f2e4c9", road: "#d6d6d6",
    text: "#3b0b34", textSoft: "#6f4a66", golden: "#ffc93c", night: 0, chip: "#ffffff", chipText: "#3b0b34", marker: "#7d1a6c", markerText: "#ffffff",
  },
  beach_please: {
    outside: "#1f8f22", ground: "#ded6c5", path: "#efe8d8", lawn: "#3cc03c", lawn2: "#2ea532", lawnEdge: "#1f8a26", tree: "#17711f", tree2: "#2b9a2c", tree3: "#0f5a17", treeShadow: "#06300b",
    building: "#a61fd6", buildingDark: "#2b0838", stall: "#c77ff0", stallEdge: "#8a2bbd", plaza: "#2c2930", plazaDot: "#47424d", court: "#2a6fdb", orange: "#f08a4b", pool: "#4aa3e0", shadow: "#120318",
    accent: "#c026ff", accent2: "#7a12a3", sea: "#1a5fb0", sand: "#cfc6b1", road: "#3a3a3a",
    text: "#14031b", textSoft: "#3c2b44", golden: "#ffd23f", night: 0.38, chip: "#111111", chipText: "#f4f4f4", marker: "#a61fd6", markerText: "#ffffff",
  },
};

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

// tree canopies from the trace, grouped into a few path strings (one element per tone keeps the SVG light)
const TREE_LIST = TREES.split(";").map((t) => t.split(",").map(Number) as [number, number, number]);
const circ = (x: number, y: number, r: number) => `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(2 * r).toFixed(1)} 0a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(-2 * r).toFixed(1)} 0`;
const TREE_D = (() => {
  const shadow: string[] = [], tones: string[][] = [[], [], []], light: string[] = [];
  TREE_LIST.forEach(([x, y, r], i) => {
    shadow.push(circ(x + r * 0.22, y + r * 0.3, r));
    tones[(i * 7 + Math.round(x)) % 3]!.push(circ(x, y, r));
    if (r > 3.2) light.push(circ(x - r * 0.28, y - r * 0.3, r * 0.42));
  });
  return { shadow: shadow.join(""), tones: tones.map((t) => t.join("")), light: light.join("") };
})();
const FENCE_D = `M${FENCE.map(([x, y]) => `${x} ${y}`).join("L")}Z`;

export const BaseMap = memo(function BaseMap({ venue }: { venue: VenueId }) {
  const c = PALETTES[venue];
  const bp = venue === "beach_please";
  const label = (x: number, y: number, text: string, size = 22, rotate = 0, fill = c.text) =>
    <text x={x} y={y} fontSize={size} fontWeight={600} letterSpacing={size / 8} fill={fill} textAnchor="middle" transform={rotate ? `rotate(${rotate} ${x} ${y})` : undefined} style={{ userSelect: "none" }}>{text}</text>;
  const id = (s: string) => `${s}-${venue}`;
  return <g aria-hidden="true">
    <defs>
      <radialGradient id={id("night")} gradientUnits="userSpaceOnUse" cx={1240} cy={546} r={1300} spreadMethod="pad"><stop offset="0" stopColor="#000" stopOpacity={0}/><stop offset=".7" stopColor="#000" stopOpacity={c.night * .6}/><stop offset="1" stopColor="#000" stopOpacity={c.night * 1.6}/></radialGradient>
      <pattern id={id("checker")} width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill={c.buildingDark}/><rect width="8" height="8" fill={c.building}/><rect x="8" y="8" width="8" height="8" fill={c.building}/></pattern>
      {/* cobbles of the plazas (Hype Play, amusement park, stage fronts) */}
      <pattern id={id("cobble")} width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill={c.plaza}/><rect x=".6" y=".6" width="1.7" height="1.7" rx=".5" fill={c.plazaDot}/><rect x="3.1" y="3.1" width="1.7" height="1.7" rx=".5" fill={c.plazaDot}/></pattern>
      {/* striped awnings of the stall rows */}
      <pattern id={id("awning")} width="3.2" height="3.2" patternUnits="userSpaceOnUse" patternTransform="rotate(90)"><rect width="3.2" height="3.2" fill={c.stall}/><rect width="1.1" height="3.2" fill={c.stallEdge} opacity={.55}/></pattern>
      <pattern id={id("gravel")} width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill={bp ? "#8d8a86" : "#e8dccb"}/><circle cx="1" cy="1" r=".6" fill={bp ? "#6c6965" : "#d3c3ad"}/><circle cx="3" cy="2.6" r=".5" fill={bp ? "#a7a39e" : "#f4ebde"}/></pattern>
    </defs>
    <rect x={-PAD} y={-PAD} width={MAP_W + 2 * PAD} height={MAP_H + 2 * PAD} fill={c.outside}/>
    {/* DN39, parking, heliport, bus station */}
    <rect x={38} y={-PAD} width={26} height={MAP_H + 2 * PAD} fill={c.road}/>
    <line x1={51} y1={-PAD} x2={51} y2={MAP_H + PAD} stroke="#fff" strokeOpacity={.55} strokeWidth={1.4} strokeDasharray="12 10"/>
    {label(56, 520, "DN 39", 18, -90, c.textSoft)}
    <path d="M90 20 H660 V110 H560 V250 H90 Z" fill={c.road} opacity={.9}/>
    <path d="M90 128 H560" stroke="#fff" strokeOpacity={.35} strokeWidth={2} strokeDasharray="10 8"/>
    {Array.from({ length: 36 }, (_, i) => { const row = Math.floor(i / 12), col = i % 12; return <rect key={`car${i}`} x={104 + col * 36} y={[30, 80, 180][row]} width={20} height={32} rx={5} fill={bp ? "#0e0e0e" : (i % 3 ? "#f19ccd" : "#ffffff")} stroke={bp ? "#39ff14" : c.accent2} strokeWidth={1.5} opacity={(i * 37) % 7 === 0 ? 0 : 1}/>; })}
    <circle cx={400} cy={190} r={36} fill="none" stroke={bp ? "#ffffff" : c.textSoft} strokeWidth={3}/>{label(400, 200, "H", 30, 0, bp ? "#fff" : c.textSoft)}
    {[0, 1, 2, 3].map((i) => <rect key={`bus${i}`} x={600 + i * 26} y={150 + i * 12} width={16} height={58} rx={4} transform={`rotate(35 ${608 + i * 26} ${179 + i * 12})`} fill={bp ? "#111" : "#f5b3d7"} stroke={bp ? "#39ff14" : c.accent2} strokeWidth={2}/>)}
    {label(200, 150, "PARCARE", 24)}{label(420, 245, "HELIPORT", 22)}{label(560, 135, "STAȚIE AUTOBUZ", 20)}
    {/* railway, with the level crossing towards the north-west gate */}
    <rect x={728} y={-PAD} width={34} height={MAP_H + 2 * PAD} fill={c.sand}/>
    <line x1={738} y1={-PAD} x2={738} y2={MAP_H + PAD} stroke="#8a7b62" strokeWidth={3}/><line x1={752} y1={-PAD} x2={752} y2={MAP_H + PAD} stroke="#8a7b62" strokeWidth={3}/>
    {Array.from({ length: Math.ceil((MAP_H + 2 * PAD) / 15) }, (_, i) => <line key={`tie${i}`} x1={733} x2={757} y1={i * 15 - PAD} y2={i * 15 - PAD} stroke="#8a7b62" strokeWidth={2} opacity={.6}/>)}
    <path d="M660 250 L760 262" stroke={c.ground} strokeWidth={22} strokeLinecap="round"/>
    <rect x={728} y={250} width={34} height={22} fill={c.ground}/>
    {[0, 1, 2, 3, 4].map((i) => <rect key={`xing${i}`} x={729 + i * 7} y={248} width={4} height={3} fill={i % 2 ? "#fff" : "#e11d1d"}/>)}
    {label(706, 660, "CALEA FERATĂ COSTINEȘTI – CONSTANȚA", 20, -90)}
    <rect x={540} y={985} width={160} height={65} rx={30} fill={c.outside} stroke={c.textSoft} strokeOpacity={.2}/>{label(620, 1025, "GARA COSTINEȘTI", 20)}
    {/* sea and beach, with feathered shorelines so land, sand and water fade into each other */}
    <path d={`${SAND_EDGE} L${MAP_W + PAD} ${MAP_H + PAD} L${MAP_W + PAD} ${-PAD} Z`} fill={c.sand}/>
    {feather(SAND_EDGE, c.sand, 70)}
    <path d={`${SEA_EDGE} L${MAP_W + PAD} ${MAP_H + PAD} L${MAP_W + PAD} ${-PAD} Z`} fill={c.sea}/>
    {feather(SEA_EDGE, c.sea, 46)}
    {[0, 1, 2].map((i) => <path key={`wave${i}`} d={`M${1950 + i * 22} ${80 + i * 140} q 10 -8 20 0 t 20 0`} fill="none" stroke="#fff" strokeOpacity={.5} strokeWidth={2} transform={`translate(0 ${i * 260})`}/>)}
    {label(1960, 640, "MAREA NEAGRĂ", 20, -90, bp ? "#cfe6ff" : "#1d4e6d")}

    {/* ── the grounds, traced from the official map ── */}
    {feather(TRACE.site, c.ground, 120)}
    <path d={TRACE.site} fill={c.ground}/>
    <path d={TRACE.plaza} fill={`url(#${id("cobble")})`} fillRule="evenodd"/>
    <path d={TRACE.lawn} fill={c.lawn} fillRule="evenodd" stroke={c.lawnEdge} strokeWidth={.9} strokeLinejoin="round"/>
    <path d={TRACE.water} fill={c.pool} fillRule="evenodd" stroke="#fff" strokeOpacity={.6} strokeWidth={.8}/>
    {/* the Beach, Please! main field: gravel corridor from the park roundabout to the stage */}
    {bp && <path d="M1006 700 L1044 700 L1046 790 L1004 790 Z" fill={`url(#${id("gravel")})`}/>}
    {/* soft drop shadow under every built shape, then the shapes */}
    <g opacity={bp ? .55 : .22} transform="translate(1.4 2)">
      <path d={TRACE.light} fill={c.shadow} fillRule="evenodd"/><path d={TRACE.build} fill={c.shadow} fillRule="evenodd"/><path d={TRACE.dark} fill={c.shadow} fillRule="evenodd"/>
      {!bp && <><path d={TRACE.fool_light} fill={c.shadow}/><path d={TRACE.fool_build} fill={c.shadow}/></>}
    </g>
    <path d={TRACE.court} fill={c.court} fillRule="evenodd" stroke="#fff" strokeWidth={.8}/>
    <path d={TRACE.orange} fill={c.orange} fillRule="evenodd"/>
    <path d={TRACE.light} fill={`url(#${id("awning")})`} fillRule="evenodd" stroke={c.stallEdge} strokeWidth={.5} strokeLinejoin="round"/>
    <path d={TRACE.build} fill={c.building} fillRule="evenodd" stroke={c.buildingDark} strokeOpacity={.35} strokeWidth={.6} strokeLinejoin="round"/>
    <path d={TRACE.dark} fill={c.buildingDark} fillRule="evenodd"/>
    {/* The Fool Stand-Up Comedy: NIBIRU only */}
    {!bp && <g><path d={TRACE.fool_light} fill={`url(#${id("awning")})`} stroke={c.stallEdge} strokeWidth={.5}/><path d={TRACE.fool_build} fill={c.building}/><path d={TRACE.fool_dark} fill={c.buildingDark}/></g>}
    {/* trees */}
    <path d={TREE_D.shadow} fill={c.treeShadow} opacity={bp ? .7 : .35}/>
    <path d={TREE_D.tones[0]} fill={c.tree}/><path d={TREE_D.tones[1]} fill={c.tree2}/><path d={TREE_D.tones[2]} fill={c.tree3}/>
    <path d={TREE_D.light} fill="#fff" opacity={bp ? .08 : .16}/>
    {/* festival fence (gates at the north-west and south-east corners) */}
    <path d={FENCE_D} fill="none" stroke={bp ? "#39ff14" : c.accent2} strokeOpacity={bp ? .35 : .28} strokeWidth={1.6} strokeDasharray="6 4"/>

    {/* ── hand-drawn details on top ── */}
    {/* Lidl store and the Lidl zipline / Lidl Tower cables */}
    <rect x={1762} y={414} width={46} height={46} rx={4} fill="#0050aa"/><circle cx={1785} cy={437} r={18} fill="#fff200"/>
    <text x={1785} y={442} fontSize={13} fontWeight={800} textAnchor="middle" fill="#0050aa">LIDL</text>
    <path d="M1119 501 L1232 608" stroke={c.buildingDark} strokeWidth={1.6}/><path d="M1577 313 L1743 514" stroke={c.buildingDark} strokeWidth={1.6}/>
    {/* Hype Play */}
    <rect x={1500} y={819} width={74} height={22} rx={11} fill="#111"/><text x={1537} y={835} fontSize={14} fontWeight={800} textAnchor="middle" fill="#fff">hype</text>
    {bp ? <g>
      {/* Beach, Please! Stage with both Golden Circle areas in front of it, entered from the stage sides */}
      <polygon points="893,686 1016,686 1016,762 878,768" fill={c.golden} opacity={.85}/>
      <polygon points="1040,686 1163,686 1178,768 1040,762" fill={c.golden} opacity={.85}/>
      <path d="M893 686 H1016 M1040 686 H1163" stroke="#fff" strokeWidth={2} strokeDasharray="4 3"/>
      <rect x={1020} y={680} width={16} height={100} fill="#39ff14"/>
      <polygon points="832,800 940,772 1116,772 1196,800 1186,880 1100,930 956,930 842,880" fill={c.shadow} opacity={.5} transform="translate(3 4)"/>
      <polygon points="832,800 940,772 1116,772 1196,800 1186,880 1100,930 956,930 842,880" fill={c.building}/>
      <path d="M850 806 L940 786 H1116 L1180 806" fill="none" stroke={c.buildingDark} strokeWidth={6}/>
      <rect x={930} y={800} width={196} height={26} fill={c.buildingDark}/><rect x={970} y={834} width={116} height={14} fill="#39ff14"/>
      {Array.from({ length: 12 }, (_, i) => <line key={`truss${i}`} x1={934 + i * 16} y1={800} x2={942 + i * 16} y2={826} stroke="#39ff14" strokeOpacity={.55} strokeWidth={1}/>)}
      {[[870, 846], [1160, 846]].map(([x, y]) => <rect key={`tow${x}`} x={x! - 12} y={y! - 30} width={24} height={60} fill={c.buildingDark} stroke="#39ff14" strokeOpacity={.5}/>)}
      {label(955, 742, "GOLDEN", 15, 0, "#3a2600")}{label(1101, 742, "CIRCLE", 15, 0, "#3a2600")}
      {/* VIP zone (fenced, gate on its east side) */}
      <rect x={812} y={561} width={110} height={195} rx={6} fill={c.accent} opacity={.85}/>
      <rect x={830} y={590} width={70} height={140} fill="none" stroke="#fff" strokeOpacity={.7} strokeDasharray="6 4"/>
      {Array.from({ length: 6 }, (_, i) => <rect key={`vipt${i}`} x={838 + (i % 2) * 30} y={600 + Math.floor(i / 2) * 40} width={22} height={14} rx={3} fill={c.buildingDark} opacity={.6}/>)}
      {label(866, 685, "VIP", 26, 0, "#fff")}
      {/* Ultra VIP boxes next to Nibiru Arena */}
      <rect x={1230} y={765} width={44} height={36} rx={4} fill={c.accent}/><rect x={1430} y={772} width={44} height={36} rx={4} fill={c.accent}/>
      <circle cx={947} cy={446} r={20} fill="#f6a5cf" stroke={c.accent2} strokeWidth={2}/>
    </g> : <g>
      {/* NIBIRU planet park (Muzeul Planetelor) */}
      {([[938, 640, 40, "#f39a2c"], [1100, 615, 38, "#e8559a"], [1185, 632, 34, "#b98b4e"], [1135, 680, 30, "#9aa4e0"], [970, 745, 26, "#d8cfbd"], [1055, 780, 40, "#8b3a3a"], [1185, 720, 22, "#3b4bb3"], [1053, 603, 16, "#cfe3dd"]] as [number, number, number, string][]).map(([x, y, r, f], i) => <g key={`pl${i}`}>
        <ellipse cx={x + r * .35} cy={y + r * .45} rx={r} ry={r * .9} fill="#3b6b30" opacity={.22}/>
        <circle cx={x} cy={y} r={r} fill={f} stroke="#00000022" strokeWidth={3}/>
        <path d={`M${x - r * .8} ${y - r * .2} q ${r * .8} ${-r * .35} ${r * 1.6} 0`} fill="none" stroke="#ffffff" strokeOpacity={.25} strokeWidth={r * .14}/>
        <circle cx={x - r * .35} cy={y - r * .35} r={r * .28} fill="#fff" opacity={.18}/>
      </g>)}
      <ellipse cx={970} cy={745} rx={44} ry={10} fill="none" stroke="#9e8f7a" strokeWidth={4}/>
      <ellipse cx={962} cy={892} rx={56} ry={50} fill="#3b6b30" opacity={.2}/>
      <circle cx={950} cy={880} r={52} fill="#f4a9cf"/>{[0, 30, 60, 90, 120, 150].map((a) => <line key={`cs${a}`} x1={950 - 52 * Math.cos(a * Math.PI / 180)} y1={880 - 52 * Math.sin(a * Math.PI / 180)} x2={950 + 52 * Math.cos(a * Math.PI / 180)} y2={880 + 52 * Math.sin(a * Math.PI / 180)} stroke="#fde4f1" strokeWidth={9}/>)}<circle cx={950} cy={880} r={14} fill="#e5007e"/>
      {[[880, 830], [1020, 820], [900, 950], [1010, 945]].map(([x, y]) => <line key={`rope${x}`} x1={950} y1={880} x2={x} y2={y} stroke="#7d1a6c" strokeWidth={1.2}/>)}
      {/* VIP boxes at the Arena */}
      <rect x={1230} y={790} width={44} height={36} rx={4} fill={c.accent}/><rect x={1414} y={782} width={44} height={36} rx={4} fill={c.accent}/>
    </g>}
    {label(1790, 640, "STR. EMIL COSTINESCU", 17, -90, c.textSoft)}
    {label(1590, 1030, "STR. HENRI COANDĂ", 18, 0, c.textSoft)}
    {label(1225, 1030, "COSTINEȘTI", 22, 0, c.textSoft)}
    {c.night > 0 && <rect x={-PAD} y={-PAD} width={MAP_W + 2 * PAD} height={MAP_H + 2 * PAD} fill={`url(#${id("night")})`} pointerEvents="none"/>}
  </g>;
});
