"""The Yggdrasill hybrid (the user, 03/12): Rodin's base, roots and trunk, its lumpy crown replaced by a Blender bough
and canopy, the trunk drawn up so the tree stands about 3 high like the Blender Branche.
The new parts take their colour from texels of Rodin's own texture (gold from its crown, ivory from its trunk): one
material, one draw.
Usage: Blender -b --factory-startup -P tools/meshy/ygghybrid.py -- ygg-rodin.glb out.glb [variant]
variant (the user, 03/12: every Yggdrasill on this golden tree, Mistral boards in xcraft-revues/dieux/esquisses-camp):
  branche (default, the planted tree as validated), protecteur (planted: a tall slim tower, three tiers of silver-blue
  leaves, rune stones added in the game; uprooted: thicker trunk, a wider flatter crown
  ringed by a gold hoop), furieux (trunk twisted and leaning forward, a jagged crown tilted forward, two bare claw
  branches); with "mob" after the name, uprooted: no ring, the tree on thick roots. The planted ones wear the team
  colour on their ring's slate rim (the texture gets a swatch of team blue, which the game's team shader repaints).
"""
import math
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
src, dst = args[:2]
variant = args[2] if len(args) > 2 else "branche"
kind = variant.removesuffix("mob")
mob = variant.endswith("mob")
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
if mob:  # uprooted: the ring and the flared roots go, new roots come below
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < BASE + 0.03], context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
if kind == "protecteur" and not mob:  # the tower: taller (the user, 04/12: taller and narrower than the Branche)
    STRETCH = 4.2
for v in bm.verts:
    if v.co.z > BASE:
        v.co.z = BASE + (v.co.z - BASE) * STRETCH
top = BASE + (CUT - BASE) * STRETCH
FLOOR = -0.734  # Rodin's ground
trunk_v = list(bm.verts)
if kind == "protecteur" and mob:
    for v in trunk_v:
        if v.co.z > BASE - 0.02:
            v.co.x, v.co.y = cx + (v.co.x - cx) * 1.35, cy + (v.co.y - cy) * 1.35
if kind == "furieux":  # twisted up the trunk
    for v in trunk_v:
        if v.co.z > BASE:
            a = (v.co.z - BASE) / (top - BASE) * 0.7
            x, y = v.co.x - cx, v.co.y - cy
            v.co.x, v.co.y = cx + x * math.cos(a) - y * math.sin(a), cy + x * math.sin(a) + y * math.cos(a)
trunk_p = [v.co.copy() for v in trunk_v]


def trunk_r(z):
    """The trunk's radius at height z (its farthest vertex from the axis there)."""
    d = [math.hypot(p.x - cx, p.y - cy) for p in trunk_p if abs(p.z - z) < 0.06 and math.hypot(p.x - cx, p.y - cy) < 0.4]
    return max(d) if d else 0.15


def swatch(rgb):
    """A uv on a 32-texel block of `rgb` written where no face's uv box reaches."""
    used = set()
    for f in bm.faces:
        us = [l[uvl].uv for l in f.loops]
        for i in range(int(min(u[0] for u in us) * 64), int(max(u[0] for u in us) * 64) + 1):
            for j in range(int(min(u[1] for u in us) * 64), int(max(u[1] for u in us) * 64) + 1):
                used.add((i, j))
    i, j = next((i, j) for j in range(1, 63) for i in range(1, 63)
                if not any((i + a, j + b) in used for a in (-1, 0, 1) for b in (-1, 0, 1)))
    px[j * H // 64:(j + 1) * H // 64, i * W // 64:(i + 1) * W // 64, :3] = rgb
    img.pixels[:] = px.ravel()
    img.pack()
    return ((i + 0.5) / 64, (j + 0.5) / 64)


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


ROUGH = 0.26 if kind == "furieux" else 0.13  # the Furieux's crown jagged at its rim


def lump(c, rx, rz):
    """A clump of leaves: a rough flattened icosphere, gold lit above, darker below."""
    res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
    vs = res["verts"]
    for v in vs:
        k = 1 + random.uniform(-ROUGH, ROUGH)
        v.co = Vector((c.x + v.co.x * rx * k, c.y + v.co.y * rx * k, c.z + v.co.z * rz * k))
    faces = list({f for v in vs for f in v.link_faces})
    for f in faces:
        f.normal_update()
        paint([f], light if f.normal.z > -0.2 else dark)


root = Vector((cx, cy, top - 0.08))
tower = kind == "protecteur" and not mob
if tower:  # silver-blue leaves (the user, 04/12: gold the Branche, silver-blue the Protecteur, embers the Furieux)
    light, dark = [swatch((0.78, 0.85, 0.95))], [swatch((0.5, 0.58, 0.72))]
# The boughs: five spread out and up from the trunk's top, as on the board, under the canopy.
ends = []
for i in range(0 if tower else 5):
    a = 2 * math.pi * i / 5 + 0.4
    r = 0.62 + 0.08 * (i % 2)
    e = Vector((cx + r * math.cos(a), cy + r * math.sin(a), top + 0.36 + 0.05 * (i % 3)))
    bough(root, e, 0.075, 0.03)
    ends.append(e)
bough(root, Vector((cx, cy, top + (1.6 if tower else 0.6))), 0.08, 0.04)  # the leader, up into the crown's middle

if kind == "furieux":  # two bare branches out of the crown, forward (glTF +z, Blender -y), hooked like claws
    for side in (-1, 1):
        elbow = Vector((cx + side * 0.5, cy - 1.0, top + 0.3))
        bough(root, elbow, 0.08, 0.05)
        claw = Vector((cx + side * 0.7, cy - 1.45, top + 0.2))
        bough(elbow, claw, 0.05, 0.03)
        bough(claw, Vector((cx + side * 0.6, cy - 1.55, top - 0.05)), 0.03, 0.01)

# The canopy: a broad gold umbrella, lumps in rings, flattened, its rim drooping a little; set back a little from the
# game's camera (glTF +z, Blender -y) so the trunk shows under it. The Protecteur's wider and flatter.
cz = top + 0.5
cy0 = cy
cy += 0.2
wide, flat = (1.2, 0.85) if kind == "protecteur" else (1, 1)
if tower:  # three tiers of flat silver discs up the leader, smaller up to the top, readable from afar
    cy = cy0
    for z, R, n in ((top + 0.05, 0.78, 8), (top + 0.85, 0.6, 7), (top + 1.55, 0.4, 5)):
        for k in range(n):
            a = 2 * math.pi * k / n + z
            lump(Vector((cx + R * 0.62 * math.cos(a), cy + R * 0.62 * math.sin(a), z)), R * 0.44, 0.12)
        lump(Vector((cx, cy, z + 0.03)), R * 0.5, 0.13)
for k in range(0 if tower else 9):
    a = 2 * math.pi * k / 9
    lump(Vector((cx + 0.88 * wide * math.cos(a), cy + 0.88 * wide * math.sin(a), cz - 0.06)), 0.34 * wide, 0.2 * flat)
for k in range(0 if tower else 7):
    a = 2 * math.pi * k / 7 + 0.3
    lump(Vector((cx + 0.62 * wide * math.cos(a), cy + 0.62 * wide * math.sin(a), cz + 0.1 * flat)), 0.42 * wide, 0.24 * flat)
for k in range(0 if tower else 3):
    a = 2 * math.pi * k / 3 + 1.0
    lump(Vector((cx + 0.22 * wide * math.cos(a), cy + 0.22 * wide * math.sin(a), cz + 0.2 * flat)), 0.4 * wide, 0.22 * flat)


def band(z, r, h, uvs, n=12):
    """A ring round the trunk from z to z + h, open at both ends (the trunk fills it)."""
    rings = [[bm.verts.new((cx + r * math.cos(2 * math.pi * k / n), cy0 + r * math.sin(2 * math.pi * k / n), zz)) for k in range(n)]
             for zz in (z, z + h)]
    faces = [bm.faces.new((rings[0][k], rings[0][(k + 1) % n], rings[1][(k + 1) % n], rings[1][k])) for k in range(n)]
    paint(faces, uvs)
    return faces


def box(c, sx, sy, sz, tilt, uvs):
    """A flat block (the sash's hanging end), tilted about x."""
    res = bmesh.ops.create_cube(bm, size=1)
    for v in res["verts"]:
        x, y, z = v.co.x * sx, v.co.y * sy, v.co.z * sz
        v.co = Vector((c.x + x, c.y + y * math.cos(tilt) - z * math.sin(tilt), c.z + y * math.sin(tilt) + z * math.cos(tilt)))
    paint(list({f for v in res["verts"] for f in v.link_faces}), uvs)


if kind == "protecteur":
    gold_uv = light[len(light) // 2:]
    # no gold bands round the trunk, no hoop: rune stones turn round the trunk instead, added in the game (leaves.ts runeRing)
    n, m, R, t = 40 if mob else 0, 6, 1.3, 0.03
    ring = []
    for k in range(n):
        a = 2 * math.pi * k / n
        o_ = Vector((cx + R * math.cos(a), cy + R * math.sin(a), cz + 0.08))
        out = Vector((math.cos(a), math.sin(a), 0))
        ring.append([bm.verts.new(o_ + (out * math.cos(2 * math.pi * j / m) + Vector((0, 0, 1)) * math.sin(2 * math.pi * j / m)) * t) for j in range(m)])
    paint([bm.faces.new((ring[k][j], ring[k][(j + 1) % m], ring[(k + 1) % n][(j + 1) % m], ring[(k + 1) % n][j]))
           for k in range(n) for j in range(m)], gold_uv)
team = [swatch((0.16, 0.27, 0.86))]
if not mob:  # the team colour on the ring's slate rim (the user, 04/12: on the base, not round the trunk)
    for f in bm.faces:
        c = f.calc_center_median()
        if c.z < BASE - 0.05 and math.hypot(c.x - cx, c.y - cy0) > 0.75:
            (r, g, b), _ = colour(f)
            if max(r, g, b) < 0.5 and max(r, g, b) - min(r, g, b) < 0.15:
                paint([f], team)

if mob:  # thick ivory roots for legs, out from the trunk's foot and down to the ground with a knee
    count, spread, thick = {"branche": (7, 0.8, 0.11), "protecteur": (8, 0.9, 0.13), "furieux": (6, 1.05, 0.12)}[kind]
    for i in range(count):
        a = 2 * math.pi * i / count + 0.3
        bend = 0.25 * (1 if i % 2 else -1)  # each root curls a little to one side, as on the boards

        def at(r, z, b=0):
            return Vector((cx + r * math.cos(a + b), cy0 + r * math.sin(a + b), z))
        reach = spread * (1 if i % 2 else 0.8)
        foot, knee = at(0.06, BASE + 0.3), at(reach * 0.35, FLOOR + 0.2, bend * 0.5)
        heel, tip = at(reach * 0.68, FLOOR + 0.06, bend), at(reach, FLOOR + 0.03, bend * 1.6)
        bough(foot, knee, thick, thick * 0.85, 7)
        bough(knee, heel, thick * 0.85, thick * 0.65, 7)
        bough(heel, tip, thick * 0.65, thick * 0.4, 7)

if kind == "furieux":  # the whole tree leaning forward from its foot, turned whole so no clump is stretched
    lean = math.radians(16)
    for v in bm.verts:
        if v.co.z > BASE:
            y, z = v.co.y - cy0, v.co.z - BASE
            v.co.y, v.co.z = cy0 + y * math.cos(lean) - z * math.sin(lean), BASE + y * math.sin(lean) + z * math.cos(lean)

bm.to_mesh(o.data)
bm.free()
for p in o.data.polygons:
    p.use_smooth = False
print("YGG faces", len(o.data.polygons), "top", round(top, 3))
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
