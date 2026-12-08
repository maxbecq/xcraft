"""Apollon v4 (Meshy 7.1 multi-image, remeshed to 15k, meshy-7 4K texture, from the four views of chatgpt-fiche-david/, the David's canon, 05/12; v2 from
apollon-face-v3.png, v1 from apollon-face.png): his golden bow, modelled here after apollon-arc.png, put in his
left hand as a part of its own, 'arc', so the god's rig (render/godrig.ts props) carries it whole on arm 0 and its grip
bone keeps it upright as he raises it to shoot. The bow polished gold, a material of its own ('arc'): a recurve, its
limbs bowed forward of where the string runs, an octagonal section, a collared grip in his palm; the string drawn by the game.
Usage: Blender -b --factory-startup -P tools/meshy/apollonprep.py -- in.glb out.glb   (after normalize.py and teamred.py)
"""
import math
import sys

import bpy
from mathutils import Vector

src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = next(o for o in bpy.context.scene.objects if o.type == "MESH")
body.name = body.data.name = "apollon"

# Blender frame (z up, facing -Y): his open left hand, the grip in it, the bow upright, its belly ahead (-Y).
HAND, LENGTH = Vector((0.70, 0.14, 1.54)), 2.3
f = LENGTH / 1830  # apollon-arc.png: 1830 px from tip to tip
# Along the bow (s from the grip, 0, to a tip, 1): the wood's distance ahead of the string and its width (px).
AHEAD = [(0, 120), (0.1, 118), (0.2, 150), (0.35, 185), (0.5, 190), (0.65, 160), (0.8, 100), (0.9, 40), (0.95, 12), (0.98, 8), (1.0, 26)]
WIDTH = [(0, 52), (0.055, 70), (0.085, 48), (0.15, 58), (0.5, 56), (0.8, 38), (0.95, 22), (1.0, 13)]


def at(table, s):
    for (a, x), (b, y) in zip(table, table[1:]):
        if s <= b:
            t = (s - a) / (b - a)
            t = t * t * (3 - 2 * t)
            return x + (y - x) * t
    return table[-1][1]


SIDES, STEPS = 8, 48
string_y = HAND.y + AHEAD[0][1] * f  # the string behind the grip, the grip in the palm
verts, faces = [], []
for i in range(STEPS + 1):
    s = -1 + 2 * i / STEPS
    c = Vector((HAND.x, string_y - at(AHEAD, abs(s)) * f, HAND.z + s * LENGTH / 2))
    w = at(WIDTH, abs(s)) * f / 2
    for k in range(SIDES):
        a = 2 * math.pi * (k + 0.5) / SIDES
        verts.append(c + Vector((math.cos(a) * w * 0.75, math.sin(a) * w, 0)))
for i in range(STEPS):
    for k in range(SIDES):
        a, b = i * SIDES + k, i * SIDES + (k + 1) % SIDES
        faces.append((a, b, b + SIDES, a + SIDES))
faces += [tuple(range(SIDES))[::-1], tuple(range(STEPS * SIDES, (STEPS + 1) * SIDES))]
# No string here: the game draws it from nock to nock, and to his hand as he draws (units.ts drawBow).
nock = [Vector((HAND.x, string_y - at(AHEAD, 0.97) * f, HAND.z + z * 0.97 * LENGTH / 2)) for z in (1, -1)]
me = bpy.data.meshes.new("arc")
me.from_pydata([tuple(v) for v in verts], [], faces)
me.update()
for p in me.polygons:
    p.use_smooth = False  # faceted, as the board's low-poly gold
bow = bpy.data.objects.new("arc", me)
bpy.context.scene.collection.objects.link(bow)
gold = bpy.data.materials.new("arc")
gold.use_nodes = True
bsdf = gold.node_tree.nodes["Principled BSDF"]
bsdf.inputs["Base Color"].default_value = (0.95, 0.66, 0.2, 1)
bsdf.inputs["Metallic"].default_value = 1.0
bsdf.inputs["Roughness"].default_value = 0.22
me.materials.append(gold)
print("BOW", len(verts), "vertices, string at y", round(string_y, 3), "nocks", [tuple(round(c, 3) for c in v) for v in nock])
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90)
