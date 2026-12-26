"""The Créaturium's scaffolding, piece by piece as it goes up: low round its ring, open before its gate. What lifts: a small crane with a peg wheel on
its mast. Nodes as
caserne_echafaudage.py.

  blender -b --factory-startup -P tools/blender/humains/creaturium_echafaudage.py -- <out> <samples> <creaturium.glb> <creaturium.png>
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb, tree  # noqa: E402

out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
solid = tree(from_glb(glb, png))
b = Site(80)
b.snug = True
PLAN = [(1.45, -0.62), (1.45, 0.62), (0.70, 1.45), (-0.70, 1.45), (-1.45, 0.62), (-1.45, -0.62), (-0.62, -1.48), (0.62, -1.48)]
b.node('echafaudage')
ends = b.fit([
    dict(plan=PLAN, y=0.58, top=1.00, on='sol', open=(2, 3), wide=0.09, ladders={0: 0.55}, braces={1: 0, 5: 0}, sheets=[(4, 0.10, 0.60, 'toile')]),
], solid, 0.9)
print('chantier : pièces à la fin de chaque niveau', ends)
b.node('treuil')
b.starts.append(len(b.verts))
TIP = V(-0.30, 2.08, 1.49)
b.crane((-1.14, 1.12), 2.26, TIP, 0.55, 0.44)
b.load(TIP, 0.31, 1.90, across=(1, 0, 0))
b.meets(solid)
b.finish(out, int(samples))
