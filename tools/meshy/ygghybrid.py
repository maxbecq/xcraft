"""The Yggdrasill hybrid (the user, 03/12): Rodin's base, roots and trunk, its lumpy crown replaced by a Blender bough
and canopy, the trunk drawn up so the tree stands about 3 high like the Blender Branche.
The new parts take their colour from texels of Rodin's own texture (gold from its crown, ivory from its trunk): one
material, one draw.
Usage: Blender -b --factory-startup -P tools/meshy/ygghybrid.py -- ygg-rodin.glb out.glb
"""
import math
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = [o for o in bpy.context.scene.objects if o.type == "MESH"][0]
bpy.context.view_layer.objects.active = o
o.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
img = bpy.data.images[0]
W, H = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)

CUT = -0.06  # above: Rodin's crown
BASE = -0.45  # the ring's top: the trunk is drawn up above it
STRETCH = 2.7

bm = bmesh.new()
bm.from_mesh(o.data)
uvl = bm.loops.layers.uv.active


def colour(f):
    u = sum(l[uvl].uv[0] for l in f.loops) / len(f.loops)
    v = sum(l[uvl].uv[1] for l in f.loops) / len(f.loops)
    return px[min(H - 1, int(v * H)), min(W - 1, int(u * W))][:3], (u, v)


gold, ivory, trunk = [], [], []
for f in bm.faces:
    (r, g, b), uv = colour(f)
    z = f.calc_center_median().z
    if z > 0.3 and r > 0.35 and b < 0.55 * r and g > 0.3 * r:
        gold.append((r + g, uv))
    if min(r, g, b) > 0.45 and -0.4 < z < CUT:
        ivory.append(uv)
        trunk.append(f.calc_center_median())
gold.sort()
light = [uv for _, uv in gold[len(gold) // 3:]]
dark = [uv for _, uv in gold[: len(gold) // 2]]
cx = sum(p.x for p in trunk) / len(trunk)
cy = sum(p.y for p in trunk) / len(trunk)
print("YGG gold", len(gold), "ivory", len(ivory), "trunk at", round(cx, 3), round(cy, 3))

bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z > CUT], context="FACES")
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
for v in bm.verts:
    if v.co.z > BASE:
        v.co.z = BASE + (v.co.z - BASE) * STRETCH
top = BASE + (CUT - BASE) * STRETCH


def paint(faces, uvs):
    for f in faces:
        uv = random.choice(uvs)
        for l in f.loops:
            l[uvl].uv = uv


def bough(a, b, r0, r1, n=6):
    """A tapered branch from a to b, closed at its tip."""
    axis = (b - a).normalized()
    side = axis.cross(Vector((0, 0, 1)))
    side = side.normalized() if side.length > 1e-4 else Vector((1, 0, 0))
    up = axis.cross(side)
    rings = []
    for t, r in ((0, r0), (0.55, (r0 + r1) / 2 * 1.05), (1, r1)):
        c = a.lerp(b, t)
        rings.append([bm.verts.new(c + (side * math.cos(2 * math.pi * k / n) + up * math.sin(2 * math.pi * k / n)) * r) for k in range(n)])
    faces = [bm.faces.new((p[k], p[(k + 1) % n], q[(k + 1) % n], q[k])) for p, q in zip(rings, rings[1:]) for k in range(n)]
    faces.append(bm.faces.new(rings[-1][::-1]))
    paint(faces, ivory)


def lump(c, rx, rz):
    """A clump of leaves: a rough flattened icosphere, gold lit above, darker below."""
    res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
    vs = res["verts"]
    for v in vs:
        k = 1 + random.uniform(-0.13, 0.13)
        v.co = Vector((c.x + v.co.x * rx * k, c.y + v.co.y * rx * k, c.z + v.co.z * rz * k))
    faces = list({f for v in vs for f in v.link_faces})
    for f in faces:
        f.normal_update()
        paint([f], light if f.normal.z > -0.2 else dark)


root = Vector((cx, cy, top - 0.08))
# The boughs: five spread out and up from the trunk's top, as on the board, under the canopy.
ends = []
for i in range(5):
    a = 2 * math.pi * i / 5 + 0.4
    r = 0.62 + 0.08 * (i % 2)
    e = Vector((cx + r * math.cos(a), cy + r * math.sin(a), top + 0.36 + 0.05 * (i % 3)))
    bough(root, e, 0.075, 0.03)
    ends.append(e)
bough(root, Vector((cx, cy, top + 0.6)), 0.08, 0.04)  # the leader, up into the crown's middle

# The canopy: a broad gold umbrella, lumps in rings, flattened, its rim drooping a little; set back a little from the
# game's camera (glTF +z, Blender -y) so the trunk shows under it.
cz = top + 0.5
cy += 0.2
for k in range(9):
    a = 2 * math.pi * k / 9
    lump(Vector((cx + 0.88 * math.cos(a), cy + 0.88 * math.sin(a), cz - 0.06)), 0.34, 0.2)
for k in range(7):
    a = 2 * math.pi * k / 7 + 0.3
    lump(Vector((cx + 0.62 * math.cos(a), cy + 0.62 * math.sin(a), cz + 0.1)), 0.42, 0.24)
for k in range(3):
    a = 2 * math.pi * k / 3 + 1.0
    lump(Vector((cx + 0.22 * math.cos(a), cy + 0.22 * math.sin(a), cz + 0.2)), 0.4, 0.22)

bm.to_mesh(o.data)
bm.free()
for p in o.data.polygons:
    p.use_smooth = False
print("YGG faces", len(o.data.polygons), "top", round(top, 3))
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
