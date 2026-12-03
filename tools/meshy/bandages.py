"""The Immortel's wrappings (the user, 03/12: "mieux voir les bandes"): Meshy painted them as faint creases on an even
ivory, gone at the game's distance, and its feet pale green. The creases deepened (the luminance's own detail, against a
blur of it, multiplied back in) so the bands read as dark lines, and the green turned to the same linen, a shade darker.
Usage: Blender -b --factory-startup -P tools/meshy/bandages.py -- in.glb out.glb
"""
import sys

import bpy
import numpy as np

src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
DEPTH = 3.2  # how much darker a crease gets, for its depth below the local mean


def blur(a, r):
    """Box blur (two passes) of radius r texels, edges clamped."""
    for axis in (0, 1):
        for _ in range(2):
            p = np.pad(a, [(r + 1, r) if k == axis else (0, 0) for k in (0, 1)], mode="edge")
            c = np.cumsum(p, axis=axis)
            a = (np.take(c, range(2 * r + 1, c.shape[axis]), axis=axis) - np.take(c, range(0, c.shape[axis] - 2 * r - 1), axis=axis)) / (2 * r + 1)
    return a


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for img in bpy.data.images:
    if not img.size[0]:
        continue
    W, H = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)
    r, g, b = px[..., 0], px[..., 1], px[..., 2]
    lum = 0.3 * r + 0.59 * g + 0.11 * b
    green = (g > r * 0.98) & (g > b * 1.08)
    linen = np.array([0.80, 0.72, 0.56], dtype=np.float32)
    for k in range(3):
        px[..., k] = np.where(green, linen[k] * np.clip(lum / 0.75, 0.4, 1.1) * 0.85, px[..., k])
    lum = 0.3 * px[..., 0] + 0.59 * px[..., 1] + 0.11 * px[..., 2]
    detail = lum - blur(lum, max(2, W // 256))
    shade = np.clip(1 + DEPTH * detail / np.maximum(lum, 0.05), 0.45, 1.2)
    team = (px[..., 2] - np.maximum(px[..., 0] * 1.5, px[..., 1])) > 0.02  # the team cloth stays as it is
    for k in range(3):
        px[..., k] = np.where(team, px[..., k], np.clip(px[..., k] * shade, 0, 1))
    img.pixels[:] = px.ravel()
    img.pack()
    print("BANDAGES", img.name, W, "green", round(float(green.mean()), 4))
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
