"""The Métallurgie's building site, two states cut out of the finished one (already painted: its .glb and its 2048 px
picture), their scaffolding from chantier.py. Its own crane lifts for the second one.

  blender -b --factory-startup -P tools/blender/humains/metallurgie_chantier.py -- <1|2> <out> [samples] <metallurgie.glb> <metallurgie-couleur.png>
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb  # noqa: E402

state, out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
two = state == '2'
full = from_glb(glb, png)
b = Site(40 + two)
VAT = (0.880, 0.055)
PIERS = {(-1.04, 0.79): 0.62, (0.525, 0.78): 0.79, (-1.08, -0.63): 0.95}  # the stone corners, how high the first state has them


def height(lo, hi, c, mat):
    x, y, z = c
    size = hi - lo
    pier = next((h for (px, pz), h in PIERS.items() if lo[0] > px - 0.205 and hi[0] < px + 0.205 and lo[2] > pz - 0.17 and hi[2] < pz + 0.17 and abs(x - px) < (0.143 if px > 0 else 0.2)), None)
    if not two:
        if pier:
            return pier
        if x > 0.60 and z < 0.46:
            return 0.60 if y < 0.578 else None  # the annex up to its blue panels
        if z > 0.76:
            return 9 if y < 0.04 else None  # of the front, the doorstep
        return 0.19 if y < 0.21 or lo[1] < 0.15 else None  # the stone foot all round, the walls' own feet
    if x > 0.56 and y > 0.66 and z > -0.60 and not (x < 0.80 and y > 1.28 and z < -0.28):
        if np.hypot(x - VAT[0], z - VAT[1]) < 0.36:
            return 1.112 if y < 1.14 else None  # the vat's glass in its posts, no dome yet
        return 9 if x < 1.21 and y < 1.31 and z < -0.36 else None  # its iron screen
    if y > 1.36 and z > -0.29:
        return 9 if x < -0.60 and (z > 0.44 and (x < -0.90 or y > 1.42 or z < 0.72)) and not (size[0] > 0.3 and size[2] > 0.3) and y > 1.30 and crane(c, lo, hi) else None
    if z > 0.85 and hi[1] > 1.3 and -0.42 < x < 0.07:
        return None  # the banner
    return 1.352 if z > -0.29 else 9


def crane(c, lo, hi):
    """Its foot, mast, jib and hook, on the front left corner."""
    x, y, z = c
    if y < 1.52:
        return x < -0.745 and 0.42 < z < 0.73
    mast = -0.885 < x < -0.75 and 0.53 < z < 0.67
    jib = x < -0.60 and abs(z - (0.632 + (x + 0.665) * 0.258)) < 0.13 and y > 1.50
    return mast and y < 2.0 or jib


b.take(full, height)
if two:
    ring, _ = b.square(-1.0, 0.54, -0.32, 0.77, 1)
    b.inside(ring, [1.352] * 4, 0.70, 0.06, mat='bois')
    b.lathe((VAT[0], 0, VAT[1]), [(0.30, 1.10), (0.335, 1.10), (0.335, 1.128), (0.0, 1.13)], 16, 'bois')  # boards over it, no dome yet
    # the front roof's bare frame: its ridge, its rafters, its wall plates; the gable's posts
    RIDGE, L, R = V(-0.25, 1.905, 0), V(-0.905, 1.36, 0), V(0.475, 1.375, 0)
    at = lambda p, z: p + V(0, 0, z)
    b.beam(at(RIDGE, -0.34) - V(0, 0.045, 0), at(RIDGE, 0.80) - V(0, 0.045, 0), 0.07, 0.09)
    for p in (L, R):
        b.beam(at(p, -0.33), at(p, 0.80), 0.08, 0.07)
        for z in (0.735, 0.47, 0.20, -0.07):
            d = p - RIDGE
            b.beam(at(RIDGE, z), at(p + d * 0.05, z) + V(0, 0.03, 0), 0.055, 0.06)
        for s in (0.5,):
            b.beam(at(RIDGE + (p - RIDGE) * s, -0.32) + V(0, 0.05, 0), at(RIDGE + (p - RIDGE) * s, 0.77) + V(0, 0.05, 0), 0.04, 0.035)
    for z in (0.735, 0.20):
        b.beam((-0.86, 1.39, z), (0.44, 1.39, z), 0.06, 0.07)
        b.beam((-0.25, 1.40, z), (-0.25, 1.83, z), 0.06, up=(0, 0, 1))
        for e in (-1, 1):
            b.beam((-0.25 + e * 0.38, 1.41, z), (-0.25 + e * 0.13, 1.74, z), 0.045, up=(0, 0, 1))
    for i in range(3):
        b.beam((-0.60, 1.437, 0.28 + 0.10 * i), (0.12 - 0.08 * i, 1.437, 0.28 + 0.10 * i), 0.09, 0.022)
else:
    b.quad([(-1.0, 0.05, -0.78), (0.72, 0.05, -0.78), (0.72, 0.05, 0.76), (-1.0, 0.05, 0.76)], (0, 1, 0), 'dalle')
    b.quad([(0.60, 0.17, -0.62), (1.30, 0.17, -0.62), (1.30, 0.17, 0.38), (0.60, 0.17, 0.38)], (0, 1, 0), 'dalle')
    for (px, pz), h in PIERS.items():
        x0, x1, z0, z1 = {-1.04: (-1.175, -0.905, 0.69, 0.885), 0.525: (0.44, 0.61, 0.69, 0.87), -1.08: (-1.17, -0.985, -0.72, -0.54)}[px]
        b.quad([(x0, h, z0), (x1, h, z0), (x1, h, z1), (x0, h, z1)], (0, 1, 0), 'pierre')
    for x in np.linspace(-0.85, 0.40, 6):  # the floor, half its boards on
        b.beam((x, 0.11, -0.72), (x, 0.11, 0.70), 0.055, 0.07)
    for i in range(6):
        b.beam((-0.93 + 0.02 * i, 0.157, -0.60 + 0.1 * i), (0.02 + 0.14 * (i % 2), 0.157, -0.60 + 0.1 * i), 0.09, 0.022)
    # the timber frame's posts and rails, its sills on the stone foot
    X0, X1, Z0, Z1 = -0.96, 0.50, -0.755, 0.735
    for x in (X0, X1):
        for z in (Z0, -0.30, 0.22, Z1):
            b.beam((x, 0.18, z), (x, 1.27, z), 0.055, up=(0, 0, 1))
        b.beam((x, 0.21, Z0), (x, 0.21, Z1), 0.07)
        b.beam((x, 1.295, Z0 - 0.06), (x, 1.295, Z1 + 0.06), 0.07)
        b.beam((x, 0.82, Z0), (x, 0.82, Z1), 0.045)
    for x in (-0.46, 0.05):
        b.beam((x, 0.18, Z0), (x, 1.25, Z0), 0.055, up=(0, 0, 1))
    for z in (Z0, Z1):
        b.beam((X0 - 0.06, 1.24, z), (X1 + 0.06, 1.24, z), 0.065)
    b.beam((X0, 1.24, -0.30), (X1, 1.24, -0.30), 0.06)
    for x, z, q in ((X1, Z1, -0.32), (X1, Z0, 0.32), (X0, Z1, -0.32)):
        b.beam((x, 0.90, z), (x, 1.24, z + q), 0.04, up=(1, 0, 0))
    b.stones(0.92, 0.02, 0.18, 5, 0.14)
    b.stones(-0.10, 0.45, 0.09, 4, 0.13)

b.scaffold(1.43, (-1.10, 1.08), (0.92, 1.56) if two else (0.92,), 2.06 if two else 1.36,
           gates=((1, 0.42, 0.74),), braces=((0, -1), (1, 0), (3, 0)), reach=((0.34, 0.28, 0.40, 0.28), (0.34, 0.30, 0.36, 0.30)),
           ladders=((0, 0.50, 0),) + (((3, 0.80, 1),) if two else ()),
           sheets=((0, 0.03, 0.32, 'bande'),) if two else ((1, 0.78, 0.985, 'bande'), (0, 0.03, 0.30, 'toile')))
b.finish(out, int(samples))
