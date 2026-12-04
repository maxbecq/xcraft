"""Seth (fiche des dieux v5, Meshy t2.5): his forked sceptre made a part of its own, 'sceptre', so the god's rig
(render/godrig.ts props) carries it whole in his right fist instead of bending it between the arm and the leg.
The sceptre is what lies along its shaft, from inside the fist down to the fork on the ground.
The sceptre polished gold, a material of its own ('sceptre').
His head, turned about 40 degrees to his left by Meshy (29 by his snout, 48 by his ears), brought round to look ahead (the user, 04/12: "Seth doit regarder
devant lui"): turned about his neck, the neck easing from 2.47 to 2.62 high, its normals turned with it.
Usage: Blender -b --factory-startup -P tools/meshy/sethprep.py -- in.glb out.glb   (after normalize.py and teamred.py)
"""
import sys

import math

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.geometry import intersect_point_line

src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = next(o for o in bpy.context.scene.objects if o.type == "MESH")
# The shaft (Blender frame, facing -Y): from inside the fist down to the fork's root, then the fork, held out in
# front of the right foot.
TOP, ROOT, FORK = Vector((-0.68, 0.03, 1.48)), Vector((-0.80, -0.605, 0.46)), Vector((-0.88, -0.8, 0.08))
bpy.context.view_layer.objects.active = body
body.select_set(True)
# Vertices close to the shaft, wider at the fork's tines, a thin core only inside the fist (the fingers stay).


def dist(p, a, b):
    q, t = intersect_point_line(p, a, b)
    return (p - (a if t < 0 else b if t > 1 else q)).length


bpy.ops.object.mode_set(mode="EDIT")
bm = bmesh.from_edit_mesh(body.data)
for f in bm.faces:
    f.select = False
for e in bm.edges:
    e.select = False
for v in bm.verts:
    p = body.matrix_world @ v.co
    d = min(dist(p, TOP, ROOT), dist(p, ROOT, FORK))
    r = 0.05 if p.z > 0.5 else 0.05 + 0.22 * max(0.0, 0.5 - p.z) / 0.5
    v.select = d < r
bm.select_flush(True)
bmesh.update_edit_mesh(body.data)
bpy.ops.mesh.separate(type="SELECTED")
bpy.ops.object.mode_set(mode="OBJECT")
staff = next(o for o in bpy.context.scene.objects if o.type == "MESH" and o is not body)
staff.name = staff.data.name = "sceptre"
body.name = body.data.name = "seth"

# The head turned to look ahead (Blender frame: ahead is -Y). Its turn: from the neck's middle to the snout's tip.
NECK, YAW, LO, HI = Vector((0.075, -0.061, 0)), math.radians(40), 2.47, 2.62
SNOUT = Vector((math.sin(YAW), -math.cos(YAW)))


def weight(p):
    """How much of the head's turn a point takes: all of it above the neck, none in the collar, sash and shoulders."""
    def ramp(x, a, b):
        t = min(1.0, max(0.0, (x - a) / (b - a)))
        return t * t * (3 - 2 * t)
    q = p.xy - NECK.xy
    d = q.length
    ahead = q.dot(SNOUT)  # towards the snout as Meshy turned it
    neck = ramp(p.z, LO, HI) * (1 - ramp(d, 0.12, 0.2))  # the neck's core; the collar and sash round it stay
    if p.z < 2.53:
        return neck
    return max(neck, ramp(p.z, 2.6, 2.68), ramp(ahead, 0.1, 0.18))  # the jaw, out ahead of the neck, with the head


mesh = body.data
normals = [Vector(c.vector) for c in mesh.corner_normals]
w = [weight(v.co) for v in mesh.vertices]
for v, k in zip(mesh.vertices, w):
    if k:
        v.co = Matrix.Translation(NECK) @ Matrix.Rotation(-YAW * k, 4, "Z") @ Matrix.Translation(-NECK) @ v.co
for loop in mesh.loops:
    k = w[loop.vertex_index]
    if k:
        normals[loop.index] = Matrix.Rotation(-YAW * k, 3, "Z") @ normals[loop.index]
mesh.normals_split_custom_set(normals)
print("HEAD turned", sum(1 for k in w if k), "vertices")

# The sceptre in polished gold (the user, 04/12: "il faut qu'elle soit brillante"): its own material, the same
# texture, fully metallic and smooth (models.ts gives it the environment's reflections).
gold = body.data.materials[0].copy()
gold.name = "sceptre"
bsdf = next(n for n in gold.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
for link in list(gold.node_tree.links):
    if link.to_node == bsdf and link.to_socket.name in ("Metallic", "Roughness"):
        gold.node_tree.links.remove(link)
bsdf.inputs["Metallic"].default_value = 1.0
bsdf.inputs["Roughness"].default_value = 0.2
staff.data.materials.clear()
staff.data.materials.append(gold)
print("SCEPTRE", len(staff.data.vertices), "vertices")
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90)
