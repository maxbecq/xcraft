"""The uprooted Yggdrasills from Meshy (the user, 04/12: remade from the v5 boards, xcraft-revues/dieux/yggdrasill-variantes/
deracine-v5): Meshy's trunk, tentacle roots and pennant as they are; its crown, one lump, swapped for rough clumps of gold
as on the planted tree (tools/meshy/ygghybrid.py), which the game turns into alpha-card leaves (render/leaves.ts). The
Protecteur's floating hoop, in that crown, is made again round the new one.
The new parts take their colour from texels of Meshy's own crown (one material, one draw).
Then tools/meshy/redteam.py (the pennant team blue), normalize.py and compress.sh.
Usage: Blender -b --factory-startup -P tools/meshy/yggmob.py -- in.glb out.glb crown [hoop] [rough] [tower]
  crown: share of the height above which gold is the crown (0.55 Branche, 0.75 Protecteur, 0.45 Furieux)
  tower: the Protecteur as its planted tower (the user, 04/12): its crown three narrowing tiers up a leader, pale
    silver-blue (the game tints the leaves, render/leaves.ts), no hoop; normalise it with the SCALE of the others.
"""
import math
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
src, dst, crown = args[0], args[1], float(args[2])
hoop = "hoop" in args[3:]
rough = 0.26 if "rough" in args[3:] else 0.13
tower = "tower" in args[3:]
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

bm = bmesh.new()
bm.from_mesh(o.data)
uvl = bm.loops.layers.uv.active
z0 = min(v.co.z for v in bm.verts)
z1 = max(v.co.z for v in bm.verts)
cut = z0 + (z1 - z0) * crown


def colour(f):
    u = sum(l[uvl].uv[0] for l in f.loops) / len(f.loops)
    v = sum(l[uvl].uv[1] for l in f.loops) / len(f.loops)
    return px[min(H - 1, int(v * H)), min(W - 1, int(u * W))][:3], (u, v)


def leafy(r, g, b):
    """Gold or ember: the crown's colours."""
    return r > 0.35 and b < 0.6 * r and (g > 0.4 * r or r > 1.7 * g)


drop, gold, bark = [], [], []
for f in bm.faces:
    (r, g, b), uv = colour(f)
    z = f.calc_center_median().z
    if z > cut and leafy(r, g, b):
        drop.append(f)
        # gold the team shader leaves alone (redteam.py takes r > 1.7 g)
        if g > 0.6 * r and b < 0.55 * r:
            gold.append((r + g, uv))
    elif cut - 0.25 * (z1 - z0) < z < cut - 0.05 * (z1 - z0) and r > 0.6 and g > 0.6 and b > 0.4:
        bark.append(uv)  # the pale upper trunk, for the tower's leader
gold.sort()
light = [uv for _, uv in gold[len(gold) // 3:]]
dark = [uv for _, uv in gold[: len(gold) // 2]]
pts = [v.co.copy() for f in drop for v in f.verts]
lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
c = (lo + hi) / 2
R = max(hi.x - lo.x, hi.y - lo.y) / 2
print("YGGMOB crown faces", len(drop), "bark", len(bark), "of", len(bm.faces), "gold", len(gold), "R", round(R, 3), "centre", [round(x, 3) for x in c])
bmesh.ops.delete(bm, geom=drop, context="FACES")
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")


def paint(faces, uvs):
    for f in faces:
        uv = random.choice(uvs)
        for l in f.loops:
            l[uvl].uv = uv


def lump(at, rx, rz):
    """A clump of leaves: a rough flattened icosphere, gold lit above, darker below (as ygghybrid.py)."""
    res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
    vs = res["verts"]
    for v in vs:
        k = 1 + random.uniform(-rough, rough)
        v.co = Vector((at.x + v.co.x * rx * k, at.y + v.co.y * rx * k, at.z + v.co.z * rz * k))
    for f in {f for v in vs for f in v.link_faces}:
        f.normal_update()
        paint([f], light if f.normal.z > -0.2 else dark)


# The planted tree's canopy (ygghybrid.py, there 1.1 across its outer ring), fitted to the crown Meshy made.
k = R / 1.1
flat = (hi.z - lo.z) / (2 * R) / 0.55  # as tall for its width as Meshy's crown, the planted one's being about 0.55
if tower:  # the planted Protecteur's tiers (ygghybrid.py), up a leader from the trunk's top
    base = c.z - 0.15 * k
    res = bmesh.ops.create_cone(bm, cap_ends=True, segments=7, radius1=0.09 * k, radius2=0.03 * k, depth=1.75 * k)
    for v in res["verts"]:
        v.co += Vector((c.x, c.y, base - 0.2 * k + 0.875 * k))
    paint({f for v in res["verts"] for f in v.link_faces}, bark or light)
    for dz, Rt, n in ((0, 0.78, 8), (0.8, 0.6, 7), (1.5, 0.4, 5)):
        for i in range(n):
            a = 2 * math.pi * i / n + dz
            lump(Vector((c.x + Rt * k * 0.62 * math.cos(a), c.y + Rt * k * 0.62 * math.sin(a), base + dz * k)), Rt * k * 0.44, 0.12 * k)
        lump(Vector((c.x, c.y, base + dz * k + 0.03 * k)), Rt * k * 0.5, 0.13 * k)
for n, ring, rx, rz, dz, turn in () if tower else ((9, 0.88, 0.34, 0.2, -0.06, 0), (7, 0.62, 0.42, 0.24, 0.1, 0.3), (3, 0.22, 0.4, 0.22, 0.2, 1.0)):
    for i in range(n):
        a = 2 * math.pi * i / n + turn
        lump(Vector((c.x + ring * k * math.cos(a), c.y + ring * k * math.sin(a), c.z + dz * k * flat)), rx * k, rz * k * flat)

if hoop and not tower:  # the Protecteur's gold hoop floating round its crown
    n, m, rr, t = 40, 6, R * 1.15, R * 0.025
    ring = []
    for i in range(n):
        a = 2 * math.pi * i / n
        at = Vector((c.x + rr * math.cos(a), c.y + rr * math.sin(a), c.z + 0.05 * k))
        out = Vector((math.cos(a), math.sin(a), 0))
        ring.append([bm.verts.new(at + (out * math.cos(2 * math.pi * j / m) + Vector((0, 0, 1)) * math.sin(2 * math.pi * j / m)) * t) for j in range(m)])
    paint([bm.faces.new((ring[i][j], ring[i][(j + 1) % m], ring[(i + 1) % n][(j + 1) % m], ring[(i + 1) % n][j])) for i in range(n) for j in range(m)], light)

bm.to_mesh(o.data)
bm.free()
for p in o.data.polygons:
    p.use_smooth = False
print("YGGMOB faces", len(o.data.polygons))
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
