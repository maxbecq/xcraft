"""The team colour off the body, kept on the arms (the user, 04/12, the fire Élémentaire: "une tache rose sur le torse",
its shoulder band left on the chest once armsplit.py cut the arm off, pink through the flames). The texels the body's
faces use and the arms' do not, in the team blue (teamSkin's b - max(1.5 r, g)), are filled from their neighbours.
Run on armsplit.py's output, before compress.sh.
Usage: Blender -b --factory-startup -P tools/meshy/teamoff.py -- in.glb out.glb
"""
import sys

import bpy
import numpy as np

src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
body = max(meshes, key=lambda o: len(o.data.vertices))
img = next(n.image for n in body.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE")
W, H = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)
rgb = px[..., :3]
team = (rgb[..., 2] - np.maximum(rgb[..., 0] * 1.5, rgb[..., 1])) > 0.03


def cover(o):
    """Texels under the faces of o (each face's UV box, a texel round it)."""
    m = np.zeros((H, W), bool)
    uv = o.data.uv_layers.active.data
    for p in o.data.polygons:
        t = np.array([uv[i].uv[:] for i in p.loop_indices]) * [W, H]
        x0, y0 = np.floor(t.min(0)).astype(int) - 1
        x1, y1 = np.ceil(t.max(0)).astype(int) + 2
        m[max(0, y0):min(H, y1), max(0, x0):min(W, x1)] = True
    return m


arms = np.zeros((H, W), bool)
for o in meshes:
    if o.name.startswith("bras"):
        arms |= cover(o)
hole = team & cover(body) & ~arms
# Filled inwards from its edge, each texel the mean of its known neighbours.
known = ~hole
n0 = int(hole.sum())
for _ in range(200):
    if known.all():
        break
    acc = np.zeros_like(rgb)
    cnt = np.zeros((H, W, 1), np.float32)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            k = np.roll(np.roll(known, dy, 0), dx, 1)[..., None]
            acc += np.roll(np.roll(rgb, dy, 0), dx, 1) * k
            cnt += k
    new = ~known & (cnt[..., 0] > 0)
    rgb[new] = acc[new] / cnt[new]
    known |= new
px[..., :3] = rgb
img.pixels[:] = px.ravel()
img.pack()
print("TEAMOFF texels", n0)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
