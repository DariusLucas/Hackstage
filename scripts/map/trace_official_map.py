"""
Traces the official "NIBIRU · Harta oficiala 2026" map (3840x2016 webp) into the vector geometry and the walkable
grid used by the festival map (shared/map/trace.ts). Run once when the official map changes:

    python3 -I scripts/map/trace_official_map.py <nibiru-harta-oficiala-2026.webp> <pois.json> shared/map/trace.ts

pois.json = the NIBIRU legend points (x, y, code) from shared/venue.ts, used to erase the legend markers before tracing.
Map frame: 1 map unit = 1.92 px of the official image (see shared/venue.ts). We work at 2 px per unit.

Steps: erase the legend markers (round magenta / purple discs) by inpainting, classify every pixel to the nearest
colour of the official palette (ground, cobble plaza, lawn, tree, stall roof, building, dark roof, orange, court,
water), clean with a 5x5 majority filter, then
  - vectorise each class into polygons (with holes), one SVG path per class,
  - pack tree canopies into circles (distance transform peaks),
  - downsample to a 4-unit walk grid: 0 blocked, 1 path/plaza, 2 lawn, 3 under trees.
The NIBIRU planet sculptures and the carousel are removed from the park (they are drawn by hand, NIBIRU only, because
in the Beach, Please! layout the park is the main stage field).
"""
import json, sys
import cv2, numpy as np
from PIL import Image

SRC, POIS, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
S = 2  # px per map unit
im = np.array(Image.open(SRC).convert("RGB"))
im = cv2.resize(im, (2000 * S, 1050 * S), interpolation=cv2.INTER_AREA)
H, W = im.shape[:2]
hexrgb = lambda h: [int(h[i:i + 2], 16) for i in (1, 3, 5)]

def near(img, hexes, tol):
    m = np.zeros((H, W), bool)
    for h in hexes: m |= np.abs(img.astype(int) - hexrgb(h)).sum(2) < tol
    return m

# ---------------------------------------------------------------- 1. erase legend markers
mk = near(im, ["#e60489", "#84157d", "#7d1a6c", "#8b1a7c", "#a3207f"], 70).astype(np.uint8)
mk = cv2.morphologyEx(mk, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
cnts, _ = cv2.findContours(mk, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
erase = np.zeros((H, W), np.uint8)
for c in cnts:
    a = cv2.contourArea(c)
    if a < 60: continue
    (x, y), r = cv2.minEnclosingCircle(c)
    if 6 <= r <= 52 and a / (np.pi * r * r) > 0.72: cv2.circle(erase, (int(x), int(y)), int(r + 3), 1, -1)
bgr = cv2.inpaint(cv2.cvtColor(im, cv2.COLOR_RGB2BGR), erase, 5, cv2.INPAINT_TELEA)
inp = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
pois = json.load(open(POIS))["nibiru"]
mc = near(inp, ["#e60489", "#84157d", "#7d1a6c", "#8b1a7c", "#a3207f", "#ffffff"], 60)
zone = np.zeros((H, W), np.uint8)
for p in pois:
    big = (p.get("code") and len(p["code"]) == 1) or p["k"] == "stage"
    cv2.circle(zone, (int(p["x"] * S), int(p["y"] * S)), (26 if big else 12) * S, 1, -1)
m2 = (mc & (zone > 0)).astype(np.uint8)
m2 = cv2.dilate(cv2.morphologyEx(m2, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8)), np.ones((5, 5), np.uint8))
inp = cv2.cvtColor(cv2.inpaint(cv2.cvtColor(inp, cv2.COLOR_RGB2BGR), m2, 7, cv2.INPAINT_TELEA), cv2.COLOR_BGR2RGB)

# ---------------------------------------------------------------- 2. classify
CLASSES = {
    "ground": ["#f8eee4", "#f2e8d6", "#e8dac5", "#efedde", "#e9d8be", "#e4caab", "#f6f0e8", "#ffffff"],
    "plaza": ["#e0d8d3", "#d9d3cf", "#cfc8c4"],
    "lawn": ["#99de93", "#99e093", "#8fd389", "#80a570"],
    "out": ["#a3fe8e", "#a3fd8e"],
    "tree": ["#9ab873", "#929d4c", "#6c8037", "#b4b77b", "#c6c9a2", "#67883b", "#7f9a4a", "#5a6e2c"],
    "light": ["#f4bfe0", "#df9ac1", "#e5a5c3", "#f0d8ea", "#f6cde4", "#fbd9ea"],
    "build": ["#dc74b0", "#c64c91", "#e60489", "#d9418f", "#ee86c6"],
    "dark": ["#84157d", "#955f85", "#531f48", "#090c06", "#3a0f33", "#6e2a66"],
    "water": ["#aed5e7", "#a8d5e7", "#78c1ea"],
    "orange": ["#d69f53", "#f39a2c", "#e0905a", "#f08a4b"],
    "court": ["#3667a5", "#2a6fdb", "#4a7cc0"],
}
names = list(CLASSES); ID = {n: i for i, n in enumerate(names)}
protos, lab = [], []
for i, n in enumerate(names):
    for h in CLASSES[n]: protos.append(hexrgb(h)); lab.append(i)
P = cv2.cvtColor(np.array(protos, np.uint8)[None], cv2.COLOR_RGB2LAB)[0].astype(np.float32)
Lab = cv2.cvtColor(inp, cv2.COLOR_RGB2LAB).astype(np.float32)
best = np.full((H, W), 1e9, np.float32); cls = np.zeros((H, W), np.uint8)
for k, p in enumerate(P):
    d = ((Lab - p) ** 2).sum(2); m = d < best; best[m] = d[m]; cls[m] = lab[k]
votes = np.stack([cv2.boxFilter((cls == k).astype(np.float32), -1, (5, 5)) for k in range(len(names))])
cls = votes.argmax(0).astype(np.uint8)

# ---------------------------------------------------------------- 3. site, fence, clean-up
def poly(pts): return (np.array(pts, np.float32) * S).astype(np.int32)
# festival fence (outer edge of the tree belt), read off the official map; gates at NW (814,221) and SE (1763,928)
FENCE = [(800, 228), (850, 206), (960, 196), (1060, 200), (1150, 218), (1200, 262), (1290, 288), (1450, 288), (1560, 272), (1610, 255),
         (1700, 250), (1790, 290), (1848, 330), (1852, 480), (1780, 492), (1712, 500), (1708, 700), (1712, 880), (1770, 905), (1772, 955),
         (1700, 975), (1460, 975), (1240, 965), (1200, 975), (900, 985), (820, 965), (790, 920), (784, 600), (788, 300)]
fence = np.zeros((H, W), np.uint8); cv2.fillPoly(fence, [poly(FENCE)], 1)
ring = cv2.dilate(fence, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (90 * S, 90 * S)))
ring[: 176 * S] = 0           # no camping (north of the ring)
ring[:, 1862 * S:] = 0        # beach and sea are drawn by hand
# outside the fence (perimeter road): only ground and trees; text, pins and street names go
outside_ring = (ring > 0) & (fence == 0)
cls[outside_ring & ~np.isin(cls, [ID["ground"], ID["tree"], ID["out"]])] = ID["ground"]
for (x0, y0, x1, y1) in [(766, 186, 866, 266), (1742, 898, 1806, 990)]:  # entrance pins
    sl = (slice(y0 * S, y1 * S), slice(x0 * S, x1 * S)); cls[sl][cls[sl] != ID["tree"]] = ID["ground"]
cls[ring == 0] = ID["out"]
# park: planet sculptures, carousel and their shadows go (hand-drawn, NIBIRU only)
PARK = [(800, 548), (1215, 548), (1222, 760), (1215, 962), (800, 962)]
park = np.zeros((H, W), np.uint8); cv2.fillPoly(park, [poly(PARK)], 1)
planets = [(942, 648, 40), (1100, 615, 38), (1185, 632, 34), (1135, 680, 30), (970, 745, 46), (1055, 780, 40), (1185, 720, 24), (1053, 603, 18), (950, 880, 78)]
pmask = np.zeros((H, W), np.uint8)
for x, y, r in planets: cv2.circle(pmask, (x * S, y * S), r * S, 1, -1)
# The Fool Stand-Up Comedy (building, bar) is NIBIRU only: traced on its own so the Beach, Please! layout can leave it out
FOOL = [(1468, 638), (1560, 638), (1560, 704), (1468, 704)]
foolm = np.zeros((H, W), np.uint8); cv2.fillPoly(foolm, [poly(FOOL)], 1)
fool_cls = np.where((foolm > 0) & np.isin(cls, [ID[n] for n in ("light", "build", "dark", "orange")]), cls, 255)
cls[fool_cls != 255] = ID["lawn"]
sel = (park > 0) & (~np.isin(cls, [ID["ground"], ID["lawn"], ID["tree"]]) | ((pmask > 0) & (cls == ID["tree"])))
cls[sel] = ID["lawn"]
cls[(pmask > 0) & (park > 0)] = ID["lawn"]  # the sculptures' highlights and shadows too
# small islands of ground inside the park lawns (erased markers, sculpture plinths) become lawn
PARKALL = [(800, 470), (1222, 470), (1222, 962), (800, 962)]
pa = np.zeros((H, W), np.uint8); cv2.fillPoly(pa, [poly(PARKALL)], 1)
n, lbl, stats, _ = cv2.connectedComponentsWithStats(((cls == ID["ground"]) & (pa > 0)).astype(np.uint8), 8)
for k in range(1, n):
    if stats[k, cv2.CC_STAT_AREA] < 900 * S * S: cls[lbl == k] = ID["lawn"]
# remove specks: each class component under 10 units^2 takes its neighbours' class
for _ in range(2):
    for k in range(len(names)):
        if names[k] in ("out",): continue
        n, lbl, stats, _ = cv2.connectedComponentsWithStats((cls == k).astype(np.uint8), 8)
        small = np.where(stats[1:, cv2.CC_STAT_AREA] < 10 * S * S)[0] + 1
        if not len(small): continue
        m = np.isin(lbl, small)
        v = np.stack([cv2.boxFilter(((cls == j) & ~m).astype(np.float32), -1, (9, 9)) for j in range(len(names))])
        cls[m] = v.argmax(0)[m]

# ---------------------------------------------------------------- 4. vectorise
def fmt(v): return f"{v:.1f}".rstrip("0").rstrip(".")
def paths_of(mask, eps=1.1, min_area=12):
    cnts, hier = cv2.findContours(mask.astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    out = []
    for c in cnts:
        if cv2.contourArea(c) < min_area * S * S: continue
        a = cv2.approxPolyDP(c, eps, True)[:, 0, :] / S
        if len(a) < 3: continue
        out.append("M" + "L".join(f"{fmt(x)} {fmt(y)}" for x, y in a) + "Z")
    return "".join(out)

shapes = {}
# the ground is the site outline (drawn first); every other class is drawn on top of it
ringm = cv2.morphologyEx((ring > 0).astype(np.uint8), cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
shapes["site"] = paths_of(ringm, eps=2.5, min_area=1000)
for n in ["plaza", "lawn", "light", "build", "dark", "orange", "court", "water"]:
    shapes[n] = paths_of(cls == ID[n], eps=1.3)
for n in ["light", "build", "dark", "orange"]:
    shapes["fool_" + n] = paths_of(fool_cls == ID[n], eps=1.0, min_area=4)
# tree canopies: greedy circle packing on the distance transform
tm = (cls == ID["tree"]).astype(np.uint8)
dt = cv2.distanceTransform(tm, cv2.DIST_L2, 5)
trees = []
work = dt.copy()
while True:
    i = int(work.argmax()); r = float(work.flat[i])
    if r < 2.2 * S: break
    y, x = divmod(i, W); r = min(r, 11 * S)
    trees.append((x / S, y / S, r / S))
    cv2.circle(work, (x, y), int(r * 1.35), 0, -1)
print("trees", len(trees), {k: len(v) for k, v in shapes.items()})

# ---------------------------------------------------------------- 5. walk grid
CELL = 4; GX0, GY0, GX1, GY1 = 728, 172, 1872, 1032
cols, rows = (GX1 - GX0) // CELL, (GY1 - GY0) // CELL
walk = np.zeros((rows, cols), np.uint8)
blocked = ~np.isin(cls, [ID["ground"], ID["plaza"], ID["lawn"], ID["tree"]])
for r_ in range(rows):
    for c_ in range(cols):
        y0, x0 = (GY0 + r_ * CELL) * S, (GX0 + c_ * CELL) * S
        blk = cls[y0:y0 + CELL * S, x0:x0 + CELL * S]
        b = blocked[y0:y0 + CELL * S, x0:x0 + CELL * S].mean()
        f = fence[y0 + CELL * S // 2, x0 + CELL * S // 2]
        if b > 0.45 or not f: continue
        cnt = np.bincount(blk.ravel(), minlength=len(names))
        walk[r_, c_] = 2 if cnt[ID["lawn"]] > cnt[ID["ground"]] + cnt[ID["plaza"]] and cnt[ID["lawn"]] >= cnt[ID["tree"]] else 3 if cnt[ID["tree"]] > cnt[ID["ground"]] + cnt[ID["plaza"]] else 1
# run-length encode: "<value><count>" with count in base36, separated by '.'
flat = walk.ravel(); rle = []; i = 0
while i < len(flat):
    j = i
    while j < len(flat) and flat[j] == flat[i]: j += 1
    rle.append(f"{flat[i]}{np.base_repr(j - i, 36).lower()}"); i = j
rle = ".".join(rle)
tree_str = ";".join(f"{fmt(x)},{fmt(y)},{fmt(r)}" for x, y, r in trees)

with open(OUT, "w") as f:
    f.write("// Generated by scripts/map/trace_official_map.py from the official NIBIRU 2026 map. Do not edit by hand.\n")
    f.write("/* eslint-disable */\n")
    f.write("export const TRACE = " + json.dumps(shapes) + " as const;\n")
    f.write(f"/** tree canopies x,y,r (map units) */\nexport const TREES = {json.dumps(tree_str)};\n")
    f.write(f"/** festival fence, map units */\nexport const FENCE: [number, number][] = {json.dumps(FENCE)};\n")
    f.write(f"/** walk grid: 0 blocked, 1 path or plaza, 2 lawn, 3 under trees; RLE of <value><base36 count> */\n")
    f.write(f"export const WALK = {{ x0: {GX0}, y0: {GY0}, cell: {CELL}, cols: {cols}, rows: {rows}, rle: {json.dumps(rle)} }};\n")
print("cells", cols, rows, "walkable", (walk > 0).mean(), "rle bytes", len(rle))
cv2.imwrite("/tmp/trace/walk.png", cv2.resize(np.array([[40, 40, 40], [240, 230, 210], [120, 220, 120], [60, 110, 40]], np.uint8)[walk], (cols * 3, rows * 3), interpolation=cv2.INTER_NEAREST))
