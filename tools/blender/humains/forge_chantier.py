"""The Forge's building site, two states cut out of the finished one (already painted: its .glb and its 2048 px picture),
their scaffolding from chantier.py.

  blender -b --factory-startup -P tools/blender/humains/forge_chantier.py -- <1|2> <out> [samples] <forge.glb> <forge-couleur.png>
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb  # noqa: E402

state, out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
two = state == '2'
full = from_glb(glb, png)
b = Site(30 + two)
VAT, POT = (-0.630, 0.785), (-1.000, 0.560)  # the amber vat, the copper-headed boiler behind it
CHIMNEY = (0.4705, -0.49)
# right (from the back), front (from the right), left (from the front), back (from the left)
if two:
    ring, stretch = b.square(-0.87, 0.945, -0.86, 0.53)
    H = [1.30, 1.30, 1.30, 1.05, 1.30, 1.30, 1.30, 1.30, 1.30, 1.30, 1.30, 1.30]
else:
    ring, stretch = b.square(-0.87, 1.125, -0.86, 0.53)
    H = [0.45, 0.45, 0.45, 0.45, 0.24, 0.56, 0.56, 0.74, 0.92, 0.92, 0.80, 0.62]


def height(lo, hi, c, mat):
    x, y, z = c
    size = hi - lo
    if -0.10 < x < 0.41 and size[2] > 0.9 or abs(z + 0.47) < 0.03 and 0.2 < y < 0.8 and -0.1 < x < 0.41:
        return None  # the inside of the hearth, no fire in it yet
    if np.hypot(x - VAT[0], z - VAT[1]) < 0.262 and x < -0.38 and z > 0.53:
        return (0.80 if two else 0.198) if y < 0.86 else None
    if x < -0.895 and z > 0.27 or x < -0.72 and z > 0.53:  # the vats' stand; the pipes come last
        if y < 0.336:
            return 0.338 if two or z < 0.955 else None
        return 0.80 if two and np.hypot(x - POT[0], z - POT[1]) < 0.18 and y < 0.86 else None
    if y > 1.54:  # over the roof: the chimney alone, half way up
        near = abs(x - CHIMNEY[0]) < 0.31 and abs(z - CHIMNEY[1]) < 0.36
        inside = abs(x - CHIMNEY[0]) < 0.17 and abs(z - CHIMNEY[1]) < 0.21
        return 2.03 if two and near and not inside and size[0] < 1 else None
    if y > 1.36:
        return None
    if z > 0.60:  # what stands out before the front: steps, the buttresses' feet
        return 9 if two else 0.66 if abs(x - 0.15) > 0.36 else 0.30
    if not two and 0.95 < x and z > 0.20:
        return 0.86  # the corner's wooden post, already up
    return H[stretch(c)]


b.take(full, height)
floor = 0.12
b.inside(ring, H, floor, 0.13, ground='dalle')
hx, hz = 0.155, 0.40
for z, y0, y1 in ((hz, 0.12, 0.80 if two else 0.12),):  # behind the hearth's opening
    if two:
        b.quad([(-0.10, 0.2, z), (0.41, 0.2, z), (0.41, 0.80, z), (-0.10, 0.80, z)], (0, 0, 1), 'noir')
        b.quad([(-0.10, 0.262, z), (0.41, 0.262, z), (0.41, 0.262, 0.60), (-0.10, 0.262, 0.60)], (0, 1, 0), 'dalle')
        for x, n in ((-0.10, 1), (0.41, -1)):
            b.quad([(x, 0.2, z), (x, 0.2, 0.62), (x, 0.70, 0.62), (x, 0.70, z)], (n, 0, 0), 'noir')
cover = lambda c, y, r: b.lathe((c[0], 0, c[1]), [(r - 0.02, y - 0.01), (r, y - 0.01), (r, y + 0.018), (0.0, y + 0.02)], 14, 'bois')  # boards over a vat with no lid yet
if two:
    cover(VAT, 0.80, 0.235)
    cover(POT, 0.80, 0.182)
    # the roof's joists, a few boards, the chimney on its own crib
    for x in np.linspace(-0.62, 0.72, 7):
        b.beam((x, 1.35, -0.84), (x, 1.35, 0.50), 0.055, 0.08)
    b.beam((-0.84, 1.27, -0.12), (0.92, 1.27, -0.12), 0.08)
    for i in range(4):
        b.beam((-0.66 + 0.02 * i, 1.402, -0.62 + 0.1 * i), (-0.06 + 0.10 * (i % 2), 1.402, -0.62 + 0.1 * i), 0.09, 0.022)
    cx, cz = CHIMNEY
    for e in (-1, 1):
        b.beam((cx - 0.32, 1.425, cz + e * 0.20), (cx + 0.32, 1.425, cz + e * 0.20), 0.09, 0.07)
        b.beam((cx + e * 0.20, 1.50, cz - 0.32), (cx + e * 0.20, 1.50, cz + 0.32), 0.09, 0.08)
    b.quad([(cx - 0.25, 1.545, cz - 0.27), (cx + 0.25, 1.545, cz - 0.27), (cx + 0.25, 1.545, cz + 0.27), (cx - 0.25, 1.545, cz + 0.27)], (0, -1, 0), 'bois')
    w = lambda y, t=0: [V(cx + sx * (0.2225 - (y - 1.7) * 0.0245 - t), y, cz + sz * (0.237 - (y - 1.7) * 0.019 - t)) for sx, sz in ((1, -1), (1, 1), (-1, 1), (-1, -1))]
    b.inside(lambda y: w(y), [2.03] * 4, 1.75, 0.055)
    b.stones(-0.20, 0.16, 1.41, 4, 0.13)
else:
    for x in np.linspace(-0.55, 0.80, 6):  # the floor's joists, posts and rails where the walls will stand
        b.beam((x, 0.17, -0.70), (x, 0.17, 0.38), 0.055, 0.07)
    for i in range(5):
        b.beam((-0.55 + 0.02 * i, 0.217, -0.50 + 0.1 * i), (0.14 + 0.14 * (i % 2), 0.217, -0.50 + 0.1 * i), 0.09, 0.022)
    X0, X1, Z0, Z1 = -0.68, 0.86, -0.67, 0.34
    for x, z in ((X0, Z0), (X0, Z1), (X1, Z0), (X1, Z1), (0.09, Z0), (0.09, Z1)):
        b.beam((x, 0.13, z), (x, 1.24, z), 0.06, up=(0, 0, 1))
    for z in (Z0, Z1):
        b.beam((X0 - 0.07, 1.20, z), (X1 + 0.07, 1.20, z), 0.07)
    for x in (X0, X1, 0.09):
        b.beam((x, 1.26, Z0 - 0.08), (x, 1.26, Z1 + 0.08), 0.07 if x != 0.09 else 0.06)
    for x, z, q in ((X1, Z1, -0.30), (X1, Z0, 0.30), (X0, Z1, -0.30)):
        b.beam((x, 0.90, z), (x, 1.22, z + q), 0.04, up=(1, 0, 0))
    b.stones(0.55, 0.05, 0.205, 5)
    b.stones(*POT, 0.338, 3, 0.13)
    b.lathe((VAT[0], 0, VAT[1]), [(0.235, 0.185), (0.0, 0.187)], 14, 'dalle')

b.scaffold(1.42, (-1.17, 1.15), (0.92, 1.56) if two else (0.92,), 2.06 if two else 1.36,
           gates=((1, 0.31, 0.58),), braces=((0, -1), (1, 0), (3, 0)), reach=((0.30, 0.56, 0.52, 0.30), (0.46, 0.60, 0.54, 0.32)),
           ladders=((0, 0.50, 0),) + (((1, 0.80, 1),) if two else ()),
           sheets=((0, 0.03, 0.32, 'bande'), (1, 0.74, 0.985, 'toile')) if two else ((1, 0.74, 0.985, 'bande'), (0, 0.03, 0.30, 'toile')))
if two:
    b.hoist((-0.62, -0.98), 1.10, 2.46, (-0.02, 2.56, 0.02), load=0.40)
b.finish(out, int(samples))
