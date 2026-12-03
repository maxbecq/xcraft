"""Thor B3's open left hand closed into a fist (the user, 03/12: fists closed round the shaft, readable in play), so
it can take the hammer's shaft under the right one in the two-handed strike (render/units.ts, godrig.ts).
The fingers below the wrist are drawn in towards the palm, the tips curled up behind them; the right hand, already
a fist round the shaft in Meshy's model, is left as it is. Runs on thor-cape.py's output; the result goes to
public/models as it is, NOT through tools/meshy/compress.sh (quantized positions break the procedural rig).
Usage: Blender -b --factory-startup -P thor-fist.py -- in.glb out.glb"""
import sys, bpy, numpy as np
from mathutils import Vector
src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]
me = body.data
orig = [tuple(n.vector) for n in me.corner_normals]
# Blender frame: z up, -y the front (glTF +z). The left hand (glTF x +0.8, y 1.6-1.95, z ~0.2).
PALM = Vector((0.8, -0.17, 1.86))
WRIST = 1.97
moved = np.zeros(len(me.vertices), dtype=bool)
for i, v in enumerate(me.vertices):
    p = v.co
    if p.z > WRIST or p.x < 0.55 or (p - PALM).length > 0.36 or p.y > 0.15:
        continue
    k = min(1.0, (WRIST - p.z) / 0.3)  # 0 at the wrist, 1 at the fingertips
    d = p - PALM
    # drawn in towards the palm, the lower the more, and the tips turned up under it
    q = PALM + d * (1 - 0.55 * k)
    q.z += 0.1 * k * k
    q.y -= 0.04 * k
    v.co = q
    moved[i] = True
print("fist vertices", int(moved.sum()))
me.update()
bpy.context.view_layer.objects.active = body
body.select_set(True)
if me.has_custom_normals:
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
bpy.ops.object.shade_smooth()
fresh = [tuple(n.vector) for n in me.corner_normals]
me.normals_split_custom_set([fresh[li] if moved[l.vertex_index] else orig[li] for li, l in enumerate(me.loops)])
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85, export_apply=True)
print("fist ->", dst)
