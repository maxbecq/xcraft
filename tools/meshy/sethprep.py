"""Seth (fiche des dieux v5, Meshy t2.5): his forked sceptre made a part of its own, 'sceptre', so the god's rig
(render/godrig.ts props) carries it whole in his right fist instead of bending it between the arm and the leg.
The sceptre is what lies along its shaft, from inside the fist down to the fork on the ground.
Usage: Blender -b --factory-startup -P tools/meshy/sethprep.py -- in.glb out.glb   (after normalize.py and teamred.py)
"""
import sys

import bmesh
import bpy
from mathutils import Vector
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
print("SCEPTRE", len(staff.data.vertices), "vertices")
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90)
