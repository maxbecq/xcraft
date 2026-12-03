"""The Walkyrie's wings prune (the user, 03/12: "prune et non avec des reflets bleus"): Meshy painted their feathers a
pale, barely tinted mauve grey, which the game's cool sky light turned blue. Only the feathers are recoloured: the
mesh's small loose parts behind the body and out to the sides, their texels (by their UV triangles) taken to prune,
the feathers' own light and dark kept; the team blue left alone. Everything else stays as it is.
Usage: Blender -b --factory-startup -P tools/meshy/prune.py -- in.glb out.glb
"""
import sys

import bmesh
import bpy
import numpy as np

src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
PRUNE = np.array([1.35, 0.6, 1.2], dtype=np.float32)  # times the texel's luminance: a deep red-violet
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = next(o for o in bpy.context.scene.objects if o.type == "MESH")
img = next(n.image for n in o.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE")
W, H = img.size
bm = bmesh.new()
bm.from_mesh(o.data)
uv = bm.loops.layers.uv.active
seen, feathers = set(), []
for v in bm.verts:
    if v.index in seen:
        continue
    part, stack = [], [v]
    seen.add(v.index)
    while stack:
        u = stack.pop()
        part.append(u)
        for e in u.link_edges:
            w = e.other_vert(u)
            if w.index not in seen:
                seen.add(w.index)
                stack.append(w)
    g = [o.matrix_world @ u.co for u in part]
    x, y, z = [p.x for p in g], [p.z for p in g], [-p.y for p in g]  # glTF frame
    if len(part) <= 30 and max(z) < 0.03 and min(y) > 0.38 and (max(x) > 0.2 or min(x) < -0.2):
        feathers += part
mask = np.zeros((H, W), bool)
fv = set(feathers)
for f in bm.faces:
    if not all(v in fv for v in f.verts):
        continue
    t = np.array([[l[uv].uv.x * W, l[uv].uv.y * H] for l in f.loops])
    x0, y0 = np.floor(t.min(0)).astype(int) - 1
    x1, y1 = np.ceil(t.max(0)).astype(int) + 1
    xs, ys = np.meshgrid(np.arange(max(0, x0), min(W, x1)), np.arange(max(0, y0), min(H, y1)))
    p = np.stack([xs + 0.5, ys + 0.5], -1)
    for k in range(1, len(t) - 1):  # the face as a fan of triangles; a texel's centre inside one, or within a texel of it
        a, b, c = t[0], t[k], t[k + 1]
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-9:
            continue
        l1 = ((b[1] - c[1]) * (p[..., 0] - c[0]) + (c[0] - b[0]) * (p[..., 1] - c[1])) / d
        l2 = ((c[1] - a[1]) * (p[..., 0] - c[0]) + (a[0] - c[0]) * (p[..., 1] - c[1])) / d
        inside = (l1 > -0.05) & (l2 > -0.05) & (1 - l1 - l2 > -0.05)
        mask[ys[inside], xs[inside]] = True
px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)
rgb = px[..., :3]
team = (rgb[..., 2] - np.maximum(rgb[..., 0] * 1.5, rgb[..., 1])) > 0.02
sel = mask & ~team
lum = rgb.mean(-1, keepdims=True)
rgb[sel] = np.clip(rgb[sel] * 0.2 + (lum * PRUNE)[sel] * 0.8, 0, 1)
px[..., :3] = rgb
img.pixels[:] = px.ravel()
img.pack()
print("PRUNE feathers", len(fv), "verts;", round(float(sel.mean()), 4), "of the texture")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
