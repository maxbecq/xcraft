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

b.node('treuil')
b.starts.append(len(b.verts))
TIP = V(-0.42, 2.50, 1.42)
b.derrick((-1.42, 0.74), 2.62, TIP, (-1.22, 0.38, 1.25))
b.load(TIP, 0.34, 2.32, across=(1, 0, 0), kind='poutres')
b.meets(solid)
b.finish(out, int(samples))
