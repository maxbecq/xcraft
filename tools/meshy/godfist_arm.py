"""Between two godfist runs on a god whose fists meet (Osiris): `_arm`, which godfist alone cuts, set to one arm's
mark (`_armR` or `_armL`, written by osirispose.py), so the second run leaves the first fist and the belt alone.
Usage: Blender -b --factory-startup -P godfist_arm.py -- in.glb out.glb L"""
import sys, bpy, numpy as np
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
me = bpy.data.objects["corps"].data
at = {x.name.lower(): x for x in me.attributes}  # (glTF hands them back upper-cased)
v = np.empty(len(me.vertices), np.float32); at["_arm" + a[2].lower()].data.foreach_get("value", v)
at["_arm"].data.foreach_set("value", v)
print("arm", a[2], int((v > 0.5).sum()))
bpy.ops.export_scene.gltf(filepath=a[1], export_format="GLB", export_image_format="AUTO", export_apply=True, export_attributes=True)
