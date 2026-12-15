"""The Assassin's helmet drawn out to the back like its board's (the user, 15/12: « il serait intéressant que le casque soit
davantage profilé aérodynamique comme la 2D »): every vertex mostly carried by the head stretched straight back from
its middle (`up` tilts that line), by `k` of its distance behind the head's middle, so the face keeps its place and the skull
runs into a tapering shell. The rest pose is edited: the clips are kept.
Usage: Blender -b --factory-startup -P tools/meshy/casque.py -- in.glb out.glb [k] [up]
"""
import sys

import bmesh
import bpy
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
src, dst = a[:2]
K = float(a[2]) if len(a) > 2 else 1.0
UP = float(a[3]) if len(a) > 3 else 0.0
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
arm.animation_data.action = None
for b in arm.pose.bones:
    b.matrix_basis.identity()
bpy.context.view_layer.update()
moved = 0
for o in [o for o in bpy.context.scene.objects if o.type == "MESH" and o.parent == arm]:
    head = {g.index for g in o.vertex_groups if g.name.startswith("Head")}
    if not head:
        continue
    bm = bmesh.new()
    bm.from_mesh(o.data)
    dl = bm.verts.layers.deform.active
    M = o.matrix_world
    vs = [(v, sum(w for g, w in v[dl].items() if g in head)) for v in bm.verts]
    vs = [(v, w) for v, w in vs if w > 0.05]
    c = sum((M @ v.co for v, _ in vs), Vector()) / len(vs)
    d = Vector((0, 1, UP)).normalized()  # faces -Y: back is +Y
    Mi = M.inverted()
    for v, w in vs:
        p = M @ v.co
        s = (p - c).dot(d)
        if s > 0:
            v.co = Mi @ (p + d * (s * K * min(1.0, w)))
            moved += 1
    bm.to_mesh(o.data)
    bm.free()
assert moved, "no head vertex"
print("HEAD VERTICES MOVED", moved)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85,
                          export_animation_mode="ACTIONS")
