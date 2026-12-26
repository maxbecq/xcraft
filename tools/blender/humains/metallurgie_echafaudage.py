"""The Métallurgie's scaffolding, piece by piece as it goes up: one storey round it, open at the door and the front left corner, a
second on the left and the back. What lifts: a mast at that corner, turned by a capstan on the ground. Nodes as
caserne_echafaudage.py.

  blender -b --factory-startup -P tools/blender/humains/metallurgie_echafaudage.py -- <out> <samples> <metallurgie.glb> <metallurgie-couleur.png>
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb, tree  # noqa: E402

out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
solid = tree(from_glb(glb, png))
b = Site(42)
PLAN = [(1.46, -1.12), (1.46, 0.62), (0.80, 0.62), (0.80, 1.09), (0.34, 1.09), (-0.62, 1.09), (-1.46, 0.40), (-1.46, -1.12)]
b.node('echafaudage')
ends = b.fit([
    dict(plan=PLAN, y=0.92, top=1.37, on='sol', wide=0.10, open=(4, 5), ladders={0: 0.62}, braces={0: 0, 6: 0}),
    dict(plan=PLAN, y=1.56, top=2.02, on='poteaux', ground=True, wide=0.07, rows=1, open=(0, 1, 2, 3, 4, 5), ladders={6: 0.45}, braces={7: 0, 6: 1}, sheets=[(7, 0.10, 0.36, 'toile')]),
], solid)
print('chantier : pièces à la fin de chaque niveau', ends)

MAST, HEAD, TIP = V(-1.42, 0, 0.74), 2.62, V(-0.42, 2.50, 1.42)
DRUM = V(-1.22, 0.38, 1.25)
b.node('treuil')
b.starts.append(len(b.verts))
b.beam(MAST, MAST + V(0, HEAD, 0), 0.075, up=(0, 0, 1))
way = (TIP - MAST) * (1, 0, 1)
far = np.linalg.norm(way)
way = way / far
arm = lambda s: MAST + way * s + V(0, HEAD - 0.10 + (TIP[1] + 0.195 - HEAD) * s / far, 0)
b.beam(arm(-0.10), arm(far + 0.05), 0.06, 0.075)
b.beam(MAST + way * 0.03 + V(0, 1.92, 0), arm(0.50), 0.045)
b.beam(MAST + V(0, 0.03, -0.26), MAST + V(0, 0.03, 0.30), 0.07, 0.06)  # its foot, stayed both ways
b.beam(MAST + V(-0.13, 0.032, 0), MAST + V(0.13, 0.032, 0), 0.07, 0.058)
for e in (-1, 1):
    b.beam(MAST + V(0, 0.05, 0.27 if e > 0 else -0.23), MAST + V(0, 0.34 if e > 0 else 0.62, e * 0.03), 0.045, up=(1, 0, 0))
back = (DRUM - MAST) * (1, 0, 1)
back = back / np.linalg.norm(back)
low, top = MAST + V(0, 0.245, 0) + back * 0.075, MAST + V(0, HEAD - 0.19, 0) + way * 0.075
for p, w in ((low, back), (top, way), (TIP, way)):
    b.pulley(b.frame(p, np.cross(w, V(0, 1, 0)), (0, 1, 0))[1])
b.beam(TIP + V(0, 0.015, 0), TIP + V(0, 0.07, 0), 0.06, 0.03, 'fer', up=way)
for e in (-1, 1):  # what the capstan stands on
    b.beam(DRUM * (1, 0, 1) + V(-0.17, 0.02, 0.09 * e), DRUM * (1, 0, 1) + V(0.17, 0.02, 0.09 * e), 0.06, 0.04)
side = np.cross(V(0, 1, 0), back)
b.rope(DRUM * (1, 0, 1) + V(0, 0.245, 0) + side * 0.055, low + V(0, -0.034, 0))
b.rope(low + back * 0.0 + V(0, 0.03, 0), top - V(0, 0.03, 0))
b.rope(top + V(0, 0.034, 0), TIP + V(0, 0.034, 0))
b.capstan(DRUM, R=0.35)
b.load(TIP, 0.34, 2.32, across=(1, 0, 0), kind='poutres')
b.meets(solid)
b.finish(out, int(samples))
