"""The Forge's building site, three states cut out of the finished one (already painted: its .glb and its 2048 px
picture), bare walls: 1 the stone foot and a low frame, milieu the walls half up, 2 the walls up, the chimney half way.
The scaffolding and what lifts are apart (forge_echafaudage.py).

  blender -b --factory-startup -P tools/blender/humains/forge_chantier.py -- <1|milieu|2> <out> [samples] <forge.glb> <forge-couleur.png>
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb  # noqa: E402

state, out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
two, half = state == '2', state == 'milieu'
full = from_glb(glb, png)
b = Site(34 if half else 30 + two)
VAT, POT = (-0.630, 0.785), (-1.000, 0.560)  # the amber vat, the copper-headed boiler behind it
CHIMNEY = (0.4705, -0.49)
# right (from the back), front (from the right), left (from the front), back (from the left)
if two:
    ring, stretch = b.square(-0.85, 0.94, -0.84, 0.50)
    H = [1.30] * 12
elif half:
    ring, stretch = b.square(-0.85, 0.94, -0.84, 0.50)
    H = [1.06, 1.02, 0.96, 0.96, 0.72, 0.94, 1.07, 1.07, 1.07, 1.12, 1.12, 1.06]
else:
    ring, stretch = b.square(-0.85, 1.12, -0.84, 0.50)
    H = [0.45, 0.45, 0.45, 0.45, 0.24, 0.56, 0.56, 0.74, 0.92, 0.92, 0.80, 0.62]


def height(lo, hi, c, mat):
    """Walls are cut, all the rest is there whole or not at all: no block sawn through."""
    m, size = (lo + hi) / 2, hi - lo
    if -0.10 < lo[0] and hi[0] < 0.42 and size[2] > 0.9:
        return None  # the inside of the hearth, no fire in it yet
    near = lambda at: np.hypot(m[0] - at[0], m[2] - at[1])
    if m[0] < -0.895 and m[2] > 0.27 or m[0] < -0.5 and m[2] > 0.53:  # the vats and their stand; the pipes come last
        if near(VAT) < 0.06:
            return 9 if hi[1] < (0.82 if two else 0.32 if half else 0.21) else None
        return 9 if hi[1] < 0.35 and max(size[0], size[2]) > 0.25 or two and near(POT) < 0.06 and hi[1] < 0.88 else None
    if lo[1] > 1.54:  # over the roof: the chimney alone, half way up
        by = abs(m[0] - CHIMNEY[0]) < 0.31 and abs(m[2] - CHIMNEY[1]) < 0.36
        inside = max(size[0], size[2]) < 0.41 and size[1] > 0.5 or near(CHIMNEY) < 0.12 and size[0] < 0.2
        return None if not two or not by or inside or size[0] > 1 else 2.03 if size[1] > 0.5 else 9 if hi[1] < 2.06 else None
    if max(size) < 0.12 or lo[1] > 1.36 or max(size[0], size[2]) < 0.07 and size[1] > 0.3:
        return None
    if not two and lo[1] > 0.55 and abs(m[0] - 0.15) < 0.34 and m[2] > 0.45:
        return None  # the arch, closed last
    if min(size) < 0.045 and size[1] > 0.25 and max(size[0], size[2]) > 0.35 and not (-0.02 < lo[0] and hi[0] < 0.38):
        return H[stretch(c)]
    return 9 if hi[1] < H[stretch(m)] + 0.025 else None


b.take(full, height, parts=True)
floor = 0.12
b.inside(ring, H, floor, 0.13, ground='dalle')
O = ring(0)
for k in range(12):  # the wall itself, behind what dresses it
    p, q, n = O[k], O[(k + 1) % 12], ((1, 0, 0), (0, 0, 1), (-1, 0, 0), (0, 0, -1))[k // 3]
    p, q = p - V(*n) * 0.012, q - V(*n) * 0.012
    if k == 3:
        q = V(0.41, 0, q[2])
    if k == 4:
        p, q = V(0.41, 0, p[2]), V(-0.10, 0, q[2])
    if k == 5:
        p = V(-0.10, 0, p[2])
    y0 = 0.70 if k == 4 else 0.12
    if H[k] > y0:
        b.quad([p + V(0, y0, 0), q + V(0, y0, 0), q + V(0, H[k], 0), p + V(0, H[k], 0)], n, 'pierre')
hx, hz = 0.155, 0.40
for z, y0, y1 in ((hz, 0.12, 0.80 if two else 0.12),):  # behind the hearth's opening
    if two:
        b.quad([(-0.10, 0.2, z), (0.41, 0.2, z), (0.41, 0.80, z), (-0.10, 0.80, z)], (0, 0, 1), 'noir')
        b.quad([(-0.10, 0.262, z), (0.41, 0.262, z), (0.41, 0.262, 0.60), (-0.10, 0.262, 0.60)], (0, 1, 0), 'dalle')
        for x, n in ((-0.10, 1), (0.41, -1)):
            b.quad([(x, 0.2, z), (x, 0.2, 0.62), (x, 0.70, 0.62), (x, 0.70, z)], (n, 0, 0), 'noir')
cover = lambda c, y, r: b.lathe((c[0], 0, c[1]), [(r - 0.02, y - 0.01), (r, y - 0.01), (r, y + 0.018), (0.0, y + 0.02)], 14, 'bois')  # boards over a vat with no lid yet
if two:
    cover(VAT, 0.82, 0.235)
    cover(POT, 0.88, 0.182)
    # the roof's joists, a few boards, the chimney on its own crib
    for x in (-0.70, -0.53, -0.32, -0.10, 0.30, 0.51, 0.73):  # what lifts stands between two
        b.beam((x, 1.35, -0.84), (x, 1.35, 0.50), 0.055, 0.08)
    b.beam((-0.84, 1.27, 0.0), (0.92, 1.27, 0.0), 0.08)
    for i in range(4):
        b.beam((-0.66 + 0.02 * i, 1.402, -0.62 + 0.1 * i), (-0.06 + 0.10 * (i % 2), 1.402, -0.62 + 0.1 * i), 0.09, 0.022)
    cx, cz = CHIMNEY
    for e in (-1, 1):
        b.beam((cx - 0.32, 1.425, cz + e * 0.20), (cx + 0.32, 1.425, cz + e * 0.20), 0.09, 0.07)
        b.beam((cx + e * 0.20, 1.50, cz - 0.32), (cx + e * 0.20, 1.50, cz + 0.32), 0.09, 0.08)
    b.quad([(cx - 0.25, 1.545, cz - 0.27), (cx + 0.25, 1.545, cz - 0.27), (cx + 0.25, 1.545, cz + 0.27), (cx - 0.25, 1.545, cz + 0.27)], (0, -1, 0), 'bois')
    w = lambda y, t=0: [V(cx + sx * (0.2225 - (y - 1.7) * 0.0245 - t), y, cz + sz * (0.237 - (y - 1.7) * 0.019 - t)) for sx, sz in ((1, -1), (1, 1), (-1, 1), (-1, -1))]
    b.inside(lambda y: w(y), [2.03] * 4, 1.75, 0.09)
    b.stones(-0.70, 0.36, 1.41, 3, 0.12)
else:
    for x in (-0.72, -0.45, -0.17, 0.16, 0.47, 0.78):  # the floor's joists, posts and rails where the walls will stand
        b.beam((x, 0.17, -0.70), (x, 0.17, 0.38), 0.055, 0.07)
    for i in range(5):
        b.beam((0.14 + 0.02 * i, 0.217, -0.50 + 0.1 * i), (0.66 + 0.16 * (i % 2), 0.217, -0.50 + 0.1 * i), 0.09, 0.022)
    X0, X1, Z0, Z1 = -0.68, 0.86, -0.67, 0.34
    for x, z in ((X0, Z0), (X0, Z1), (X1, Z0), (X1, Z1), (0.23, Z0), (0.23, Z1)):
        b.beam((x, 0.13, z), (x, 1.24, z), 0.06, up=(0, 0, 1))
    for z in (Z0, Z1):
        b.beam((X0 - 0.07, 1.20, z), (X1 + 0.07, 1.20, z), 0.07)
    for x in (X0, X1, 0.23):
        b.beam((x, 1.26, Z0 - 0.08), (x, 1.26, Z1 + 0.08), 0.07 if x != 0.23 else 0.06)
    for x, z, q in ((X1, Z1, -0.30), (X1, Z0, 0.30), (X0, Z1, -0.30)):
        b.beam((x, 0.90, z), (x, 1.22, z + q), 0.04, up=(1, 0, 0))
    b.stones(0.55, 0.05, 0.205, 5)
    b.stones(*POT, 0.338, 3, 0.13)
    b.lathe((VAT[0], 0, VAT[1]), [(0.235, 0.313 if half else 0.203), (0.0, 0.315 if half else 0.205)], 14, 'bois' if half else 'dalle')

b.unseen()
b.finish(out, int(samples))
