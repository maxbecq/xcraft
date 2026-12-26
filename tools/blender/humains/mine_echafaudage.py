"""The Mine's scaffolding, piece by piece as it goes up: low round its walls, higher behind, open before its gate. What lifts: a small crane with a
peg wheel on its mast. Nodes as
caserne_echafaudage.py.

  blender -b --factory-startup -P tools/blender/humains/mine_echafaudage.py -- <out> <samples> <mine.glb> <mine.png>
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb, tree  # noqa: E402

out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
solid = tree(from_glb(glb, png))
b = Site(74)
PLAN = [(1.27, -1.38), (1.27, 0.95), (0.40, 0.95), (-0.60, 0.95), (-1.27, 0.95), (-1.27, -0.74), (-0.16, -0.74), (-0.16, -1.38)]
b.node('echafaudage')
ends = b.fit([
    dict(plan=PLAN, y=0.72, top=1.14, on='sol', open=(2, 3), ladders={0: 0.50}, braces={0: 0, 4: 0}),
    dict(plan=PLAN, y=1.30, top=1.74, on='poteaux', ground=True, open=(1, 2, 3, 4), ladders={5: 0.45}, sheets=[(7, 0.10, 0.60, 'toile')]),
], solid, 0.85)
print('chantier : pièces à la fin de chaque niveau', ends)
b.node('treuil')
b.starts.append(len(b.verts))
TIP = V(-0.08, 2.02, 1.32)
b.crane((-1.02, 1.12), 2.20, TIP, 0.46, 0.31)
b.load(TIP, 0.34, 1.84, across=(1, 0, 0), kind='poutres')
b.meets(solid)
b.finish(out, int(samples))
