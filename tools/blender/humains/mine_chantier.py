"""The Mine's building site, one state cut out of the finished one (its .glb unpacked by fini.mjs, its picture), bare
walls: the walls and the tank's base half up, the bare legs of its headframe. Its scaffolding and its engine are apart (mine_echafaudage.py).

  blender -b --factory-startup -P tools/blender/humains/mine_chantier.py -- 1 <out> [samples] <mine.glb> <mine.png>
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb, quench, tree  # noqa: E402

_, out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
full = from_glb(glb, png)
solid = tree(full)
b = Site(62)
A, B = (-1.02, 1.01, -0.39, 0.67), (0.31, 1.01, -1.12, -0.39)  # the house, the tank's base behind it
ring, stretch = b.square(*A, 5)
quench(full)
ring2, stretch2 = b.square(*B, 3)
H = [0.72, 0.62, 0.54, 0.62, 0.70, 0.70, 0.58, 0.80, 0.80, 0.66, 0.66, 0.72, 0.60, 0.72, 0.72, 0.72, 0.72, 0.66, 0.72, 0.72]
H2 = [0.66, 0.58, 0.70, 0.70, 0.70, 0.70, 0.70, 0.60, 0.72, 0.72, 0.60, 0.66]  # lower against the house: two tops never at one height


def height(lo, hi, c, mat):
    x, y, z = c
    if z < -0.40 and x > 0.29:
        return None if 0.47 < x < 0.85 and -0.96 < z < -0.55 else H2[stretch2(c)]
    if z < -0.42 or -0.90 < x < 0.89 and -0.27 < z < 0.54:
        return None  # the chimney's foot, what the finished one hides inside
    return H[stretch(c)]


b.take(full, height)
for r, h, away, floor in ((ring, H, (7, 8), 0.05), (ring2, H2, (), 0.50)):  # the tank's base is filled in
    b.inside(r, h, floor, 0.12, ground='dalle')
    b.backing(r, h, 0.02, away)
    b.crown(solid, r, h)
b.course(ring, H, 0.12, chance=0.5, most=0.82)
# the headframe, its four legs leaning in, over the shaft
X, Z, TOP = -0.06, 0.13, 1.86
at = lambda sx, sz, y: V(X + sx * (0.50 - 0.13 * y), y, Z + sz * (0.42 - 0.09 * y))
for sx in (-1, 1):
    for sz in (-1, 1):
        b.beam(at(sx, sz, 0.05), at(sx, sz, TOP), 0.085, up=(0, 0, 1))
for y in (0.98, 1.44, TOP + 0.03):
    k = 0.10 if y > TOP else 0.0
    for s in (-1, 1):
        b.beam(at(s, -1, y) - V(0, 0, k), at(s, 1, y) + V(0, 0, k), 0.06, 0.07)
        b.beam(at(-1, s, y - 0.05) - V(k, 0, 0), at(1, s, y - 0.05) + V(k, 0, 0), 0.055, 0.065)
for s in (-1, 1):
    b.beam(at(s, -1, 1.00), at(s, 1, 1.42), 0.04, up=(1, 0, 0))
    b.beam(at(-1, s, 1.40), at(1, s, 1.00), 0.04, up=(0, 0, 1))
# the shaft's kerb, and the tank's bed of joists
for s in (-1, 1):
    b.beam((X - 0.27, 0.10, Z + s * 0.22), (X + 0.27, 0.10, Z + s * 0.22), 0.07, 0.10)
    b.beam((X + s * 0.24, 0.09, Z - 0.2), (X + s * 0.24, 0.09, Z + 0.2), 0.07, 0.10)
b.quad([(X - 0.2, 0.062, Z - 0.18), (X + 0.2, 0.062, Z - 0.18), (X + 0.2, 0.062, Z + 0.18), (X - 0.2, 0.062, Z + 0.18)], (0, 1, 0), 'noir')
for z in (-0.95, -0.76, -0.57):
    b.beam((0.36, 0.76, z), (0.97, 0.76, z), 0.06, 0.07)
b.stones(0.62, 0.20, 0.05, 4, 0.14)
b.unseen(back=True)
# the team's colour: a wide band under its timber storey
def team(x, y, z, n):
    out = (x > 0.97) | (x < -0.99) | (z > 0.63) & (np.abs(x + 0.07) > 0.36) | (z < -0.36) & (x < 0.33) | (z < -1.08)
    corner = (np.abs(x) > 0.80) & (z > 0.44)
    return out & (y > 0.24) & ((y < 0.56) & (np.abs(n[:, 1]) < 0.6) | corner)


b.finish(out, int(samples), None, b.team(team))
