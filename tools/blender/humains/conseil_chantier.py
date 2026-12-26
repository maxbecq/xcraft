"""The Conseil des Échevins's building site, one state cut out of the finished one (its .glb unpacked by fini.mjs, its picture), bare
walls: its walls and its corner turrets half up, its windows still blind, the timber of its nave. Its scaffolding and its engine are apart (conseil_echafaudage.py).

  blender -b --factory-startup -P tools/blender/humains/conseil_chantier.py -- 1 <out> [samples] <conseil.glb> <conseil.png>
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb, quench, tree  # noqa: E402

_, out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
full = from_glb(glb, png)
solid = tree(full)
b = Site(70)
R, N = 1.66, 8
ring, stretch = b.square(-R, R, -R, R, N)
# right (from the back), front (from the right), left (from the front), back (from the left)
H = [1.16, 1.16, 1.02, 0.90, 0.78, 0.78, 0.92, 0.92, 0.92, 0.92, 0.78, 0.78, 0.78, 0.78, 0.96, 0.96, 0.96, 0.96, 1.08, 1.08, 1.16, 1.16, 1.16, 1.16, 1.16, 1.16, 1.24, 1.24, 1.24, 1.24, 1.16, 1.16]


def height(lo, hi, c, mat):
    if max(abs(c[0]), abs(c[2])) < 1.45:
        return None
    return H[stretch(c)]


quench(full, True)
P = np.array(full.verts)
flag = lambda p: any(abs(abs(p[:, i]).mean() - at) < 0.008 and np.ptp(p[:, i]) < 0.004 and 1.43 < abs(p[:, 2 - i]).min() < 1.77 for i, at in ((0, 1.83), (2, 1.80), (2, 1.83))) and p[:, 1].min() > 0.64
full.faces = [f for f in full.faces if not flag(P[f[0]])]  # its banners
b.take(full, height)
b.inside(ring, H, 0.10, 0.16, ground='dalle')
b.backing(ring, H, 0.06, (11, 12))
b.crown(solid, ring, H, 0.5)
b.course(ring, H, 0.16, chance=0.4, most=1.34, tall=(0.075, 0.11))
# the nave's timber: posts round it, their plates, the floor under its glass dome to come
E, TOP = 1.05, 1.62
for x in (-E, 0.0, E):
    for z in (-E, 0.0, E):
        if x or z:
            b.beam((x, 0.10, z), (x, TOP, z), 0.085, up=(0, 0, 1))
for s in (-E, E):
    b.beam((s, TOP + 0.045, -E - 0.14), (s, TOP + 0.045, E + 0.14), 0.09)
    b.beam((-E - 0.14, TOP + 0.13, s), (E + 0.14, TOP + 0.13, s), 0.085)
    for t in (-1, 1):
        b.beam((s, TOP - 0.40, t * E), (s, TOP, t * (E - 0.40)), 0.05, up=(1, 0, 0))
        b.beam((t * E, TOP - 0.40, s), (t * (E - 0.40), TOP + 0.08, s), 0.05, up=(0, 0, 1))
b.beam((0, TOP + 0.045, -E - 0.14), (0, TOP + 0.045, E + 0.14), 0.09)
for i in range(10):  # the joists of the floor under the dome, the engine on them
    z = -0.88 + 0.21 * i
    b.beam((-E - 0.12, TOP + 0.13, z), (E + 0.12, TOP + 0.13, z), 0.06, 0.08)
for i in range(4):
    b.beam((0.30 + 0.14 * i, TOP + 0.182, -0.95 + 0.06 * (i % 2)), (0.30 + 0.14 * i, TOP + 0.182, 0.35 + 0.18 * (i % 3)), 0.125, 0.024)
b.stones(0.55, 0.55, 0.10, 5, 0.17)
b.unseen()
# the team's colour: its corner turrets' panels, the band where its line of energy will run
def team(x, y, z, n):
    far, near = np.maximum(np.abs(x), np.abs(z)), np.minimum(np.abs(x), np.abs(z))
    door = (z > 1.4) & (np.abs(x) < 0.46)
    return (far > R - 0.05) & (np.abs(n[:, 1]) < 0.6) & ~door & ((y > 0.55) & (near > 1.42) | (y > 0.35) & (y < 0.46))


def tone(P, N, mat):  # its floor and its inner faces alone, nearer the finished one's shade
    k = np.isin(mat, ('pierre', 'dalle')) & (np.maximum(np.abs(P[:, 0]), np.abs(P[:, 2])) < R - 0.05)
    cool = np.where(np.isin(mat, ('pierre', 'dalle'))[:, None], np.array([0.93, 0.96, 1.01]), 1.0)  # its new stone as grey as the finished one's
    return cool * np.where(k[:, None], 0.80, 1.0)


b.finish(out, int(samples), None, b.team(team), tone)
