"""The Caserne's building site, two states modelled with their scaffolding (the user, 25/12: « Pour les chantiers : ne
surtout pas les faire en gonflement. Mais prévoir deux images intermédiaires de la construction avec les échafaudages
intégrés. »): 1 the foundations and a low frame, 2 the walls up, the roof open. Everything of the building itself is cut
out of the finished one (caserne.py), so it stands at the same place to the thousandth.

  blender -b --factory-startup -P tools/blender/humains/caserne_chantier.py -- <1|2> <out, without extension> [samples]
"""
import math
import os
import runpy
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import kit  # noqa: E402
from kit import Building, V  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
STATE = int(args[0])
cook, kit.cook = kit.cook, lambda *a: None
sys.argv = ['', '--', '']
done = runpy.run_path(os.path.join(HERE, 'caserne.py'))
kit.cook = cook
full, box, walls, wx, wz, batter = (done[k] for k in ('b', 'box', 'walls', 'wx', 'wz', 'batter'))
b = Building()
rng = np.random.default_rng(12 + STATE)
two = STATE == 2


# ---- the finished building, cut at a height ----
def take(height):
    """height: of a part's bounds and a face's centre, how high it is built, None when it is not there yet."""
    P = np.array(full.verts)
    bounds = {}
    for f in full.faces:
        lo, hi = bounds.get(f[3], (V(9, 9, 9), V(-9, -9, -9)))
        bounds[f[3]] = np.minimum(lo, P[f[0]].min(0)), np.maximum(hi, P[f[0]].max(0))
    chart, vert = {}, {}

    def vertex(key, at):
        if key not in vert:
            vert[key] = len(b.verts)
            b.verts.append(at)
        return vert[key]
    for ids, st, mat, c in full.faces:
        h = height(*bounds[c], P[ids].mean(0), mat)
        if h is None:
            continue
        out = []
        for i, (v, q) in enumerate(zip(ids, st)):
            w, r = ids[i - 1], st[i - 1]
            yv, yw = P[v][1], P[w][1]
            if (yv <= h) != (yw <= h):
                u = (h - yw) / (yv - yw)
                at = P[w] + (P[v] - P[w]) * u
                out.append((vertex((min(v, w), max(v, w), h), at), tuple(np.array(r) + (np.array(q) - r) * u)))
            if yv <= h:
                out.append((vertex(v, P[v]), q))
        if len(out) > 2:
            if c not in chart:
                chart[c] = len(b.charts)
                b.charts.append(full.charts[c])
            b.faces.append(([q[0] for q in out], [q[1] for q in out], mat, chart[c]))


def quad(pts, out, mat):
    p = np.asarray(pts, float)
    b.plate(p if np.cross(p[1] - p[0], p[2] - p[0]) @ V(*out) > 0 else p[::-1], None, mat)


def beam(p, q, w=0.05, h=None, mat='bois', up=(0, 1, 0), ends=True):
    """A squared timber from p to q, w across, h along `up`."""
    p, q, h = V(*p), V(*q), h or w
    d = kit.unit(q - p)
    side = np.cross(d, V(*up))
    side = kit.unit(side) if np.linalg.norm(side) > 0.1 else V(1, 0, 0)
    top = np.cross(side, d)
    ring = [side * w / 2 + top * h / 2, -side * w / 2 + top * h / 2, -side * w / 2 - top * h / 2, side * w / 2 - top * h / 2]
    rows = [[at + r for r in ring] for at in (p, q)]
    if np.cross(rows[1][0] - rows[0][0], rows[0][1] - rows[0][0]) @ (ring[0] + ring[1]) < 0:
        rows = [r[::-1] for r in rows]
    b.grid(rows, mat, True)
    if ends:
        quad(rows[0], -d, mat)
        quad(rows[1], d, mat)


# ---- how high each part stands ----
# Never at a row of the finished building itself: the cut would leave faces of no width.
# the body's twelve stretches, from the back of the +x side round by the front; the towers by their corner
if two:
    H = [1.45, 1.75, 1.75, 1.75, 1.815, 1.815, 1.815, 1.75, 1.75, 1.75, 1.45, 1.30]
    T = {(1, 1): 1.81, (-1, 1): 1.92, (-1, -1): 1.79, (1, -1): 1.40}
else:
    H = [1.13, 0.98, 0.87, 0.87, 0.87, 0.87, 0.87, 0.98, 1.13, 1.29, 1.29, 1.13]
    T = {(1, 1): 0.98, (-1, 1): 0.98, (-1, -1): 1.38, (1, -1): 1.24}


def stretch(c):
    """Which of the twelve a point of the wall is on."""
    X, Z = wx(c[1]), wz(c[1])
    side = max(range(4), key=lambda i: (c[0] / X, c[2] / Z, -c[0] / X, -c[2] / Z)[i])
    u = ((c[2] / Z + 1) / 2, (1 - c[0] / X) / 2, (1 - c[2] / Z) / 2, (c[0] / X + 1) / 2)[side]
    return side * 3 + (0 if u < 0.36 else 1 if u < 0.64 else 2)


def height(lo, hi, c, mat):
    mid, size = (lo + hi) / 2, hi - lo
    if hi[1] < 0.61 and size[0] < 0.6 and abs(mid[0]) > 1:
        return 9  # a foot
    if size[0] > 2:  # the body, not its paved roof nor the inside of its parapet
        inside = abs(c[0]) < wx(1.8) - 0.04 and abs(c[2]) < wz(1.8) - 0.04
        return None if inside and c[1] > 1.7 else H[stretch(c)]
    if abs(mid[0]) > 0.9 and abs(mid[2]) > 0.8 and size[1] > 1:
        return T[int(np.sign(mid[0])), int(np.sign(mid[2]))]
    if mid[2] > 0.95 and size[1] > 0.8 and abs(mid[0]) > 0.45:
        return 9 if two else 0.745  # a pylon
    if mid[2] > 0.95 and hi[1] < 0.5:
        return 9  # the sill
    if mid[2] > 0.95 and abs(mid[0]) < 0.45 and lo[1] < 0.45 and size[0] < 0.2:
        return 9  # the iron posts of the gate
    if not two or mat == 'noir':  # nor the dark inside of the towers
        return None
    if mid[2] > 0.95 and abs(mid[0]) < 0.45 and hi[1] < 1.46 and size[0] > 0.2:
        return 9  # its leaves and its lintel
    if lo[1] > 1.81 and hi[1] < 1.93 and size[0] < 0.18:
        return 9 if mid[2] > 0.8 and mid[0] < 0.2 else None  # the first merlons
    if mid[2] < 0 and lo[1] < 1.8 and size[0] > 1.2:
        return 9  # the platform of the vat, already on its joists
    if mid[2] < 0 and mid[0] > -0.1:
        return 9 if size[0] < 0.05 else 1.966  # its iron foot and its bronze posts, no glass yet
    return None


take(height)

# the thickness of the walls, their tops of rubble, the inside down to the floor
FLOOR = 0.80
IN = 0.12
outer = lambda y: walls(-wx(y), wx(y), -wz(y), wz(y), y)
inner = lambda y: walls(-wx(y) + IN, wx(y) - IN, -wz(y) + IN, wz(y) - IN, y)
NORMAL = [V(1, 0, 0), V(0, 0, 1), V(-1, 0, 0), V(0, 0, -1)]
for k, h in enumerate(H):
    j, n = (k + 1) % 12, NORMAL[k // 3]
    out = n * (0.03 if h > 1.7 or h < 0.88 else 0)
    o, i, f = outer(h), inner(h), inner(FLOOR)
    quad([o[k] + out, o[j] + out, i[j], i[k]], (0, 1, 0), 'pierre')
    quad([i[k], i[j], f[j], f[k]], -n, 'pierre')
    if H[j] != h:
        lo, hi = sorted((h, H[j]))
        way = kit.unit(outer(h)[j] - outer(h)[k]) * (1 if h > H[j] else -1)
        quad([outer(lo)[j], outer(hi)[j], inner(hi)[j], inner(lo)[j]], way, 'pierre')
quad(box(-wx(1) + IN, wx(1) - IN, -wz(1) + IN, wz(1) - IN, FLOOR), (0, 1, 0), 'noir')
for (sx, sz), h in T.items():
    at = lambda y, i: box(*sorted((sx * (0.90 + i), sx * (1.18 + 0.085 * batter(y) - i))), *sorted((sz * (0.75 + i), sz * (1.03 + 0.085 * batter(y) - i))), y)
    o, i, f = at(h, 0), at(h, 0.075), at(h - 0.16, 0.075)
    for k in range(4):
        j = (k + 1) % 4
        quad([o[k], o[j], i[j], i[k]], (0, 1, 0), 'pierre')
        quad([i[k], i[j], f[j], f[k]], sum(i) / 4 - (i[k] + i[j]) / 2, 'pierre')
    quad(f, (0, 1, 0), 'noir')


# the footings, low walls of stone from foot to foot
for e in (1, -1):
    b.block(-0.98, 0.98, *sorted((e * 0.90, e * 1.06)), [(0, 0), (0.09, 0), (0.10, 0.012)], 'pierre')
    b.block(*sorted((e * 1.02, e * 1.18)), -0.85, 0.85, [(0, 0), (0.09, 0), (0.10, 0.012)], 'pierre')


def stones(x, z, y, n, s=0.13):
    """A small pile of cut stones."""
    for i in range(n):
        a, r = rng.uniform(-0.25, 0.25), 0 if i == n - 1 and n > 2 else 1
        c = V(x + r * (i % 2 - 0.5) * s * 1.25, y + (0 if r else s * 0.62), z + r * (i // 2 - (n - 2) / 4) * s * 0.95)
        u, w = V(math.cos(a), 0, math.sin(a)) * s * 0.55, V(-math.sin(a), 0, math.cos(a)) * s * 0.38
        b.loft([[c + u - w + V(0, t, 0), c + u + w + V(0, t, 0), c - u + w + V(0, t, 0), c - u - w + V(0, t, 0)] for t in (0, s * 0.6)], 'pierre', 'pierre')


# ---- the frame inside ----
if two:  # the roof's joists, a few boards laid on them
    for x in np.linspace(-0.84, 0.84, 7):
        beam((x, 1.70, -wz(1.7) + 0.08), (x, 1.70, wz(1.7) - 0.08), 0.05, 0.07)
    beam((-wx(1.6) + 0.08, 1.63, 0.02), (wx(1.6) - 0.08, 1.63, 0.02), 0.08, 0.08)
    for n, z in enumerate((0.10, 0.20, 0.30, 0.40)):
        beam((-0.88 + 0.03 * n, 1.748, z), (-0.26 + 0.12 * (n % 2), 1.748, z), 0.09, 0.022)
else:  # the floor's joists, posts and rails where the walls will stand
    for x in np.linspace(-0.84, 0.84, 7):
        beam((x, 0.85, -wz(1) + 0.06), (x, 0.85, wz(1) - 0.06), 0.055, 0.07)
    for n, z in enumerate((-0.60, -0.50, -0.40, -0.30, -0.20)):
        beam((-0.88 + 0.02 * n, 0.898, z), (0.18 + 0.14 * (n % 2), 0.898, z), 0.09, 0.022)
    X, Z = wx(1.4) - 0.05, wz(1.4) - 0.05
    for x, z in ((X, Z), (X, 0.0), (X, -Z), (0.40, -Z), (-0.40, -Z), (-X, -Z), (-X, 0.0), (-X, Z), (0.36, Z), (-0.36, Z)):
        beam((x, 0.82, z), (x, 1.50, z), 0.055, up=(0, 0, 1))
    for z in (Z, -Z):
        beam((-X - 0.06, 1.50, z), (X + 0.06, 1.50, z), 0.065)
    for x in (X, -X):
        beam((x, 1.55, -Z - 0.06), (x, 1.55, Z + 0.06), 0.065)
    beam((-X, 1.535, 0), (X, 1.535, 0), 0.06)
    for x, z, q in ((X, Z, -0.34), (X, -Z, 0.34)):
        beam((x, 1.12, z), (x, 1.50, z + q), 0.04, up=(1, 0, 0))
    stones(0.52, 0.42, 0.885, 5)

# ---- the scaffolding: one row of poles, boards from them to the wall ----
PX, PZ = 1.43, 1.34
decks = (0.92, 1.56) if two else (0.92,)
top = 2.06 if two else 1.36
corners = [(PX, -PZ), (PX, PZ), (-PX, PZ), (-PX, -PZ)]
for side, ((ax, az), (bx, bz)) in enumerate(zip(corners, corners[1:] + corners[:1])):
    a, c = V(ax, 0, az), V(bx, 0, bz)
    d, n = kit.unit(c - a), NORMAL[side]
    far = np.linalg.norm(c - a)
    low = 0.045 if side % 2 else 0.095  # two sides' timbers cross at the corners, never in one another
    stops = (0, 0.27, 0.73, 1) if side % 2 else (0, 0.34, 0.66, 1)
    for u in stops[:-1]:  # the last is the next side's first
        p = a + (c - a) * u
        high = top + rng.uniform(-0.05, 0.10)
        b.lathe(p, [(0.036, 0), (0.028, high), (0.0, high + 0.004)], 5, 'bois', turn=rng.uniform(0, 1))
    for y in decks:
        beam(a - d * 0.07 + n * 0.035 + V(0, y - low, 0), c + d * 0.07 + n * 0.035 + V(0, y - low, 0), 0.036, 0.05)
        for u in stops[1:-1]:  # what carries the boards, into the wall
            p = a + (c - a) * u + V(0, y - 0.04, 0)
            beam(p + n * 0.045, p - n * 0.28, 0.04)
        for k, r in enumerate((0.045, 0.125)):  # two lengths of boards, their joint never at the same place
            cut = far * (0.56 if k else 0.42)
            for s0, s1 in ((-0.02, cut), (cut + 0.015, far + 0.02)):
                j = rng.uniform(-0.008, 0.008)
                beam(a + d * s0 - n * (r + j) + V(0, y, 0), a + d * s1 - n * (r - j) + V(0, y + j / 2, 0), 0.074, 0.024)
    y = decks[-1] + (0.34 if two else 0.32) - low + 0.045  # the rail
    beam(a - d * 0.05 + n * 0.03 + V(0, y, 0), c + d * 0.05 + n * 0.03 + V(0, y, 0), 0.03, 0.04)
    if side in (0, 1, 3):  # a brace, never across the gate
        u = (0.0, 0.27) if side == 1 else (0.66, 1.0) if side == 0 else (0.0, 0.34)
        beam(a + (c - a) * u[0] + n * 0.05 + V(0, 0.08, 0), a + (c - a) * u[1] + n * 0.05 + V(0, decks[-1] - 0.05, 0), 0.03, 0.04, up=n)


def ladder(foot, head):
    foot, head = V(*foot), V(*head)
    d = kit.unit(np.cross(head - foot, V(0, 1, 0))) * 0.075
    for e in (1, -1):
        beam(foot + d * e, head + d * e, 0.024, 0.03)
    n = int(np.linalg.norm(head - foot) / 0.13)
    for i in range(1, n):
        p = foot + (head - foot) * i / n
        beam(p - d, p + d, 0.018, ends=False)


ladder((1.60, 0.0, 0.05), (1.455, 1.10, 0.05))
if two:
    ladder((1.40, 0.93, -0.72), (1.40, 1.80, -0.40))


def cloth(x0, x1, y0, y1, z, mat, side):
    """A sheet hung from a rail, on the front (side 1) or on the +x side (0), in soft folds, seen from both ways."""
    rows = []
    for y in np.linspace(y0, y1, 3):
        rows.append([(lambda u, w: V(u, y, w) if side else V(w, y, -u))(u, z + 0.022 * math.sin(i * 2.1 + y * 3) * (1.2 - (y - y0) / (y1 - y0)))
                     for i, u in enumerate(np.linspace(x0, x1, 7))])
    b.grid([r[::-1] for r in rows], mat)
    b.grid([[p - (V(0, 0, 0.035) if side else V(0.035, 0, 0)) for p in r] for r in rows], mat)


# the player's colour: a sheet on each side the game sees, under the rail (the band and the pylons carry it too)
y = decks[-1] + (0.34 if two else 0.32)
if two:
    cloth(-1.36, -0.74, 1.10, 1.52, PZ + 0.11, 'toile', 1)
    cloth(0.55, 1.30, y - 0.40, y - 0.02, PX + 0.11, 'bande', 0)
else:
    cloth(-1.36, -0.72, y - 0.44, y, PZ + 0.11, 'bande', 1)
    cloth(0.52, 1.28, y - 0.44, y, PX + 0.11, 'toile', 0)

if two:  # the hoist, at the back: a mast, its jib over the roof, a stone on its rope
    m = V(0.62, 0, -0.80)
    beam(m + V(0, 1.2, 0), m + V(0, 2.52, 0), 0.075, up=(0, 0, 1))
    tip = V(0.05, 2.56, 0.12)
    foot = m + V(0, 2.40, 0)
    beam(foot - (tip - foot) * 0.28, tip, 0.055, 0.07)
    beam(m + V(0, 2.0, 0), foot + (tip - foot) * 0.42, 0.04)
    beam(tip - V(0, 0.02, 0), tip - V(0, 0.42, 0), 0.014, mat='toile', up=(0, 0, 1), ends=False)
    stones(tip[0], tip[2], tip[1] - 0.52, 1, 0.19)
    stones(-0.55, 0.25, 1.76, 3, 0.12)
else:
    stones(-0.95, 1.30, 0.935, 2, 0.11)

print('etat', STATE, ': max', np.max(b.verts, 0).round(3), 'min', np.min(b.verts, 0).round(3))
cook(b, os.path.abspath(args[1]), lambda P, N: np.full(len(P), 9.0), int(args[2]) if len(args) > 2 else 48, done['marks'])
