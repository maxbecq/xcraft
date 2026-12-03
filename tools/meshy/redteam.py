"""Repaints a Rodin model's red cloth (banners, capes) team blue, so the team shader colours it.
Usage: Blender -b --factory-startup -P tools/meshy/redteam.py -- in.glb out.glb
"""
import sys

import bpy
import numpy as np

src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for img in bpy.data.images:
    if not img.size[0]:
        continue
    px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
    r, g, b = px[:, 0], px[:, 1], px[:, 2]
    red = (r > 0.12) & (r > 1.7 * g) & (r > 1.7 * b)
    k = r[red] + 0.3 * g[red]
    px[red, 0], px[red, 1], px[red, 2] = 0.12 * k, 0.22 * k, k
    print("REDTEAM", img.name, int(red.sum()), "of", len(px))
    img.pixels[:] = px.ravel()
    img.pack()
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
