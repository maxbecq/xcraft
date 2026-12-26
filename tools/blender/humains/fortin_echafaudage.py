"""The Fortin's scaffolding, piece by piece as it goes up: one storey, open to the front. What lifts: a low gantry on the
gun deck's timbers, its peg wheel, its jib out over the front. Nodes as caserne_echafaudage.py.

  blender -b --factory-startup -P tools/blender/humains/fortin_echafaudage.py -- <out> <samples> <fortin.glb> <fortin.png>
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb, tree  # noqa: E402

out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
solid = tree(from_glb(glb, png))
b = Site(58)
b.snug = True
PLAN = [(0.95, -0.95), (0.95, 0.95), (-0.95, 0.95), (-0.95, -0.95)]
b.node('echafaudage')
ends = b.fit([
    dict(plan=PLAN, y=0.70, top=1.12, on='sol', open=(1,), wide=0.15, ladders={0: 0.62}, braces={0: 0, 3: 0}, sheets=[(2, 0.10, 0.45, 'toile')]),
], solid, 0.80)
print('chantier : pièces à la fin de chaque niveau', ends)
AXLE = V(0.06, 1.50, 0.02)  # its axis along x: the wheel's face to the right
b.node('treuil')
b.starts.append(len(b.verts))
P = b.gantry(AXLE, (-1, 0, 0), 0.872, (-0.17, 0.20), 0.27, (-1.05, 0.27))
b.rope(AXLE + V(-0.115, -0.052, 0.02), P + V(0, 0.034, 0))
b.pegwheel(AXLE, (-1, 0, 0), R=0.31, drum=(0.075, 0.155), end=0.235, n=12)
b.load(P, 0.31, 1.48, across=(1, 0, 0))
b.meets(solid)
b.finish(out, int(samples))
