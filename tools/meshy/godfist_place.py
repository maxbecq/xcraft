# godfist_place.py in.glb out.glb gripR.json gripL.json [gc gf]: Osiris's staffs through the godfist grips, along their axes
import bpy, sys, json, math
from mathutils import Matrix, Vector, Quaternion
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
gc = float(a[4]) if len(a) > 4 else 0.22; gf = float(a[5]) if len(a) > 5 else 0.22
for name, js, grip in (("crosse", a[2], gc), ("fleau", a[3], gf)):
    j = json.load(open(js)); p = bpy.data.objects[name]
    ax = Vector(j["axis"]); q = Vector((0, 0, 1)).rotation_difference(ax)
    # keep the staff's own turn about its axis as osirispose gave it: only its axis is set anew
    p.rotation_mode = "QUATERNION"; old = p.rotation_quaternion.copy()
    q = (old.to_matrix() @ Vector((0, 0, 1))).rotation_difference(ax) @ old
    p.rotation_quaternion = q
    p.location = Vector(j["grip"]) - ax * grip
    print(name, "foot", [round(v, 3) for v in p.location], "grip", [round(v, 3) for v in j["grip"]])
bpy.ops.export_scene.gltf(filepath=a[1], export_format="GLB", export_image_format="AUTO", export_apply=True, export_attributes=True)
