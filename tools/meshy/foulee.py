"""Longer strides for a Meshy run (the user, 14/12: « ralentir l'animation de marche »): the legs' swing in the `walk`
clip widened by `k` about each bone's average turn over the loop, so one loop covers more ground and the game plays it
slower for the same speed with the feet still keeping pace (units.ts CLIP_STRIDE). Prints the ground one loop covers
for the unit's drawn height (two steps: twice the feet's reach along the hips): that is its CLIP_STRIDE.
Usage: Blender -b --factory-startup -P tools/meshy/foulee.py -- in.glb out.glb k drawn_height
(drawn_height: the unit's height on the map, its CHARACTERS height × UNIT_SCALE × LOOK_SCALE)
"""
import sys

import bpy
from mathutils import Quaternion

src, dst, k, drawn = sys.argv[sys.argv.index("--") + 1:][:4]
k, drawn = float(k), float(drawn)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
scene = bpy.context.scene
arm = next(o for o in scene.objects if o.type == "ARMATURE")
# the height the game scales to (models.ts: the meshes' box as loaded, before any clip plays)
dg = bpy.context.evaluated_depsgraph_get()
zs = [(o.evaluated_get(dg).matrix_world @ v.co).z for o in scene.objects if o.type == "MESH" and o.parent == arm for v in o.evaluated_get(dg).data.vertices]
H = max(zs) - min(zs)
walk = bpy.data.actions["walk"]
curves = walk.fcurves if hasattr(walk, "fcurves") else walk.layers[0].strips[0].channelbags[0].fcurves
for bone in ("LeftUpLeg", "RightUpLeg", "LeftLeg", "RightLeg"):
    fc = [next(c for c in curves if c.data_path == f'pose.bones["{bone}"].rotation_quaternion' and c.array_index == i) for i in range(4)]
    n = len(fc[0].keyframe_points)
    qs = [Quaternion([fc[i].keyframe_points[j].co[1] for i in range(4)]) for j in range(n)]
    mean = Quaternion((0, 0, 0, 0))
    for q in qs:
        mean += q if q.dot(qs[0]) >= 0 else -q
    mean.normalize()
    for j, q in enumerate(qs):
        d = mean.inverted() @ q
        axis, ang = d.to_axis_angle()
        if ang > 3.14159: ang -= 6.28319
        out = mean @ Quaternion(axis, ang * k)
        for i in range(4):
            fc[i].keyframe_points[j].co[1] = out[i]
            fc[i].keyframe_points[j].handle_left[1] = fc[i].keyframe_points[j].handle_right[1] = out[i]
arm.animation_data.action = walk
if hasattr(arm.animation_data, "action_slot") and walk.slots:
    arm.animation_data.action_slot = walk.slots[0]
f0, f1 = map(int, walk.frame_range)
reach = []
for side in ("Left", "Right"):
    ys = []
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        ys.append((arm.matrix_world @ arm.pose.bones[f"{side}Foot"].head).y - (arm.matrix_world @ arm.pose.bones["Hips"].head).y)
    reach.append(max(ys) - min(ys))
print("STRIDE %.2f (loop %.3f s, height %.3f)" % (2 * sum(reach) / 2 * drawn / H, (f1 - f0) / scene.render.fps, H))
arm.animation_data.action = None
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85, export_animation_mode="ACTIONS")
