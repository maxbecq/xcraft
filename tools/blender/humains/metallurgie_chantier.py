"""The Métallurgie's building site, three states cut out of the finished one (already painted: its .glb and its 2048 px
picture), bare walls: 1 the stone foot and the timber frame, milieu the walls half filled in, 2 the walls up, the back
roof on, the front one in rafters. The scaffolding and what lifts are apart (metallurgie_echafaudage.py).

  blender -b --factory-startup -P tools/blender/humains/metallurgie_chantier.py -- <1|milieu|2> <out> [samples] <metallurgie.glb> <metallurgie-couleur.png>
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb  # noqa: E402

state, out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
two, half = state == '2', state == 'milieu'
full = from_glb(glb, png)
b = Site(44 if half else 40 + two)
VAT = (0.880, 0.055)
# the stone corners, how high they stand, and the top of a corner cut there
PIERS = {(-1.04, 0.79): 1.25 if half else 0.25, (0.525, 0.78): 1.25 if half else 0.56, (-1.08, -0.63): 1.36 if half else 0.81}
ring, stretch = b.square(-1.0, 0.53, -0.80, 0.765)
H = [0.62, 0.62, 0.62, 0.62, 0.80, 0.80, 0.80, 0.96, 1.10, 1.14, 1.05, 0.90] if half else [0.0] * 12  # the walls between the timbers


def height(lo, hi, c, mat):
    """Walls are cut, all the rest is there whole or not at all."""
    m, size = (lo + hi) / 2, hi - lo
    pier = next((h for (px, pz), h in PIERS.items() if abs(m[0] - px) < 0.12 and abs(m[2] - pz) < 0.12 and max(size[0], size[2]) < 0.40), None)
    if max(size) < (0.155 if two else 0.11) or m[0] < -1.2 and lo[1] > 1.2:  # its own crane's hook
        return None
    if two and m[2] < -0.80 and size[2] < 0.06:  # what dresses its back, that the game never shows
        return None
    near_vat = np.hypot(m[0] - VAT[0], m[2] - VAT[1])
    if not two:
        if pier:
            return 9 if hi[1] < pier else None
        if m[0] > 0.56 and m[2] < 0.46:  # the annex
            return 9 if hi[1] < (0.71 if half or near_vat > 0.3 else 0.605) else None
        if hi[1] < 0.21:
            return 9 if m[2] < 0.70 or half else None
        if half and size[1] > 1 and max(size[0], size[2]) > 0.8:
            return H[stretch(c)]
        return 9 if half and hi[1] < 0.60 and m[2] < 0.7 else None
    if m[0] > 0.56 and lo[1] > 0.58 and m[2] > -0.62 and not (lo[1] > 1.28 and m[2] < -0.31 and m[0] < 0.80):
        return 9 if hi[1] < 1.135 and near_vat < 0.36 or hi[1] < 0.71 else None  # the vat, no dome nor iron screen yet
    if m[2] < -0.29:
        return 9
    return None if lo[1] > 1.34 or hi[1] > 1.45 else 9


b.take(full, height, parts=True)
if two:
    b.inside(b.square(-1.0, 0.54, -0.32, 0.77, 1)[0], [1.352] * 4, 0.70, 0.06, mat='bois')
    b.lathe((VAT[0], 0, VAT[1]), [(0.30, 1.13), (0.335, 1.13), (0.335, 1.158), (0.0, 1.16)], 16, 'bois')  # boards over it, no dome yet
    b.lathe((VAT[0], 0, VAT[1]), [(0.345, 0.70), (0.0, 0.703)], 16, 'fer')
    b.beam((-0.185, 0.98, 0.835), (-0.185, 1.16, 0.835), 0.20, 0.11, 'pierre', up=(0, 0, 1))  # the arch's keystone, its banner not hung yet
    # the front roof's bare frame: its ridge, its rafters, its wall plates; the gable's posts
    RIDGE, L, R = V(-0.25, 1.905, 0), V(-0.905, 1.36, 0), V(0.475, 1.375, 0)
    at = lambda p, z: p + V(0, 0, z)
    b.beam(at(RIDGE, -0.34) - V(0, 0.045, 0), at(RIDGE, 0.80) - V(0, 0.045, 0), 0.07, 0.09)
    for p in (L, R):
        b.beam(at(p, -0.33), at(p, 0.80), 0.08, 0.07)
        for z in (0.735, 0.47, 0.20, -0.07):
            d = p - RIDGE
            b.beam(at(RIDGE, z), at(p + d * 0.05, z) + V(0, 0.03, 0), 0.055, 0.06)
        b.beam(at((RIDGE + p) / 2, -0.32) + V(0, 0.05, 0), at((RIDGE + p) / 2, 0.77) + V(0, 0.05, 0), 0.04, 0.035)
    for z in (0.735, 0.20):
        b.beam((-0.86, 1.39, z), (0.44, 1.39, z), 0.06, 0.07)
        b.beam((-0.25, 1.40, z), (-0.25, 1.83, z), 0.06, up=(0, 0, 1))
        for e in (-1, 1):
            b.beam((-0.25 + e * 0.38, 1.41, z), (-0.25 + e * 0.13, 1.74, z), 0.045, up=(0, 0, 1))
    for i in range(3):
        b.beam((-0.60, 1.437, 0.28 + 0.10 * i), (0.12 - 0.08 * i, 1.437, 0.28 + 0.10 * i), 0.09, 0.022)
else:
    b.quad([(-1.0, 0.05, -0.78), (0.52, 0.05, -0.78), (0.52, 0.05, 0.76), (-1.0, 0.05, 0.76)], (0, 1, 0), 'dalle')
    if half:
        b.inside(ring, H, 0.05, 0.09, ground=None)
        b.quad([(-0.58, 0.04, 0.784), (0.22, 0.04, 0.784), (0.22, 0.73, 0.784), (-0.58, 0.73, 0.784)], (0, 0, 1), 'noir')  # no door yet
        for x in (-0.61, 0.25):
            b.beam((x, 0.03, 0.80), (x, 0.80, 0.80), 0.06, up=(0, 0, 1))
        b.beam((-0.68, 0.77, 0.80), (0.32, 0.77, 0.80), 0.07)
        b.lathe((VAT[0], 0, VAT[1]), [(0.32, 0.70), (0.335, 0.70), (0.335, 0.728), (0.0, 0.73)], 16, 'bois')
    else:
        b.quad([(0.60, 0.17, -0.62), (1.30, 0.17, -0.62), (1.30, 0.17, 0.38), (0.60, 0.17, 0.38)], (0, 1, 0), 'dalle')
        b.stones(0.92, 0.02, 0.18, 5, 0.14)
    for x in np.linspace(-0.85, 0.40, 6):  # the floor, half its boards on
        b.beam((x, 0.11, -0.72), (x, 0.11, 0.70), 0.055, 0.07)
    for i in range(6):
        b.beam((-0.93 + 0.02 * i, 0.157, -0.60 + 0.1 * i), (0.02 + 0.14 * (i % 2), 0.157, -0.60 + 0.1 * i), 0.09, 0.022)
    # the timber frame's posts and rails, its sills on the stone foot
    X0, X1, Z0, Z1 = -0.96, 0.49, -0.755, 0.72
    for x in (X0, X1):
        for z in (Z0, -0.30, 0.22, Z1):
            b.beam((x, 0.18, z), (x, 1.27, z), 0.055, up=(0, 0, 1))
        b.beam((x, 1.295, Z0 - 0.06), (x, 1.295, Z1 + 0.06), 0.07)
        if not half:
            b.beam((x, 0.21, Z0), (x, 0.21, Z1), 0.07)
            b.beam((x, 0.82, Z0), (x, 0.82, Z1), 0.045)
    for x in (-0.46, 0.05):
        b.beam((x, 0.18, Z0), (x, 1.25, Z0), 0.055, up=(0, 0, 1))
    for z in (Z0, Z1):
        b.beam((X0 - 0.06, 1.24, z), (X1 + 0.06, 1.24, z), 0.065)
    b.beam((X0, 1.24, -0.30), (X1, 1.24, -0.30), 0.06)
    for x, z, q in ((X1, Z1, -0.32), (X1, Z0, 0.32), (X0, Z1, -0.32)):
        b.beam((x, 0.90, z), (x, 1.24, z + q), 0.04, up=(1, 0, 0))
    if half:  # the front roof's first timbers, laid ready
        b.beam((-0.80, 1.35, -0.62), (0.34, 1.35, -0.62), 0.06)
        b.beam((-0.76, 1.35, -0.52), (0.38, 1.35, -0.52), 0.06)
    b.stones(-0.10, 0.45, 0.09, 4, 0.13)
b.unseen()
b.finish(out, int(samples))
