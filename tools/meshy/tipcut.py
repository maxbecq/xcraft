"""A spinning-top tip under a floating body cut off (the user, 04/12, the water Élémentaire: "Il faut enlever la toupie
à la base de sa forme"). Every vertex below YMAX (glTF y up) within R of the vertical axis goes; the opening left is
closed, its new faces painted with the texel of a neighbouring old face, the least team-blue one (the first one
found was the sash's, a blue disc under the body). Run after teamgrow.py, before compress.sh.
Usage: Blender -b --factory-startup -P tools/meshy/tipcut.py -- in.glb out.glb YMAX R [CX CZ]
(the axis through glTF (CX, CZ), 0 0 by default)
"""
import sys

import bmesh
import bpy
import numpy as np

a = sys.argv[sys.argv.index("--") + 1:]
src, dst, YMAX, R = a[0], a[1], float(a[2]), float(a[3])
CX, CZ = (float(a[4]), float(a[5])) if len(a) > 5 else (0.0, 0.0)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = max((o for o in bpy.context.scene.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))
bm = bmesh.new()
bm.from_mesh(o.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
uv = bm.loops.layers.uv.active
mw = o.matrix_world
gone = [v for v in bm.verts if (mw @ v.co).z < YMAX and ((mw @ v.co).x - CX) ** 2 + (-(mw @ v.co).y - CZ) ** 2 < R * R]
bmesh.ops.delete(bm, geom=gone, context="VERTS")
before = set(bm.faces)
bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
new = [f for f in bm.faces if f not in before]
img = next(n.image for n in o.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE")
W, H = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)


def blue(u):
    r, g, b = px[min(H - 1, max(0, int(u.y * H))), min(W - 1, max(0, int(u.x * W)))][:3]
    return b - max(1.5 * r, g)


rim = [l[uv].uv.copy() for f in new for v in f.verts for l in v.link_loops if l.face not in new]
best = min(rim, key=blue) if rim else None
for f in new:
    u = best
    if u:
        for l in f.loops:
            l[uv].uv = u
bmesh.ops.triangulate(bm, faces=new)
bm.to_mesh(o.data)
bm.free()
print("TIPCUT", len(gone), "verts,", len(new), "faces closing")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
