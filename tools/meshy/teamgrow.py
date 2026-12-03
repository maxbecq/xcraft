"""A wider team band (the user, 03/12: on the Élémentaires, the Prêtresse and the Fantôme it did not read at the game
camera). The faces painted in the team blue (teamred.py; the game's teamSkin reads b - max(1.5 r, g) as team), or
in a red cloth teamred.py kept (NORED=1), are found by their texels, then every face within R of them (model units,
the body about 1.2 tall) is painted the same blue at its own light and dark: the band grows on the body round it, along its own surfaces, and nothing else moves.
Run after teamred.py, before compress.sh.
Usage: Blender -b --factory-startup -P tools/meshy/teamgrow.py -- in.glb out.glb R [CLOSE]
(CLOSE: texels by which the painted patch is closed, 0 by default)
"""
import sys

import bmesh
import bpy
import numpy as np
from mathutils.kdtree import KDTree

src, dst, R = sys.argv[sys.argv.index("--") + 1:][:3]
R = float(R)
BLUE = np.array([0.22, 0.4, 1.5], dtype=np.float32)  # times the texel's luminance: well inside teamSkin's mask
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
# The body: the largest mesh (a held prop, split off by heldprop.py, keeps its own paint).
o = max((o for o in bpy.context.scene.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))
img = next(n.image for n in o.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE")
W, H = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)
rgb = px[..., :3]
team = (rgb[..., 2] - np.maximum(rgb[..., 0] * 1.5, rgb[..., 1])) > 0.03
# The team cloth teamred.py left red (NORED=1, the fire Élémentaire): crimson, its green no higher than its blue, unlike
# the flames' orange.
r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
cloth = team | ((r > 0.35) & (g < r * 0.3) & (b > g - 0.03))
bm = bmesh.new()
bm.from_mesh(o.data)
bm.faces.ensure_lookup_table()
uv = bm.loops.layers.uv.active


def texel(u):
    return min(H - 1, max(0, int(u.y * H))), min(W - 1, max(0, int(u.x * W)))


# A face is the band's when most of its corners and its middle sit on team texels.
band = []
for f in bm.faces:
    pts = [l[uv].uv for l in f.loops]
    mid = sum((p for p in pts[1:]), pts[0].copy()) / len(pts)
    hits = sum(cloth[texel(p)] for p in pts + [mid])
    if hits * 2 > len(pts) + 1:
        band.append(f)
# Only the band itself: clusters of at least MIN faces, each within LINK of the next; a few stray texels of that colour
# (a dark flame, a fleck in the water) would grow into blotches.
LINK, MIN = 0.04, 15
at = [o.matrix_world @ f.calc_center_median() for f in band]
near = KDTree(len(band))
for i, p in enumerate(at):
    near.insert(p, i)
near.balance()
seen, keep = set(), []
for i in range(len(band)):
    if i in seen:
        continue
    part, stack = [], [i]
    seen.add(i)
    while stack:
        j = stack.pop()
        part.append(j)
        for _, k, _ in near.find_range(at[j], LINK):
            if k not in seen:
                seen.add(k)
                stack.append(k)
    if len(part) >= MIN:
        keep += part
band = [band[i] for i in keep]
kd = KDTree(len(band))
for i, f in enumerate(band):
    kd.insert(o.matrix_world @ f.calc_center_median(), i)
kd.balance()
grow = [f for f in bm.faces if kd.find(o.matrix_world @ f.calc_center_median())[2] <= R] if band else []
mask = np.zeros((H, W), bool)
for f in grow:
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
# Closed (dilated then eroded a few texels): the texels between two rasterised faces stayed white, a speckled patch on
# the air Élémentaire's back (the user, 04/12: "un petit glitch de texture à l'arrière").
CLOSE = int(sys.argv[sys.argv.index("--") + 4]) if len(sys.argv) > sys.argv.index("--") + 4 else 0


def grown(m, k):
    out = m.copy()
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            out |= np.roll(np.roll(m, dy, 0), dx, 1)
    return out if k <= 1 else grown(out, k - 1)


if CLOSE:
    mask = ~grown(~grown(mask, CLOSE), CLOSE)
sel = mask & ~team
# Its own light and dark, lifted a little so a dark fold still reads blue.
lum = np.clip(rgb.mean(-1, keepdims=True) * 0.8 + 0.12, 0, 1)
rgb[sel] = np.clip((lum * BLUE)[sel], 0, 1)
px[..., :3] = rgb
img.pixels[:] = px.ravel()
img.pack()
print("TEAMGROW band", len(band), "faces ->", len(grow), "; texels", int(team.sum()), "+", int(sel.sum()))
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
