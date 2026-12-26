"""The Tour alchimistique's scaffolding, piece by piece as it goes up: four storeys to the top of the tower (the user, 26/12:
« l'échafaudage ne monte pas suffisamment haut »), open to the front. What lifts: a gantry on the joists of the floors to come,
its peg wheel, its jib out over the front. Nodes as
caserne_echafaudage.py.

  blender -b --factory-startup -P tools/blender/humains/tour_echafaudage.py -- <out> <samples> <tour.glb> <tour.png>
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb, tree  # noqa: E402

out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
solid = tree(from_glb(glb, png))
b = Site(72)
b.snug = True
PLAN = [(0.95, -0.95), (0.95, 0.95), (-0.95, 0.95), (-0.95, -0.95)]
b.node('echafaudage')
ends = b.fit([
    dict(plan=PLAN, y=0.92, top=1.36, on='sol', open=(1,), wide=0.15, ladders={0: 0.62}, braces={2: 0, 3: 0}),
    dict(plan=PLAN, y=1.60, top=2.04, on='poteaux', open=(1,), wide=0.13, rows=1, ladders={0: 0.40}, braces={2: 1, 3: 1}),
    dict(plan=PLAN, y=2.28, top=2.72, on='poteaux', open=(1,), wide=0.13, rows=1, ladders={0: 0.62}, braces={2: 0, 3: 0}, sheets=[(2, 0.10, 0.45, 'toile')]),
    dict(plan=PLAN, y=2.96, top=3.44, on='poteaux', open=(1,), wide=0.13, rows=1, ladders={0: 0.40}, braces={2: 1, 3: 1}),
], solid, 1.0)
print('chantier : pièces à la fin de chaque niveau', ends)
b.node('treuil')
b.starts.append(len(b.verts))
AXLE = V(0.10, 2.38, 0.02)  # its axis along x: the wheel's face to the right
P = b.gantry(AXLE, (-1, 0, 0), 1.75, (-0.17, 0.20), 0.27, (-1.08, 0.27))
b.rope(AXLE + V(-0.115, -0.052, 0.02), P + V(0, 0.034, 0))
b.pegwheel(AXLE, (-1, 0, 0), R=0.31, drum=(0.075, 0.155), end=0.235, n=12)
b.load(P, 0.31, 2.34, across=(1, 0, 0))
b.meets(solid)
b.finish(out, int(samples))
