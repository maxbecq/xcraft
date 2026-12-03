"""Dieux units drawn with red as the team colour (the 2D boards): the game paints the team colour over BLUE texels
(models.ts teamSkin, teamMask). So the red team cloth turns blue, and the blues of the bodies (the faction's
night-blue, water, wind, the raven's feathers), which would be taken for team paint, get just enough red to leave the
mask: navy turns indigo, pale blue barely moves. NORED=1 keeps the reds (a red body: the fire Élémentaire, the Drake).
Usage: Blender -b --factory-startup -P tools/meshy/teamred.py -- in.glb out.glb
"""
import os
import sys

import bpy
import numpy as np

src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for img in bpy.data.images:
    if not img.size[0]:
        continue
    W, H = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)
    r, g, b = px[..., 0], px[..., 1], px[..., 2]
    blue = (b - np.maximum(r * 1.5, g)) > 0.02  # what teamSkin would paint
    px[..., 0] = np.where(blue, np.maximum(r, (b - 0.01) / 1.5), r)
    if not os.environ.get("NORED"):
        red = (r > 0.3) & (r > g * 2.2) & (r > b * 2.2)
        lift = np.minimum(1.0, r * 1.4)  # bright enough that the team colour comes out bright (teamSkin: lum x 2.4)
        px[..., 0] = np.where(red, lift * 0.15, px[..., 0])
        px[..., 1] = np.where(red, lift * 0.3, px[..., 1])
        px[..., 2] = np.where(red, lift, px[..., 2])
        print("TEAM", os.path.basename(src), "red->team", round(float(red.mean()), 4), "blue->indigo", round(float(blue.mean()), 4))
    else:
        print("TEAM", os.path.basename(src), "blue->indigo", round(float(blue.mean()), 4))
    img.pixels[:] = px.ravel()
    img.pack()
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90)
