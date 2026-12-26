"""The Marché's building site, one state cut out of the finished one (its .glb unpacked by fini.mjs, its picture), bare
walls: its plinth and its walls half up, its windows empty, the bare timbers of its roof. Its scaffolding and its engine are apart (marche_echafaudage.py).

  blender -b --factory-startup -P tools/blender/humains/marche_chantier.py -- 1 <out> [samples] <marche.glb> <marche.png>
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb, quench, tree  # noqa: E402

_, out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
full = from_glb(glb, png)
solid = tree(full)
b = Site(64)
X0, X1, Z0, Z1, FLOOR = -0.93, 0.97, -1.03, 0.83, 0.345
ring0, stretch = b.square(X0, X1, Z0, Z1, 6)
ring = lambda y: ring0(max(y, FLOOR))
H = [1.02, 1.02, 0.90, 0.72, 0.60, 0.66, 0.66, 0.60, 0.52, 0.52, 0.66, 0.80, 0.80, 0.92, 0.92, 1.02, 1.02, 1.10, 1.10, 1.02, 1.10, 1.02, 1.10, 1.10]


def height(lo, hi, c, mat):
    size = hi - lo
    if lo[1] > 0.8 or min(size[0], size[2]) < 0.01 and size[1] > 1:
        return None  # its roof, its awning, its flags, its glass
    if c[2] > 0.955 and -0.20 < c[0] < 0.75 and c[1] < 0.75:
        return 9  # the crates and barrels before it, of use on a site
    if c[2] > 0.95 and c[1] > 0.31:
        return None
    if hi[1] < 0.34:
        return 9
    return 9 if c[1] < 0.33 else H[stretch(c)]


quench(full, glass=True)
b.take(full, height, parts=True)
b.inside(ring, H, FLOOR, 0.10, ground='dalle')
b.backing(ring, H, 0.03)
b.crown(solid, ring, H)
b.course(ring, H, 0.10, chance=0.35, most=1.18)
# posts, plates, the hips of the roof up to its lantern's frame
E, TOP = 0.76, 1.46
C = V((X0 + X1) / 2, 0, (Z0 + Z1) / 2)
on = lambda x, y, z: C + V(x, y, z)
for s in (-1, 1):
    for t in (-1, 0, 1):
        b.beam(on(s * E, FLOOR, t * E), on(s * E, TOP, t * E), 0.06, up=(0, 0, 1))
        if t:
            b.beam(on(s * E, TOP + 0.08, t * E) + V(s, -0.62, t) * 0.10, on(s * 0.24, 2.06, t * 0.24), 0.05, 0.06)
    b.beam(on(s * E, TOP + 0.03, -E - 0.1), on(s * E, TOP + 0.03, E + 0.1), 0.065)
    b.beam(on(-E - 0.1, TOP + 0.08, s * E), on(E + 0.1, TOP + 0.08, s * E), 0.06)
    b.beam(on(s * 0.24, 2.09, -0.30), on(s * 0.24, 2.09, 0.30), 0.055)
    b.beam(on(-0.30, 2.13, s * 0.24), on(0.30, 2.13, s * 0.24), 0.05)
    b.beam(on(s * 0.50, 1.80, -0.50), on(s * 0.50, 1.80, 0.50), 0.045)
    b.beam(on(-0.50, 1.77, s * 0.50), on(0.50, 1.77, s * 0.50), 0.045)
    b.beam(on(s * E, TOP + 0.09, 0), on(s * 0.24, 2.06, 0), 0.045)
    b.beam(on(0, TOP + 0.12, s * E), on(0, 2.10, s * 0.24), 0.045)
b.stones(0.30, 0.10, FLOOR, 4, 0.14)
b.unseen(back=True)
# the team's colour: its plinth
def team(x, y, z, n):
    goods = (z > 0.965) & (x > -0.2) & (x < 0.75)
    return ~goods & (y > 0.135) & (y < 0.32) & (np.abs(n[:, 1]) < 0.6)


b.finish(out, int(samples), None, b.team(team))
