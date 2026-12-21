# The Furieux's trunk cut down (the user, 22/12: « garder le feuillage et simplifier le tronc »): its 'meshy' part (wood,
# pennant, socle) by Blender's collapse within its own UV islands, so the texture stays where it was; leaves and eyes
# as they were. Then tools/meshy/furieuxbleu.mjs and compress.sh (SIZE=1024). Ratio 0.5: 20 606 -> 10 303 triangles
# (planted), 15 404 -> 7 702 (uprooted).
# Usage: blender -b --factory-startup -P tools/meshy/furieuxtronc.py -- in.glb out.glb 0.5
import bpy, sys
src, out, ratio = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = bpy.data.objects["meshy"]; n = len(o.data.polygons)
m = o.modifiers.new("d", "DECIMATE"); m.decimate_type = "COLLAPSE"; m.ratio = float(ratio); m.delimit = {"UV", "SEAM"}
bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier="d")
print("TRUNK", n, "->", len(o.data.polygons))
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_yup=True)
