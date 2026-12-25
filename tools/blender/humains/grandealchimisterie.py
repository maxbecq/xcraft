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
from kit import Building, V, cook  # noqa: E402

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
    b.block(x0, x1, z - e, min(z + e, 1.10), [(0, 0), (0.105, 0), (0.12, 0.015), (0.12, 0.04), (0.165, 0.04), (0.175, 0.05)], cut=0.09)

# walls: a square tower with a slight batter, cut corners, its blue course; corner bastions and a buttress on each side
def tower(y, k):
    x, f, a, c = 0.80 + 0.05 * k, 0.70 + 0.05 * k, -1.00 - 0.05 * k, 0.24
    return [V(x, y, a + c), V(x, y, f - c), V(x - c, y, f), V(-x + c, y, f), V(-x, y, f - c), V(-x, y, a + c), V(-x + c, y, a), V(x - c, y, a)]
up = lambda y: 1 - (y - 0.1) / 1.05
b.loft([tower(y, up(y) + k) for y, k in ((0.1, 0), (0.76, 0), (0.76, 0.25), (0.885, 0.25), (0.885, 0), (1.15, 0))], ['pierre', 'pierre', 'bleu', 'pierre', 'pierre'], 'pierre')

def buttress(x, z, wx, wz, top, out):
    """out: the way it leans from, the foot further out than the head."""
    d = V(out[0], 0, out[1])
    def ring(y, k, grow=0.0):
        c, hx, hz = V(x, y, z) + d * k, wx / 2 + grow, wz / 2 + grow
        return [c + V(hx, 0, -hz), c + V(hx, 0, hz), c + V(-hx, 0, hz), c + V(-hx, 0, -hz)]
    lean = lambda y: 0.075 * (1 - y / top)
    rows = [(0.1, 0), (0.32, 0), (0.34, -0.012), (0.75, -0.012), (0.75, 0.012), (0.895, 0.012), (0.895, -0.012), (top - 0.05, -0.012), (top, -0.045)]
    b.loft([ring(y, lean(y), g) for y, g in rows], ['pierre'] * 4 + ['bleu'] + ['pierre'] * 3, 'pierre')
for sx in (1, -1):
    b_top = 1.10
    buttress(sx * 0.70, 0.585, 0.21, 0.21, b_top, (sx * 0.7, 0.7))
    buttress(sx * 0.70, -0.885, 0.21, 0.21, b_top, (sx * 0.7, -0.7))
    buttress(sx * 0.80, -0.13, 0.13, 0.20, 1.17, (sx, 0))

# the round storey: cornice, parapet, blue slates sloping up to the dome's stone seat
b.lathe((0, 0, -0.15), [(0.775, 1.10), (0.785, 1.20), (0.835, 1.215), (0.835, 1.305), (0.825, 1.315), (0.755, 1.315), (0.755, 1.27), (0.60, 1.33)], 28,
        ['pierre'] * 6 + ['bleu'], squash=(1, 1.085))
b.lathe(DOME, [(0.625, 1.24), (0.625, 1.405), (0.61, 1.42), (0.52, 1.42)], 24, 'pierre')

# the dome: glass between a gold foot, a belt and a crown; eight ribs
glass = [(0.505, 1.485), (0.545, 1.60), (0.56, 1.72), (0.552, 1.82)]
high = [(0.543, 1.86), (0.50, 1.965), (0.42, 2.06), (0.31, 2.13), (0.17, 2.175)]
b.lathe(DOME, [(0.545, 1.42), (0.545, 1.475), (0.505, 1.485), *glass[1:], (0.575, 1.825), (0.572, 1.856), *high, (0.15, 2.18), (0.15, 2.205), (0.085, 2.225)], 24,
        ['or', 'or'] + ['verre'] * 3 + ['or'] * 3 + ['verre'] * 4 + ['or'] * 3)
arc = glass + high
nrm = [(1, -0.25), (1, -0.05), (1, 0.05), (1, 0.15), (1, 0.3), (0.85, 0.5), (0.62, 0.78), (0.4, 0.92), (0.2, 0.98)]
for i in range(8):
    a = (i + 0.5) * math.pi / 4
    d = V(math.cos(a), 0, math.sin(a))
    b.rib([V(*DOME) + d * (r - 0.004) + V(0, y, 0) for r, y in arc], [d * u + V(0, v, 0) for u, v in nrm], 0.036, 0.024, 'or')
# the finial and its crystal, held by its stem
b.lathe(DOME, [(0.085, 2.225), (0.07, 2.27), (0.045, 2.285), (0.045, 2.33), (0.066, 2.34), (0.066, 2.365), (0.03, 2.375), (0.022, 2.50), (0.034, 2.505), (0.034, 2.52), (0, 2.525)], 10, 'or')
b.lathe(DOME, [(0.012, 2.518), (0.05, 2.565), (0.02, 2.62), (0.03, 2.65), (0, 2.94)], 6, 'cyan')

# tanks: stone ring, gold foot, glass with its belt, gold neck; six ribs, a gauge pipe from the neck back to the foot
NECK = 0.775
for n, (x, z, r) in enumerate(TANKS):
    b.lathe((x, 0, z), [(1.12 * r, 0.17), (1.12 * r, 0.205), (1.07 * r, 0.205), (1.07 * r, 0.25), (0.97 * r, 0.255), (r, 0.40), (1.05 * r, 0.405), (1.05 * r, 0.435), (r, 0.44), (0.98 * r, 0.545), (0.82 * r, 0.625), (0.46 * r, 0.675),
                         (0.42 * r, 0.68), (0.42 * r, 0.725), (0.27 * r, 0.735), (0.27 * r, NECK)], 12,
            ['pierre', 'pierre', 'or', 'or', 'verre', 'or', 'or', 'or', 'verre', 'verre', 'verre', 'or', 'or', 'or', 'or'])
    for i in range(6):
        a = (i + 0.5) * math.pi / 3
        d = V(math.cos(a), 0, math.sin(a))
        b.rib([V(x, y, z) + d * k * r for k, y in ((0.98, 0.25), (1.0, 0.42), (0.985, 0.545), (0.825, 0.627), (0.45, 0.68))], [d, d, d * 0.95 + V(0, 0.3, 0), d * 0.6 + V(0, 0.8, 0), d * 0.4 + V(0, 0.9, 0)], 0.03, 0.02, 'or')
    a = [math.pi * 0.25, -math.pi * 0.12, math.pi * 0.12, math.pi * 0.95][n]
    d = V(math.cos(a), 0, math.sin(a))
    c = V(x, 0, z)
    far = r + 0.075
    b.pipe([c + d * 0.36 * r + V(0, 0.705, 0), c + d * far + V(0, 0.705, 0), c + d * far + V(0, 0.232, 0), c + d * 1.02 * r + V(0, 0.232, 0)], 0.016, 'or', bend=0.035, sides=5, steps=2, wide=0.014)

# the great pipes: from the dome's foot to three tanks
P = 0.037
def from_dome(x, z):
    d = V(x, 0, z) - V(*DOME)
    return V(*DOME) + d / np.linalg.norm(d) * 0.50 + V(0, 1.53, 0)
for corner, (x, z, _), y in (((-0.915, -0.42), TANKS[3], 1.03), ((0.905, -0.42), TANKS[2], 1.03), ((-0.56, 0.80), TANKS[0], 1.03)):
    b.pipe([from_dome(*corner), (corner[0], 1.53, corner[1]), (corner[0], y, corner[1]), (x, y, z), (x, NECK - 0.01, z)], P, 'cuivre', bend=0.085, flanges=(0.05, 0.62 if z < 0 else 0.76, -0.05))
# the fourth from the wall
x, z, _ = TANKS[1]
b.pipe([(0.80, 1.02, z), (x, 1.02, z), (x, NECK - 0.01, z)], P, 'cuivre', bend=0.085)
# the front one down to its pedestal, a valve on its way
b.block(0.28, 0.46, 0.70, 0.90, [(0, 0), (0.16, 0), (0.175, 0.015)])
b.pipe([from_dome(0.37, 0.80), (0.37, 1.53, 0.80), (0.37, 0.17, 0.80)], P, 'cuivre', bend=0.085, flanges=(0.05, -0.30, -0.62, -0.96))
for y in (0.40, 1.01):
    b.lathe((0.37, 0, 0.80), [(0.037, y - 0.075), (0.062, y - 0.045), (0.066, y), (0.062, y + 0.045), (0.037, y + 0.075)], 8, 'or')
    b.pipe([(0.40, y, 0.80), (0.485, y, 0.80)], 0.016, 'or', sides=5, big=2.1, wide=0.016)

# the boiler on its three feet, its chimney straight up from it, before a dark arch in the wall
X, Z = -0.04, 0.905
b.lathe((X, 0, Z), [(0.03, 0.205), (0.12, 0.225), (0.178, 0.30), (0.195, 0.385), (0.202, 0.388), (0.202, 0.408), (0.195, 0.411), (0.172, 0.49), (0.12, 0.555), (0.10, 0.565), (0.10, 0.60), (0.074, 0.655)], 14, 'cuivre')
for i in range(3):
    a = math.pi / 2 + i * 2 * math.pi / 3
    d = V(math.cos(a), 0, math.sin(a))
    b.pipe([V(X, 0.27, Z) + d * 0.125, V(X, 0.125, Z) + d * 0.145], 0.014, 'cuivre', sides=5, seat=False, flanges=(-0.008,))
C = 0.074
rows, kinds = [(C, 0.65)], []
for y in (0.70, 1.02, 1.42, 1.80, 2.14):
    rows += [(C, y - 0.016), (C * 1.24, y - 0.014), (C * 1.24, y + 0.014), (C, y + 0.016)]
    kinds += ['cuivre'] * 4
rows += [(C, 2.42), (0.098, 2.435), (0.098, 2.50), (C * 0.95, 2.515), (C * 0.95, 2.68), (0.086, 2.685), (0.086, 2.715), (0.058, 2.715), (0.058, 2.60), (0, 2.60)]
kinds += ['cuivre', 'or', 'or', 'or', 'cuivre', 'cuivre', 'cuivre', 'cuivre', 'noir', 'noir']
b.lathe((X, 0, Z), rows, 10, kinds)
b.pipe([(X, 1.26, Z - 0.05), (X, 1.26, 0.745)], 0.02, 'or', sides=5)                                     # its stay on the cornice
b.pipe([(X + 0.06, 1.20, Z), (X + 0.17, 1.20, Z), (X + 0.17, 0.52, Z), (X + 0.13, 0.52, Z)], 0.022, 'cuivre', bend=0.045, sides=6, flanges=(0.45,))  # the return
b.pipe([(X - 0.15, 0.47, Z), (X - 0.25, 0.47, Z), (X - 0.25, 0.13, Z)], 0.022, 'cuivre', bend=0.045, sides=6)      # the feed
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


cook(b, os.path.abspath(args[0]), lines, int(args[1]) if len(args) > 1 else 48)
