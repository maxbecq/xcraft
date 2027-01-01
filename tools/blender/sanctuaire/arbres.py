"""The Sanctuaire's dead trees (backlog 690) as true volumes: every tree is a bundle of winding strands, each one running from a
branch's end or a broken rim down the trunk and out into a root that dives in the ground. The user's boards gave the shapes and
the matter; their perspective is not the game's.

blender -b --factory-startup -P arbres.py -- <name> <out folder> [finished paint .png]
Without paint: <name>-base.png, the volumes lit from the upper left at the game's angle, to be repainted, and -genre.png (red
the wood, green the earth). With it: the game's light mesh wearing it, <name>.glb and <name>-jeu.png.
In tiles: x east, y up, z south, as in the game.
"""
import math, os, random, sys
import bpy, bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

NAME, OUT, PAINT = (sys.argv[sys.argv.index('--') + 1:] + [''])[:3]
SIN, COS, R2 = math.sin(math.radians(35)), math.cos(math.radians(35)), math.sqrt(2)
PX, W, H = 190, 1448, 1086
rnd = random.Random(690)
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
def B(v): return Vector((v[0], -v[2], v[1]))
def S(u, y, d):
    """A place by the screen: u to the right, y up, d toward the camera along the ground (tiles)."""
    return Vector(((u + d) / R2, y, (d - u) / R2))

def spline(p, n):
    out = []
    for i in range(len(p) - 1):
        a, b, c, d = p[max(i - 1, 0)], p[i], p[i + 1], p[min(i + 2, len(p) - 1)]
        for k in range(n):
            t = k / n; out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [p[-1]]
bms = {'ecorce': bmesh.new(), 'bois': bmesh.new(), 'brule': bmesh.new(), 'pierre': bmesh.new()}
def tube(path, radii, kind='ecorce', sides=10, n=6, flat=1.0, cut=False):
    """A limb through its points, a radius at each; `cut`: its first end broken slantwise."""
    bm = bms[kind]; p = spline([Vector(v) for v in path], n); r = np.interp(np.linspace(0, len(radii) - 1, len(p)), range(len(radii)), radii)
    rings = []; e = None
    for i, c in enumerate(p):
        d = (p[min(i + 1, len(p) - 1)] - p[max(i - 1, 0)]).normalized()
        e = (e - d * e.dot(d)).normalized() if e else d.cross(Vector((0.31, 0.2, 0.93))).normalized()
        f = d.cross(e); ring = []
        for k in range(sides):
            q = 2 * math.pi * k / sides; v = c + (e * math.cos(q) + f * math.sin(q) * flat) * r[i] * (1 + 0.1 * math.sin(3 * q + i * 0.5))
            if cut and i == 0: v = v - d * r[0] * rnd.uniform(-0.3, 1.3)
            ring.append(bm.verts.new(B(v)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for k in range(sides): bm.faces.new((a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
def splinter(foot, tip, r, kind='bois'): tube([foot, foot.lerp(tip, 0.5), tip], [r, r * 0.7, 0.012], kind, 5, 2, 0.5)
def twigs(path, r):
    tube(path, [r, r * 0.6, 0.02], sides=7, n=5)

EARTH = {'souche': (2.75, 2.65, 0.13), 'fendu': (2.15, 2.05, 0.14), 'sec': (1.35, 1.3, 0.1), 'penche': (2.05, 2.0, 0.13), 'muret': (1.5, 2.75, 0.07)}[NAME]
def soil(x, z): return 0.02 + EARTH[2] * max(0, 1 - math.hypot(x / EARTH[0], z / EARTH[1])) ** 0.8
def root(start, a, r, reach, bend=0.0, steps=5):
    """A root from `start` on toward the angle `a` (from the camera's near side, to the right), winding, thinning all along
    and going under little by little: its end is never seen. Its points and radii, to follow a strand's."""
    pts, rad = [], []; p = Vector((start[0], 0, start[2]))
    for k in range(1, steps + 1):
        t = k / steps; a += bend * (1 if k % 2 else -0.7); p = p + S(math.sin(a), 0, math.cos(a)) * (reach / steps); w = r * (1 - t) ** 0.7 + 0.015
        pts.append(Vector((p.x, soil(p.x, p.z) + w * (0.6 - 1.7 * t ** 1.8) - 0.05 * t ** 2, p.z))); rad.append(w)
    return pts, rad

if NAME == 'souche':
    # one torn wall all round, thick, its crest uneven, three tall splinters; a few broad roots of every size
    M = 120; feet = [(-2.55, 0.3, 1.5), (-1.72, 0.22, 1.25), (-1.08, 0.4, 1.75), (-0.42, 0.22, 1.3), (0.2, 0.44, 1.6), (0.95, 0.24, 1.25), (1.6, 0.38, 1.8), (2.5, 0.24, 1.3)]
    turn = lambda a, b: abs((a - b + math.pi) % (2 * math.pi) - math.pi)
    spikes = ((-2.35, 1.0, 0.5, 0.2), (2.75, 0.42, 0.3, 0.24), (1.7, 0.3, 0.16, 0.3), (-1.0, 0.18, 0.2, 0.14))  # where, how tall, its slope either side
    jag = [rnd.uniform(-0.05, 0.05) for _ in range(M)]
    def crest(a):
        h = 0.86 - 0.2 * math.cos(a) + 0.05 * math.sin(3 * a + 1) + 0.035 * math.sin(7 * a)
        for c, tall, w0, w1 in spikes: d = (a - c + math.pi) % (2 * math.pi) - math.pi; h += tall * max(0, 1 - abs(d) / (w0 if d < 0 else w1)) ** 1.25
        return h
    wall = bms['ecorce']; raw = bms['bois']; rows = []
    for k in range(M):
        a = 2 * math.pi * k / M; h = crest(a) + jag[k] * (1 + (crest(a) > 1)); foot = sum(w * max(0, 1 - turn(a, c) / 0.42) ** 1.5 for c, w, _ in feet)
        grain = 0.03 * math.sin(17 * a) + 0.022 * math.sin(29 * a + 1); col = []
        for t in (-0.15, 0.06, 0.2, 0.4, 0.65, 0.88, 1.0):
            y = h * t; low = max(0, 1 - max(y, 0) / 0.75); col.append(S(math.sin(a), 0, math.cos(a)) * (0.98 + low ** 2 * (0.22 + 1.5 * foot) + grain + 0.03 * math.sin(a * 11 + y * 4)) + Vector((0, y, 0)))
        thin = 0.1 + 0.13 * min(1, 0.85 / h)
        for t, back in ((0.97, thin), (0.6, 0.24), (0.2, 0.28), (-0.15, 0.3)): col.append(S(math.sin(a), 0, math.cos(a)) * (0.98 + grain * (0.4 if t > 0.9 else 1.6) - back) + Vector((0, h * t, 0)))
        rows.append(col)
    for bm, part in ((wall, range(11)), (raw, range(5, 8))):
        v = [[bm.verts.new(B(c[q])) for q in part] for c in rows]; n = len(part)
        for k in range(M):
            a, b = v[k], v[(k + 1) % M]
            for q in range(n if n == 11 else n - 1): bm.faces.new((a[q], b[q], b[(q + 1) % n], a[(q + 1) % n]))
    for a, w, reach in feet:
        st = S(math.sin(a) * 1.16, 0, math.cos(a) * 1.16); pts, rad = root(st, a, w * 0.92, reach, rnd.choice((-1, 1)) * rnd.uniform(0.3, 0.5), 7)
        tube([S(math.sin(a) * 0.98, 0.66, math.cos(a) * 0.98), st + Vector((0, 0.36, 0))] + pts, [w * 0.5, w * 0.95] + rad)
        if w > 0.28: f = pts[1]; side = rnd.choice((-1, 1)); q, d = root(f, a + side * 0.75, w * 0.5, reach * 0.55, -side * 0.15, 4); tube([pts[0], f] + q, [w * 0.5, w * 0.52] + d)
    tube([(0, -0.1, 0), (0, 0.06, 0), (0, 0.16, 0)], [0.8, 0.82, 0.84], 'brule', 20, 2)
elif NAME == 'fendu':
    # one foot, two halves thrown apart along the screen, one a little nearer: bark outside, inside the wood torn in long fibres
    for side, near, top, lean in ((-1, 0.14, 4.1, 1.2), (1, -0.16, 3.35, 1.3)):
        axis = lambda t: S(side * (0.2 + lean * max(0, t - 0.34) ** 1.05 * 1.35 + 0.11 * math.sin(t * 8.5 + side)), t * top, near * (0.4 + t))
        for k in range(5):  # the strands wind round the outer half only
            path, rad = [], []; a0 = (k - 2) * 0.62
            for t in (1, 0.84, 0.68, 0.52, 0.38, 0.24):
                q = a0 * (1.05 - 0.15 * t) + (0.5 - t) * 1.9 * side; w = 0.52 * (1.2 - 0.9 * t)
                c = axis(t); path.append(c + S(side * math.cos(q) * w, 0, math.sin(q) * w)); rad.append(0.24 * (1.3 - 0.86 * t) * rnd.uniform(0.88, 1.15))
            a = math.atan2(side * math.cos(a0), math.sin(a0) + near) + rnd.uniform(-0.12, 0.12); big = rnd.choice((0.2, 0.26, 0.31)); st = S(math.sin(a) * 0.62, 0, math.cos(a) * 0.62)
            pts, rr = root(st, a, big, rnd.uniform(0.9, 1.5), rnd.choice((-1, 1)) * rnd.uniform(0.15, 0.35))
            tube(path + [S(math.sin(a) * 0.52, 0.5, math.cos(a) * 0.52)] + pts, rad + [0.3] + rr, cut=True)
        # the torn heart: fibres side by side, each let go at its own height, some hanging out into the split
        wide = lambda t: 0.33 * (1.12 - 0.72 * t)
        for k in range(9):
            d = (k / 8 * 2 - 1) * 0.82; up = rnd.uniform(0.72, 1.0) if k % 3 else rnd.uniform(0.97, 1.06); out = rnd.uniform(0.0, 0.07); low = rnd.uniform(0.24, 0.3)
            ts = np.linspace(up, low, 7); tip = rnd.uniform(0.05, 0.2)
            tube([axis(t) + S(-side * (out + 0.05 * math.sin(t * 9 + k) + (tip if i == 0 else 0)), 0.0, d * wide(t) + 0.02 * math.sin(t * 13 + k * 2)) for i, t in enumerate(ts)], [0.014, 0.045, 0.062, 0.07, 0.075, 0.08, 0.05], 'bois', 6, 4)
        for _ in range(7):
            t = rnd.uniform(0.42, 0.85); d = rnd.uniform(-0.8, 0.8); long = rnd.uniform(0.09, 0.17)
            tube([axis(t + long) + S(-side * rnd.uniform(0.16, 0.3), 0.05, d * wide(t) * 1.05), axis(t + long * 0.5) + S(-side * 0.13, 0, d * wide(t)), axis(t - 0.05) + S(-side * 0.05, 0, d * wide(t))], [0.012, 0.035, 0.055], 'bois', 5, 4, 0.6)
        # what the lightning burnt, along both edges between bark and wood
        for d in (-1, 1): tube([axis(t) + S(-side * (0.015 + 0.03 * math.sin(t * 15 + d)), 0.02, d * (wide(t) + 0.035 + 0.03 * math.sin(t * 11 + d))) for t in np.linspace(0.99, 0.27, 8)], [0.03, 0.05, 0.065, 0.07, 0.08, 0.075, 0.08, 0.05], 'brule', 7, 4)
        e = axis(0.93)
        twigs([e, e + S(side * 0.35, 0.42, 0.05), e + S(side * 0.95, 0.62 if side > 0 else 0.85, -0.1)], 0.13)
        twigs([e + S(side * 0.35, 0.42, 0.05), e + S(side * 0.45, 0.8, 0.15), e + S(side * 0.38, 1.1, 0.2)], 0.07)
        twigs([e + S(side * 0.6, 0.52, 0), e + S(side * 0.95, 0.42, 0.15), e + S(side * 1.25, 0.5, 0.2)], 0.055)
        e = axis(0.6); twigs([e + S(side * 0.2, 0, 0.1), e + S(side * 0.45, 0.12, 0.2), e + S(side * 0.6, 0.32, 0.22)], 0.06)
elif NAME == 'sec':
    # a tall bare pole of strands wound tight, its head snapped off, three broken stubs of branches
    N, top = 7, 5.1
    sway = lambda y: S(0.1 * math.sin(y * 1.1), y, 0.06 * math.sin(y * 1.7 + 1))
    for k in range(N):
        a0 = 2 * math.pi * k / N; path, rad = [], []; end = top - rnd.uniform(0, 0.75)
        for t in np.linspace(1, 0.1, 9):
            y = end * t; w = 0.11 + 0.13 * (1 - t) ** 1.5; q = a0 + y * 0.95; path.append(sway(y) + Vector((math.sin(q) * w, 0, math.cos(q) * w))); rad.append((0.08 + 0.06 * (1 - t)) * rnd.uniform(0.9, 1.15))
        a = a0 + 0.35 + rnd.uniform(-0.15, 0.15); out = Vector((math.sin(a), 0, math.cos(a))); big = (0.19, 0.13, 0.22, 0.15, 0.2, 0.12, 0.17)[k]; path.append(out * 0.36 + Vector((0, 0.3, 0))); rad.append(big * 1.05)
        pts, rr = root(out * 0.42, a - math.pi / 4, big, rnd.uniform(0.55, 0.95), rnd.choice((-1, 1)) * rnd.uniform(0.15, 0.35)); path += pts; rad += rr
        tube(path, rad, cut=True, n=5)
        splinter(sway(end - 0.25) + Vector((math.sin(a0 + end * 0.95) * 0.11, 0, math.cos(a0 + end * 0.95) * 0.11)), sway(end + rnd.uniform(0.1, 0.35)) + Vector((math.sin(a0 + end) * 0.09, 0, math.cos(a0 + end) * 0.09)), 0.075)
    for side, y, out, up, d, r in ((-1, 3.15, 1.0, 1.05, 0.3, 0.15), (1, 3.05, 0.85, 0.75, 0.2, 0.125), (-1, 4.15, 0.5, 0.42, -0.25, 0.1)):
        tip = sway(y) + S(side * out, up, d); knee = sway(y) + S(side * out * 0.72, up * 0.5, d * 0.8)
        tube([tip, knee, sway(y) + S(side * out * 0.35, up * 0.22, d * 0.4), sway(y - 0.25), sway(y - 0.8) + S(0.06 * side, 0, 0.12)], [r * 0.62, r * 0.85, r, r * 1.1, r * 0.6], cut=True)
        for _ in range(3): j = S(rnd.uniform(-0.05, 0.05), 0, rnd.uniform(-0.05, 0.05)); splinter(tip + j - S(side * 0.04, 0.1, 0), tip + j + S(side * 0.05, rnd.uniform(0.1, 0.24), 0), r * 0.38)
elif NAME == 'penche':
    # thrown down by its own weight: a trunk nearly lying, one limb standing up from it, the foot still holding all round
    fell = [S(-0.1, 0.25, 0), S(0.35, 0.8, -0.05), S(1.1, 1.18, -0.15), S(2.1, 1.22, -0.3), S(3.1, 1.5, -0.45), S(3.85, 1.58, -0.55)]
    rise = [S(-0.15, 0.25, 0.1), S(-0.1, 1.05, 0.2), S(0.2, 1.75, 0.2), S(0.6, 2.3, 0.15), S(0.68, 2.65, 0.15)]
    for base, n, w, r, tw in ((fell, 6, 0.3, 0.2, 0.55), (rise, 4, 0.2, 0.17, 0.6)):
        for k in range(n):
            a0 = 2 * math.pi * k / n; path, rad = [], []
            for i in range(len(base) - 1, 0, -1):
                t = i / (len(base) - 1); d = (base[i] - base[i - 1]).normalized(); e = d.cross(Vector((0, 1, 0.01))).normalized(); f = d.cross(e); q = a0 + i * tw; g = w * (1.15 - 0.95 * t)
                path.append(base[i] + e * math.cos(q) * g + f * math.sin(q) * g); rad.append(r * (1.2 - 0.85 * t) * rnd.uniform(0.9, 1.12))
            tube(path + [base[0] + S(math.cos(a0) * 0.3, -0.05, math.sin(a0) * 0.3)], rad + [r * 1.2])
    for a, w, reach in ((-2.9, 0.2, 1.0), (-2.2, 0.27, 1.5), (-1.55, 0.17, 1.1), (-1.0, 0.3, 1.35), (-0.45, 0.19, 0.9), (0.05, 0.27, 1.2), (0.7, 0.2, 1.05), (1.35, 0.25, 1.2), (2.2, 0.2, 1.2)):
        P = lambda rr, y: S(-0.05 + math.sin(a) * rr, y, math.cos(a) * rr); pts, rr = root(P(0.5, 0), a, w, reach, rnd.choice((-1, 1)) * rnd.uniform(0.18, 0.35))
        tube([P(0.1, 0.85), P(0.3, 0.55), P(0.5, 0.28)] + pts, [w * 0.7, w * 0.95, w * 1.05] + rr)
    twigs([rise[-2], S(0.95, 2.6, 0.25), S(1.4, 2.8, 0.3), S(1.6, 3.1, 0.35)], 0.13); twigs([rise[-1], S(0.6, 3.0, 0.1), S(0.35, 3.35, 0.05)], 0.12); twigs([S(1.05, 2.64, 0.25), S(1.4, 2.6, 0.45), S(1.7, 2.7, 0.55)], 0.06)
    twigs([fell[-1], S(4.25, 1.85, -0.6), S(4.65, 1.95, -0.6)], 0.11); twigs([S(4.1, 1.72, -0.58), S(4.4, 1.55, -0.45), S(4.7, 1.6, -0.35)], 0.055)
    twigs([fell[-2], S(3.3, 2.0, -0.5), S(3.15, 2.45, -0.55)], 0.12); twigs([S(3.3, 1.95, -0.5), S(3.65, 2.3, -0.5), S(3.8, 2.7, -0.45)], 0.08)
elif NAME == 'muret':
    # a stretch of low wall square to the map (along z), a tree astride it, its roots down both faces
    z = -2.25
    for long, high, off in ((0.8, 0.66, 0.02), (0.84, 0.7, -0.02), (0.95, 0.6, 0.03), (0.78, 0.68, -0.01), (0.86, 0.64, 0.02)):
        bm = bms['pierre']; c = [bm.verts.new(B((off + x * 0.31 + rnd.uniform(-0.015, 0.015), (high if y else -0.12) + rnd.uniform(-0.015, 0.015), z + (long if e else 0) + rnd.uniform(-0.01, 0.01)))) for x in (-1, 1) for y in (0, 1) for e in (0, 1)]
        for f in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)): bm.faces.new([c[q] for q in f])
        z += long + 0.075
    axis = [S(0, 0.62, 0), S(-0.12, 1.15, 0.05), S(0.12, 1.7, 0.08), S(0.2, 2.2, 0), S(0.02, 2.7, -0.05), S(0.05, 3.0, -0.05)]
    for k in range(6):
        a0 = 2 * math.pi * k / 6; path, rad = [], []
        for i in range(5, 0, -1): q = a0 + i * 0.75; g = 0.3 - 0.04 * i; path.append(axis[i] + S(math.cos(q) * g, 0, math.sin(q) * g)); rad.append((0.25 - 0.026 * i) * rnd.uniform(0.9, 1.1))
        # over the wall's edge, down its face, out on the ground: to each side, or along its top first
        side = 1 if k % 2 else -1; zz = (k // 2 - 1) * 0.62 + rnd.uniform(-0.1, 0.1); big = (0.2, 0.14, 0.17, 0.2, 0.13, 0.17)[k]
        path += [Vector((side * 0.16, 0.82, zz * 0.5)), Vector((side * 0.36, 0.62, zz * 0.85)), Vector((side * 0.5, 0.28, zz * 1.15))]; rad += [0.2, big, big]
        pts, rr = root(path[-1], math.atan2(side, zz * 0.9 + 0.01) - math.pi / 4, big * 0.9, rnd.uniform(0.7, 1.05), rnd.choice((-1, 1)) * rnd.uniform(0.15, 0.3)); path += pts; rad += rr
        tube(path, rad)
    for side, z1, drop in ((1, 1.25, 1.6), (-1, 1.15, 1.35), (1, -1.2, -1.45), (-1, -1.3, -1.6), (1, 0.75, 0.95), (1, -0.55, -0.7)):  # slimmer ones, astride the top
        tube([Vector((0, 1.05, z1 * 0.1)), Vector((side * 0.1, 0.8, z1 * 0.45)), Vector((side * 0.22, 0.7, z1 * 0.8)), Vector((side * 0.38, 0.58, z1)), Vector((side * 0.46, 0.24, (z1 + drop) / 2)), *(q := root((side * 0.48, 0, (z1 + drop) / 2), math.atan2(side, (drop - z1) * 1.5) - math.pi / 4, 0.09, 0.75, 0.25))[0]], [0.16, 0.13, 0.11, 0.1, 0.09, *q[1]], n=5)
    twigs([axis[2], S(-0.5, 2.1, 0.1), S(-1.0, 2.15, 0.15), S(-1.5, 2.2, 0.2), S(-1.95, 2.55, 0.25), S(-2.45, 2.6, 0.3)], 0.2); twigs([S(-1.45, 2.18, 0.2), S(-1.7, 2.6, 0.1), S(-1.75, 3.0, 0.05)], 0.07); twigs([S(-1.7, 2.35, 0.2), S(-2.05, 2.25, 0.35), S(-2.25, 2.05, 0.4)], 0.06)
    twigs([axis[2], S(0.7, 1.95, 0), S(1.25, 1.95, -0.05), S(1.8, 2.25, -0.1), S(2.3, 2.2, -0.1), S(2.75, 2.5, -0.1)], 0.19); twigs([S(1.6, 2.15, -0.08), S(1.85, 2.6, -0.2), S(2.25, 2.95, -0.25)], 0.08)
    twigs([axis[4], S(-0.2, 3.05, 0), S(-0.55, 3.35, 0.05), S(-0.6, 3.75, 0.05)], 0.16); twigs([S(-0.45, 3.25, 0.05), S(-0.8, 3.3, 0.15), S(-1.05, 3.45, 0.2)], 0.06)
    twigs([axis[4], S(0.35, 3.1, -0.05), S(0.55, 3.45, -0.1), S(0.5, 3.85, -0.1)], 0.16); twigs([S(0.5, 3.35, -0.1), S(0.85, 3.5, -0.15), S(1.05, 3.8, -0.15)], 0.07)

# --- one skin over the bundle; each facet keeps its matter
parts = []
for kind, bm in bms.items():
    if not bm.verts: continue
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    parts.append((kind, BVHTree.FromBMesh(bm))); me = bpy.data.meshes.new(kind); bm.to_mesh(me); bpy.context.collection.objects.link(bpy.data.objects.new(kind, me))
for o in bpy.data.objects: o.select_set(True)
bpy.context.view_layer.objects.active = bpy.data.objects[0]; bpy.ops.object.join(); skin = bpy.context.view_layer.objects.active; skin.name = 'arbre'
m = skin.modifiers.new('peau', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = 0.028
m = skin.modifiers.new('lisse', 'SMOOTH'); m.factor = 0.5; m.iterations = 2
if PAINT:
    bpy.context.view_layer.update(); n = len(skin.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.polygons)
    m = skin.modifiers.new('leger', 'DECIMATE'); m.ratio = min(1, 1500 / (2 * n))
bpy.ops.object.modifier_apply(modifier='peau'); bpy.ops.object.modifier_apply(modifier='lisse')
if PAINT: bpy.ops.object.modifier_apply(modifier='leger')
def seen(v):
    x, y, z = v.x, v.z, -v.y
    return (x - z) / R2, -(x + z) / R2 * SIN + y * COS
box = [seen(v.co) for v in skin.data.vertices]
cu, cv = (min(p[0] for p in box) + max(p[0] for p in box)) / 2, (min(p[1] for p in box) + max(p[1] for p in box)) / 2
ORG = (W / 2 - cu * PX, H / 2 + cv * PX)

# --- the earth it stands in: a low uneven swell, higher round the stump
N = 9 if PAINT else 60; a, b, tall = EARTH; gm = bmesh.new(); grid = {}
for j in range(N + 1):
    for i in range(N + 1):
        x, z = (2 * i / N - 1) * a * 1.2, (2 * j / N - 1) * b * 1.2
        grid[i, j] = gm.verts.new(B((x, soil(x, z), z)))
for j in range(N):
    for i in range(N): gm.faces.new([grid[q] for q in ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j))])
me = bpy.data.meshes.new('terre'); gm.to_mesh(me); earth = bpy.data.objects.new('terre', me); bpy.context.collection.objects.link(earth)

if PAINT:
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from peinture import as_lit
    img = bpy.data.images.load(os.path.abspath(PAINT)); px = np.empty(W * H * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(H, W, 4)
    ys, xs = np.nonzero(px[..., 3] > 0); x0, x1, y0, y1 = max(0, xs.min() - 6), min(W, xs.max() + 7), max(0, ys.min() - 6), min(H, ys.max() + 7)
    px = px[y0:y1, x0:x1].copy(); px[..., :3] = as_lit(px[..., :3].reshape(-1, 3)).reshape(px[..., :3].shape)
    out = bpy.data.images.new(NAME + '-jeu', x1 - x0, y1 - y0, alpha=True); out.alpha_mode = 'CHANNEL_PACKED'
    out.pixels.foreach_set(px.ravel()); out.filepath_raw = os.path.join(os.path.abspath(OUT), NAME + '-jeu.png'); out.file_format = 'PNG'; out.save()
    eye = Vector((COS / R2, -COS / R2, SIN)); total = []
    for o, name in ((skin, 'bois'), (earth, 'terre')):
        bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update()
        if name == 'bois':
            bmesh.ops.triangulate(bm, faces=bm.faces); tree = BVHTree.FromBMesh(bm); gone = []
            for f in bm.faces:
                if f.normal.dot(eye) < 0: gone.append(f); continue
                v = [q.co for q in f.verts]; spots = [v[0] * (1 - s) + (v[1] * (1 - t) + v[2] * t) * s for s in (0.05, 0.3, 0.55, 0.8, 0.98) for t in (0.02, 0.25, 0.5, 0.75, 0.98)]
                if all(tree.ray_cast(p + eye * 0.004, eye)[0] is not None for p in spots): gone.append(f)
            bmesh.ops.delete(bm, geom=gone, context='FACES')
        else:  # the earth cut at its paint's edge: past it the sheet holds another tree
            for n, c in (((1, 1, 0), (x1 - ORG[0]) / PX), ((-1, -1, 0), (ORG[0] - x0) / PX), ((-SIN, SIN, R2 * COS), (y1 - H + ORG[1]) / PX), ((SIN, -SIN, -R2 * COS), (H - ORG[1] - y0) / PX)):
                n = Vector(n) / R2; bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=n * c / n.length_squared, plane_no=n, clear_outer=True)
        bmesh.ops.triangulate(bm, faces=bm.faces); total.append(len(bm.faces)); me = bpy.data.meshes.new(name); bm.to_mesh(me)
        uv = me.uv_layers.new(name='UVMap')
        for k, l in enumerate(me.loops):
            u, v = seen(me.vertices[l.vertex_index].co); uv.data[k].uv = ((ORG[0] + PX * u - x0) / (x1 - x0), (H - ORG[1] + PX * v - y0) / (y1 - y0))
        mat = bpy.data.materials.new(name); mat.use_nodes = True; t = mat.node_tree; t.nodes.clear()
        i, e, q = t.nodes.new('ShaderNodeTexImage'), t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeOutputMaterial')
        i.image = out; i.extension = 'EXTEND'; t.links.new(i.outputs[0], e.inputs[0]); t.links.new(e.outputs[0], q.inputs[0])
        me.materials.append(mat); bpy.context.collection.objects.link(bpy.data.objects.new('jeu-' + name, me))
    tops = max(v.co.z for v in skin.data.vertices); bpy.data.objects.remove(skin); bpy.data.objects.remove(earth)
    for o in bpy.data.objects: o.name = o.name.replace('jeu-', '')
    print(f'{NAME}: {total} triangles (bois, terre), haut {tops:.2f}, peinture {x1 - x0}x{y1 - y0}')
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.abspath(OUT), NAME + '.blend'))
    bpy.ops.export_scene.gltf(filepath=os.path.join(os.path.abspath(OUT), NAME + '.glb'), export_format='GLB', export_normals=False, export_yup=True)
    sys.exit()

# --- the base to repaint, lit from the upper left
def plain(name, c):
    m = bpy.data.materials.new(name); m.use_nodes = True; p = m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value = (*c, 1); p.inputs['Roughness'].default_value = 1; return m
TINT = {'ecorce': (0.17, 0.105, 0.065), 'bois': (0.5, 0.33, 0.19), 'brule': (0.012, 0.009, 0.008), 'pierre': (0.15, 0.22, 0.21)}
skin.data.materials.clear()
for kind, _ in parts: skin.data.materials.append(plain(kind, TINT[kind]))
for f in skin.data.polygons:
    f.use_smooth = True; f.material_index = min(range(len(parts)), key=lambda k: (parts[k][1].find_nearest(f.center)[3] or 0) - (0.012 if parts[k][0] != 'ecorce' else 0))
for f in earth.data.polygons: f.use_smooth = True
earth.data.materials.append(plain('terre', (0.035, 0.06, 0.015)))
sc = bpy.context.scene; cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); bpy.context.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = W / PX; d, s = R2 * cu, -R2 * cv / SIN
cam.location = Vector(((s + d) / 2, -(s - d) / 2, 0)) + Vector((COS / R2, -COS / R2, SIN)) * 40; cam.rotation_euler = (math.radians(55), 0, math.radians(45))
sun = bpy.data.objects.new('soleil', bpy.data.lights.new('soleil', 'SUN')); bpy.context.collection.objects.link(sun); sun.data.energy = 3.6; sun.data.angle = math.radians(8)
sun.rotation_euler = (-B((-0.55, 1.5, 0.75))).to_track_quat('-Z', 'Y').to_euler()
sc.world = bpy.data.worlds.new('ciel'); sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.35, 0.37, 0.4, 1)
sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; sc.cycles.use_denoising = True; sc.cycles.device = 'CPU'
sc.render.resolution_x, sc.render.resolution_y = W, H; sc.render.film_transparent = True; sc.view_settings.view_transform = 'Standard'
def shoot(tag): sc.render.filepath = os.path.join(os.path.abspath(OUT), f'{NAME}-{tag}.png'); bpy.ops.render.render(write_still=True)
shoot('base')
for o, c in ((skin, (1, 0, 0, 1)), (earth, (0, 1, 0, 1))):
    m = bpy.data.materials.new('genre'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); e, q = t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeOutputMaterial'); e.inputs[0].default_value = c; t.links.new(e.outputs[0], q.inputs[0])
    for k in range(len(o.data.materials)): o.data.materials[k] = m
sc.cycles.samples = 8; sc.cycles.use_denoising = False; shoot('genre')
import json; json.dump([*ORG, PX, *EARTH[:2]], open(os.path.join(OUT, NAME + '.json'), 'w'))
print(f'{NAME}: {len(skin.data.polygons)} facettes, haut {max(v.co.z for v in skin.data.vertices):.2f}, large {max(p[0] for p in box) - min(p[0] for p in box):.2f}')
