"""Rebuilds an editable .blend from a game model, when its working file is lost (backlog point 296).

The model in game is not touched: the .glb is only read (decoded from meshopt first by glb2blend-decode.mjs).
Textures are packed into the .blend, so it stands alone. One JSON line per model goes to stdout (prefix BLEND),
with the triangle count, bounds and animation count seen in Blender, to check against the .glb.

Usage: blender -b --factory-startup -P tools/blender/glb2blend.py -- <out dir> <decoded.glb> ...
"""
import json
import os
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
out, files = argv[0], argv[1:]
os.makedirs(out, exist_ok=True)
for f in files:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    name = os.path.splitext(os.path.basename(f))[0]
    try:
        bpy.ops.import_scene.gltf(filepath=f)
    except Exception as e:  # noqa: BLE001 - one bad file must not stop the batch
        print("BLEND " + json.dumps({"model": name, "error": str(e)[:300]}), flush=True)
        continue
    tris, lo, hi = 0, Vector((1e9,) * 3), Vector((-1e9,) * 3)
    dg = bpy.context.evaluated_depsgraph_get()
    for o in bpy.context.scene.objects:
        if o.type != "MESH":
            continue
        m = o.evaluated_get(dg).to_mesh()
        m.calc_loop_triangles()
        tris += len(m.loop_triangles)
        for v in m.vertices:
            w = o.matrix_world @ v.co
            lo = Vector(map(min, lo, w))
            hi = Vector(map(max, hi, w))
        o.evaluated_get(dg).to_mesh_clear()
    bpy.ops.file.pack_all()
    path = os.path.join(out, name + ".blend")
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)
    print("BLEND " + json.dumps({"model": name, "tris": tris, "lo": [round(x, 3) for x in lo], "hi": [round(x, 3) for x in hi],
                                 "actions": len(bpy.data.actions), "images": len(bpy.data.images), "bytes": os.path.getsize(path)}), flush=True)
