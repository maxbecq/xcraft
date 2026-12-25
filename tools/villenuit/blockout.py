"""The night city in plain volumes, seen exactly as the game's camera sees it (orthographic, 45 degrees of yaw, 35 of
pitch): what the painter repaints tile by tile (paint.py), and the same volumes as a model for the game, which
projects the painting back onto them from the same angle (src/render/painted.ts).
The ground comes from the map itself (tools/villenuit/grid.json, written by scripts/villenuit-grid.test.ts).

Run from the repository:
  blender -b --factory-startup -P tools/villenuit/blockout.py -- tile <sx> <sy> <ppu> <width> <height> out.png
  blender -b --factory-startup -P tools/villenuit/blockout.py -- mask <same> out.png   (the walkable ground in white)
  blender -b --factory-startup -P tools/villenuit/blockout.py -- owner <same> out.png <ox> <oy> <dx> <dy>
  blender -b --factory-startup -P tools/villenuit/blockout.py -- render <same> out.png   (newer city only: finished, by Blender alone)
  blender -b --factory-startup -P tools/villenuit/blockout.py -- glb out.glb
VILLENUIT_MAP=<map.json>: another map than the live one, its ground in <map>-grid.json beside it (same script). It gets
the newer city: streets, cliffs, banks and bridges in 8 directions, canted towers, signs on slanted faces, a chasm
lined with house fronts. Without it the live map's volumes come out exactly as they were painted.
Painting space: sx = (x - z) / sqrt 2 (screen right), sy = y cos(pitch) - (x + z) / sqrt 2 sin(pitch) (screen up),
in tiles; a tile picture is centred on (sx, sy) at `ppu` pixels per tile.
"""
import json
import math
import os
import random
import sys

import bpy
from mathutils import Vector

PITCH = math.radians(35)
R2 = math.sqrt(2)
MARGIN = 64  # tiles of city drawn beyond the map's edges
DEEP = -16.0  # the lower city's streets, under the viaduct

GLB = "glb" in sys.argv  # the game's copy: the plain volumes, none of the detail the painter needs
NEW = "VILLENUIT_MAP" in os.environ
assert NEW or "render" not in sys.argv, "render: only for a map given by VILLENUIT_MAP"
if NEW:  # deeper than any line of sight reaches between the two banks: its fronts go down out of view
    DEEP = -26.0
MAP = os.environ.get("VILLENUIT_MAP", "src/maps/ville-nuit.json")
g = json.load(open(MAP.replace(".json", "-grid.json") if NEW else "tools/villenuit/grid.json"))
N = g["size"]
streets = json.load(open(MAP))["streets"]
rnd = random.Random(7)

MATS = {
    "asphalt": ((0.10, 0.11, 0.13), 0),
    "lane": ((0.55, 0.45, 0.22), 0),
    "plaza": ((0.19, 0.19, 0.20), 0),
    "seam": ((0.05, 0.05, 0.055), 0),
    "deck": ((0.24, 0.17, 0.12), 0),
    "rim": ((0.9, 0.5, 0.15), 1.5),
    "wall": ((0.16, 0.12, 0.10), 0),
    "wall2": ((0.11, 0.11, 0.12), 0),
    "roof": ((0.26, 0.25, 0.24), 0),
    "clutter": ((0.13, 0.13, 0.14), 0),
    "window": ((1.0, 0.55, 0.16), 2.5),
    "shop": ((1.0, 0.62, 0.22), 3),
    "awning": ((0.40, 0.10, 0.07), 0),
    "red": ((1.0, 0.10, 0.06), 5),
    "cyan": ((0.05, 0.85, 1.0), 5),
    "magenta": ((1.0, 0.10, 0.75), 5),
    "green": ((0.10, 1.0, 0.55), 4),
    "deepfloor": ((0.02, 0.10, 0.10), 0.6),
    "deepwall": ((0.035, 0.05, 0.055), 0),
    # the newer city's
    "deck2": ((0.25, 0.23, 0.26), 0),
    "kerb": ((0.33, 0.32, 0.34), 0),
    "mark": ((0.75, 0.55, 0.18), 0.25),
    "white": ((1.0, 0.93, 0.85), 4),
    "screen": ((0.35, 0.55, 1.0), 2.5),
    "lamp": ((1.0, 0.70, 0.35), 8),
    "tank": ((0.24, 0.13, 0.08), 0),
    "front": ((0.27, 0.23, 0.25), 0),  # the chasm's house fronts: dressed stone, dark metal
    "front2": ((0.17, 0.15, 0.18), 0),
    "glass": ((0.03, 0.035, 0.05), 0),
    "span": ((0.09, 0.08, 0.10), 0),  # its bridges, dark against the mist
}
MAT_ID = {k: i for i, k in enumerate(MATS)}
verts, faces, fmat = [], [], []  # everything seen
# `owner` pictures (for paint.py, which paints the city in overlapping pieces): each building in the colour of the
# piece that owns it, the one whose centre is nearest, so that no building is a blend of two paintings of it. After
# the picture's own arguments: the centre of piece (0, 0) in painting space, and the step between pieces.
OWNER = [float(v) for v in sys.argv[-4:]] if "owner" in sys.argv else None
GROUND = ("asphalt", "plaza", "seam", "deck", "lane", "rim", "deck2", "kerb", "mark")
fown, CUR = [], [(0, 0, 0, 1)]
occ_start = None


def box(x0, z0, x1, z1, h0, h1, mat):
    """A box in game coordinates (x east, z south, h up)."""
    n = len(verts)
    for h in (h0, h1):
        verts.extend([(x0, -z1, h), (x1, -z1, h), (x1, -z0, h), (x0, -z0, h)])
    for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        faces.append(tuple(n + i for i in f))
        fmat.append(MAT_ID[mat])
        fown.append((0, 0, 0, 1) if mat in GROUND else CUR[0])


def quad(pts, mat):
    n = len(verts)
    verts.extend([(x, -z, h) for x, h, z in pts])
    faces.append((n, n + 1, n + 2, n + 3))
    fmat.append(MAT_ID[mat])
    fown.append((0, 0, 0, 1) if mat in GROUND else CUR[0])


def kind(x, z):
    """0 ground, 1 buildings, 2 the open chasm. Past the edges: an avenue that reaches the edge goes on, the rest is city."""
    if 0 <= x < N and 0 <= z < N:
        return g["kind"][z * N + x]
    cx, cz = min(N - 1, max(0, x)), min(N - 1, max(0, z))
    if NEW and (cx == x or cz == z) and g["kind"][cz * N + cx] == 2:
        return 2  # the chasm goes on too
    if (cx == x or cz == z) and g["kind"][cz * N + cx] == 0 and max(g["corners"][(cz * N + cx) * 4:(cz * N + cx) * 4 + 4]) < 0.01:
        return 0
    return 1


def corners(x, z):
    if 0 <= x < N and 0 <= z < N:
        return g["corners"][(z * N + x) * 4:(z * N + x) * 4 + 4]
    return [0, 0, 0, 0]


def on_street(x, z):
    """Distance to the nearest street's centre line over its half width (< 1 inside), and along which axis it runs."""
    best = (9, 0)
    for turn in (0, 1):
        for s in streets:
            (ax, az), (bx, bz) = s["points"]
            if turn:
                ax, az, bx, bz = N - ax, N - az, N - bx, N - bz
            if az == bz:
                lo, hi = sorted((ax, bx))
                if (lo <= x <= hi) or lo <= 0 and x < 0 or hi >= N and x > N:
                    best = min(best, (abs(z - az) / (s["width"] / 2), 0))
            else:
                lo, hi = sorted((az, bz))
                if lo <= z <= hi:
                    best = min(best, (abs(x - ax) / (s["width"] / 2), 1))
    return best


SQUARES = [t for t in json.load(open(MAP))["terrain"] if t["shape"] == "octagon" and t.get("fill")]


def in_square(x, z):
    """Inside a square (the map's octagons, and their turned copies): paved, the streets stop at its edge."""
    for t in SQUARES:
        for cx, cz in (t["at"], [N - 1 - t["at"][0], N - 1 - t["at"][1]]):
            dx, dz = abs(x - cx), abs(z - cz)
            if dx <= t["half"] and dz <= t["half"] and dx + dz <= 2 * t["half"] - t["cut"]:
                return True
    return False


# The ground, tile by tile; a wall wherever it drops to a lower neighbour, a slab's edge over the open chasm.
LO, HI = -MARGIN, N + MARGIN
for z in range(LO, HI if not NEW else LO):
    for x in range(LO, HI):
        k = kind(x, z)
        if k != 0 or (GLB and (x < -2 or z < -2 or x >= N + 2 or z >= N + 2)):
            continue
        nw, ne, se, sw = corners(x, z)
        top = max(nw, ne, se, sw)
        d, axis = on_street(x + 0.5, z + 0.5)
        mat = "deck" if top > 0.3 else "plaza" if in_square(x, z) or d >= 0.75 else "asphalt"  # pavements along the avenues
        quad([(x, nw, z), (x, sw, z + 1), (x + 1, se, z + 1), (x + 1, ne, z)], mat)
        # the two sides the camera sees: south (+z) and east (+x)
        for (dx, dz, a, b, pa, pb) in ((0, 1, sw, se, (x, z + 1), (x + 1, z + 1)), (1, 0, se, ne, (x + 1, z + 1), (x + 1, z))):
            kn = kind(x + dx, z + dz)
            if kn == 1:
                continue
            cn = corners(x + dx, z + dz)
            low = min(a, b) - 0.5 if kn == 2 else min(cn)
            if kn == 2 or low < min(a, b) - 0.01:
                quad([(pa[0], low, pa[1]), (pb[0], low, pb[1]), (pb[0], b, pb[1]), (pa[0], a, pa[1])], "wall")
                if top > 0.3:  # a deck's lit rim
                    quad([(pa[0], a - 0.08, pa[1]), (pb[0], b - 0.08, pb[1]), (pb[0], b + 0.02, pb[1]), (pa[0], a + 0.02, pa[1])], "rim")
        if top > 0.3 and kind(x, z + 1) == 2 and x % 6 == 0:  # the viaduct's piers
            box(x + 0.1, z + 0.2, x + 0.9, z + 0.9, DEEP, top - 0.5, "deepwall")
        # paving seams, as thin slabs just over the ground
        if mat != "asphalt" and nw == ne == se == sw and -8 <= x < N + 8 and -8 <= z < N + 8:
            box(x - 0.015, z, x + 0.015, z + 1, top, top + 0.008, "seam")
            box(x, z - 0.015, x + 1, z + 0.015, top, top + 0.008, "seam")

# The lower city under the open chasm: a glowing floor far below, and towers rising from it that stay under the decks.
for z in range(LO, HI if not NEW else LO, 3):
    for x in range(LO, HI, 3):
        if any(kind(x + i, z + j) == 2 for i in range(3) for j in range(3)):
            box(x, z, x + 3, z + 3, DEEP - 0.1, DEEP, "deepfloor")
            if rnd.random() < 0.55 and all(kind(x + i, z + j) == 2 for i in range(3) for j in range(3)):
                h = DEEP + rnd.uniform(4, 13)
                box(x + 0.3, z + 0.3, x + 2.6, z + 2.6, DEEP, h, "deepwall")
                for _ in range(10):
                    u, v = rnd.uniform(0.4, 2.3), rnd.uniform(DEEP + 0.5, h - 0.4)
                    if rnd.random() < 0.5:
                        box(x + u, z + 2.6, x + u + 0.12, z + 2.62, v, v + 0.2, "window")
                    else:
                        box(x + 2.6, z + u, x + 2.62, z + u + 0.12, v, v + 0.2, "window")


def playable(x, z):
    return 0 <= x < N and 0 <= z < N and g["kind"][z * N + x] != 1


SIGNS = ["red", "cyan", "magenta", "green", "red", "cyan"]


def clip(poly, a, b, c):
    """The part of a convex polygon (points x, z) where a x + b z >= c."""
    out = []
    for i, p in enumerate(poly):
        q = poly[(i + 1) % len(poly)]
        dp, dq = a * p[0] + b * p[1] - c, a * q[0] + b * q[1] - c
        if dp >= 0:
            out.append(p)
        if (dp >= 0) != (dq >= 0):
            t = dp / (dp - dq)
            out.append((p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])))
    return out


def area(poly):
    return sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(poly, poly[1:] + poly[:1])) / 2


def sides(poly):
    """Each side of a convex polygon: its start, its unit direction, its unit normal pointing out, its length."""
    s = 1 if area(poly) > 0 else -1
    out = []
    for p, q in zip(poly, poly[1:] + poly[:1]):
        length = math.hypot(q[0] - p[0], q[1] - p[1])
        if length > 1e-6:
            t = ((q[0] - p[0]) / length, (q[1] - p[1]) / length)
            out.append((p, t, (s * t[1], -s * t[0]), length))
    return out


def inset(poly, d):
    for p, t, n, _ in sides(poly):
        poly = clip(poly, -n[0], -n[1], -(n[0] * p[0] + n[1] * p[1]) + d)
        if len(poly) < 3:
            return []
    return poly if abs(area(poly)) > 0.15 else []


def inside(poly, x, z, margin=0.0):
    return all((x - p[0]) * n[0] + (z - p[1]) * n[1] <= -margin for p, t, n, _ in sides(poly))


def prism(poly, h0, h1, mat):
    """A convex polygon (x, z) raised from h0 to h1."""
    pts = [(x, -z) for x, z in poly]
    if sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(pts, pts[1:] + pts[:1])) < 0:
        pts.reverse()
    n, k = len(verts), len(pts)
    verts.extend([(x, y, h0) for x, y in pts] + [(x, y, h1) for x, y in pts])
    faces.append(tuple(n + k + i for i in range(k)))
    faces.append(tuple(n + k - 1 - i for i in range(k)))
    for i in range(k):
        j = (i + 1) % k
        faces.append((n + i, n + j, n + k + j, n + k + i))
    fmat.extend([MAT_ID[mat]] * (k + 2))
    fown.extend([(0, 0, 0, 1) if mat in GROUND else CUR[0]] * (k + 2))


def panel(p, t, n, u0, u1, v0, v1, mat, off=0.02, lean=0.0):
    """A flat piece on a wall: from u0 to u1 along the side starting at p, from height v0 to v1, `off` out of the wall
    (`lean`: its foot that much further out, an awning)."""
    a = (p[0] + t[0] * u0 + n[0] * off, p[1] + t[1] * u0 + n[1] * off)
    b = (p[0] + t[0] * u1 + n[0] * off, p[1] + t[1] * u1 + n[1] * off)
    quad([(a[0] + n[0] * lean, v0, a[1] + n[1] * lean), (b[0] + n[0] * lean, v0, b[1] + n[1] * lean), (b[0], v1, b[1]), (a[0], v1, a[1])], mat)


def disc(cx, cz, r, n=28):
    return [(cx + r * math.cos(2 * math.pi * i / n), cz + r * math.sin(2 * math.pi * i / n)) for i in range(n)]


def rounded(poly_rect, r):
    """A rectangle whose corner towards the camera (south-east) is a quarter circle."""
    (x0, z0), (x1, z1) = poly_rect
    arc = [(x1 - r + r * math.cos(a), z1 - r + r * math.sin(a)) for a in [math.pi / 2 * i / 8 for i in range(9)]]
    return [(x0, z0), (x1, z0)] + arc + [(x0, z1)]


def planes(tiles, straight):
    """The half planes that bound a set of block tiles: where they make a stair along a diagonal, one straight face
    at 45 degrees through the stair, kept inside the tiles (never over ground a unit walks on); `straight`: the
    plain sides too."""
    out = []
    for x, z in tiles:
        w, e, n, s = kind(x - 1, z) != 1, kind(x + 1, z) != 1, kind(x, z - 1) != 1, kind(x, z + 1) != 1
        if w and n:
            out.append((1, 1, x + z + 1))
        if n and e:
            out.append((-1, 1, z - x))
        if e and s:
            out.append((-1, -1, -(x + z + 1)))
        if s and w:
            out.append((1, -1, x - z))
        if straight and not ((w and n) or (n and e) or (e and s) or (s and w)):
            out.extend(([(1, 0, x)] if w else []) + ([(-1, 0, -(x + 1))] if e else []) + ([(0, 1, z)] if n else []) + ([(0, -1, -(z + 1))] if s else []))
    return out


def allowed(x, z):
    """How high a building may rise on this tile: the ground a player sees behind it (away from the camera, towards
    -x -z) stays in view but for a tile and a half. None: nothing playable behind, no limit."""
    for s in range(1, 200):
        if x - s < -2 and z - s < -2:
            return None
        if playable(x - s, z - s):
            return max(corners(x - s, z - s)) + 1.3 + 0.62 * (s - 1) * R2
    return None


def flat(x, z):
    """A tile's level ground height (its high part, where a slanted cliff cuts one corner off), None on a ramp."""
    c = corners(x, z)
    if cut_of(x, z) >= 0 or max(c) - min(c) < 0.01:
        return max(c)
    return None


def cut_of(x, z):
    return g["cut"][z * N + x] if NEW and 0 <= x < N and 0 <= z < N else -1


EDGE = {  # a tile's side: which way it runs, its normal pointing out
    "N": ((0, 0), (1, 0), (0, -1)), "E": ((1, 0), (1, 1), (1, 0)), "S": ((0, 1), (1, 1), (0, 1)), "W": ((0, 0), (0, 1), (-1, 0)),
    "NW": ((0, 1), (1, 0), (-1, -1)), "SE": ((0, 1), (1, 0), (1, 1)), "NE": ((0, 0), (1, 1), (1, -1)), "SW": ((0, 0), (1, 1), (-1, 1)),
}
TRI = {"NW": ((0, 0), (0, 1), (1, 0)), "NE": ((0, 0), (1, 1), (1, 0)), "SE": ((1, 0), (0, 1), (1, 1)), "SW": ((0, 0), (0, 1), (1, 1))}
OPPOSITE = {"NW": "SE", "SE": "NW", "NE": "SW", "SW": "NE"}
CORNER = ["NW", "NE", "SE", "SW"]  # a tile's cut corner, in the grid's order


def side_height(x, z, side):
    """The ground's height along a tile's side."""
    c = cut_of(x, z)
    return min(corners(x, z)) if c >= 0 and side in CORNER[c] else max(corners(x, z))


def ground():
    """The newer city's ground: streets of any direction as smooth bands, slanted cliffs and banks as one straight
    face (the game cuts a cliff's corners the same way: cutCorner), house fronts down the chasm, bridges at any angle."""
    roads = []
    for turn in (0, 1):
        for s in streets:
            pts = [(N - x, N - z) if turn else (x, z) for x, z in s["points"]]
            if turn and sorted(pts) == sorted(map(tuple, s["points"])):
                continue  # its own copy
            w = s["width"] * 0.375  # the roadway: three quarters of the street
            for a, b in zip(pts, pts[1:]):
                d = math.hypot(b[0] - a[0], b[1] - a[1])
                t = ((b[0] - a[0]) / d, (b[1] - a[1]) / d)
                q = (-t[1] * w, t[0] * w)
                roads.append(([(a[0] + q[0], a[1] + q[1]), (b[0] + q[0], b[1] + q[1]), (b[0] - q[0], b[1] - q[1]), (a[0] - q[0], a[1] - q[1])], a, t, d, w))
            for p in pts:  # round at every bend, end and crossing
                roads.append((disc(*p, w, 16), None, None, 0, w))

    def slab(poly, h, mat):  # its top alone
        if area(poly) > 0:
            poly = poly[::-1]
        n = len(verts)
        verts.extend([(x, -z, h) for x, z in poly])
        faces.append(tuple(range(n, n + len(poly))))
        fmat.append(MAT_ID[mat])
        fown.append((0, 0, 0, 1))

    edges, tops, filled = {}, [], set()

    def edge(x, z, side, top, low, what):
        a, b, n = EDGE[side]
        edges[(x + a[0], z + a[1]), n, top, low, what] = (x + b[0], z + b[1])

    step = {"N": (0, -1), "E": (1, 0), "S": (0, 1), "W": (-1, 0)}
    for z in range(LO, HI):
        for x in range(LO, HI):
            if GLB and (x < -2 or z < -2 or x >= N + 2 or z >= N + 2):
                continue
            k = kind(x, z)
            arch = 0 <= x < N and 0 <= z < N and g["arch"][z * N + x]
            if k == 2:
                # the chasm's stair of tiles against level ground: half a tile of pavement makes the bank straight
                for c in CORNER:
                    v, h = (step[s] for s in c)
                    side = [(x + v[0], z + v[1]), (x + h[0], z + h[1])]
                    tops_ = {side_height(*t, OPP[s]) for t, s in zip(side, c)}
                    if all(kind(*t) == 0 and flat(*t) is not None for t in side) and len(tops_) == 1:
                        top = tops_.pop()
                        tops.append(([(x + a, z + b) for a, b in TRI[c]], top))
                        filled.add((x, z))
                        bridge = all(0 <= t[0] < N and 0 <= t[1] < N and g["arch"][t[1] * N + t[0]] for t in side)
                        edge(x, z, OPPOSITE[c], top, DEEP, "bridge" if bridge else "bank")
                        break
                continue
            if k == 1:
                near = [max(corners(x + i, z + j)) for i in (-1, 0, 1) for j in (-1, 0, 1) if kind(x + i, z + j) == 0]
                h = min(near or [0]) - 0.02  # under the buildings, for what their straight faces leave of the tiles
                quad([(x, h, z), (x, h, z + 1), (x + 1, h, z + 1), (x + 1, h, z)], "plaza")
                for s in "ES":
                    if kind(x + step[s][0], z + step[s][1]) == 2:
                        edge(x, z, s, 0, DEEP, "bank")
                continue
            c, top = cut_of(x, z), flat(x, z)
            if top is None:  # a ramp
                nw, ne, se, sw = corners(x, z)
                quad([(x, nw, z), (x, sw, z + 1), (x + 1, se, z + 1), (x + 1, ne, z)], "deck2")
                for i in range(1, 5):  # steps, so that it reads as a slope
                    if abs(nw - ne) > 0.01 and abs(nw - sw) < 0.01:
                        box(x + i / 4 - 0.02, z, x + i / 4 + 0.02, z + 1, nw + (ne - nw) * i / 4 - 0.02, nw + (ne - nw) * i / 4 + 0.012, "seam")
                    elif abs(nw - sw) > 0.01 and abs(nw - ne) < 0.01:
                        box(x, z + i / 4 - 0.02, x + 1, z + i / 4 + 0.02, nw + (sw - nw) * i / 4 - 0.02, nw + (sw - nw) * i / 4 + 0.012, "seam")
            elif c >= 0:
                low = min(corners(x, z))
                tops.append(([(x + a, z + b) for a, b in TRI[OPPOSITE[CORNER[c]]]], top))
                tops.append(([(x + a, z + b) for a, b in TRI[CORNER[c]]], low))
                edge(x, z, CORNER[c], top, low, "cliff")
            else:
                tops.append(([(x, z), (x + 1, z), (x + 1, z + 1), (x, z + 1)], top))
            for s, (dx, dz) in step.items():
                kn = kind(x + dx, z + dz)
                if kn == 1:  # down to the foot of the building beside it
                    if s in "ES" and top and side_height(x, z, s) > 0.3:
                        a, b, n = EDGE[s]
                        t = (b[0] - a[0], b[1] - a[1])
                        panel((x + a[0], z + a[1]), t, n, 0, 1, -0.5, side_height(x, z, s), "wall", 0)
                    continue
                if kn == 2:
                    if top is None:
                        continue
                    v = (x + dx, z + dz)
                    # not where the half tile above carries the ground on
                    if any(s_ in c_ and all(kind(v[0] + step[q][0], v[1] + step[q][1]) == 0 for q in c_) for c_ in CORNER for s_ in [OPP[s]]):
                        continue
                    edge(x, z, s, side_height(x, z, s), DEEP, "bridge" if arch else "bank")
                    continue
                if top is not None and flat(x + dx, z + dz) is not None:
                    low = side_height(x + dx, z + dz, OPP[s])
                    if low < side_height(x, z, s) - 0.01:
                        edge(x, z, s, side_height(x, z, s), low, "cliff")
                elif s in "ES":  # along a ramp: a wall under each side that stands above its neighbour
                    order = {"S": ((3, 2), (0, 1)), "E": ((2, 1), (3, 0))}[s]
                    mine, other = corners(x, z), corners(x + dx, z + dz)
                    a, b, la, lb = mine[order[0][0]], mine[order[0][1]], other[order[1][0]], other[order[1][1]]
                    if a > la + 0.01 or b > lb + 0.01:
                        pa, pb = ((x, z + 1), (x + 1, z + 1)) if s == "S" else ((x + 1, z + 1), (x + 1, z))
                        quad([(pa[0], min(a, la), pa[1]), (pb[0], min(b, lb), pb[1]), (pb[0], b, pb[1]), (pa[0], a, pa[1])], "wall")

    for poly, top in tops:
        x, z = math.floor(sum(p[0] for p in poly) / len(poly)), math.floor(sum(p[1] for p in poly) / len(poly))
        quad([(x_, top, z_) for x_, z_ in (poly if len(poly) == 4 else [*poly, poly[2]])], "plaza" if top < 0.3 else "deck2")
        if GLB or not (-8 <= x < N + 8 and -8 <= z < N + 8):
            continue
        if len(poly) == 4:
            box(x - 0.015, z, x + 0.015, z + 1, top, top + 0.006, "seam")
            box(x, z - 0.015, x + 1, z + 0.015, top, top + 0.006, "seam")
        if top > 0.3:
            continue
        for i, (band, *_) in enumerate(roads):  # each a hair above the last: two faces at one place come out black
            bit = poly
            for p, t, n, _ in sides(band):
                bit = clip(bit, -n[0], -n[1], -(n[0] * p[0] + n[1] * p[1]))
                if len(bit) < 3:
                    break
            if len(bit) >= 3 and abs(area(bit)) > 1e-4:
                slab(bit, 0.012 + 0.0002 * i, "asphalt")
    if not GLB:
        for band, a, t, d, w in roads:
            if a is None:
                continue
            others = [r for r in roads if r[0] is not band]
            open_road = lambda x, z: not any(inside(r[0], x, z, 0.02) for r in others)
            on_ground = lambda x, z: kind(math.floor(x), math.floor(z)) == 0 or (math.floor(x), math.floor(z)) in filled
            u = 0.25
            while u < d:
                for s in (-1, 1):  # the kerbs
                    x, z = a[0] + t[0] * u - t[1] * w * s, a[1] + t[1] * u + t[0] * w * s
                    if open_road(x, z) and on_ground(x, z):
                        slab([(x + t[0] * i * 0.25 - t[1] * j * 0.07, z + t[1] * i * 0.25 + t[0] * j * 0.07) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 0.09, "kerb")
                if u % 2 < 1:  # the broken line down the middle
                    x, z = a[0] + t[0] * u, a[1] + t[1] * u
                    if open_road(x, z) and on_ground(x, z):
                        slab([(x + t[0] * i * 0.25 - t[1] * j * 0.05, z + t[1] * i * 0.25 + t[0] * j * 0.05) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 0.06, "mark")
                u += 0.5

    for t in [t for t in json.load(open(MAP))["terrain"] if t["shape"] == "ramp" and len(t["up"]) == 2]:
        for turn in (0, 1):
            slanted_ramp(t, turn)

    # Sides that follow one another, as one: a run of cliff, of bank or of bridge.
    ends = {(key[1:], q) for key, q in edges.items()}
    for key in [k for k in edges if (k[1:], k[0]) not in ends]:
        p, (nx, nz), top, low, what = key
        q = p
        while (q, *key[1:]) in edges:
            q = edges[(q, *key[1:])]
        length = math.hypot(q[0] - p[0], q[1] - p[1])
        t, n = ((q[0] - p[0]) / length, (q[1] - p[1]) / length), (nx / math.hypot(nx, nz), nz / math.hypot(nx, nz))
        face(p, t, n, length, top, low, what)


def height(x, z):
    """The ground's height at a point (no cut corner)."""
    i, j = math.floor(x), math.floor(z)
    nw, ne, se, sw = corners(i, j)
    u, v = x - i, z - j
    return (nw * (1 - u) + ne * u) * (1 - v) + (sw * (1 - u) + se * u) * v


def slanted_ramp(t, turn):
    """A ramp at 45 degrees: steps across it, and a cheek wall over the stair of tiles on each side."""
    d = (-1 if "E" in t["up"] else 1, -1 if "S" in t["up"] else 1)  # downhill
    c = (t["at"][0] + 0.5, t["at"][1] + 0.5)
    if turn:
        d, c = (-d[0], -d[1]), (N - c[0], N - c[1])
    d = (d[0] / R2, d[1] / R2)
    q = (-d[1], d[0])
    half = (max(1, (t["width"] * 707 + 500) // 1000) + 0.1) / R2  # clear of the whole tiles of its middle
    at = lambda k, v: (c[0] + d[0] * k + q[0] * v, c[1] + d[1] * k + q[1] * v)
    top = lambda k: max(height(*at(k, half * i / 9)) for i in range(-8, 9))
    if not GLB:
        k = -0.8
        while k < 5.4:
            pts = [at(k, -half), at(k, half), at(k + 0.07, half), at(k + 0.07, -half)]
            h, h1 = top(k), top(k + 0.4)
            quad([(x, y + 0.06, z) for (x, z), y in zip([at(k, -half), at(k, half), at(k + 0.4, half), at(k + 0.4, -half)], (h, h, h1, h1))], "deck2")
            quad([(x, h + 0.07, z) for x, z in pts], "seam")
            k += 0.4
    for side in (-1, 1):
        k = -0.9
        while k < 5.3:  # in short lengths that follow the slope
            h = height(*at(k + 0.3, 0)) + 0.4
            prism([at(k, side * half), at(k + 0.62, side * half), at(k + 0.62, side * (half + 0.8)), at(k, side * (half + 0.8))], -0.5, h, "wall2")
            if not GLB:
                x, z = at(k + 0.3, side * (half + 0.12))
                box(x - 0.05, z - 0.05, x + 0.05, z + 0.05, h, h + 0.05, "lamp")
            k += 0.62


OPP = {"N": "S", "S": "N", "E": "W", "W": "E"}


def band(p, t, n, u0, u1, d0, d1, h0, h1, mat):
    """A straight piece along a run: from u0 to u1 along it, from d0 to d1 out of it."""
    at = lambda u, d: (p[0] + t[0] * u + n[0] * d, p[1] + t[1] * u + n[1] * d)
    prism([at(u0, d0), at(u1, d0), at(u1, d1), at(u0, d1)], h0, h1, mat)


def face(p, t, n, length, top, low, what):
    seen = n[0] + n[1] > 0.25
    if what == "cliff":
        if seen:
            panel(p, t, n, 0, length, low, top, "wall", 0)
        if GLB:
            return
        band(p, t, n, 0, length, -0.14, 0.03, top - 0.1, top + 0.05, "kerb")
        if seen:
            panel(p, t, n, 0, length, top - 0.2, top - 0.12, "rim", 0.04)
            for i in range(int(length / 1.5)):  # buttresses
                band(p, t, n, i * 1.5 + 0.65, i * 1.5 + 0.85, 0, 0.1, low, top - 0.22, "wall2")
        return
    if what == "bridge":
        if seen:
            panel(p, t, n, 0, length, top - 0.8, top, "wall", 0)
        if GLB:
            return
        band(p, t, n, 0, length, -0.05, 0.1, top - 0.3, top + 0.24, "wall2")
        panel((p[0], p[1]), t, (-n[0], -n[1]), 0, length, top + 0.1, top + 0.15, "rim", 0.06)
        if seen:
            panel(p, t, n, 0, length, top - 0.12, top - 0.04, "rim", 0.11)
        u = 1.5
        while u < length - 0.5:  # cross beams reach out of the deck and rest on piers; a lamp on each
            band(p, t, n, u - 0.3, u + 0.3, 0, 1.1, top - 0.75, top - 0.2, "wall2")
            band(p, t, n, u - 0.22, u + 0.22, 0.6, 1.05, DEEP, top - 0.75, "wall")
            band(p, t, n, u - 0.04, u + 0.04, 0.2, 0.28, top - 0.2, top + 0.7, "clutter")
            band(p, t, n, u - 0.05, u + 0.05, 0.1, 0.34, top + 0.7, top + 0.76, "lamp")
            u += 4
        return
    # a bank: the chasm's edge, and under it the great house fronts that go down out of view
    if seen:
        panel(p, t, n, 0, length, low, top, "wall", 0)
        chasm_fronts(p, t, n, length, top)
        u = 0.3
        while u < length - 0.6 and not GLB:  # an arcade under the pavement's edge, over the first terraces
            if rnd.random() < 0.8:
                arch(p, t, n, u, u + 0.42, top - 0.86, top - 0.34, "shop" if rnd.random() < 0.45 else "glass", 0.02)
            u += 0.6
    if GLB:
        return
    band(p, t, n, 0, length, -0.08, 0.08, top - 0.3, top + 0.2, "wall2")
    if seen:
        panel(p, t, n, 0, length, top - 0.1, top - 0.04, "rim", 0.1)


MISTY = -17.0  # no detail below: nothing shows through the mist
plumes = []  # steam between the chasm's fronts (x, z, height), for the finished picture
glows = []  # and the light of its terraces, bridges and signs: x, z, height, colour


def chasm_fronts(p, t, n, length, top):
    """The buildings the bank stands on, side by side: most turn a corner towards the camera (two faces in view), each
    goes down in two or three steps that come forward, a terrace on each. Bridges on several levels tie them to one
    another and cross the chasm to the other bank. All of it under the ground, where no unit goes."""
    dice = random.Random(str((round(p[0]), round(p[1]), n[0] > 0.1, n[1] > 0.1)))  # the game's copy raises the same volumes
    diagonal = n[0] > 0.1 and n[1] > 0.1
    u, tips, flat_last, first = -dice.uniform(0, 2), [], True, len(verts)
    while u < length:
        w = dice.uniform(5.2, 8.4)
        cornered = flat_last or dice.random() < 0.72
        flat_last = not cornered
        if not cornered:
            w *= 0.75
        reach = w / 2 if diagonal and cornered else dice.uniform(1.6, 3.8) if cornered else dice.uniform(0.3, 0.9)
        roof = top - dice.uniform(0.95, 1.3) - (dice.choice([0, 0.6, 1.6]) if cornered else 0)
        steps = [roof]
        for _ in range(dice.choice([0, 1, 1, 2])):  # some sheer, the others in steps
            steps.append(steps[-1] - dice.uniform(2.6, 4.6))
        cut, style = dice.choice([0, 0, 0.9, 1.5]), dice.randrange(3)
        at = lambda a, b: (p[0] + t[0] * a + n[0] * b, p[1] + t[1] * a + n[1] * b)
        for i, high in enumerate(steps):
            out = reach + i * 0.55
            if diagonal and cornered:  # square to the map: its corner points at the camera
                (x, z), side = at(u + w / 2, out), w * 0.75 + i
                foot = [(x - side, z - side), (x, z - side), (x, z), (x - side, z)]
                if cut:
                    foot = clip(foot, -1, -1, -(x + z) + cut)
            else:
                foot = [at(u, -0.5), at(u + w, -0.5), at(u + w, out), at(u, out)]
                if cornered and cut:
                    foot = canted(foot, cut * 0.6)
            front(foot, steps[i + 1] if i + 1 < len(steps) else DEEP, high, style, i, i + 1 < len(steps))
        tip = at(u + w / 2, reach)
        if cornered:
            tips.append((tip, w, roof))
        if not GLB:
            for _ in range(2):
                plumes.append((*at(u + dice.uniform(0, w), reach + dice.uniform(1, 6)), dice.uniform(-13, -8)))
        u += w
    # bridges along the bank, from one corner to the next, their arches in full view
    for (a, wa, ra), (b, wb, rb) in zip(tips, tips[1:]):
        d = math.hypot(b[0] - a[0], b[1] - a[1])
        if d > 16:
            continue
        v = ((b[0] - a[0]) / d, (b[1] - a[1]) / d)
        for level in dice.sample([2.2, 4.6, 7.0], dice.choice([1, 2])):
            back = 0.9 - level * 0.1  # behind the corners, where both have already some width
            bridge((a[0] - n[0] * back, a[1] - n[1] * back), v, d, min(ra, rb) - level, 0.8, 1)
    # and across: on screen they come down to the right or to the left, at different heights, and pass over one another
    heights, right = [-2.6, -5.2, -7.8, -3.8, -6.6], dice.random() < 0.5
    for i, (a, w, roof) in enumerate(tips):
        h = min(heights[i % 5], roof - 0.7)
        dirs = [(1, 0), (0, 1)] if diagonal else [(n[0], n[1])]
        d = dirs[(i + right) % len(dirs)]
        start = (a[0] - d[0] * 0.4 - d[1] * w * 0.2, a[1] - d[1] * 0.4 - d[0] * w * 0.2)
        long = 1.0
        while long < 60 and kind(math.floor(start[0] + d[0] * long), math.floor(start[1] + d[1] * long)) == 2:
            long += 0.5
        if 6 < long < 40:
            bridge(start, d, long + 1.5, h, 1.5 if i % 2 else 1.0, max(1, round(long / 6.5)))
    assert all(v[2] < top for v in verts[first:]), "the chasm's city stays under the ground units walk on"


def smaller(h):
    """Forced perspective: the lower it stands, the smaller it is made, so that the chasm looks deeper than it is."""
    return 1 - 0.45 * min(1, max(0, -h / 11))


def front(poly, low, top, style, step, terrace):
    """One step of a building of the chasm: rows of windows between pilasters, balconies, heavy cornices, signs, pipes,
    and a terrace on top, with shops against the step above."""
    if GLB:
        prism(poly, low, top, "front")
        return
    stone = ("front", "front2", "front")[style]
    prism(poly, low, top, stone)
    prism(inset(poly, 0.12) or poly, top, top + 0.02, "roof")
    for p, t, n, length in sides(poly):
        band(p, t, n, 0, length, -0.1, 0.06, top - 0.05, top + 0.16, "front2" if style == 0 else "front")
    xs, zs = [q[0] for q in poly], [q[1] for q in poly]
    for _ in range(int(abs(area(poly)) * (1.2 if step == 0 else 2.0))):
        x, z, q = rnd.uniform(min(xs), max(xs)), rnd.uniform(min(zs), max(zs)), rnd.uniform(0.1, 0.24)
        if inside(poly, x, z, 0.35):
            if rnd.random() < 0.25:
                prism(disc(x, z, q, 12), top, top + rnd.uniform(0.3, 0.6), "tank")
            else:
                box(x - q, z - q, x + q, z + q, top, top + rnd.uniform(0.12, 0.35), "clutter")
    if step == 0:
        for p, t, n, length in sides(poly):  # light on the roof, in what the camera sees of it
            if n[0] + n[1] > 0.25:
                glows.append((p[0] + t[0] * length / 2 - n[0] * 0.8, p[1] + t[1] * length / 2 - n[1] * 0.8, top + 0.9, "amber"))
    bottom = max(low, MISTY)
    for p, t, n, length in sides(poly):
        if n[0] + n[1] < 0.25 or length < 0.4:
            continue
        bays = max(1, round(length / (1.1 if style != 1 else 1.7)))
        wide = length / bays
        for i in range(bays + 1):  # pilasters, from the terrace down out of view
            a = min(length - 0.12, max(0, i * wide - 0.06))
            band(p, t, n, a, a + 0.12, 0, 0.13, low, top + (0.16 if style == 0 else 0), stone)
        great = style == 0 and length > 3 and top - bottom > 2.4 and rnd.random() < 0.6
        middle = bays // 2
        for i in range(bays):
            u0, u1 = i * wide + 0.12, (i + 1) * wide - 0.12
            if great and i == middle:  # a tall arched window, as on a station's front
                arch(p, t, n, u0, u1, top - 2.35, top - 0.45, "shop", 0.05)
                for q in range(1, 4):
                    a = u0 + (u1 - u0) * q / 4
                    band(p, t, n, a - 0.015, a + 0.015, 0.05, 0.08, top - 2.35, top - 0.5, "seam")
                for q in range(1, 5):
                    band(p, t, n, u0, u1, 0.05, 0.08, top - 2.35 + q * 0.36, top - 2.33 + q * 0.36, "seam")
            use = rnd.random()  # a bay of balconies, one of ducts, the others of windows
            panes = max(2, round((u1 - u0) / 0.24))
            v = top - 0.52
            while v > bottom:
                if great and i == middle and v > top - 2.6:
                    v -= 0.4 * smaller(v)
                    continue
                lit = 0.95 if rnd.random() < 0.05 else 0.42 if use < 0.25 else 0.2
                for q in range(panes):
                    a = u0 + (u1 - u0) * (q + 0.5) / panes
                    panel(p, t, n, a - 0.07, a + 0.07, v, v + 0.23 * smaller(v), "window" if rnd.random() < lit else "glass", 0.012)
                if use < 0.25:
                    band(p, t, n, u0, u1, 0, 0.27, v - 0.09, v - 0.05, "front2")
                    band(p, t, n, u0, u1, 0.25, 0.27, v - 0.05, v + 0.07, "clutter")
                elif use > 0.85 and rnd.random() < 0.6:
                    band(p, t, n, u0 + 0.05, u0 + 0.25, 0, 0.16, v - 0.12, v + 0.02, "clutter")
                if style == 1:
                    band(p, t, n, u0, u1, 0, 0.05, v - 0.1, v - 0.03, "front")
                v -= 0.4 * smaller(v)
            if use > 0.85:
                band(p, t, n, u1 - 0.14, u1 - 0.04, 0.02, 0.14, low, top - 0.2, "tank")
        v = top - 0.12
        while v > bottom:  # cornices
            band(p, t, n, 0, length, 0, 0.24, v, v + 0.09, "front")
            band(p, t, n, 0, length, 0, 0.16, v - 0.07, v, "front2")
            v -= (2.8 if style != 1 else 2.0) * smaller(v) ** 2
        if terrace:  # shops on the terrace below, at this step's foot
            a = 0.2
            while a < length - 0.8:
                w = rnd.uniform(0.6, 1.2)
                if rnd.random() < 0.65:
                    panel(p, t, n, a, a + w, low + 0.06, low + 0.36, "shop", 0.14)
                    panel(p, t, n, a - 0.04, a + w + 0.04, low + 0.42, low + 0.52, "awning", 0.14, 0.22)
                a += w + 0.15
            q = length / 2
            glows.append((p[0] + t[0] * q + n[0] * 0.8, p[1] + t[1] * q + n[1] * 0.8, low + 0.8, "amber"))
        if length > 1.8 and top - low > 1.8:
            dice = rnd.random()
            if dice < 0.2:
                w, h = min(length * 0.6, 2.4), min(top - bottom - 0.6, rnd.uniform(1.4, 2.6))
                a = rnd.uniform(0.2, length - w - 0.1)
                band(p, t, n, a - 0.06, a + w + 0.06, 0, 0.29, top - 0.46 - h, top - 0.34, "clutter")
                panel(p, t, n, a, a + w, top - 0.4 - h, top - 0.4, "screen", 0.31)  # clear of the balconies
                glows.append((p[0] + t[0] * (a + w / 2) + n[0] * 1.2, p[1] + t[1] * (a + w / 2) + n[1] * 1.2, top - 1.4, "red"))
            elif dice < 0.85:
                mat = rnd.choice(["red", "red", "white", "cyan", "magenta"])
                a = rnd.uniform(0.3, length - 0.3)
                high = top - rnd.uniform(0.2, 0.8)
                blade((p[0] + n[0] * 0.12, p[1] + n[1] * 0.12), t, n, a, max(bottom, high - rnd.uniform(1.6, 3.6)), high, mat)
                glows.append((p[0] + t[0] * a + n[0] * 0.9, p[1] + t[1] * a + n[1] * 0.9, high - 1.2, mat))


def arch(p, t, n, u0, u1, v0, v1, mat, off):
    """A pane with a round head on a wall."""
    r, m = (u1 - u0) / 2, (u0 + u1) / 2
    pts = [(u0, v0), (u1, v0)] + [(m + r * math.cos(math.pi * i / 10), v1 - r + r * math.sin(math.pi * i / 10)) for i in range(11)]
    k = len(verts)
    verts.extend([(p[0] + t[0] * u + n[0] * off, -(p[1] + t[1] * u + n[1] * off), v) for u, v in pts])
    faces.append(tuple(range(k, k + len(pts))))
    fmat.append(MAT_ID[mat])
    fown.append(CUR[0])


def bridge(a, d, length, h, wide, spans):
    """A bridge of the chasm, its deck at height h: a lit gallery under the deck, arches below it, a pier between two."""
    q = (-d[1], d[0]) if d[0] - d[1] > 0 else (d[1], -d[0])  # the side in view
    k = smaller(h)
    half = wide / 2 * k
    if GLB:
        band(a, d, q, 0, length, -half, half, h - 0.6, h, "front")
        return
    band(a, d, q, 0, length, -half, half, h - 0.6, h, "span")
    band(a, d, q, 0.1, length - 0.1, -half + 0.12, half - 0.12, h, h + 0.015, "roof")
    for s in (-1, 1):
        band(a, d, q, 0, length, s * half - 0.05, s * half + 0.05, h - 0.06, h + 0.18, "span")
    side = (a[0] + q[0] * half, a[1] + q[1] * half)
    u = 0.2
    while u < length - 0.2:
        panel(side, d, q, u, u + 0.2 * k, h - 0.42, h - 0.42 + 0.26 * k, "window" if rnd.random() < 0.72 else "glass", 0.02)
        u += 0.29 * k
    band(a, d, q, 0, length, half, half + 0.07, h - 0.62, h - 0.5, "span")
    span = length / spans
    rise = min(2.4, span * 0.4)
    for i in range(spans):
        curve = lambda f: h - 0.6 - 0.12 - rise * (1 - math.sqrt(max(0, 1 - (2 * f - 1) ** 2)))
        for j in range(16):
            f0, f1 = j / 16, (j + 1) / 16
            (x0, z0), (x1, z1) = ((side[0] + d[0] * span * (i + f), side[1] + d[1] * span * (i + f)) for f in (f0, f1))
            quad([(x0, curve(f0), z0), (x1, curve(f1), z1), (x1, h - 0.6, z1), (x0, h - 0.6, z0)], "span")
            c0, c1 = curve(f0), curve(f1)  # the arch's own ring, proud of the wall
            e = 0.05
            quad([(x0 + q[0] * e, c0, z0 + q[1] * e), (x1 + q[0] * e, c1, z1 + q[1] * e), (x1 + q[0] * e, c1 + 0.1, z1 + q[1] * e), (x0 + q[0] * e, c0 + 0.1, z0 + q[1] * e)], "span")
        if i:
            band(a, d, q, span * i - 0.3, span * i + 0.3, -half, half + 0.1, DEEP, h - 0.6, "span")
            band(a, d, q, span * i - 0.4, span * i + 0.4, -half, half + 0.2, h - 0.75, h - 0.5, "span")
    u = 0.8
    while u < length:
        for s in (-1, 1):
            x, z = a[0] + d[0] * u + q[0] * half * s, a[1] + d[1] * u + q[1] * half * s
            box(x - 0.02, z - 0.02, x + 0.02, z + 0.02, h + 0.18, h + 0.42, "clutter")
            box(x - 0.05, z - 0.05, x + 0.05, z + 0.05, h + 0.42, h + 0.5, "lamp")
        if rnd.random() < 0.6:
            glows.append((a[0] + d[0] * u, a[1] + d[1] * u, h + 0.7, "amber"))
        u += 2.3 * k
    if wide > 1.2:  # traffic, two lanes of small lights
        for _ in range(int(length * 1.3)):
            u, s = rnd.uniform(0.3, length - 0.3), rnd.choice([-1, 1])
            band(a, d, q, u, u + 0.12, s * half * 0.45 - 0.09, s * half * 0.45 + 0.09, h + 0.02, h + 0.07, "red" if s < 0 else "white")


def chasm_floor():
    """Under it all, for the game's fog and depth alone: no line of sight reaches it but at the map's ends."""
    for z in range(LO, HI, 4):
        for x in range(LO, HI, 4):
            if GLB and (x < -4 or z < -4 or x >= N + 4 or z >= N + 4):
                continue
            if any(kind(x + i, z + j) == 2 for i in range(-1, 5) for j in range(-1, 5)):
                quad([(x, DEEP, z), (x, DEEP, z + 4), (x + 4, DEEP, z + 4), (x + 4, DEEP, z)], "deepfloor")


parcels = {}
rotundas = []


def fittings(poly, body, floor, top):
    """What clutters a tier: a parapet round its roof, ducts and rows of fans on it, pipes, ledges and cooling units
    down its walls."""
    for p, t, n, length in sides(poly):
        band(p, t, n, 0, length, -0.09, 0, top + 0.04, top + 0.16, "wall2")
        if length > 1.5 and rnd.random() < 0.5:  # a duct along the roof's edge
            band(p, t, n, 0.3, length - 0.3, -0.42, -0.3, top + 0.04, top + 0.16, "clutter")
    xs, zs = [p[0] for p in poly], [p[1] for p in poly]
    for _ in range(int(abs(area(poly)) * 1.1) + 1):  # tanks, fans in their housings, lengths of pipe
        x, z, k = rnd.uniform(min(xs), max(xs)), rnd.uniform(min(zs), max(zs)), rnd.random()
        if not inside(poly, x, z, 0.4):
            continue
        h = top + 0.04
        if k < 0.25:
            q = rnd.uniform(0.16, 0.3)
            for i, w in enumerate((1.0, 1.08, 1.0, 1.08, 0.7)):
                prism(disc(x, z, q * w, 14), h + i * 0.13, h + (i + 1) * 0.13, "tank")
        elif k < 0.6:
            q = rnd.uniform(0.17, 0.27)
            box(x - q, z - q, x + q, z + q, h, h + 0.22, "clutter")
            prism(disc(x, z, q * 0.8, 14), h + 0.22, h + 0.25, "seam")
            for i in range(3):
                a = math.pi * i / 3
                band((x, z), (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a)), -q * 0.75, q * 0.75, -0.03, 0.03, h + 0.25, h + 0.265, "clutter")
        else:
            d, l = rnd.choice([(1, 0), (0, 1)]), rnd.uniform(0.5, 1.6)
            if inside(poly, x + d[0] * l, z + d[1] * l, 0.2):
                band((x, z), d, (-d[1], d[0]), 0, l, -0.05, 0.05, h + 0.08, h + 0.18, "tank")
    for p, t, n, length in sides(body):
        if n[0] + n[1] < 0.25 or top - floor < 0.8:
            continue
        u = rnd.uniform(0.1, 0.6)
        while u < length - 0.1:
            if rnd.random() < 0.6:  # a pipe or a rib, top to bottom
                w = rnd.choice([0.03, 0.05, 0.1])
                band(p, t, n, u, u + w, 0, w, floor, top - 0.1, rnd.choice(["wall2", "clutter"]))
            u += rnd.uniform(0.5, 1.3)
        for _ in range(int(length * (top - floor) * 0.5)):
            u, v = rnd.uniform(0.1, max(0.11, length - 0.3)), rnd.uniform(floor + 0.3, top - 0.3)
            band(p, t, n, u, min(length, u + 0.2), 0, 0.12, v, v + 0.13, "clutter")
        v = floor + 0.72
        while v < top - 0.3:
            band(p, t, n, 0, length, 0, 0.03, v - 0.03, v, "wall2")
            v += 0.72


def canted(poly, c):
    """The polygon with each of its corners cut off at `c` along both sides."""
    for (p, t, n, length), (_, _, m, _) in zip(sides(poly), sides(poly)[1:] + sides(poly)[:1]):
        x, z, a, b = p[0] + t[0] * length, p[1] + t[1] * length, n[0] + m[0], n[1] + m[1]
        poly = clip(poly, -a, -b, -(a * x + b * z) + c)
    return poly


def blade(p, t, n, u, v0, v1, mat):
    """A neon sign standing out from a wall, seen from both sides; flat on a wall that faces the camera."""
    if n[0] + n[1] > 1.35:
        v = v0
        panel(p, t, n, u - 0.24, u + 0.24, v0, v1, "wall2", 0.05)
        while v < v1 - 0.3:
            panel(p, t, n, u - 0.17, u + 0.17, v + 0.08, v + 0.38, mat, 0.07)
            v += 0.42
        return
    a = (p[0] + t[0] * u + n[0] * 0.05, p[1] + t[1] * u + n[1] * 0.05)
    b = (a[0] + n[0] * 0.5, a[1] + n[1] * 0.5)
    w = (t[0] * 0.06, t[1] * 0.06)
    prism([(a[0] - w[0], a[1] - w[1]), (b[0] - w[0], b[1] - w[1]), (b[0] + w[0], b[1] + w[1]), (a[0] + w[0], a[1] + w[1])], v0, v1, "wall2")
    v = v0 + 0.08  # its characters, one lit square each
    while v < v1 - 0.3:
        for s in (-1, 1):
            q = (a[0] + n[0] * 0.08 + s * w[0], a[1] + n[1] * 0.08 + s * w[1])
            panel(q, n, (s * t[0], s * t[1]), 0, 0.34, v, v + 0.3, mat, 0.01)
        v += 0.42


def dress(poly, floor, top, first, far):
    """A tier's walls: lit and dark windows on the sides the camera sees, a ledge every floor or two, a cornice."""
    if GLB:
        prism(poly, floor, top, "wall")
        return
    body = inset(poly, 0.06) or poly
    prism(body, floor, top - 0.07, "wall" if first else rnd.choice(["wall", "wall2"]))
    prism(poly, top - 0.07, top, "wall2")
    prism(inset(poly, 0.08) or poly, top, top + 0.04, "roof")
    v = floor + 1.35
    while v < top - 0.5:
        prism(inset(poly, 0.02) or poly, v, v + 0.05, "wall2")
        v += 1.44
    if far:
        return
    if NEW:
        fittings(poly, body, floor, top)
    for p, t, n, length in sides(body):
        if n[0] + n[1] < 0.25:
            continue
        v = floor + (0.92 if first else 0.2)
        while v < top - 0.32:
            u = 0.14
            while u < length - 0.22:
                r = rnd.random()
                if r < 0.5:
                    if NEW:  # larger, under a lintel
                        panel(p, t, n, u, u + 0.15, v, v + 0.2, "window" if r < 0.22 else "seam", 0.035)
                        band(p, t, n, u - 0.02, u + 0.17, 0, 0.07, v + 0.2, v + 0.225, "clutter")
                    else:
                        panel(p, t, n, u, u + 0.1, v, v + 0.15, "window" if r < 0.2 else "clutter")
                u += 0.24
            v += 0.36


def building(lot, tiles, far, key):
    if OWNER:
        x, z = sum(p[0] for p in lot) / len(lot), sum(p[1] for p in lot) / len(lot)
        sx, sy = (x - z) / R2, 2.5 - (x + z) / R2 * math.sin(PITCH)
        CUR[0] = ((20 + 20 * round((sx - OWNER[0]) / OWNER[2])) / 255, (20 + 20 * round((OWNER[1] - sy) / OWNER[3])) / 255, 0, 1)
    state = rnd.getstate()
    if NEW:  # its own dice: the game's copy, which skips the details, must raise the same volumes
        rnd.seed(str((lot, key)))
    raise_building(lot, tiles, far, key)
    if NEW:
        rnd.setstate(state)
    CUR[0] = (0, 0, 0, 1)


def raise_building(lot, tiles, far, key):
    """One building on a convex lot (a polygon inside the block tiles `tiles`)."""
    if GLB and all(x < -2 or z < -2 or x >= N + 2 or z >= N + 2 for x, z in tiles):
        return  # past the edges no unit passes behind anything: the game shows the painting on flat ground there
    allow = {t: allowed(*t) for t in tiles}
    near = {(x + i, z + j) for x, z in tiles for i in (-1, 0, 1) for j in (-1, 0, 1)}
    around = [max(corners(x, z)) for x, z in near if kind(x, z) == 0]
    gmin, ground = min(around or [0]), max(around or [0])
    xs, zs = [t[0] for t in tiles], [t[1] for t in tiles]
    inmap = 0 <= min(xs) and max(xs) < N and 0 <= min(zs) and max(zs) < N
    dist = max(-min(xs), -min(zs), max(xs) - N, max(zs) - N, 0)
    if key not in parcels:  # neighbouring lots build alike
        dice = random.Random(str(key)) if NEW else rnd
        parcels[key] = (dice.choice([4.5, 6, 7.5, 9, 12, 15, 19]), dice.choice([0, 0, 6, 12, 20, 30]), dice.random())
    tall, tower, style = parcels[key]
    want = tall * rnd.uniform(0.85, 1.15) + (0 if inmap else dist * 0.35)
    if all(a is None for a in allow.values()):
        want += tower * rnd.uniform(0.6, 1.1)
    want += gmin

    def cap(t):
        """The limit for what stands at x + z >= t: the further towards the camera, the higher."""
        return min([a for (x, z), a in allow.items() if a is not None and x + z + 1 >= t] or [99])

    # a pavement under the lot; what a diagonal face leaves of the stair of tiles is ground like the square's
    for x, z in tiles:
        quad([(x, gmin, z), (x, gmin, z + 1), (x + 1, gmin, z + 1), (x + 1, gmin, z)], "plaza")
    prism(lot, gmin - 0.4, gmin + 0.07, "plaza")
    base = inset(lot, 0.1)
    if not base:
        return
    ss = sorted(x + z + 1 for x, z in tiles)
    m = math.sqrt(abs(area(base)))
    rect = len(lot) == 4 and all(abs(p[0] - round(p[0])) + abs(p[1] - round(p[1])) < 1e-6 for p in lot)
    if rect and m >= 3 and style > 0.7 and not far:
        base = rounded(((min(xs) + 0.1, min(zs) + 0.1), (max(xs) + 0.9, max(zs) + 0.9)), min(max(xs) - min(xs), max(zs) - min(zs)) * rnd.uniform(0.3, 0.48) + 0.4)
    elif NEW and m >= 2 and rnd.random() < 0.6:  # canted corners: faces in 8 directions
        base = canted(base, m * rnd.uniform(0.3, 0.55))
    # tiers: each one stands nearer the camera than the one below (the cut runs along the screen, unseen from the
    # camera), as high as the ground behind allows, and steps back a little on the faces the camera sees
    tiers = []  # (polygon, top)
    for k, (q, part) in enumerate(((0, 0.45), (0.3, 0.7), (0.55, 0.88), (0.75, 1.0))):
        t = ss[int(q * (len(ss) - 1))]
        top = min(gmin + (want - gmin) * part, cap(t))
        if not tiers:
            tiers.append((base, max(top, ground + 0.9)))
            continue
        if top < tiers[-1][1] + 0.7:
            continue
        p = clip(base, 1, 1, t - 0.5)
        for c, _, n, _ in sides(base):
            if n[0] + n[1] > 0.25 and len(p) >= 3:
                p = clip(p, -n[0], -n[1], -(n[0] * c[0] + n[1] * c[1]) + 0.1 * m * len(tiers) / 3 + 0.15)
        if len(p) >= 3 and abs(area(p)) > 1.5:
            tiers.append((p, top))
    # a round tower in circular steps instead of the last tier, where there is room for one
    poly, top = tiers[-1]
    cx, cz = sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly)
    r = min((c[0] - cx) * n[0] + (c[1] - cz) * n[1] for c, _, n, _ in sides(poly)) - 0.1
    below = tiers[-2][1] if len(tiers) > 1 else None
    if style < 0.5 and r >= 1.0 and below is not None and top - below > 1.8 and not far:
        tiers.pop()
        for kr, part in ((1.0, 0.5), (0.84, 0.78), (0.62, 1.0)):
            tiers.append((disc(cx, cz, r * kr), below + (top - below) * part))
    # a rotunda behind a long diagonal face that looks at the camera: a round tower in circular steps, as wide as the
    # block lets it be (it may stand on the next lot of its block)
    for c, t, n, length in sides(base):
        if far or style > 0.8 or n[0] < 0.6 or n[1] < 0.6 or length < 3.2:
            continue
        best = None
        for k in range(-8, int(length * 2) + 9):
            r = 3.2
            while r >= 1.1:
                rx, rz = c[0] + t[0] * k / 2 - n[0] * (r + 0.05), c[1] + t[1] * k / 2 - n[1] * (r + 0.05)
                if all(kind(math.floor(q[0]), math.floor(q[1])) == 1 for q in disc(rx, rz, r + 0.12, 16)):
                    break
                r -= 0.15
            if r >= 1.1 and (best is None or r > best[0] + 0.01):
                best = (r, rx, rz)
        if best is None or any(math.hypot(best[1] - x, best[2] - z) < best[0] + q for q, x, z in rotundas):
            continue
        rotundas.append(best)
        r, rx, rz = best
        # each step stands against the face, nearer the camera than the one below: it may rise higher
        low, high = gmin - 0.4, gmin
        for kr, part in ((1.0, 0.4), (0.8, 0.7), (0.6, 1.0)):
            qx, qz, qr = rx + n[0] * r * (1 - kr), rz + n[1] * r * (1 - kr), r * kr
            under = [a for a in (allowed(x, z) for x in range(math.floor(qx - qr), math.ceil(qx + qr)) for z in range(math.floor(qz - qr), math.ceil(qz + qr))) if a is not None]
            high = max(min([gmin + (want + 4 - gmin) * part] + under), high + 0.7, tiers[0][1] + 0.5)
            dress(disc(qx, qz, qr), low, high, kr == 1.0, False)
            low = high
        prism(disc(qx, qz, qr * 0.3, 10), high, high + 0.5, "clutter")
        box(qx - 0.04, qz - 0.04, qx + 0.04, qz + 0.04, high, high + 2.5, "clutter")
    floor = gmin - 0.4
    for i, (poly, top) in enumerate(tiers):
        dress(poly, floor, top, i == 0, far)
        if not far:
            # roof clutter: air units, tanks, ducts; a mast on a tower
            bx, bz = [p[0] for p in poly], [p[1] for p in poly]
            nxt = tiers[i + 1][0] if i + 1 < len(tiers) else None
            for _ in range(int(abs(area(poly)) * 0.45) + 1):
                u, v, sz = rnd.uniform(min(bx), max(bx)), rnd.uniform(min(bz), max(bz)), rnd.uniform(0.18, 0.4)
                if not inside(poly, u, v, 0.35) or (nxt and inside(nxt, u, v, -0.4)):
                    continue
                if rnd.random() < 0.25:
                    prism(disc(u, v, sz * 0.7, 10), top, top + rnd.uniform(0.3, 0.7), "clutter")
                else:
                    box(u - sz / 2, v - sz / 2, u + sz / 2, v + sz / 2, top, top + rnd.uniform(0.12, 0.35), "clutter")
            if nxt is None and top - ground > 8:
                box(cx - 0.05, cz - 0.05, cx + 0.05, cz + 0.05, top, top + rnd.uniform(1.5, 4), "clutter")
        floor = top
    if far:
        return
    # shops at the foot of the faces that give on open ground: a lit front under an awning; here and there a neon sign
    poly, top = tiers[0]
    for p, t, n, length in sides(inset(poly, 0.06) or poly):
        if n[0] + n[1] < 0.25:
            continue
        u = 0.15
        while u < length - 0.7:
            s = min(rnd.uniform(0.8, 1.5), length - u - 0.1)
            mx, mz = p[0] + t[0] * (u + s / 2) + n[0] * 0.7, p[1] + t[1] * (u + s / 2) + n[1] * 0.7
            if kind(math.floor(mx), math.floor(mz)) == 0:
                gh = max(corners(math.floor(mx), math.floor(mz))) + 0.07
                if top - gh > 0.8:
                    panel(p, t, n, u, u + s, gh + 0.08, gh + 0.5, "shop", 0.03)
                    panel(p, t, n, u - 0.05, u + s + 0.05, gh + 0.56, gh + 0.68, "awning", 0.02, 0.3)
                if rnd.random() < 0.35 and top - gh > 1.8:
                    sh = min(rnd.uniform(0.6, 2.2), top - gh - 1.0)
                    panel(p, t, n, u + s / 2 - 0.1, u + s / 2 + 0.1, gh + 0.85, gh + 0.85 + sh, rnd.choice(SIGNS), 0.06)
            u += s + rnd.uniform(0.05, 0.4)
    if NEW:  # blade signs and screens on every face the camera sees, slanted or not
        for i, (poly, top) in enumerate(tiers):
            low = tiers[i - 1][1] if i else ground + 1.0
            for p, t, n, length in sides(inset(poly, 0.06) or poly):
                if n[0] + n[1] < 0.6 or top - low < 1.0 or length < 0.8:
                    continue
                if length > 1.6 and top - low > 1.6 and rnd.random() < 0.3:
                    w, h = min(length * 0.6, 2.2), min(top - low - 0.4, 2.4)
                    panel(p, t, n, (length - w) / 2, (length + w) / 2, low + 0.2, low + 0.2 + h, rnd.choice(["screen", "screen", "screen", "shop"]), 0.08)
                elif rnd.random() < 0.9:
                    blade(p, t, n, rnd.uniform(0.2, 0.8) * length, low + 0.1, min(top - 0.05, low + rnd.uniform(1.2, 3.8)), rnd.choice(["red", "red", "white", "white", "cyan", "magenta"]))
    # a tall neon screen on a tower's face
    if len(tiers) > 1 and tiers[-1][1] - ground > 5 and rnd.random() < 0.7:
        poly, top = tiers[1]
        seen = [sd for sd in sides(inset(poly, 0.06) or poly) if sd[2][0] + sd[2][1] > 0.9 and sd[3] > 0.5]
        if seen:
            p, t, n, length = rnd.choice(seen)
            wd = min(0.5, length * 0.6)
            panel(p, t, n, length / 2 - wd / 2, length / 2 + wd / 2, tiers[0][1] + 0.4, tiers[0][1] + 0.4 + min(3.0, (top - tiers[0][1]) * 0.6), rnd.choice(SIGNS), 0.06)


if NEW:
    ground()
    chasm_floor()
    rnd.seed(12)

# Lots. Near the map, first whole parcels: the block tiles of a square of 7 tiles, as one convex polygon (its stairs of
# tiles made straight diagonal faces); then what is left, cut into rectangles, greedily; big coarse ones far away.
taken = set()
CELL = 7
NEAR = range(-22, N + 22)
cells = []  # each block of buildings (tiles that touch), its bounding box cut into equal parts of 7 tiles at most
seen = set()
for z0 in NEAR:
    for x0 in NEAR:
        if (x0, z0) in seen or kind(x0, z0) != 1:
            continue
        todo, block = [(x0, z0)], []
        seen.add((x0, z0))
        while todo:
            x, z = todo.pop()
            block.append((x, z))
            for t in ((x + 1, z), (x - 1, z), (x, z + 1), (x, z - 1)):
                if t not in seen and t[0] in NEAR and t[1] in NEAR and kind(*t) == 1:
                    seen.add(t)
                    todo.append(t)
        bx, bz = [t[0] for t in block], [t[1] for t in block]
        nx, nz = -(-(max(bx) + 1 - min(bx)) // CELL), -(-(max(bz) + 1 - min(bz)) // CELL)
        ex = [min(bx) + round(i * (max(bx) + 1 - min(bx)) / nx) for i in range(nx + 1)]
        ez = [min(bz) + round(i * (max(bz) + 1 - min(bz)) / nz) for i in range(nz + 1)]
        cells.extend((ex[i], ez[j], ex[i + 1], ez[j + 1], set(block)) for j in range(nz) for i in range(nx))
for cx, cz, cx1, cz1, block in cells:
    if True:
        cell = [(x, z) for z in range(cz, cz1) for x in range(cx, cx1)]
        tiles = [t for t in cell if t in block]
        if len(tiles) < 6:
            continue
        # the diagonal faces alone first (a stair that is not quite at 45 degrees: the face runs behind it, and leaves
        # a tile or two for a small building in front); then with the plain sides too
        for straight in (False, True):
            lot = [(cx, cz), (cx1, cz), (cx1, cz1), (cx, cz1)]
            for a, b, c in planes(tiles, straight):
                lot = clip(lot, a, b, c)
                if len(lot) < 3:
                    break
            if len(lot) >= 3 and abs(area(lot)) >= 6 and not any(kind(x, z) != 1 and inside(lot, x + 0.5, z + 0.5, -0.01) for x, z in cell):
                break
        else:
            continue
        tiles = [(x, z) for x, z in tiles if inside(lot, x + 0.5, z + 0.5, -0.05)]
        taken.update(tiles)
        building(lot, tiles, False, (cx, cz))
for z in range(LO, HI):
    for x in range(LO, HI):
        if (x, z) in taken or kind(x, z) != 1:
            continue
        far = max(-x, -z, x - N, z - N) > 22
        w = d = 1
        mw, md = (rnd.randint(5, 9), rnd.randint(5, 9)) if far else (rnd.randint(4, 8), rnd.randint(4, 8))
        while w < mw and x + w < HI and kind(x + w, z) == 1 and (x + w, z) not in taken:
            w += 1
        while d < md and z + d < HI and all(kind(x + i, z + d) == 1 and (x + i, z + d) not in taken for i in range(w)):
            d += 1
        tiles = [(x + i, z + j) for i in range(w) for j in range(d)]
        taken.update(tiles)
        lot = [(x, z), (x + w, z), (x + w, z + d), (x, z + d)]
        for a, b, c in planes(tiles, False):
            lot = clip(lot, a, b, c)
        if len(lot) >= 3:
            building(lot, tiles, far, (x // CELL, z // CELL, far))

mesh = bpy.data.meshes.new("city")
mesh.from_pydata(verts, [], faces)
for name, (col, glow) in MATS.items():
    if NEW:  # softer lights, which keep their colour
        glow *= 0.4
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    if "mask" in sys.argv:  # the ground a unit may stand on in white, all the rest black
        col, glow = ((1, 1, 1), 1) if name in ("asphalt", "plaza", "seam", "deck", "lane", "deck2", "kerb", "mark") else ((0, 0, 0), 0)
        b.inputs["Specular IOR Level"].default_value = 0
    b.inputs["Base Color"].default_value = (*col, 1)
    b.inputs["Roughness"].default_value = 0.35 if name in ("asphalt", "plaza", "deck", "deck2") else 0.8
    if glow:
        b.inputs["Emission Color"].default_value = (*col, 1)
        b.inputs["Emission Strength"].default_value = glow
    mesh.materials.append(m)
if NEW and "render" in sys.argv:
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from matter import dress_materials
    dress_materials(mesh.materials, MISTY)
if NEW and "tile" in sys.argv:  # a violet haze that thickens towards the chasm's bottom
    for m in mesh.materials:
        nodes, links = m.node_tree.nodes, m.node_tree.links
        out, body = nodes["Material Output"], nodes["Principled BSDF"]
        place, split, depth = nodes.new("ShaderNodeNewGeometry"), nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeMapRange")
        depth.inputs["From Min"].default_value, depth.inputs["From Max"].default_value = -1.5, MISTY
        depth.inputs["To Min"].default_value, depth.inputs["To Max"].default_value = 0, 0.8
        haze, mix = nodes.new("ShaderNodeEmission"), nodes.new("ShaderNodeMixShader")
        haze.inputs["Color"].default_value = (0.11, 0.055, 0.15, 1)
        links.new(place.outputs["Position"], split.inputs[0])
        links.new(split.outputs["Z"], depth.inputs["Value"])
        links.new(depth.outputs["Result"], mix.inputs[0])
        links.new(body.outputs[0], mix.inputs[1])
        links.new(haze.outputs[0], mix.inputs[2])
        links.new(mix.outputs[0], out.inputs["Surface"])
mesh.polygons.foreach_set("material_index", fmat)
if OWNER:
    own = mesh.color_attributes.new("own", "FLOAT_COLOR", "FACE")
    own.data.foreach_set("color", [c for f in fown for c in f])
    for m in mesh.materials:  # nothing but the owner's colour, unlit
        nodes, links = m.node_tree.nodes, m.node_tree.links
        nodes.clear()
        attr, out = nodes.new("ShaderNodeAttribute"), nodes.new("ShaderNodeOutputMaterial")
        attr.attribute_name = "own"
        emit = nodes.new("ShaderNodeEmission")
        links.new(attr.outputs["Color"], emit.inputs["Color"])
        links.new(emit.outputs["Emission"], out.inputs["Surface"])
mesh.update()
obj = bpy.data.objects.new("city", mesh)
scene = bpy.context.scene
scene.collection.objects.link(obj)
for o in list(scene.objects):
    if o is not obj:
        bpy.data.objects.remove(o)

args = sys.argv[sys.argv.index("--") + 1:]
if args[0] == "glb":
    # The game's copy: the volumes only (what hides a unit and takes the fog), nothing emissive or paper-thin.
    keep = {MAT_ID[k] for k in ("asphalt", "plaza", "deck", "deck2", "wall", "wall2", "roof", "front", "deepfloor")}
    quad([(LO, -0.03, LO), (LO, -0.03, HI), (HI, -0.03, HI), (HI, -0.03, LO)], "plaza")
    mesh.clear_geometry()
    mesh.from_pydata(verts, [], faces)
    mesh.polygons.foreach_set("material_index", fmat)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index not in keep], context="FACES")
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.001)
    bmesh.ops.dissolve_limit(bm, angle_limit=0.01, verts=bm.verts, edges=bm.edges)  # flat ground: a few big faces
    bm.to_mesh(mesh)
    while len(mesh.materials) > 1:
        mesh.materials.pop()
    mesh.polygons.foreach_set("material_index", [0] * len(mesh.polygons))
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=args[1], export_format="GLB", use_selection=True, export_normals=False, export_texcoords=False, export_materials="NONE", export_yup=True)
else:
    sx, sy, ppu, W, H = float(args[1]), float(args[2]), float(args[3]), int(args[4]), int(args[5])
    # the ground point (h = 0) under the picture's centre
    a, b = sx * R2, -sy * R2 / math.sin(PITCH)  # x - z, x + z
    tx, tz = (a + b) / 2, (b - a) / 2
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = max(W, H) / ppu
    cam.data.clip_start, cam.data.clip_end = 1, 1000
    off = Vector((math.sin(math.pi / 4) * math.cos(PITCH), -math.cos(math.pi / 4) * math.cos(PITCH), math.sin(PITCH))) * 400
    cam.location = Vector((tx, -tz, 0)) + off
    cam.rotation_euler = (-off).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    MASK = args[0] in ("mask", "owner")
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.color, sun.data.angle = 0 if MASK else 1.3 if NEW else 2.0, (0.75, 0.7, 1.0) if NEW else (0.7, 0.8, 1.0), 0.2
    sun.rotation_euler = (math.radians(50), 0, math.radians(200))
    scene.collection.objects.link(sun)
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.055, 0.05, 0.085, 1) if NEW else (0.04, 0.06, 0.09, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0 if MASK else 1.1 if NEW else 1.5
    scene.world = world
    scene.render.engine = "BLENDER_EEVEE"
    try:
        scene.eevee.use_raytracing = True  # the lights of the shops and signs reach the wet ground
        scene.eevee.ray_tracing_options.resolution_scale = "2"
        scene.eevee.use_gtao = True
    except Exception as e:
        print("eevee:", e)
    scene.view_settings.view_transform = "Raw" if OWNER else "Standard"
    if OWNER:  # exact colours: no smoothing of the edges
        scene.render.filter_size = 0.01
        scene.eevee.taa_render_samples = 1
        scene.display_settings.display_device = "sRGB"
    if args[0] == "render":
        from matter import finish
        sun.data.energy = 0.8
        lamps = []
        for turn in (0, 1):  # pools of light along the streets, their lamps not drawn: nothing stands on the ground
            for s in streets:
                for (ax, az), (bx, bz) in zip(s["points"], s["points"][1:]):
                    d = math.hypot(bx - ax, bz - az)
                    for i in range(int(d / 7) + 1):
                        k, side = (i + 0.5) / (int(d / 7) + 1), (-1 if i % 2 else 1) * s["width"] * 0.4 / d
                        x, z = ax + (bx - ax) * k - (bz - az) * side, az + (bz - az) * k + (bx - ax) * side
                        lamps.append((N - x, N - z) if turn else (x, z))
        near = [(x, z) for x, z in lamps if abs((x - z) / R2 - sx) < W / ppu / 2 + 6 and abs(-(x + z) / R2 * math.sin(PITCH) - sy) < H / ppu / 2 + 6]
        shown = [q for q in glows if abs((q[0] - q[1]) / R2 - sx) < W / ppu / 2 + 3 and abs(q[2] * math.cos(PITCH) - (q[0] + q[1]) / R2 * math.sin(PITCH) - sy) < H / ppu / 2 + 3]
        finish(scene, near, plumes, shown, cam.rotation_euler)
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = W, H, 100
    scene.render.filepath = args[6]
    scene.render.image_settings.file_format = "PNG"
    bpy.ops.render.render(write_still=True)
