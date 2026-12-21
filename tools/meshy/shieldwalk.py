"""The Légionnaire's shield kept clear of his left arm as he walks (the user 22/12: « le bras passe toujours à travers »,
« le bras passe à travers le bouclier »): the shield is set on the left hand as the idle's first frame holds it
(models.ts brace), so in the walk it turned with the swinging hand and the arm cut through it. In the chosen clips the
left arm's swing is narrowed to `swing` of itself (a legionary carries his scutum steady), then every frame the left
hand is turned back to the idle's first frame's turn, in the armature: the shield stays upright, its face forward, in
front of the forearm.
Usage: Blender -b --factory-startup -P tools/meshy/shieldwalk.py -- in.glb out.glb [swing] [clip ...]
"""
import math
import sys

import bpy
from mathutils import Matrix, Quaternion

args = sys.argv[sys.argv.index("--") + 1:]
src, dst = args[0], args[1]
swing = float(args[2]) if len(args) > 2 else 0.3
clips = args[3:] or ["walk"]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for a in bpy.data.actions:
    a.use_fake_user = True
scene = bpy.context.scene
arm = next(o for o in scene.objects if o.type == "ARMATURE")


def curves(action):
    return action.fcurves if hasattr(action, "fcurves") else action.layers[0].strips[0].channelbags[0].fcurves


def use(action):
    arm.animation_data.action = action
    if hasattr(arm.animation_data, "action_slot") and action.slots:
        arm.animation_data.action_slot = action.slots[0]


def narrow(action, bone, f):
    """The bone's turn about its mean over the loop scaled by f (as foulee.py widens a stride)."""
    fc = [next(c for c in curves(action) if c.data_path == f'pose.bones["{bone}"].rotation_quaternion' and c.array_index == i) for i in range(4)]
    n = len(fc[0].keyframe_points)
    qs = [Quaternion([fc[i].keyframe_points[j].co[1] for i in range(4)]) for j in range(n)]
    mean = Quaternion((0, 0, 0, 0))
    for q in qs:
        mean += q if q.dot(qs[0]) >= 0 else -q
    mean.normalize()
    for j, q in enumerate(qs):
        axis, ang = (mean.inverted() @ q).to_axis_angle()
        if ang > math.pi:
            ang -= 2 * math.pi
        out = mean @ Quaternion(axis, ang * f)
        for i in range(4):
            p = fc[i].keyframe_points[j]
            p.co[1] = p.handle_left[1] = p.handle_right[1] = out[i]


use(bpy.data.actions["idle"])
scene.frame_set(int(bpy.data.actions["idle"].frame_range[0]))
hold = arm.pose.bones["LeftHand"].matrix.to_quaternion()  # the hand's turn the shield was set on, in the armature
for name in clips:
    action = bpy.data.actions[name]
    for bone in ("LeftArm", "LeftForeArm"):
        narrow(action, bone, swing)
    use(action)
    f0, f1 = map(int, action.frame_range)
    pb = arm.pose.bones["LeftHand"]
    baked = {}
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        m = pb.matrix.copy()
        pb.matrix = Matrix.LocRotScale(m.translation, hold, m.to_scale())
        bpy.context.view_layer.update()
        baked[f] = pb.rotation_quaternion.copy()
    for f, q in baked.items():
        pb.rotation_quaternion = q
        pb.keyframe_insert("rotation_quaternion", frame=f)
arm.animation_data.action = None
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="AUTO", export_animation_mode="ACTIONS")
