"""The Z Nid (Adrien's mail of 30/12, board B « les élytres », chosen on 31/12): two rusted wing cases half open over a round
assembly floor, an amber ring, three welding arms and a beetle on it. Built low from the start (under 8 000 triangles):
large flush masses, its seams, rust and shade painted (z_nid_paint.py), no rivet standing out.
Drawn as the board sees it: X right, Y away, Z up, one unit a tile. The game's file is turned 45 degrees to face the camera.
Usage: Blender -b --factory-startup -P tools/blender/z_nid.py -- <work dir> [bake=<size>] [grand]   (writes nid.blend; with
bake, the maps z_nid_paint.py paints from: where each texel stands, its piece, its edges, its shade)
With grand: the Grand Nid (Max, 31/12): the same base and beetle, taller and slimmer wing cases, larger welding arms.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index("--") + 1:]
OUT = args[0]
BAKE = next((int(a[5:]) for a in args if a.startswith("bake=")), 0)
GRAND = "grand" in args
os.makedirs(OUT, exist_ok=True)
rad = math.radians

# the matter of each face: what z_nid_paint.py goes by
KINDS = ["coque", "doublure", "chant", "nervure", "rouille", "bandeau", "sombre", "sol", "disque", "platine", "bras", "acier",
         "elytre", "corps", "aile", "cyan", "ambre"]
VS, FS, KS, LS, SS = [], [], [], [], []  # points, faces, matter, each corner's own frame, the piece's number
piece = 0


def add(vs, fs, kind, loc=None):
    """A piece: its points, faces, matter (one name or one a face); loc: its own coordinates, a point each (else its place)."""
    global piece
    n = len(VS)
    piece += 1
    VS.extend(Vector(v) for v in vs)
    LS.extend(tuple(l) for l in (loc if loc is not None else vs))
    for i, f in enumerate(fs):
        FS.append(tuple(n + j for j in f))
        KS.append(KINDS.index(kind if isinstance(kind, str) else kind[i]))
        SS.append(piece)


def turned(m, vs):
    return [m @ Vector(v) for v in vs]


def axes(p, d, up=(0, 0, 1)):
    """The frame at p, its Z along d, its Y as near up as may be."""
    z = Vector(d).normalized()
    y = Vector(up)
    if abs(z.dot(y)) > 0.97:
        y = Vector((0, 1, 0))
    x = y.cross(z).normalized()
    m = Matrix((x, z.cross(x), z)).transposed().to_4x4()
    m.translation = Vector(p)
    return m


def bar(p, q, w0, w1, kind, up=(0, 0, 1), cut=0.25, ends=(True, True)):
    """A beam from p to q, w0 = (across, along up) at p, w1 at q, its long edges cut."""
    p, q = Vector(p), Vector(q)
    m, l = axes(p, q - p, up), (q - p).length
    rings = []
    for z, (a, b) in ((0, w0), (l, w1)):
        a, b = a / 2, b / 2
        c = min(a, b) * cut
        rings += [(a - c, -b, z), (a, -b + c, z), (a, b - c, z), (a - c, b, z), (-a + c, b, z), (-a, b - c, z), (-a, -b + c, z), (-a + c, -b, z)]
    fs = [(i, (i + 1) % 8, 8 + (i + 1) % 8, 8 + i) for i in range(8)]
    fs += [tuple(reversed(range(8)))] * ends[0] + [tuple(range(8, 16))] * ends[1]
    add(turned(m, rings), fs, kind, rings)


def turn(prof, kinds, n, m=None, a0=0.0, a1=2 * math.pi):
    """The profile (r, z) turned about Z, a matter for each of its spans."""
    whole = a1 - a0 > 2 * math.pi - 1e-6
    k = n if whole else n + 1
    vs, loc, fs, ks = [], [], [], []
    for i in range(k):
        a = a0 + (a1 - a0) * i / n
        for r, z in prof:
            vs.append((r * math.sin(a), -r * math.cos(a), z))
            loc.append((r, a, z))
    q = len(prof)
    for i in range(n):
        j = (i + 1) % k
        for s in range(q - 1):
            f = [i * q + s, j * q + s, j * q + s + 1, i * q + s + 1]
            if prof[s][0] < 1e-6:
                f = [i * q + s, j * q + s + 1, i * q + s + 1]
            elif prof[s + 1][0] < 1e-6:
                f = [i * q + s, j * q + s, i * q + s + 1]
            fs.append(tuple(f))
            ks.append(kinds if isinstance(kinds, str) else kinds[s])
    add(turned(m, vs) if m else vs, fs, ks, loc)


def arcbox(a, half, r0, r1, z0, z1, kind, c=0.012, n=2):
    """A block of the rim: centred on the angle a from the front, half its width in degrees, its outer edges cut."""
    a, half = rad(a), rad(half)
    ring = lambda da, dr: [((r1 - dr) * math.sin(t), -(r1 - dr) * math.cos(t)) for t in (a - half + da + (2 * half - 2 * da) * i / n for i in range(n + 1))]
    inner = [(r0 * math.sin(t), -r0 * math.cos(t)) for t in (a - half + 2 * half * i / n for i in range(n + 1))]
    d = c / r1
    O, S, I = ring(d, 0), ring(0, c), inner
    k = n + 1
    vs = [(*p, z0) for p in O] + [(*p, z1 - c) for p in O] + [(*p, z1) for p in ring(d, c)] + [(*p, z1) for p in I]
    vs += [(*S[0], z0), (*S[0], z1 - c), (*S[-1], z0), (*S[-1], z1 - c), (*I[0], z0), (*I[-1], z0)]
    e = 4 * k
    fs = []
    for i in range(n):
        for s in range(3):
            fs.append((s * k + i, s * k + i + 1, (s + 1) * k + i + 1, (s + 1) * k + i))
    fs += [(e, 0, k, e + 1), (e + 1, k, 2 * k), (n, e + 2, e + 3, k + n), (k + n, e + 3, 2 * k + n),
           (e + 4, e, e + 1, 3 * k), (3 * k, e + 1, 2 * k), (e + 2, e + 5, 3 * k + n, e + 3), (e + 3, 3 * k + n, 2 * k + n)]
    add(vs, fs, kind)


# ------------------------------------------------------------------------------------------------ the board's camera
SC, CX, CY, EL = 287.0, 621.0, 799.0, rad(26.0)  # pixels a unit, where the ground's middle falls, its height over the ground


def seen(p):
    """Where the board shows a point (pixels of nid-B.png), and how near."""
    return CX + SC * p[0], CY - SC * (p[2] * math.cos(EL) + p[1] * math.sin(EL)), p[2] * math.sin(EL) - p[1] * math.cos(EL)


# ------------------------------------------------------------------------------------------------ the base
R = 1.42
turn([(R - 0.02, 0), (R, 0.02), (R, 0.075), (R - 0.012, 0.085), (R - 0.012, 0.195), (R, 0.205), (R, 0.265), (R - 0.018, 0.28), (R - 0.115, 0.28),
      (R - 0.13, 0.265), (R - 0.14, 0.17), (0.99, 0.17), (0.985, 0.202), (0.97, 0.21), (0.627, 0.21), (0.603, 0.21), (0, 0.21)],
     ["sombre", "sombre", "sombre", "bandeau", "rouille", "rouille", "rouille", "rouille", "rouille", "sombre", "sol", "acier", "acier", "disque", "ambre", "disque"], 56)
for a in (27, 59, 127, 161):
    for s in (-1, 1):
        arcbox(a * s, 4.6, R - 0.15, R + 0.035, 0, 0.305, "rouille", 0.014)
for a in (0, 43, -43, 110, -110, 144, -144, 180):
    arcbox(a, 7.6, R - 0.05, R + 0.012, 0.055, 0.225, "platine", 0.008, 3)
    turn([(R + 0.016, 0.118), (R + 0.016, 0.162)], "cyan", 3, None, rad(a - 4.6), rad(a + 4.6))

# ------------------------------------------------------------------------------------------------ the wing cases
SHELL = {}


def shell(side, way_, a0, a1, bulge, nu=30, nv=15, thick=0.075):
    """A wing case: from the rim (angles a0 to a1 from the front) over to its free edge, the arch of way_, from the front foot by the
    tip to the back foot. Its own coordinates: along the rim (0 front, 1 back), up to the edge (0 to 1), its side."""
    way_ = [Vector(((x - CX) / SC, y, ((CY - py) / SC - y * math.sin(EL)) / math.cos(EL))) for x, py, y in way_]
    far = [0.0]
    for p, q in zip(way_, way_[1:]):
        far.append(far[-1] + (q - p).length)
    far = [f / far[-1] for f in far]
    m_ = len(way_) - 1
    slope = [(way_[min(i + 1, m_)] - way_[max(i - 1, 0)]) / (far[min(i + 1, m_)] - far[max(i - 1, 0)]) for i in range(m_ + 1)]

    def at(u, v):
        i = min(max(sum(f <= u for f in far) - 1, 0), m_ - 1)
        w = far[i + 1] - far[i]
        t = (u - far[i]) / w
        e = (way_[i] * (1 + 2 * t) * (1 - t) ** 2 + slope[i] * w * t * (1 - t) ** 2 + way_[i + 1] * t * t * (3 - 2 * t) + slope[i + 1] * w * t * t * (t - 1))
        a = rad(a0 + (a1 - a0) * u)
        o = Vector((math.sin(a), -math.cos(a), 0))
        lift = 0.05 * max(0, 1 - u / 0.12) ** 2                      # raised at the front, over its hinge
        b = o * 1.335 + Vector((0, 0, 0.262 + lift))
        h = (e - b)
        c1 = b + o * bulge[0] + Vector((0, 0, max(0.10, h.z * bulge[1])))
        flat = Vector((h.x, h.y, 0))
        c2 = e - flat * bulge[2] + Vector((0, 0, bulge[3] * h.z))
        q = 0.60 * max(0.0, 1 - u / 0.24) ** 1.5                        # its front corner cut straight, clear of the hinge
        c1, c2 = c1.lerp(b + h / 3, q), c2.lerp(e - h / 3, q)
        p = b * (1 - v) ** 3 + c1 * 3 * v * (1 - v) ** 2 + c2 * 3 * v * v * (1 - v) + e * v ** 3
        k = min(1.0, 1.462 / max(math.hypot(p.x, p.y), 1e-6))         # no farther out than the building's own tiles
        return Vector((p.x * k, p.y * k, p.z))

    def normal(u, v, d=2e-3):
        u, v = min(max(u, 0.07), 0.93), min(max(v, 0.04), 0.97)      # (its corners' own are not steady)
        n = (at(u + d, v) - at(u - d, v)).cross(at(u, v + d) - at(u, v - d)).normalized()
        return n if n.dot(at(0.5, 0.45) - Vector((0, 0.1, 0.5))) * 1 > -2 and n.dot(at(u, v) - Vector((0, 0.2, 0.35))) > 0 else -n
    def P(u, v, d=0.0):
        # its thickness gone at the feet, where rim and edge meet
        thin = min(1.0, (at(u, 1) - at(u, 0)).length / 0.5) if d < 0 else 1.0
        return at(u, v) + normal(u, v) * d * thin

    grid = lambda a, b: [(i / a, j / b) for i in range(a + 1) for j in range(b + 1)]
    flip = side > 0

    def sheet(a, b, d, kind, inward):
        fs = [(i * (b + 1) + j, (i + 1) * (b + 1) + j, (i + 1) * (b + 1) + j + 1, i * (b + 1) + j + 1) for i in range(a) for j in range(b)]
        if flip == inward:
            pass
        fs = [f if flip != inward else tuple(reversed(f)) for f in fs]
        add([P(u, v, d) for u, v in grid(a, b)], fs, kind, [(u, v, side) for u, v in grid(a, b)])
    sheet(nu, nv, 0, "coque", False)
    sheet(nu // 2, 6, -thick, "doublure", True)
    # its edge all round, a cut corner to the light
    way = [(0, j / nv) for j in range(nv)] + [(i / nu, 1) for i in range(nu)] + [(1, 1 - j / nv) for j in range(nv)] + [(1 - i / nu, 0) for i in range(nu)]
    n = len(way)
    vs = [P(u, v) for u, v in way] + [P(u, v, -thick - 0.012) for u, v in way]
    fs = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    add(vs, [f if not flip else tuple(reversed(f)) for f in fs], "chant", [(u, v, side) for u, v in way + way])
    for v0 in (0.42, 0.72):                                           # the ribs of its lining
        w, rows, q = 0.05, [], nu // 2
        for i in range(q + 1):
            u = 0.07 + 0.88 * i / q
            rows += [P(u, v0 - w, -thick), P(u, v0 - w * 0.8, -thick - 0.04), P(u, v0 + w * 0.8, -thick - 0.04), P(u, v0 + w, -thick)]
        fs = [(i * 4 + s, (i + 1) * 4 + s, (i + 1) * 4 + s + 1, i * 4 + s + 1) for i in range(q) for s in range(3)]
        add(rows, [f if flip == False else tuple(reversed(f)) for f in fs][::1], "nervure")
    SHELL[side] = (at, normal, P)


first = len(VS)
# the free edges as the board draws them: pixels, and how far back each point stands
shell(-1, [(328, 634, -0.21), (378, 512, -0.05), (408, 468, 0.05), (494, 382, 0.22), (570, 332, 0.35), (640, 299, 0.45), (618, 338, 0.60), (585, 392, 0.76),
           (545, 470, 1.0), (489, 552, 1.23)], -76, -159.5, (0.36, 0.76, 0.50, 0.17))
shell(1, [(830, 648, -0.45), (785, 535, -0.24), (745, 482, -0.15), (700, 428, -0.08), (656, 377, 0.0), (672, 404, 0.32), (704, 452, 0.70), (735, 520, 1.0),
          (753, 550, 1.24)], 54, 159.5, (0.38, 0.80, 0.54, 0.44))


cases = [(first, len(VS))]
for a in (-157, 157):                                                # the heel each case turns on, at the back
    arcbox(a, 5.0, 1.28, 1.39, 0.27, 0.47 if GRAND else 0.385, "rouille")


def pick(side, x, y):
    """The point of a wing case that the board shows at this pixel."""
    at, nrm, P = SHELL[side]
    best = None
    lo, hi, m = (0, 0), (1, 1), 60
    for _ in range(3):
        c = []
        for i in range(m + 1):
            for j in range(m + 1):
                u, v = lo[0] + (hi[0] - lo[0]) * i / m, lo[1] + (hi[1] - lo[1]) * j / m
                p = at(u, v)
                sx, sy, near = seen(p)
                c.append((math.hypot(sx - x, sy - y) - 14 * near, u, v))
        best = min(c)
        d = ((hi[0] - lo[0]) / 12, (hi[1] - lo[1]) / 12)
        lo, hi = (max(best[1] - d[0], 0), max(best[2] - d[1], 0)), (min(best[1] + d[0], 1), min(best[2] + d[1], 1))
    return best[1], best[2]


first = len(VS)
for side, marks in ((-1, ((349, 387, 429), (333, 371, 446), (319, 356, 464))), (1, ((830, 881, 495), (843, 894, 517), (856, 906, 540)))):
    P = SHELL[side][2]
    for x0, x1, y in marks:
        k = 3.5 * -side
        q = [P(*pick(side, x0 + (x1 - x0) * i / 3 + j * k, y - 5 * j), 0.007) for i in range(4) for j in (-1, 1)]
        add(q, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(3)], "cyan")
cases.append((first, len(VS)))
if "mesure" in args:                                               # where the board's own seams run on the cases
    for side, pts in ((-1, ((490, 300), (400, 340), (335, 395), (290, 470), (245, 590), (235, 660), (349, 429), (319, 464))),
                      (1, ((700, 350), (780, 385), (900, 450), (975, 555), (985, 700), (800, 385), (835, 342), (1030, 510), (830, 495), (906, 540)))):
        print("MESURE", side, [(p, "%.2f %.2f" % pick(side, *p)) for p in pts])
BANDS = {}
for side, pts in ((-1, ((402, 480), (290, 535), (212, 612))), (1, ((797, 552), (915, 612), (1020, 692)))):
    a, b, c = (SHELL[side][0](*pick(side, *p)) for p in pts)
    n = (b - a).cross(c - a).normalized()
    BANDS[side] = [*(n if n.z > 0 else -n), a.dot(n if n.z > 0 else -n)]

if GRAND:                                                          # drawn up from the rim: same feet, same width, taller by TALL
    TALL, Z0 = 1.55, 0.262
    for i in (i for c in cases for i in range(*c)):
        VS[i].z = Z0 + (VS[i].z - Z0) * TALL
    for b in BANDS.values():                                       # their bands' planes with them
        b[3] -= b[2] * Z0 * (1 - 1 / TALL)
        b[2] /= TALL
        k = math.hypot(*b[:3])
        b[:] = [x / k for x in b]

# ------------------------------------------------------------------------------------------------ the hinges
for side, a, r, z in ((-1, -68.5, 1.27, 0.445), (1, 47, 1.275, 0.445)):
    t = rad(a)
    o = Vector((math.sin(t), -math.cos(t), 0))
    c = o * r + Vector((0, 0, z))
    d = (o + Vector((0, -0.45, 0))).normalized()
    m = axes(c, d)
    w = 0.14
    turn([(0, -0.06), (w - 0.012, -0.06), (w, -0.048), (w, 0.0), (w - 0.014, 0.012), (w, 0.024), (w, 0.098), (w - 0.014, 0.11), (0.098, 0.11), (0.092, 0.125),
          (0.062, 0.125), (0.056, 0.115), (0, 0.115)],
         ["sombre", "rouille", "rouille", "sombre", "sombre", "rouille", "rouille", "rouille", "acier", "acier", "acier", "cyan"], 20, m)
    bar((c.x, c.y, 0.26), (c.x, c.y, z - 0.06), (0.17, 0.17), (0.12, 0.14), "sombre", d, ends=(False, False))   # its cradle, on the rim


# ------------------------------------------------------------------------------------------------ the welding arms
def arm(foot, a, b, tip, s=1.0):
    foot, a, b, tip = map(Vector, (foot, a, b, tip))
    side = (tip - a).cross(Vector((0, 0, 1))).normalized()
    turn([(0.088 * s, 0), (0.088 * s, 0.055), (0.066 * s, 0.075), (0.054 * s, 0.078), (0.054 * s, 0.125), (0.04 * s, 0.14), (0, 0.14)],
         ["sombre", "sombre", "sombre", "bras", "bras", "bras"], 6, Matrix.Translation(foot))
    bar(foot + Vector((0, 0, 0.12)), a, (0.062 * s, 0.062 * s), (0.05 * s, 0.05 * s), "bras", side, ends=(False, False))
    if s > 1.5:                                                    # a large arm's post, in two lengths
        o, d = foot + Vector((0, 0, 0.12)), a - foot - Vector((0, 0, 0.12))
        bar(o + d * 0.50, o + d * 0.58, (0.07 * s, 0.07 * s), (0.068 * s, 0.068 * s), "acier", side)
    for j, w in ((a, 0.04), (b, 0.036)):
        turn([(0, -0.034 * s), (w * s, -0.034 * s), (w * s, 0.034 * s), (0, 0.034 * s)], ["acier", "bras", "acier"], 10, axes(j, side))
    bar(a, b, (0.044 * s, 0.044 * s), (0.036 * s, 0.036 * s), "bras", ends=(False, False))
    d = (tip - b).normalized()
    e = tip - d * 0.085 * s
    bar(b, e, (0.034 * s, 0.034 * s), (0.028 * s, 0.028 * s), "bras", ends=(False, False))
    bar(e - d * 0.02 * s, e + d * 0.025 * s, (0.052 * s, 0.052 * s), (0.036 * s, 0.036 * s), "acier")
    turn([(0.017 * s, 0), (0.012 * s, 0.03 * s), (0, 0.07 * s)], "cyan", 6, axes(e + d * 0.022 * s, d))


if GRAND:
    arm((-0.83, -0.22, 0.17), (-0.86, -0.20, 0.98), (-0.55, -0.10, 1.16), (-0.36, 0.0, 0.72), 1.75)
    arm((0.60, -0.85, 0.17), (0.62, -0.86, 0.86), (0.36, -0.72, 0.93), (0.12, -0.44, 0.50), 1.75)
    arm((0.20, 1.06, 0.17), (0.15, 1.06, 1.08), (-0.05, 0.74, 1.24), (-0.09, 0.48, 0.72), 1.75)
else:
    arm((-0.80, -0.26, 0.17), (-0.81, -0.26, 0.60), (-0.64, -0.17, 0.68), (-0.46, -0.08, 0.51), 1.08)
    arm((0.51, -0.78, 0.17), (0.505, -0.78, 0.535), (0.335, -0.62, 0.55), (0.245, -0.45, 0.60), 1.08)
    arm((0.31, 1.06, 0.17), (0.25, 1.05, 0.60), (0.035, 0.70, 0.68), (-0.015, 0.45, 0.545), 1.08)

# ------------------------------------------------------------------------------------------------ the beetle
T = Matrix.Translation((0.0, 0.235, 0.21)) @ Matrix.Rotation(rad(-38), 4, "Z") @ Matrix.Scale(1.22, 4)


def egg(c, r, kind, nu=12, nv=6, u0=0.0, u1=2 * math.pi, v0=0.0, m=None, up=False):
    """An egg: centre, half-axes; the part of it between two angles about its long axis (Y)."""
    vs, fs = [], []
    whole = u1 - u0 > 6.28
    k = nu if whole else nu + 1
    for j in range(1, nv):
        b = math.pi * j / nv
        for i in range(k):
            a = u0 + (u1 - u0) * i / nu
            vs.append((r[0] * math.sin(b) * math.cos(a), -r[1] * math.cos(b), r[2] * math.sin(b) * math.sin(a)))
    p, q = len(vs), len(vs) + 1
    vs += [(0, -r[1], 0), (0, r[1], 0)]
    for i in range(nu):
        h = (i + 1) % k
        fs += [(p, i, h), (q, (nv - 2) * k + h, (nv - 2) * k + i)]
        fs += [(j * k + i, (j + 1) * k + i, (j + 1) * k + h, j * k + h) for j in range(nv - 2)]
    loc = [(v[0] / r[0], v[1] / r[1], v[2] / r[2]) for v in vs]
    m = Matrix.Translation(c) @ (m or Matrix())
    add(turned(T @ m, vs), fs, kind, loc)


egg((0, 0.06, 0.155), (0.135, 0.27, 0.105), "corps", 10, 6)
egg((0, -0.165, 0.165), (0.122, 0.105, 0.095), "corps", 10, 6)
egg((0, -0.280, 0.155), (0.098, 0.092, 0.080), "corps", 8, 5)
turned_ = lambda *ps: [T @ Vector(p) for p in ps]
for s in (-1, 1):
    m = Matrix.Rotation(rad(10 * s), 4, "Z") @ Matrix.Rotation(rad(10 * s), 4, "Y")   # its own wing cases, ajar
    egg((0.030 * s, 0.075, 0.158), (0.19, 0.29, 0.155), "elytre", 7, 9, 0.0 if s > 0 else math.pi / 2, math.pi / 2 if s > 0 else math.pi, m=m)
    # legs
    for y0, y1, y2 in ((-0.13, -0.24, -0.27), (0.0, 0.0, 0.03), (0.13, 0.22, 0.27)):
        a, b, c = turned_((0.07 * s, y0, 0.12), (0.195 * s, y1, 0.14), (0.225 * s, y2, 0.0))
        bar(a, b, (0.05, 0.05), (0.046, 0.046), "bras", ends=(False, True), cut=0.2)
        bar(b, c, (0.05, 0.05), (0.036, 0.036), "bras", ends=(True, False), cut=0.2)
        bar(c + Vector((0, 0, 0.022)), c, (0.066, 0.066), (0.076, 0.076), "bras", ends=(True, False), cut=0.2)
    # mandibles
    a, b, c = turned_((0.048 * s, -0.345, 0.115), (0.072 * s, -0.41, 0.095), (0.026 * s, -0.455, 0.08))
    bar(a, b, (0.03, 0.03), (0.028, 0.028), "bras", ends=(False, True))
    bar(b, c, (0.028, 0.028), (0.008, 0.01), "bras", ends=(True, False))
    # eyes: lit slits on the head
    q = [(0.032 * s, -0.372, 0.170), (0.086 * s, -0.336, 0.172), (0.080 * s, -0.326, 0.200), (0.036 * s, -0.358, 0.198)]
    add(turned_(*q), [(0, 1, 2, 3) if s > 0 else (3, 2, 1, 0)], "cyan")
    # wings, a leaf of thin metal each: root, edge ahead, tip, edge behind
    for lobe, (y, reach, wide) in enumerate(((0.0 if s < 0 else 0.14, 0.55 if s < 0 else 0.42, 0.10), (0.15 if s < 0 else 0.30, 0.42 if s < 0 else 0.33, 0.085))):
        k, top = 9 - 2 * lobe, []
        for i in range(k + 1):
            t = i / k
            c = 0.0 + 0.05 * lobe + y * t
            w = wide * math.sin(math.pi * min(1, 0.12 + 0.88 * t) ** 1.25) ** 0.75 + 0.010
            z = 0.215 - 0.02 * lobe + 0.05 * math.sin(t * 1.9)
            lean = 0.28 if s > 0 else 0.05                              # the right one leans to the camera
            top += [((0.09 + reach * t) * s, c - w * 0.8, z - w * lean), ((0.09 + reach * t) * s, c + w, z + w * lean)]
        fs = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(k)]
        fs = fs if s > 0 else [tuple(reversed(f)) for f in fs]
        loc = [(i // 2 / k, (i % 2) * 2 - 1, s) for i in range(2 * k + 2)]
        add(turned_(*top), fs, "aile", loc)                             # one skin, seen from both sides
a, b = turned_((0, -0.34, 0.135), (0, -0.405, 0.125))
bar(a, b, (0.075, 0.05), (0.06, 0.036), "corps", ends=(False, True))
add(turned_((-0.026, -0.4075, 0.119), (0.026, -0.4075, 0.119), (0.026, -0.4075, 0.133), (-0.026, -0.4075, 0.133)), [(0, 1, 2, 3)], "cyan")

# ------------------------------------------------------------------------------------------------ the object
bpy.ops.wm.read_factory_settings(use_empty=True)
import json
G_ = [[round(x, 4) for x in sum((VS[v] for v in FS[i]), Vector()) / len(FS[i])] for i, k in enumerate(KS) if KINDS[k] == "cyan"]
json.dump({"lueurs": G_, "kinds": KINDS, "bands": {str(k): v for k, v in BANDS.items()}}, open(os.path.join(OUT, "nid.json"), "w"))


def build(name, want):
    """One object of the faces whose matter is wanted, points shared within a piece, sharp at its steps."""
    fi = [i for i, k in enumerate(KS) if want(KINDS[k])]
    ids, vs, fs = {}, [], []
    for i in fi:
        for v in FS[i]:
            if v not in ids:
                ids[v] = len(vs)
                vs.append(VS[v])
        fs.append(tuple(ids[v] for v in FS[i]))
    me = bpy.data.meshes.new(name)
    me.from_pydata(vs, [], fs)
    loc = me.attributes.new("loc", "FLOAT_VECTOR", "CORNER")
    back = {b: a for a, b in ids.items()}
    turnloc = []
    for f, i in zip(me.polygons, fi):
        c = [LS[back[me.loops[l].vertex_index]] for l in f.loop_indices]
        if KINDS[KS[i]] in ("sombre", "rouille", "bandeau", "sol", "disque", "acier", "bras") and any(abs(p[1] - q[1]) > 4 for p in c for q in c):
            c = [(p[0], p[1] + (2 * math.pi if p[1] < 2 else 0), p[2]) for p in c]  # a turned piece closing on itself
        turnloc += [x for p in c for x in p]
    loc.data.foreach_set("vector", turnloc)
    for n, vals in (("kind", [KS[i] for i in fi]), ("piece", [SS[i] for i in fi])):
        me.attributes.new(n, "FLOAT", "FACE").data.foreach_set("value", [float(v) for v in vals])
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    for f in me.polygons:
        f.use_smooth = True
    me.set_sharp_from_angle(angle=rad(34))
    return o


corps = build("corps", lambda k: k not in ("cyan", "ambre"))
cyan = build("cyan_glow", lambda k: k == "cyan")
ambre = build("amber_glow", lambda k: k == "ambre")
tris = sum(len(f.vertices) - 2 for o in (corps, cyan, ambre) for f in o.data.polygons)
P_ = np.array([v.co[:] for o in (corps, cyan, ambre) for v in o.data.vertices])
print("TRIANGLES", tris, "RADIUS %.3f" % np.hypot(P_[:, 0], P_[:, 1]).max(), "HEIGHT %.3f" % P_[:, 2].max())


def paint(name, col, glow=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*col, 1)
    p.inputs["Roughness"].default_value, p.inputs["Metallic"].default_value = 0.65, 0.35
    if glow:
        p.inputs["Emission Color"].default_value, p.inputs["Emission Strength"].default_value = (*col, 1), glow
    return m


body = paint("meshy", (0.3, 0.3, 0.3))
corps.data.materials.append(body)
cyan.data.materials.append(paint("cyan_glow", (0.05, 0.9, 0.85), 0.8))      # as the other Z buildings'
ambre.data.materials.append(paint("amber_glow", (1.0, 0.42, 0.03), 0.8))

if BAKE:
    bpy.context.view_layer.objects.active = corps
    corps.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=rad(45), island_margin=0.0, area_weight=0.0, scale_to_bounds=False)   # wider, the rim's islands fold on themselves
    bpy.ops.object.mode_set(mode="OBJECT")
    uv, loc, kind = corps.data.uv_layers[0].data, corps.data.attributes["loc"].data, corps.data.attributes["kind"].data
    for f in corps.data.polygons:                                      # each wing case in one sheet: no seam where it is not drawn
        if KINDS[int(kind[f.index].value)] == "coque":
            for l in f.loop_indices:
                u, v, s = loc[l].vector
                uv[l].uv = (u * 2.6 + 5 * s, v * 1.75 + 20)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=0.0025)
    bpy.ops.object.mode_set(mode="OBJECT")
    sc = bpy.context.scene
    sc.render.engine, sc.cycles.samples, sc.cycles.use_denoising = "CYCLES", 1, False
    sc.render.bake.margin = 0
    N, L = body.node_tree.nodes, body.node_tree.links
    img = N.new("ShaderNodeTexImage")
    N.active = img
    em, out = N.new("ShaderNodeEmission"), N["Material Output"]
    L.new(em.outputs[0], out.inputs["Surface"])

    def attr(name, sock):
        n = N.new("ShaderNodeAttribute")
        n.attribute_name = name
        return n.outputs[sock]
    geo = N.new("ShaderNodeNewGeometry")
    # how near an edge: the rounded normal against the true one
    bev, dot = N.new("ShaderNodeBevel"), N.new("ShaderNodeVectorMath")
    bev.samples, bev.inputs["Radius"].default_value, dot.operation = 8, 0.014, "DOT_PRODUCT"
    L.new(bev.outputs[0], dot.inputs[0])
    L.new(geo.outputs["Normal"], dot.inputs[1])
    ao = N.new("ShaderNodeAmbientOcclusion")
    ao.samples, ao.inputs["Distance"].default_value = 16, 0.45
    mix = N.new("ShaderNodeCombineXYZ")
    for i, s in enumerate((attr("kind", "Fac"), attr("piece", "Fac"), dot.outputs["Value"])):
        L.new(s, mix.inputs[i])
    maps = {}
    for name, sock, spp in (("place", geo.outputs["Position"], 1), ("repere", attr("loc", "Vector"), 1), ("piece", mix.outputs[0], 3),
                            ("normale", geo.outputs["Normal"], 1), ("ombre", ao.outputs["AO"], 3)):
        im = bpy.data.images.new(name, BAKE, BAKE, alpha=True, float_buffer=True)
        im.generated_color = (0, 0, 0, 0)
        im.colorspace_settings.name = "Non-Color"
        img.image = im
        L.new(sock, em.inputs["Color"])
        sc.cycles.samples = spp
        bpy.ops.object.bake(type="EMIT", margin=0)
        a = np.empty(BAKE * BAKE * 4, np.float32)
        im.pixels.foreach_get(a)
        maps[name] = a.reshape(BAKE, BAKE, 4)
    np.savez(os.path.join(OUT, "nid-cartes.npz"), **{k: v[..., :3] for k, v in maps.items()}, plein=maps["place"][..., 3] > 0.5)
    for n in (em, img, geo, bev, dot, ao, mix):
        N.remove(n)
    L.new(N["Principled BSDF"].outputs[0], out.inputs["Surface"])
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "nid.blend"))
