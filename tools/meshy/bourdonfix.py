"""The Bourdon's polygon cut reviewed (user 21/12, hd12-bourdon): « bout qui flotte », « cette hélice est détachée, il
faut soit qu'elle soit rattachée au bras à côté, soit que ce bras soit allongé », « le contenu de la bonbonne doit être
cyan ». On the cut model: Rodin's old blade tips left round the two propellers removed (bourdonprops.py cut a slab out
to 0.23 from each hub, these lay just past it); the arm whose collar stops short of the stern propeller's housing
carried on to it, a rod in the arm's own texture; the glass of the bottle on the deck painted cyan, its shading kept.
User 22/12 on it: « rendre la bonbonne avec un peu de halo », « améliorer la texture du ballon [...] c'est un peu flou »:
the glass a little brighter and a soft cyan halo painted on the deck and the parts round it (its light falling off with
the distance from the bottle); given the model's 2048 px source image (the one tools/hd/build.py reads, same UVs), the
painting is done on it, for a sharper texture once compressed at 1024 (SIZE=1024 compress.sh).
Usage: Blender -b --factory-startup -P tools/meshy/bourdonfix.py -- in.glb out.glb [source.png]
"""
import math
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
src, dst = args[:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["body"]
M = body.matrix_world
Mi = M.inverted()
me = body.data
img = next(n.image for n in body.active_material.node_tree.nodes if n.type == "TEX_IMAGE")
if len(args) > 2:  # the sharper source in its place, same UVs
    big = bpy.data.images.load(args[2])
    next(n for n in body.active_material.node_tree.nodes if n.type == "TEX_IMAGE").image = big
    img = big
    img.pack()
W, H = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)

# user 22/12: « rendre plus vivace la couleur bois de la coque »: the warm browns (red over green over blue, already
# a little saturated, not the cream balloon) more saturated and a little lighter
WOOD_SAT, WOOD_LIFT = 1.6, 1.12
rgb = px[..., :3]
mx, mn = rgb.max(-1), rgb.min(-1)
wood = (rgb[..., 0] >= rgb[..., 1]) & (rgb[..., 1] >= rgb[..., 2]) & (mx - mn > 0.28 * np.maximum(mx, 1e-4)) & (mx < 0.6)
g = rgb.mean(-1, keepdims=True)
px[..., :3] = np.where(wood[..., None], np.clip((g + (rgb - g) * WOOD_SAT) * WOOD_LIFT, 0, 1), rgb)
print("WOOD", int(wood.sum()))

bm = bmesh.new()
bm.from_mesh(me)
bm.faces.ensure_lookup_table()
uvl = bm.loops.layers.uv.active

# the old blade tips: past the cut's radius round each hub, below it, close to its plane
HUBS = [(-0.497, -0.276, 0.86), (0.46, 0.295, 0.612)]
tips = []
for f in bm.faces:
    c = M @ f.calc_center_median()
    for hx, hy, hz in HUBS:
        d = math.hypot(c.y - hy, c.z - hz)
        if abs(c.x - hx) < 0.09 and 0.2 < d < 0.31 and c.z < hz - 0.05 and (hx < 0 and c.y < hy - 0.1 or hx > 0 and c.y > hy + 0.1):
            tips.append(f)
print("TIPS", len(tips))

# the bottle's glass: pale grey-green texels on the faces round it
C = Vector((0.1, 0.102, 0.495))


def texel(u, v):
    return px[min(H - 1, max(0, int(v * H))), min(W - 1, max(0, int(u * W)))][:3]


def glassy(c):
    lum = c.mean()
    return lum > 0.3 and c[1] >= c[0] - 0.01 and c[1] > c[2] + 0.03


def loose(c):
    return c.mean() > 0.25 and c[0] - c[1] < 0.04 and c[1] >= c[2] - 0.01


glass = []
for f in bm.faces:
    if (M @ f.calc_center_median() - C).length < 0.11:
        uv = sum((l[uvl].uv for l in f.loops), Vector((0, 0))) / len(f.loops)
        if glassy(texel(uv.x, uv.y)):
            glass.append(f)
print("GLASS", len(glass))
painted = 0
for f in glass:
    U = [Vector((l[uvl].uv.x * W, l[uvl].uv.y * H)) for l in f.loops]
    x0, x1 = int(min(p.x for p in U)) - 1, int(max(p.x for p in U)) + 2
    y0, y1 = int(min(p.y for p in U)) - 1, int(max(p.y for p in U)) + 2
    a, b, c = U[0], U[1], U[2]
    d = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)
    if abs(d) < 1e-9:
        continue
    pad = 1.5 * W / 512 / math.sqrt(abs(d))
    for y in range(max(0, y0), min(H, y1)):
        for x in range(max(0, x0), min(W, x1)):
            X, Y = x + 0.5, y + 0.5
            l1 = ((X - a.x) * (c.y - a.y) - (c.x - a.x) * (Y - a.y)) / d
            l2 = ((b.x - a.x) * (Y - a.y) - (X - a.x) * (b.y - a.y)) / d
            if l1 >= -pad and l2 >= -pad and l1 + l2 <= 1 + pad and loose(px[y, x][:3]):
                lum = px[y, x][:3].mean()
                px[y, x][:3] = np.clip(np.array([0.25, 1.05, 1.2]) * lum * 1.45, 0, 1)
                painted += 1
print("PAINTED", painted)

# the halo: every texel of the faces near the bottle, not its glass, lit cyan by it, falling off with the distance
HALO = 0.24
glass_set = set(glass)
lit = 0
for f in bm.faces:
    if f in glass_set or (M @ f.calc_center_median() - C).length > HALO + 0.08:
        continue
    P = [M @ l.vert.co for l in f.loops][:3]
    U = [Vector((l[uvl].uv.x * W, l[uvl].uv.y * H)) for l in f.loops][:3]
    a, b, c = U
    d = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)
    if abs(d) < 1e-9:
        continue
    x0, x1 = int(min(p.x for p in U)), int(max(p.x for p in U)) + 1
    y0, y1 = int(min(p.y for p in U)), int(max(p.y for p in U)) + 1
    for y in range(max(0, y0), min(H, y1)):
        for x in range(max(0, x0), min(W, x1)):
            X, Y = x + 0.5, y + 0.5
            l1 = ((X - a.x) * (c.y - a.y) - (c.x - a.x) * (Y - a.y)) / d
            l2 = ((b.x - a.x) * (Y - a.y) - (X - a.x) * (b.y - a.y)) / d
            if l1 < 0 or l2 < 0 or l1 + l2 > 1:
                continue
            q = P[0] + (P[1] - P[0]) * l1 + (P[2] - P[0]) * l2
            k = max(0.0, 1 - (q - C).length / HALO) ** 1.5 * 0.9
            if k > 0:
                px[y, x][:3] = np.clip(px[y, x][:3] + np.array([0.05, 0.55, 0.65]) * k, 0, 1)
                lit += 1
print("HALO", lit)
img.pixels.foreach_set(px.ravel())
img.update()

# the arm carried on to the stern propeller's housing: from its collar to the housing's side, in the collar's texture
COLLAR, HOUSING = Vector((0.44, 0.0, 0.545)), Vector((0.43, 0.26, 0.6))
near = min(bm.faces, key=lambda f: (M @ f.calc_center_median() - COLLAR).length)
uv0 = sum((l[uvl].uv for l in near.loops), Vector((0, 0))) / len(near.loops)
bmesh.ops.delete(bm, geom=tips, context="FACES")
axis = (HOUSING - COLLAR)
side = axis.cross(Vector((0, 0, 1))).normalized()
up = side.cross(axis).normalized()
R, N = 0.016, 8
rings = []
for p in (COLLAR - axis.normalized() * 0.02, HOUSING + axis.normalized() * 0.01):
    rings.append([bm.verts.new(Mi @ (p + (side * math.cos(2 * math.pi * k / N) + up * math.sin(2 * math.pi * k / N)) * R)) for k in range(N)])
new = [bm.faces.new((rings[0][k], rings[0][(k + 1) % N], rings[1][(k + 1) % N], rings[1][k])) for k in range(N)]
new += [bm.faces.new(rings[0][::-1]), bm.faces.new(rings[1])]
for f in new:
    f.material_index = near.material_index
    f.smooth = False
    for l in f.loops:
        l[uvl].uv = uv0
bmesh.ops.recalc_face_normals(bm, faces=new)
bm.to_mesh(me)
bm.free()
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_apply=False)
print("WROTE", dst)
