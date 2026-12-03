"""Gaïa X-D (Meshy t2.5 from the cut-out board face, 03/12) for the game: one mesh, 3.5 high (0.85 of Thor), feet at 0,
centred, material "meshy". Texture fixes:
- the grey of the board's background caught on the leaf cards at the hem (white shards in game): repainted dark ivy;
- the back of the bell, which Meshy covered in leaf blotches (the "camouflage" refused on 03/12): the front's cloth
  and its embroidered tendrils (decor D) carried round to it, straight through the bell (the user 03/12: more plant
  patterns on the back);
- the red sash painted the team's blue, the pale cloth and body toned down for the game's light.
Usage: Blender -b --factory-startup -P gaia-xd.py -- in.glb out.glb"""
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc

src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
H = 3.5
BACK_LO, BACK_HI = 0.24, 0.62  # share of the height: forest top at the back, the sash

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
ms = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for o in ms:
    o.select_set(True)
bpy.context.view_layer.objects.active = ms[0]
if len(ms) > 1:
    bpy.ops.object.join()
o = bpy.context.view_layer.objects.active
o.parent = None
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
vs = o.data.vertices
co = np.array([v.co[:] for v in vs])
lo, hi = co.min(0), co.max(0)
s = H / (hi[2] - lo[2])
co = (co - [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]) * s
for v, c in zip(vs, co):
    v.co = c

img = next(i for i in bpy.data.images if i.size[0])
w, h = img.size
px = np.array(img.pixels[:], np.float32).reshape(h, w, 4)
rgb = px[..., :3]
mx, mn = rgb.max(-1), rgb.min(-1)

# 1. Background grey on the hem's leaf cards -> dark ivy, its shading kept.
grey = (mx - mn < 0.03) & (mx > 0.45) & (mx < 0.85)
k = mx[grey][:, None]
rgb[grey] = k * np.array([0.14, 0.25, 0.11]) / 0.73
print("grey texels", int(grey.sum()))

# 2. The back of the bell between the forest and the sash: leaf blotches -> the cloth's own pale green.
me = o.data
uv = me.uv_layers.active.data
mask = np.zeros((h, w), bool)
spot = np.zeros((h, w, 3), np.float32)  # each masked texel's point on the model
for p in me.polygons:
    z = p.center.z / H
    # on the bell only: not the small trees and leaf cards beside it
    if not (BACK_LO < z < BACK_HI and p.normal.y > 0.25 and abs(p.center.x) / H < 0.2 and np.hypot(p.center.x, p.center.y) / H < 0.3):
        continue
    t = np.array([uv[l].uv[:] for l in p.loop_indices]) * [w, h]
    q = np.array([me.vertices[me.loops[l].vertex_index].co[:] for l in p.loop_indices])
    for i in range(1, len(t) - 1):
        a, b, c = t[0], t[i], t[i + 1]
        x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1
        x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w - 1), min(y1, h - 1)
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-9:
            continue
        l1 = ((b[1] - c[1]) * (gx - c[0]) + (c[0] - b[0]) * (gy - c[1])) / d
        l2 = ((c[1] - a[1]) * (gx - c[0]) + (a[0] - c[0]) * (gy - c[1])) / d
        inside = (l1 >= -0.02) & (l2 >= -0.02) & (1 - l1 - l2 >= -0.02)
        mask[y0:y1 + 1, x0:x1 + 1] |= inside
        pt = l1[..., None] * q[0] + l2[..., None] * q[i] + (1 - l1 - l2)[..., None] * q[i + 1]
        spot[y0:y1 + 1, x0:x1 + 1][inside] = pt[inside]
cloth = (rgb[..., 1] > 0.78) & (mx - mn < 0.2)
base = np.median(rgb[cloth & ~mask], 0)
src_rgb = rgb.copy()
rgb[mask] = base  # flat where the front gives nothing: the geometry gives the folds their shading
# The front's texel straight through the bell, met by a ray from before her (-y); kept only where the cloth is round it
# (pale over most of a 9-texel square: a tendril on the robe, not the forest, a hand or the atlas's dark gutter).
smx, smn = src_rgb.max(-1), src_rgb.min(-1)
pale0 = ((smx > 0.6) & (smx - smn < 0.25)).astype(np.float32)
R = 4
cs = np.pad(pale0, ((R + 1, R), (R + 1, R)), mode="edge").cumsum(0).cumsum(1)
k = 2 * R + 1
around = (cs[k:, k:] - cs[:-k, k:] - cs[k:, :-k] + cs[:-k, :-k]) / (k * k)
bvh = BVHTree.FromPolygons([v.co for v in me.vertices], [p.vertices[:] for p in me.polygons])  # the rescaled mesh, not a stale evaluated copy
uvs = [[uv[l].uv[:] for l in p.loop_indices] for p in me.polygons]
copied = 0
for y, x in zip(*np.nonzero(mask)):
    at = Vector(spot[y, x].tolist())
    hit, nor, face, _ = bvh.ray_cast(Vector((at.x, -10.0, at.z)), Vector((0, 1, 0)), 20.0)
    if hit is None or nor.y > -0.2:
        continue
    pf = me.polygons[face]
    wts = poly_3d_calc([me.vertices[v].co for v in pf.vertices], hit)
    fu = sum(a * c[0] for a, c in zip(wts, uvs[face])) * w
    fv = sum(a * c[1] for a, c in zip(wts, uvs[face])) * h
    sx, sy = min(w - 1, max(0, int(fu))), min(h - 1, max(0, int(fv)))
    if mask[sy, sx] or around[sy, sx] < 0.6:
        continue
    # stronger than on the front: thin, and seen from further, they faded to nothing on the back
    rgb[y, x] = np.clip(base + (src_rgb[sy, sx] - base) * 1.8, 0, 1)
    copied += 1
print("back texels repainted", int(mask.sum()), "from the front", copied, "cloth", np.round(base * 255).astype(int))

# 3. The red sash is her team colour: the game recolours blue texels (render/models.ts teamSkin), so it is painted blue.
red = (rgb[..., 0] > 0.3) & (rgb[..., 0] > 2 * rgb[..., 1]) & (rgb[..., 0] > 2 * rgb[..., 2])
k = rgb[red].max(-1, keepdims=True)
rgb[red] = k * np.array([0.2, 0.38, 0.95])
print("sash texels", int(red.sum()))

# 4. The pale cloth and body a notch darker and greener: under the game's sun and bloom they burnt out to white (03/12).
mx, mn = rgb.max(-1), rgb.min(-1)
pale = (mx > 0.6) & (mx - mn < 0.25) & ~red
rgb[pale] *= np.array([0.78, 0.84, 0.74])
print("pale texels", int(pale.sum()))

px[..., :3] = rgb
img.pixels = px.ravel().tolist()
if w > 1024:
    img.scale(1024, 1024)
img.pack()
for m in bpy.data.materials:
    m.name = "meshy"
print("faces", len(me.polygons), "width", (hi[0] - lo[0]) * s, "depth", (hi[1] - lo[1]) * s)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=88, export_apply=True)
