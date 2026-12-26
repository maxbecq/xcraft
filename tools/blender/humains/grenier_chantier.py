"""The Grenier's building site, one state cut out of the finished one (its .glb unpacked by fini.mjs, its picture), bare
walls: the walls half up, the roof's bare timbers. Its scaffolding and its crane are apart (grenier_echafaudage.py).

  blender -b --factory-startup -P tools/blender/humains/grenier_chantier.py -- 1 <out> [samples] <grenier.glb> <grenier.png>
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb  # noqa: E402

_, out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
b = Site(50)
X0, X1, Z0, Z1 = -0.53, 0.69, -0.76, 0.57
ring, stretch = b.square(X0, X1, Z0, Z1, 5)
# right (from the back), front (from the right), left (from the front), back (from the left); a corner's two alike
H = [0.92, 0.72, 0.56, 0.50, 0.66, 0.66, 0.64, 0.64, 0.64, 0.80, 0.80, 0.74, 0.82, 0.90, 1.00, 1.00, 0.92, 0.84, 0.84, 0.92]


def height(lo, hi, c, mat):
    x, y, z = c
    if -0.40 < x < 0.54 and -0.62 < z < 0.42:
        return None  # what the finished one hides inside
    if x < -0.665 and z < -0.28:
        return 0.075  # the still's stand alone
    if x > 0.80 and y < 0.3 or z > 0.70:  # the sacks, the doorstep
        return 9 if y < 0.40 else None
    return H[stretch(c)]


b.take(from_glb(glb, png), height)
b.inside(ring, H, 0.06, 0.11, lap=0.012, ground='dalle')
O = ring(0)
for k in range(20):  # the wall itself, behind what dresses it
    n = V(*((1, 0, 0), (0, 0, 1), (-1, 0, 0), (0, 0, -1))[k // 5])
    p, q = O[k] - n * 0.02, O[(k + 1) % 20] - n * 0.02
    b.quad([p, q, q + V(0, H[k], 0), p + V(0, H[k], 0)], n, 'pierre')
for x0, x1, z0, z1, h in ((0.55, 0.80, 0.40, 0.63, 0.66), (0.55, 0.80, -0.86, -0.58, 0.92), (-0.64, -0.41, 0.40, 0.63, 0.80), (-0.64, -0.41, -0.86, -0.58, 1.00)):
    b.loft([[(x1, y, z0), (x1, y, z1), (x0, y, z1), (x0, y, z0)] for y in (h - 0.04, h + 0.012)], 'pierre', 'pierre')  # a corner's last stone
b.beam((-0.40, 0.665, 0.60), (0.40, 0.665, 0.60), 0.055, 0.05)  # over the door
# the frame inside, its posts, its plates, the roof's timbers
L, R, B, F, TOP = X0 + 0.085, X1 - 0.085, Z0 + 0.085, Z1 - 0.085, 1.17
RIDGE = V((L + R) / 2, 1.70, 0)
for x in (L, R):
    for z in (B, (B + F) / 2, F):
        b.beam((x, 0.06, z), (x, TOP, z), 0.055, up=(0, 0, 1))
    b.beam((x, TOP + 0.03, B - 0.07), (x, TOP + 0.03, F + 0.07), 0.065)
at = lambda p, z: p * V(1, 1, 0) + V(0, 0, z)
b.beam(at(RIDGE, B - 0.09), at(RIDGE, F + 0.09), 0.055, 0.07)
for i, z in enumerate((B, (2 * B + F) / 3, (B + 2 * F) / 3, F)):
    for x in (L, R):
        foot = V(x, TOP + 0.07, z)
        b.beam(at(RIDGE, z) + V(0, 0.03, 0), foot + (foot - at(RIDGE, z)) * 0.10, 0.045, 0.05)
    if i in (0, 3):
        b.beam((L - 0.04, TOP - 0.03, z), (R + 0.04, TOP - 0.03, z), 0.055)
        b.beam((RIDGE[0], TOP, z), (RIDGE[0], 1.67, z), 0.045, up=(0, 0, 1))
for x in (L, R):
    m = (V(x, TOP + 0.07, 0) + RIDGE) / 2 + V(0, 0.05, 0)
    b.beam(at(m, B - 0.05), at(m, F + 0.05), 0.035, 0.03)
b.stones(0.08, -0.05, 0.06, 4, 0.13)
b.unseen(back=True)
# the team's colour: a band low on its walls, its corner blocks above it
def team(x, y, z, n):
    out = (x > X1 - 0.03) | (x < X0 + 0.03) | (z > Z1 - 0.03) | (z < Z0 + 0.03)
    door = (z > Z1 - 0.03) & (np.abs(x) < 0.33)
    corner = ((x > 0.54) | (x < -0.40)) & ((z > 0.39) | (z < -0.57))
    return (y > 0.24) & out & ~door & ((y < 0.44) | corner)


b.finish(out, int(samples), None, b.team(team))
