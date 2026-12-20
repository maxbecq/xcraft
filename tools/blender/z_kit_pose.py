"""A socle kit (358) posed on a Z walker's model, for still views only (nothing goes into the game): opens the kit's
.blend, drops its stand-in body (proxy_socle), imports the walker's glb, and sets the kit at <scale> with its z 0 on
the walker's top found by a ray straight down at (x, y).
Usage: blender -b --factory-startup -P tools/blender/z_kit_pose.py -- <kit.blend> <walker.glb> <out.blend> <scale> <x> <y> [turn°] [z]
Then tools/blender/z_views.py on <out.blend>.
"""
import sys

import bpy
from mathutils import Vector

import math
argv = sys.argv[sys.argv.index("--") + 1:]
kit, walker, out, scale, x, y = argv[:6]
scale, x, y = float(scale), float(x), float(y)
turn = math.radians(float(argv[6])) if len(argv) > 6 else 0.0  # a radar's turntable turned toward the camera
bpy.ops.wm.open_mainfile(filepath=kit)
for o in [o for o in bpy.data.objects if o.name.startswith("proxy_socle")]:
    bpy.data.objects.remove(o, do_unlink=True)
parts = [o for o in bpy.data.objects if o.parent is None]
bpy.ops.import_scene.gltf(filepath=walker)
mesh = [o for o in bpy.context.selected_objects if o.type == "MESH"]
dg = bpy.context.evaluated_depsgraph_get()
hits = []
for o in mesh:
    inv = o.matrix_world.inverted()
    ok, loc, *_ = o.ray_cast(inv @ Vector((x, y, 5)), (inv.to_3x3() @ Vector((0, 0, -1))).normalized(), depsgraph=dg)
    if ok:
        hits.append((o.matrix_world @ loc).z)
z = float(argv[7]) if len(argv) > 7 else max(hits)  # z given: a kit clamped to a flank, not on the top
print("TOP", round(z, 3))
root = bpy.data.objects.new("kit", None)
bpy.context.scene.collection.objects.link(root)
for o in parts:
    o.parent = root
root.location, root.scale, root.rotation_euler.z = (x, y, z), (scale, scale, scale), turn
bpy.ops.wm.save_as_mainfile(filepath=out)
