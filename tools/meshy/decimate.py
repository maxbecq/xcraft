# Cuts a heavy glb down for the game: each mesh's triangles by Blender's Decimate (collapse, UV seams kept), its names,
# materials and textures as they were, without vertex colours. DA Isdaris's Sculta pieces come with some 400 000 triangles (rounded bevels).
# Usage: blender -b --factory-startup -P tools/meshy/decimate.py -- in.glb out.glb ratio [min_faces]
import bpy, sys
a = sys.argv[sys.argv.index("--") + 1:]
src, out, ratio = a[0], a[1], float(a[2])
low = int(a[3]) if len(a) > 3 else 200  # a mesh this small or smaller is left alone
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
before = after = 0
for o in bpy.data.objects:
    if o.type != "MESH":
        continue
    # Sculta's vertex colours: three multiplies them in, and the marble came out black.
    for c in list(o.data.color_attributes):
        o.data.color_attributes.remove(c)
    n = len(o.data.polygons)
    before += n
    if n > low:
        o.data = o.data.copy()  # instanced meshes cut once each, their users kept apart
        m = o.modifiers.new("dec", "DECIMATE")
        m.decimate_type = "COLLAPSE"
        m.ratio = max(ratio, low / n)
        m.delimit = {"UV", "SEAM", "SHARP", "MATERIAL"}
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier="dec")
    after += len(o.data.polygons)
print(f"decimate {src}: {before} -> {after} faces")
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_yup=True)
