"""The Grande alchimisterie, every volume and pipe made again to its board (track B, sources-3d/2d/grandealchimisterie-meshy)
at the measures of the Rodin model it takes the place of (the user, 25/12: « refaire précisément tous les volumes et
tuyauteries »). Each pipe starts on a flange and ends on a flange.

  blender -b --factory-startup -P tools/blender/humains/grandealchimisterie.py -- <out, without extension> [samples]
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Building, V, cook, step  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
b = Building()
DOME = (-0.04, 0, -0.05)

# ground: a low terrace, the boiler's step, a chamfered block under each tank
b.block(-0.98, 0.98, -1.06, 0.88, [(0, 0), (0.09, 0), (0.105, 0.015)], cut=0.10)
b.block(-0.36, 0.28, 0.70, 1.10, [(0, 0), (0.115, 0), (0.13, 0.015)], cut=0.06)
TANKS = [(-0.92, 0.77, 0.275), (0.98, 0.41, 0.25), (0.98, -0.65, 0.25), (-1.00, -0.65, 0.25)]
for x, z, r in TANKS:
    e = r + 0.065
    x0, x1 = max(x - e, -1.30), min(x + e, 1.30)
    b.block(x0, x1, z - e, min(z + e, 1.10), [(0, 0), (0.115, 0), (0.12, 0.04), (0.175, 0.045)], cut=0.09)

# walls: a square tower with a slight batter, cut corners, its blue course; corner bastions and a buttress on each side
def tower(y, k):
    x, f, a, c = 0.80 + 0.05 * k, 0.70 + 0.05 * k, -1.00 - 0.05 * k, 0.24
    return [V(x, y, a + c), V(x, y, f - c), V(x - c, y, f), V(-x + c, y, f), V(-x, y, f - c), V(-x, y, a + c), V(-x + c, y, a), V(x - c, y, a)]
up = lambda y: 1 - (y - 0.1) / 1.05
b.loft([tower(y, up(y) + k) for y, k in ((0.1, 0), (0.76, 0), (0.885, 0), (1.15, 0))], ['pierre', 'bleu', 'pierre'], 'pierre')

def buttress(x, z, wx, wz, top, out):
    """out: the way it leans from, the foot further out than the head."""
    d = V(out[0], 0, out[1])
    def ring(y, k, grow=0.0):
        c, hx, hz = V(x, y, z) + d * k, wx / 2 + grow, wz / 2 + grow
        return [c + V(hx, 0, -hz), c + V(hx, 0, hz), c + V(-hx, 0, hz), c + V(-hx, 0, -hz)]
    lean = lambda y: 0.075 * (1 - y / top)
    # the blue course flush with the stone, so that it ends with the buttress and turns with it
    rows = [(0.1, 0), (0.34, -0.012), (0.76, -0.012), (0.885, -0.012), (top - 0.05, -0.012), (top, -0.045)]
    b.loft([ring(y, lean(y), g) for y, g in rows], ['pierre'] * 2 + ['bleu'] + ['pierre'] * 2, 'pierre')
for sx in (1, -1):
    b_top = 1.10  # the corner ones reach into the wall past its edges: no gap beside them
    buttress(sx * 0.68, 0.565, 0.25, 0.25, b_top, (sx * 0.7, 0.7))
    buttress(sx * 0.68, -0.865, 0.25, 0.25, b_top, (sx * 0.7, -0.7))
    buttress(sx * 0.80, -0.13, 0.13, 0.20, 1.17, (sx, 0))

# the round storey: cornice, parapet, blue slates sloping up to the dome's stone seat
b.lathe((0, 0, -0.15), [(0.775, 1.10), (0.785, 1.20), (0.835, 1.215), (0.835, 1.275), (0.79, 1.28), (0.585, 1.36)], 24,
        ['pierre'] * 4 + ['bleu'], squash=(1, 1.085))
b.lathe(DOME, [(0.60, 1.33), (0.595, 1.415), (0.53, 1.42)], 20, 'pierre')

# the dome: glass between a gold foot, a belt and a crown; its eight ribs painted
glass = [(0.505, 1.485), (0.545, 1.60), (0.56, 1.72), (0.552, 1.82)]
high = [(0.543, 1.86), (0.50, 1.965), (0.42, 2.06), (0.31, 2.13), (0.17, 2.175)]
b.lathe(DOME, [(0.545, 1.42), (0.545, 1.475), (0.505, 1.485), *glass[1:], (0.575, 1.825), (0.572, 1.856), *high, (0.15, 2.205), (0.085, 2.225)], 18,
        ['or', 'or'] + ['verre'] * 3 + ['or'] * 3 + ['verre'] * 4 + ['or'] * 2)
# the finial and its crystal, held by its stem
b.lathe(DOME, [(0.085, 2.225), (0.07, 2.27), (0.045, 2.285), (0.045, 2.33), (0.066, 2.352), (0.03, 2.375), (0.022, 2.50), (0.034, 2.52), (0, 2.525)], 8, 'or')
b.lathe(DOME, [(0.012, 2.518), (0.05, 2.565), (0.02, 2.62), (0.03, 2.65), (0, 2.94)], 6, 'cyan')

# tanks: stone ring, gold foot, glass, gold neck; its belt and its six ribs painted, a gauge pipe from the neck back to the foot
NECK = 0.775
for n, (x, z, r) in enumerate(TANKS):
    b.lathe((x, 0, z), [(1.12 * r, 0.17), (1.12 * r, 0.205), (1.07 * r, 0.25), (r, 0.42), (0.98 * r, 0.545), (0.82 * r, 0.625), (0.44 * r, 0.68),
                         (0.27 * r, 0.735), (0.27 * r, NECK)], 10,
            ['pierre', 'or', 'verre', 'verre', 'verre', 'verre', 'or', 'or'])
    a = [math.pi * 0.25, -math.pi * 0.12, math.pi * 0.12, math.pi * 0.95][n]
    d = V(math.cos(a), 0, math.sin(a))
    c = V(x, 0, z)
    far = r + 0.075
    b.pipe([c + d * 0.36 * r + V(0, 0.705, 0), c + d * far + V(0, 0.705, 0), c + d * far + V(0, 0.232, 0), c + d * 1.02 * r + V(0, 0.232, 0)], 0.017, 'or', bend=0.035, sides=3, steps=1, seat=False)

# the great pipes: from the dome's foot to three tanks
P = 0.037
def from_dome(x, z):
    d = V(x, 0, z) - V(*DOME)
    return V(*DOME) + d / np.linalg.norm(d) * 0.525 + V(0, 1.53, 0)
for corner, (x, z, _), y in (((-0.915, -0.42), TANKS[3], 1.03), ((0.905, -0.42), TANKS[2], 1.03), ((-0.56, 0.80), TANKS[0], 1.03)):
    b.pipe([from_dome(*corner), (corner[0], 1.53, corner[1]), (corner[0], y, corner[1]), (x, y, z), (x, NECK - 0.01, z)], P, 'cuivre', bend=0.085, flanges=(-0.30,))
# the fourth from the wall
x, z, _ = TANKS[1]
b.pipe([(0.80, 1.02, z), (x, 1.02, z), (x, NECK - 0.01, z)], P, 'cuivre', bend=0.085)
# the front one down to its pedestal, a valve on its way
b.block(0.28, 0.46, 0.70, 0.90, [(0, 0), (0.16, 0), (0.175, 0.015)])
b.pipe([from_dome(0.37, 0.80), (0.37, 1.53, 0.80), (0.37, 0.17, 0.80)], P, 'cuivre', bend=0.085, flanges=(-0.30, -0.96))
for y in (0.40, 1.01):
    b.lathe((0.37, 0, 0.80), [(0.037, y - 0.075), (0.062, y - 0.045), (0.066, y), (0.062, y + 0.045), (0.037, y + 0.075)], 8, 'or')
    b.pipe([(0.40, y, 0.80), (0.485, y, 0.80)], 0.016, 'or', sides=4, big=2.1, wide=0.016)

# the boiler on its three feet, its chimney straight up from it, before a dark arch in the wall
X, Z = -0.04, 0.905
b.lathe((X, 0, Z), [(0.03, 0.205), (0.12, 0.225), (0.178, 0.30), (0.195, 0.385), (0.203, 0.398), (0.195, 0.411), (0.172, 0.49), (0.12, 0.555), (0.10, 0.565), (0.10, 0.60), (0.074, 0.655)], 12, 'cuivre')
for i in range(3):
    a = math.pi / 2 + i * 2 * math.pi / 3
    d = V(math.cos(a), 0, math.sin(a))
    b.pipe([V(X, 0.27, Z) + d * 0.125, V(X, 0.125, Z) + d * 0.145], 0.016, 'cuivre', sides=5, seat=False)
C = 0.074
rows, kinds = [(C, 0.65)], []
for y in (0.70, 1.02, 1.42, 1.80, 2.14):
    rows += [(C, y - 0.02), (C * 1.24, y), (C, y + 0.02)]
    kinds += ['cuivre'] * 3
rows += [(C, 2.42), (0.098, 2.435), (0.098, 2.50), (C * 0.95, 2.515), (C * 0.95, 2.68), (0.086, 2.685), (0.086, 2.715), (0.058, 2.715), (0.058, 2.60), (0, 2.60)]
kinds += ['cuivre', 'or', 'or', 'or', 'cuivre', 'cuivre', 'cuivre', 'cuivre', 'noir', 'noir']
b.lathe((X, 0, Z), rows, 8, kinds)
b.pipe([(X, 1.26, Z - 0.05), (X, 1.26, 0.745)], 0.02, 'or', sides=5)                                     # its stay on the cornice
b.pipe([(X + 0.06, 1.20, Z), (X + 0.17, 1.20, Z), (X + 0.17, 0.52, Z), (X + 0.13, 0.52, Z)], 0.022, 'cuivre', bend=0.045, sides=5, flanges=(0.45,))  # the return
b.pipe([(X - 0.15, 0.47, Z), (X - 0.25, 0.47, Z), (X - 0.25, 0.13, Z)], 0.022, 'cuivre', bend=0.045, sides=5)      # the feed
b.pipe([(X + 0.03, 0.36, Z + 0.17), (X + 0.045, 0.36, Z + 0.225)], 0.014, 'or', sides=5, seat=False, flanges=(-0.01,))  # the tap
# the arch: a dark back, its stones
face = 0.705 + 0.05 * up(0.4)
half = [(0.27, 0.12), (0.27, 0.40)] + [(0.27 * math.cos(a), 0.40 + 0.27 * math.sin(a)) for a in np.linspace(0, math.pi, 9)[1:]] + [(-0.27, 0.12)]
n = len(half)
b.verts += [V(X + x, y, face + 0.012) for x, y in half]
b.faces.append((list(range(len(b.verts) - n, len(b.verts))), [(y, x + 0.27) for x, y in half], 'noir', len(b.charts)))
b.charts.append((0.68, 0.55))
rows = []
for q, grow in ((0, 0.0), (1, 0.0), (1, 0.075), (0, 0.075)):
    rows.append([V(X + x * (1 + grow / 0.27), 0.40 + (y - 0.40) * (1 + grow / 0.27) if y > 0.4 else y, face + (0.05 if q else -0.01)) for x, y in half])
b.grid(np.array(rows), 'pierre')

# the small tower behind the dome: brick shaft, blue slate hood, green mouth
b.lathe((-0.03, 0, -0.82), [(0.125, 1.26), (0.125, 1.33), (0.105, 1.34), (0.105, 1.72), (0.155, 1.745), (0.155, 1.785)], 8, ['pierre', 'pierre', 'brique', 'pierre', 'pierre'], turn=math.pi / 8)
b.lathe((-0.03, 0, -0.82), [(0.155, 1.785), (0.115, 1.89), (0.072, 2.0), (0.08, 2.0), (0.08, 2.06), (0.055, 2.06), (0.055, 2.03), (0, 2.03)], 8, ['bleu', 'bleu', 'or', 'or', 'or', 'verre', 'verre'], turn=math.pi / 8)


def lines(P, N):
    """The lines of energy: one round the walls at half height with a step at each face, short ones down the blocks."""
    x, y, z = P.T
    out = np.full(len(P), 9.0)
    wall = (y > 0.2) & (np.abs(N[:, 1]) < 0.5) & (np.abs(x) < 0.95) & (z > -1.12) & (z < 0.80)
    along = np.where(np.abs(N[:, 0]) > np.abs(N[:, 2]), z + 0.15, x)
    high = 0.47 + 0.05 * np.clip((np.abs(along) - 0.42) / 0.05, 0, 1)
    out[wall] = np.abs(y - high)[wall]
    low = (y < 0.19) & ~wall
    for cx, cz, r in TANKS:
        near = low & (np.abs(x - cx) < r + 0.1) & (np.abs(z - cz) < r + 0.1)
        side = np.where(np.abs(N[:, 0]) > np.abs(N[:, 2]), z - cz, x - cx)
        out[near] = np.minimum(out, np.abs(side - 0.13 - 0.03 * (y > 0.11)))[near]
    return out


def marks(P, N):
    """The tanks' belt and ribs, and what every flange leaves on its pipe: its shadow below, a line of dirt at its foot."""
    x, y, z = P.T
    got = []
    out = np.hypot(x - DOME[0], z - DOME[2])
    turn = np.arctan2(z - DOME[2], x - DOME[0]) / (math.pi / 4) - 0.5
    rib = np.where((y > 1.42) & (out < 0.60), np.abs(turn - np.round(turn)) * math.pi / 4 * out, 9)
    gold, dim, pale = np.array((138, 102, 30)) / 255, np.array((44, 34, 12)) / 255, np.array((178, 150, 70)) / 255
    got += [(('verre',), step(rib, 0.032, 0.022), dim), (('verre',), step(rib, 0.021, 0.017), gold), (('verre',), step(rib, 0.009, 0.003) * 0.6, pale)]
    for cx, cz, r in TANKS:
        near = (np.hypot(x - cx, z - cz) < 1.03 * r) & (y > 0.24) & (y < 0.70)
        turn = np.arctan2(z - cz, x - cx) / (math.pi / 3) - 0.5
        off = np.abs(turn - np.round(turn)) * math.pi / 3 * np.hypot(x - cx, z - cz)
        off = np.minimum(off, np.abs(y - 0.42))
        got += [(('verre',), near * step(off, 0.027, 0.019), dim), (('verre',), near * step(off, 0.018, 0.014), gold), (('verre',), near * step(off, 0.008, 0.003) * 0.6, pale)]
    shade = np.zeros(len(P))
    for c, d, r in b.flanges + [(V(X, h, Z), V(0, 1, 0), C) for h in (0.70, 1.02, 1.42, 1.80, 2.14)]:
        q = P - c
        a = q @ d
        a = -a if d[1] > 0.3 else a if d[1] < -0.3 else np.abs(a)  # below it; on both sides of an upright one
        shade = np.maximum(shade, (np.linalg.norm(q - np.outer(q @ d, d), axis=1) < r * 1.15) * (a > 0) * step(a, 0.055, 0.008))
    return got + [(('cuivre',), shade * 0.62, np.array((22, 13, 10)) / 255)]


cook(b, os.path.abspath(args[0]), lines, int(args[1]) if len(args) > 1 else 48, marks)
