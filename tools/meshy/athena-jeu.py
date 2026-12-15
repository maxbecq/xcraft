"""Athéna B3 v18 (validated by the user, 16/12: « Athena validée ») put in the game: at the old Athéna's height (the
crest's top at 3.588, `--echelle`, about the feet), its parts kept as made for godrig.ts RIGS.athena: the body
"corps" (marks _ARM, _FORE, _ROBE, _CAPE), the crest "cimier" (skinned by where it is, with the head), the spear
"lance" (whole on her right arm) and the shield "bouclier" (whole on her left forearm).
Usage: Blender -b --factory-startup -P athena-jeu.py -- v18/athena.glb public/models/athena-meshy.glb [--echelle=k]"""
import sys, bpy

args = sys.argv[sys.argv.index("--") + 1:]
src, dst = args[:2]
k_ = float(next((a.split("=", 1)[1] for a in args if a.startswith("--echelle=")), 3.588 / 3.474))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for o in bpy.context.scene.objects:
    if o.parent is None: o.scale *= k_; o.location *= k_
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
for o in bpy.context.scene.objects:
    if o.type == "MESH": print(o.name, [m.name for m in o.data.materials], flush=True)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_apply=True, export_attributes=True)
print("scale", round(k_, 4), "->", dst, flush=True)
