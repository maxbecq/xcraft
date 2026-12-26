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
  blender -b --factory-startup -P tools/villenuit/blockout.py -- lots out.json   (newer city only: its houses and the
      straight runs of its cliffs and banks, for ville.py to dress: the volumes above and the painting are the same)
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
if NEW:  # the avenue: as deep as the camera can still see it between two fronts 10 tiles apart
    DEEP = -7.9
STOREY = 94 / 80 / math.cos(PITCH)  # of the live city: 94 pixels of its painting (canyon.py)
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
    "span": ((0.22, 0.19, 0.21), 0),  # its bridges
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


FUTUR = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "futur.json"))) if NEW else {"sites": [], "islands": []}
RESERVED = [q for t in FUTUR["sites"] for q in (t["clear"], [[N - x, N - z] for x, z in t["clear"]])]
ISLANDS = [(q, n) for t in FUTUR["islands"] for q, n in ((t["points"], t["storeys"]), ([[N - x, N - z] for x, z in t["points"]], t["storeys"]))]
LANDMARKS = {(x, z): t["floor"] for t in FUTUR["sites"] for q in (t["clear"], [[N - x, N - z] for x, z in t["clear"]]) for x in range(-20, N + 20) for z in range(-20, N + 20) if inside(q, x + 0.5, z + 0.5)}


def allowed(x, z):
    """How high a building may rise on this tile: the ground a player sees behind it (away from the camera, towards
    -x -z) stays in view but for a tile and a half. None: nothing playable behind, no limit."""
    for s in range(1, 200):
        if x - s < -2 and z - s < -2:
            return None
        if playable(x - s, z - s):
            return max(corners(x - s, z - s)) + 1.3 + 0.62 * (s - 1) * R2
        if (x - s, z - s) in LANDMARKS:  # nor may it hide more than the foot of a futuristic building
            return LANDMARKS[x - s, z - s] + 1.5 + 0.62 * (s - 1) * R2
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


def flush_blocks():
    """The small blocks of buildings that stand on a front the camera sees: the front goes on above the ground, in the
    same plane. Tile -> height of its roof, in steps that never hide more than a tile and a half of the ground behind."""
    tops, seen = {}, set()
    for z0 in range(N):
        for x0 in range(N):
            if kind(x0, z0) != 1 or (x0, z0) in seen:
                continue
            todo, block = [(x0, z0)], []
            seen.add((x0, z0))
            while todo:
                x, z = todo.pop()
                block.append((x, z))
                for t in ((x + 1, z), (x - 1, z), (x, z + 1), (x, z - 1)):
                    if t not in seen and 0 <= min(t) and max(t) < N and kind(*t) == 1:
                        seen.add(t)
                        todo.append(t)
            if len(block) < 150 and any(kind(x + 1, z) == 2 or kind(x, z + 1) == 2 for x, z in block):
                for x, z in block:
                    behind = 0
                    while kind(x - behind - 1, z - behind - 1) == 1:
                        behind += 1
                    tops[x, z] = STOREY * (3 if behind >= 3 else 2 if behind == 2 else 1)
    return tops


FLUSH = flush_blocks() if NEW else {}


def flush_houses():
    """Those blocks' roofs and their other sides (the front over the avenue is `ground`'s)."""
    for (x, z), h in FLUSH.items():
        prism([(x, z), (x + 1, z), (x + 1, z + 1), (x, z + 1)], -0.02, h, "front" if GLB else "front2")
    if GLB:
        return
    done = set()
    for (x, z), h in sorted(FLUSH.items()):
        for dx, dz in ((0, 1), (1, 0)):
            low = FLUSH.get((x + dx, z + dz), 0)
            if kind(x + dx, z + dz) == 2 or low >= h or (x, z, dx) in done:
                continue
            k = 0
            while FLUSH.get((x + k * dz, z + k * dx)) == h and FLUSH.get((x + k * dz + dx, z + k * dx + dz), 0) == low and kind(x + k * dz + dx, z + k * dx + dz) != 2:
                done.add((x + k * dz, z + k * dx, dx))
                k += 1
            p = (x, z + 1) if dz else (x + 1, z)
            t = (1, 0) if dz else (0, 1)
            house(p, t, (dx, dz), 0, k, h, 0, low)
            band(p, t, (dx, dz), 0, k, -0.1, 0.05, h - 0.05, h + 0.14, "front")
        if rnd.random() < 0.55:
            q = rnd.uniform(0.14, 0.3)
            if rnd.random() < 0.4:
                prism(disc(x + 0.5, z + 0.5, q, 14), h, h + rnd.uniform(0.35, 0.7), "tank")
            else:
                box(x + 0.5 - q, z + 0.5 - q, x + 0.5 + q, z + 0.5 + q, h, h + rnd.uniform(0.15, 0.4), "clutter")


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
                        edge(x, z, s, FLUSH.get((x, z), 0), DEEP, "bank")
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
                if kn == 0 and not arch and top is not None and 0 <= x + dx < N and 0 <= z + dz < N and g["arch"][(z + dz) * N + x + dx]:
                    edge(x, z, s, top, DEEP, "under")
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
        if GLB and NEW and what in ("bank", "bridge") and top < 0.3:  # its guard rail (canyon.py `RAIL`), seen from both sides
            strip = [(p[0], top, p[1]), (q[0], top, q[1]), (q[0], top + 0.44, q[1]), (p[0], top + 0.44, p[1])]
            quad(strip, "wall")
            quad(strip[::-1], "wall")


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
            h = height(*at(k + 0.3, 0)) + 0.08  # a low thin stringer: a soldier on the tiles beside it stays in sight
            prism([at(k, side * half), at(k + 0.62, side * half), at(k + 0.62, side * (half + 0.25)), at(k, side * (half + 0.25))], -0.5, h, "wall2")
            if not GLB:
                x, z = at(k + 0.3, side * (half + 0.12))
                box(x - 0.05, z - 0.05, x + 0.05, z + 0.05, h, h + 0.05, "lamp")
            k += 0.62


OPP = {"N": "S", "S": "N", "E": "W", "W": "E"}


def band(p, t, n, u0, u1, d0, d1, h0, h1, mat):
    """A straight piece along a run: from u0 to u1 along it, from d0 to d1 out of it."""
    at = lambda u, d: (p[0] + t[0] * u + n[0] * d, p[1] + t[1] * u + n[1] * d)
    prism([at(u0, d0), at(u1, d0), at(u1, d1), at(u0, d1)], h0, h1, mat)


RUNS, LOTS = [], []  # what `lots` writes


def face(p, t, n, length, top, low, what):
    RUNS.append([p, t, n, length, top, low, what])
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
    if what == "bridge":  # one bridge of the avenue among the others, at the units' own level
        if seen:
            panel(p, t, n, 0, length, top - 0.55, top, "front", 0)
        if GLB:
            return
        band(p, t, n, 0, length, -0.06, 0.1, top - 0.1, top + 0.22, "front2")
        if seen:
            u = 0.2
            while u < length - 0.3:
                panel(p, t, n, u, u + 0.2, top - 0.45, top - 0.15, "window" if rnd.random() < 0.75 else "glass", 0.02)
                u += 0.29
            band(p, t, n, 0, length, 0, 0.12, top - 0.62, top - 0.5, "front2")
            spandrel(p, t, n, length, top - 0.6, 2.9, "front", "front2")
        u = 0.6
        while u < length:
            band(p, t, n, u - 0.03, u + 0.03, -0.01, 0.05, top + 0.2, top + 0.6, "clutter")
            band(p, t, n, u - 0.06, u + 0.06, -0.04, 0.08, top + 0.6, top + 0.7, "lamp")
            u += 2
        return
    if what == "under":  # the front goes on behind a bridge
        if seen and not GLB:
            panel(p, t, n, 0, length, DEEP, top - 0.6, "front", 0)
            house_fronts(p, t, n, length, top - 0.6)
        return
    # a bank: the house front itself, in the plane of the ground's edge, down to the avenue
    if seen:
        panel(p, t, n, 0, length, DEEP, top, "front", 0)
    if GLB:
        return
    if seen:
        house_fronts(p, t, n, length, top)
        crossings(p, t, n, length, top)
    band(p, t, n, 0, length, -0.45, 0, top, top + 0.02, "kerb")  # the roof's coping, underfoot
    band(p, t, n, 0, length, -0.06, 0.07, top - 0.1, top + 0.22, "front2")  # and its parapet


plumes = []  # steam down the avenue (x, z, height), for the finished picture
glows = []  # and its light: x, z, height, colour
AVENUE = 0.32  # how small things are made down on the avenue, against 1 at the ground units walk on


def smaller(h):
    """Forced perspective: the lower it stands, the smaller it is made. The camera sees no deeper than the chasm is
    wide; this makes it look three times as deep."""
    return 1 - (1 - AVENUE) * min(1, max(0, h / DEEP))


def house_fronts(p, t, n, length, top):
    """One wall of houses, side by side in a single plane, without a gap: the ground units walk on is their roof.
    Straight down from its edge: a heavy cornice, then storey under storey, ever smaller, to the avenue."""
    u, style = 0.0, rnd.randrange(3)
    while u < length - 0.01:
        w = min(rnd.uniform(4.0, 7.0), length - u)
        if length - u - w < 2.5:
            w = length - u
        style = (style + rnd.choice([1, 2])) % 3
        house(p, t, n, u, u + w, top, style)
        u += w


def house(p, t, n, a, b, top, style, foot=None):
    foot = DEEP if foot is None else foot
    stone, trim = (("front", "front2"), ("front2", "front"), ("front", "front"))[style]
    band(p, t, n, a + 0.02, b - 0.02, 0, 0.02 + 0.03 * style, foot, top - 0.02, stone)
    out = 0.02 + 0.03 * style
    face_ = (p[0] + n[0] * out, p[1] + n[1] * out)
    for v, d, thick in ((0.0, 0.34, 0.1), (0.1, 0.24, 0.08), (0.18, 0.15, 0.1)):  # the crowning cornice
        band(face_, t, n, a, b, 0, d, top - v - thick, top - v, trim if d < 0.3 else "front")
    q = a + 0.12
    while q < b - 0.1:  # its corbels
        band(face_, t, n, q, q + 0.09, 0, 0.2, top - 0.42, top - 0.28, "front")
        q += 0.3
    bays = max(1, round((b - a) / (1.0, 1.35, 0.8)[style]))
    wide = (b - a) / bays
    for i in range(bays + 1):  # pilasters, straight down to the avenue: they carry the eye
        c = min(b - 0.14, max(a, a + i * wide - 0.07))
        band(face_, t, n, c, c + 0.14, 0, 0.12 if style != 1 else 0.07, foot, top - 0.4, stone if style else trim)
    kinds = [rnd.random() for _ in range(bays)]
    great = rnd.randrange(bays) if style != 1 and top - foot > 4 and rnd.random() < 0.7 else -1
    v, floor = top - 0.42, 0
    while v > foot + 0.35:
        k = smaller(v)
        high = 0.42 * k
        if floor % 6 == 5 :  # a string course every six storeys
            band(face_, t, n, a, b, 0, 0.17 * k + 0.03, v - 0.09 * k, v, trim)
            v -= 0.1 * k
        for i in range(bays):
            u0, u1 = a + i * wide + 0.09, a + (i + 1) * wide - 0.09
            if i == great and 1 <= floor <= 5:  # a tall arched window over five storeys
                if floor == 1:
                    base = v - sum(0.42 * smaller(v - 0.4 * j) for j in range(5)) + 0.06
                    arch(face_, t, n, u0 + 0.03, u1 - 0.03, base, v - 0.06, "shop", 0.03)
                    for j in range(1, 4):
                        c = u0 + (u1 - u0) * j / 4
                        band(face_, t, n, c - 0.012, c + 0.012, 0.03, 0.06, base, v - 0.12, "seam")
                    for j in range(1, 5):
                        band(face_, t, n, u0 + 0.03, u1 - 0.03, 0.03, 0.06, base + j * 0.3, base + j * 0.3 + 0.02, "seam")
                continue
            panes = max(2, round((u1 - u0) / (0.25 * k)))
            lit = 0.55 if kinds[i] < 0.12 else 0.24
            for j in range(panes):
                c = u0 + (u1 - u0) * (j + 0.5) / panes
                panel(face_, t, n, c - 0.072 * k, c + 0.072 * k, v - 0.34 * k, v - 0.1 * k, "window" if rnd.random() < lit else "glass", 0.012)
            if kinds[i] > 0.8:  # balconies
                band(face_, t, n, u0, u1, 0, 0.24 * k, v - 0.39 * k, v - 0.35 * k, trim)
                band(face_, t, n, u0, u1, 0.22 * k, 0.24 * k, v - 0.35 * k, v - 0.22 * k, "clutter")
        v -= high
        floor += 1
    # shops along the avenue, signs up the front
    c = a + 0.1
    while c < b - 0.25:
        if rnd.random() < 0.75:
            panel(face_, t, n, c, c + 0.2, foot + 0.03, foot + 0.17, "shop", 0.14)
        c += 0.27
    for _ in range(rnd.choice([1, 1, 2]) if top - foot > 4 and b - a > 1.2 else 0):
        c, high = rnd.uniform(a + 0.5, b - 0.5), top - rnd.uniform(0.6, 4.0)
        mat = rnd.choice(["red", "red", "white", "cyan", "magenta"])
        blade((face_[0] + n[0] * 0.1, face_[1] + n[1] * 0.1), t, n, c, high - rnd.uniform(1.0, 2.0), high, mat)
        glows.append((face_[0] + t[0] * c + n[0] * 0.8, face_[1] + t[1] * c + n[1] * 0.8, high - 0.8, mat))


def crossings(p, t, n, length, top):
    """Bridges straight from this front to the one across, one behind another along the avenue, on several levels."""
    d = n if min(n) < 0.1 else (1, 0)  # from a slanted front too along the map's axis, in line with the others
    # at fixed places along the avenue, whatever the pieces its front is made of
    levels, step, start = [2.2, 4.7, 3.3, 5.7, 1.8, 4.0], 3.9 if d == n else 4.6, p[0] * t[0] + p[1] * t[1]
    i = math.ceil(start / step)
    while (u := i * step - start) < length:
        a = (p[0] + t[0] * u, p[1] + t[1] * u)
        long = 0.5
        while long < 40 and kind(math.floor(a[0] + d[0] * long), math.floor(a[1] + d[1] * long)) == 2:
            long += 0.25
        h = min(top, 0) - levels[i % 6]  # under the ground, whatever stands on the front
        if 5 < long < 30:
            bridge(a, d, long + 0.2, h, 1.35 * smaller(h) + 0.1)
        i += 1


def spandrel(side, d, q, length, h, rise, mat, trim, k=1.0):
    """The flank of a bridge in one arch from bank to bank: solid over the curve, its ring standing proud, ribs up to
    the deck."""
    curve = lambda f: h - rise * (1 - math.sqrt(max(0, 1 - (2 * f - 1) ** 2)))
    at = lambda f, e: (side[0] + d[0] * length * f + q[0] * e, side[1] + d[1] * length * f + q[1] * e)
    for j in range(32):
        f0, f1 = j / 32, (j + 1) / 32
        c0, c1, (x0, z0), (x1, z1) = curve(f0) - 0.1 * k, curve(f1) - 0.1 * k, at(f0, 0), at(f1, 0)
        quad([(x0, c0, z0), (x1, c1, z1), (x1, h, z1), (x0, h, z0)], mat)
        (x0, z0), (x1, z1) = at(f0, 0.07), at(f1, 0.07)
        quad([(x0, c0 - 0.03, z0), (x1, c1 - 0.03, z1), (x1, c1 + 0.13 * k, z1), (x0, c0 + 0.13 * k, z0)], trim)
        if j % 2 and c0 < h - 0.25:
            band(at(f0, 0), d, q, 0, 0.07 * k, 0, 0.05, c0, h, trim)


def bridge(a, d, length, h, wide):
    """A bridge of the avenue, its deck at height h: a lit gallery under the deck, one great arch below."""
    q = (-d[1], d[0]) if d[0] - d[1] > 0 else (d[1], -d[0])  # the side in view
    half, k = wide / 2, smaller(h)
    band(a, d, q, 0, length, -half, half, h - 0.5 * k, h, "span")
    band(a, d, q, 0, length, -half + 0.08 * k, half - 0.08 * k, h, h + 0.01, "roof")
    for s in (-1, 1):
        band(a, d, q, 0, length, s * half - 0.04 * k, s * half + 0.04 * k, h - 0.05, h + 0.16 * k, "span")
    side = (a[0] + q[0] * half, a[1] + q[1] * half)
    u = 0.15
    while u < length - 0.15:
        panel(side, d, q, u, u + 0.2 * k, h - 0.4 * k, h - 0.12 * k, "window" if rnd.random() < 0.75 else "glass", 0.02)
        u += 0.28 * k
    band(a, d, q, 0, length, half, half + 0.08, h - 0.58 * k, h - 0.48 * k, "span")
    spandrel(side, d, q, length, h - 0.55 * k, min(2.6 * k, h - 0.55 * k - DEEP - 0.3), "span", "front", k)
    u = 0.6
    while u < length:
        for s in (-1, 1):
            x, z = a[0] + d[0] * u + q[0] * half * s, a[1] + d[1] * u + q[1] * half * s
            box(x - 0.02 * k, z - 0.02 * k, x + 0.02 * k, z + 0.02 * k, h + 0.16 * k, h + 0.4 * k, "clutter")
            box(x - 0.045 * k, z - 0.045 * k, x + 0.045 * k, z + 0.045 * k, h + 0.4 * k, h + 0.49 * k, "lamp")
        u += 1.7 * k
    glows.append((a[0] + d[0] * length / 2, a[1] + d[1] * length / 2, h + 0.8, "amber"))


def arch(p, t, n, u0, u1, v0, v1, mat, off):
    """A pane with a round head on a wall."""
    r, m = (u1 - u0) / 2, (u0 + u1) / 2
    pts = [(u0, v0), (u1, v0)] + [(m + r * math.cos(math.pi * i / 10), v1 - r + r * math.sin(math.pi * i / 10)) for i in range(11)]
    k = len(verts)
    verts.extend([(p[0] + t[0] * u + n[0] * off, -(p[1] + t[1] * u + n[1] * off), v) for u, v in pts])
    faces.append(tuple(range(k, k + len(pts))))
    fmat.append(MAT_ID[mat])
    fown.append(CUR[0])


def avenue():
    """The avenue at the chasm's foot: its roadway, lamps along the pavements, tiny cars in two streams. It keeps
    along the front the camera sees; the rest of the floor is out of sight behind the near bank."""
    for z in range(LO, HI):
        for x in range(LO, HI):
            under = 0 <= x < N and 0 <= z < N and g["arch"][z * N + x]
            if kind(x, z) != 2 and not under or GLB and (x < -2 or z < -2 or x >= N + 2 or z >= N + 2):
                continue
            quad([(x, DEEP, z), (x, DEEP, z + 1), (x + 1, DEEP, z + 1), (x + 1, DEEP, z)], "deepfloor")
            if GLB or min(x, z) < -20 or max(x, z) > N + 20:
                continue
            back = 0  # how far behind it the front stands, along x and along z
            while back < 4 and kind(x - 1 - back, z) == 2 and kind(x, z - 1 - back) == 2:
                back += 1
            if back > 3:
                continue
            along = (0, 1) if kind(x - 1 - back, z) != 2 else (1, 0)
            for lane, (off, mat) in enumerate(((0.25, "red"), (0.6, "red"), (0.95, "lamp"), (1.3, "lamp"))):
                if int(off) != back:
                    continue
                for _ in range(3):
                    if rnd.random() < 0.6:
                        u, v = rnd.random(), off % 1
                        cx, cz = (x + v, z + u) if along == (0, 1) else (x + u, z + v)
                        for w in (-0.035, 0.035):
                            ox, oz = (w, 0) if along == (0, 1) else (0, w)
                            box(cx + ox - 0.022, cz + oz - 0.022, cx + ox + 0.022, cz + oz + 0.022, DEEP + 0.03, DEEP + 0.07, mat)
            if back == 0:
                for u in (0.0, 0.5):
                    cx, cz = (x + 0.13, z + u) if along == (0, 1) else (x + u, z + 0.13)
                    box(cx - 0.03, cz - 0.03, cx + 0.03, cz + 0.03, DEEP + 0.26, DEEP + 0.32, "lamp")
                if rnd.random() < 0.3:
                    glows.append((x + 0.8, z + 0.8, DEEP + 0.6, "amber"))
                if rnd.random() < 0.05:
                    plumes.append((x + 0.5, z + 0.5, DEEP + 0.2))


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


def crown(poly, c):
    """The polygon with its square corners cut off at `c` along both sides, by less than half of either: the new
    side lies in one of the city's eight directions, as do the two it joins."""
    ss = sides(poly)
    for (p, t, n, length), (_, _, m, far) in zip(ss, ss[1:] + ss[:1]):
        if abs(n[0] * m[0] + n[1] * m[1]) > 0.01:
            continue
        x, z, a, b = p[0] + t[0] * length, p[1] + t[1] * length, n[0] + m[0], n[1] + m[1]
        poly = clip(poly, -a, -b, -(a * x + b * z) + min(c, 0.45 * length, 0.45 * far))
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




def futuristic(kind_, x, z, y, k, turn):
    """The rough volume of one of the futuristic buildings, what flies behind it being hidden: futur.py has the real one."""
    a = math.radians(turn)
    put = lambda pts: [(x + (u * math.cos(a) + v * math.sin(a)) * k, z + (v * math.cos(a) - u * math.sin(a)) * k) for u, v in pts]
    if kind_ == "trone":
        for low, high, r in ((0, 3.4, 6.1), (3.4, 6.5, 5.2), (6.5, 9.5, 4.3), (9.5, 12.5, 3.3), (12.5, 14.6, 2.6)):
            prism(put([(r * math.cos((i + 0.5) * math.pi / 4), r * math.sin((i + 0.5) * math.pi / 4)) for i in range(8)]), y + low * k, y + high * k, "wall")
        return
    boxes = ((-10.7, -6.6, 10.7, 5, 0, 6.6), (-9.9, -6.6, 9.9, 1.8, 6.6, 10.4), (-8.9, -5.6, 8.9, 0.4, 10.4, 12)) if kind_ == "nef" else ((-2.5, -4.2, 2.2, -1.5, 0, 14), (-2.5, -1.5, 2.2, 1.5, 0, 10.4), (-2.5, 1.5, 2.2, 4.2, 0, 11))
    for x0, z0, x1, z1, low, high in boxes:
        prism(put([(x0, z0), (x1, z0), (x1, z1), (x0, z1)]), y + low * k, y + high * k, "wall")


def raise_house(lot, tiles, far, key):
    """The newer city's house: the whole lot, in steps of whole storeys, each nearer the camera than the one below and
    as high as the ground behind allows. The futuristic buildings' places are left alone."""
    x, z = sum(p[0] for p in lot) / len(lot), sum(p[1] for p in lot) / len(lot)
    allow = {t: allowed(*t) for t in tiles}
    near = [max(corners(x + i, z + j)) for x, z in tiles for i in (-1, 0, 1) for j in (-1, 0, 1) if kind(x + i, z + j) == 0]
    floor, ground = min(near or [0]), max(near or [0])
    dice = random.Random(str(key))
    want = dice.choice([2, 3, 3, 4, 5]) + rnd.choice([0, 0, 1])
    if all(a is None for a in allow.values()):
        want += dice.choice([0, 1, 2, 4])
    for q, n in ISLANDS:
        if inside(q, x, z):
            LOTS.append({"steps": [[lot, floor + n * STOREY]], "floor": floor, "far": far})
            return prism(lot, floor - 0.4, floor + n * STOREY, "wall")
    taken_ = [q for q in RESERVED if inside(q, x, z, -0.3) or any(inside(q, a + 0.5, b + 0.5) for a, b in tiles)]
    prism(lot, floor - 0.4, floor, "plaza")
    if taken_:
        for q in taken_:  # what the place leaves of the lot stays a low roof
            for p, t, n, _ in sides(q):
                rest = clip(lot, n[0], n[1], n[0] * p[0] + n[1] * p[1])
                lot = clip(lot, -n[0], -n[1], -(n[0] * p[0] + n[1] * p[1])) if len(lot) >= 3 else lot
                if len(rest) >= 3 and abs(area(rest)) > 2:
                    LOTS.append({"steps": [[rest, floor + STOREY]], "floor": floor, "far": far})
                    prism(rest, floor - 0.4, floor + STOREY, "wall")
        return
    ss, steps = [], []
    way = dice.choice([(1, 1), (1, 0), (0, 1), (1, 0), (0, 1)])  # which way it steps up: towards a corner, or a side
    ss = sorted(a * way[0] + b * way[1] + sum(way) / 2 for a, b in tiles)
    for k, q in enumerate((0, 0.35, 0.65)):
        t = ss[int(q * (len(ss) - 1))] - (0 if sum(way) == 2 else 0.5)
        cap = min([a for (u, v), a in allow.items() if a is not None and u * way[0] + v * way[1] + sum(way) / 2 >= t] or [99])
        n = max(1, min(want - (2 - k), int((cap - floor) / STOREY)))
        top = floor + n * STOREY
        if steps and top < steps[-1][1] + STOREY - 0.01:
            continue
        poly = lot if not steps else clip(lot, *way, t)
        if len(poly) >= 3 and abs(area(poly)) > 4:
            steps.append([poly, top])
    whole, steps = steps, []  # a mass, not a screen: most steps lose their corners, and show sides and roofs turned by 45 degrees
    for k, (poly, top) in enumerate(whole):
        cut = crown(poly, math.sqrt(abs(area(poly))) * dice.uniform(0.22, 0.5))
        n = round((top - floor) / STOREY)
        if dice.random() < 0.25 or len(cut) < 3 or abs(area(cut)) < 3 or (k == 0 and n < 2):
            steps.append([poly, top])
            continue
        if k == 0:  # the lowest keeps its foot whole: no bare ground a unit cannot walk on
            steps.append([poly, top - STOREY * (1 if n < 4 else 2)])
        steps.append([cut, top])
    LOTS.append({"steps": steps, "floor": floor, "far": far})
    for poly, top in whole if GLB else steps:  # the game's copy keeps the corners: no lighter, and it hides no more ground
        prism(poly, floor - 0.4, top, "wall")


def raise_building(lot, tiles, far, key):
    """One building on a convex lot (a polygon inside the block tiles `tiles`)."""
    if tiles[0] in FLUSH:
        return
    if NEW:
        return raise_house(lot, tiles, far, key)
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
    avenue()
    flush_houses()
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

for t in FUTUR["sites"]:
    for x, z in (t["at"], [N - t["at"][0], N - t["at"][1]]):
        futuristic(t["kind"], x, z, t["floor"], t["size"], t["turn"])

if "lots" in sys.argv:
    json.dump({"runs": RUNS, "lots": LOTS, "flush": [[*t, h] for t, h in FLUSH.items()]}, open(sys.argv[-1], "w"))
    sys.exit()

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
    dress_materials(mesh.materials, DEEP)
if NEW and "tile" in sys.argv:  # a violet haze that thickens towards the chasm's bottom
    for m in mesh.materials:
        nodes, links = m.node_tree.nodes, m.node_tree.links
        out, body = nodes["Material Output"], nodes["Principled BSDF"]
        place, split, depth = nodes.new("ShaderNodeNewGeometry"), nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeMapRange")
        depth.inputs["From Min"].default_value, depth.inputs["From Max"].default_value = -1.5, DEEP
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
