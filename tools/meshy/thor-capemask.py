"""Thor B3's cape marked for the procedural rig (render/godrig.ts): a `_cape` vertex attribute, 1 on the cape (the
team-blue texels thor-norm.py painted), 0 elsewhere. The rig gives those no share of the arms, so in the two-handed
swing the arms move in front of the cape instead of dragging its edges across his robe. Runs on thor-fist.py's
output; the result goes to public/models as it is, NOT through tools/meshy/compress.sh.
Usage: Blender -b --factory-startup -P thor-capemask.py -- in.glb out.glb"""
import sys, bpy, numpy as np
src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]
img = next(iter(bpy.data.images)); w, h = img.size
pix = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
me = body.data
uv = me.uv_layers.active.data
blue = np.zeros(len(me.vertices), dtype=np.float32)
for poly in me.polygons:
    for li in poly.loop_indices:
        u, v = uv[li].uv
        r, g, b = pix[min(h - 1, max(0, int(v * h))), min(w - 1, max(0, int(u * w))), :3]
        if b > r + 0.15 and b > g + 0.1:
            blue[me.loops[li].vertex_index] = 1
print("cape vertices", int(blue.sum()), "of", len(me.vertices))
me.attributes.new("_cape", "FLOAT", "POINT").data.foreach_set("value", blue)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85,
                          export_apply=True, export_attributes=True)
print("cape mask ->", dst)
