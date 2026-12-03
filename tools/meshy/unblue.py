"""Blue tints off the skin (the user, 04/12, the Titan: "nettoyer sa texture qui a des reflets bleus partout"). Meshy
shaded its pale skin with bluish darks, which the game's teamSkin (b - max(1.5 r, g)) half took for the team colour:
every texel but the team cloth's (strong blue, and a few texels round it) has its green and blue brought down under its
red: a warm stone grey (the blue alone taken out left it green). Run after teamred.py / teamgrow.py, before compress.sh.
Usage: Blender -b --factory-startup -P tools/meshy/unblue.py -- in.glb out.glb
"""
import sys

import bpy
import numpy as np

src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = max((o for o in bpy.context.scene.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))
img = next(n.image for n in o.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE")
W, H = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)
r, g, b = px[..., 0], px[..., 1], px[..., 2]
cloth = (b - np.maximum(r * 1.5, g)) > 0.2
for _ in range(3):  # its edges and folds, next to it
    near = cloth.copy()
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            near |= np.roll(np.roll(cloth, dy, 0), dx, 1)
    cloth = near
fix = ~cloth & ((b > r * 0.92) | (g > r))
px[..., 1] = np.where(fix, np.minimum(g, r), g)
px[..., 2] = np.where(fix, np.minimum(b, r * 0.92), b)
img.pixels[:] = px.ravel()
img.pack()
print("UNBLUE", int(fix.sum()), "texels of", W * H, "; cloth", int(cloth.sum()))
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
