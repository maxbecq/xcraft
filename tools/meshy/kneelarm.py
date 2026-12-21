"""The Légionnaire's kneeling rest with the right forearm raised, so the scie-masse in its fist stays clear of the ground
(the user 22/12: « relever un peu l'avant bras »): every kneeling frame of the `idle` action turned, in the world, about the arm's
and the forearm's heads (the character faces -y; a negative turn about +x lifts forward).
Also, as the user asked 22/12 (« le bouclier est mal positionné dans cette pose : le coude passe à travers »), any
other bone turned the same way while kneeling: `Bone:axis:deg` (axis x, y or z, in the world), e.g. LeftHand:z:-30 to
swing the shield, bound to that hand (models.ts brace), off the left elbow.
Usage: Blender -b --factory-startup -P tools/meshy/kneelarm.py -- in.glb out.glb forearm_deg [arm_deg] [Bone:axis:deg ...]
"""
import math
import sys

import bpy
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index("--") + 1:]
src, dst, fore = args[0], args[1], float(args[2])
upper = float(args[3]) if len(args) > 3 and ":" not in args[3] else 0.0
extra = [(b, Vector({"x": (1, 0, 0), "y": (0, 1, 0), "z": (0, 0, 1)}[ax]), float(d)) for b, ax, d in (a.split(":") for a in args[3:] if ":" in a)]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for a in bpy.data.actions:
    a.use_fake_user = True
scene = bpy.context.scene
arm = next(o for o in scene.objects if o.type == "ARMATURE")
idle = bpy.data.actions["idle"]
arm.animation_data.action = idle
if hasattr(arm.animation_data, "action_slot") and idle.slots:
    arm.animation_data.action_slot = idle.slots[0]
W = arm.matrix_world
X = Vector((1, 0, 0))


def turn(name, deg, axis=X):
    pb = arm.pose.bones[name]
    m = W @ pb.matrix
    h = m.translation.copy()
    pb.matrix = W.inverted() @ Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-h) @ m
    bpy.context.view_layer.update()


def curves(action):
    return action.fcurves if hasattr(action, "fcurves") else action.layers[0].strips[0].channelbags[0].fcurves


EASE = 12  # frames
bones = ("RightArm", "RightForeArm") + tuple(dict.fromkeys(b for b, _, _ in extra))
frames = sorted({int(round(p.co[0])) for c in curves(idle) if any(f'"{b}"' in c.data_path for b in bones) for p in c.keyframe_points})
# the idle also stands up and looks about: the turn is dosed by how low the hips are, full when kneeling, none standing
hips = {}
for f in frames:
    scene.frame_set(f)
    hips[f] = (W @ arm.pose.bones["Hips"].head).z
top, low = max(hips.values()), min(hips.values())
baked = {}
for f in frames:
    scene.frame_set(f)
    t = min(1.0, max(0.0, (top - hips[f]) / (top - low) * 1.6 - 0.3))
    if upper:
        turn("RightArm", upper * t)
    turn("RightForeArm", fore * t)
    # the shield is set on the left hand as the idle's first frame holds it (models.ts brace), for every clip: that frame
    # kept as it was, the extra turns eased in after it and out before the loop's end
    e = min(1.0, (f - frames[0]) / EASE, (frames[-1] - f) / EASE)
    for b, ax, d in extra:
        turn(b, d * t * e, ax)
    baked[f] = {b: arm.pose.bones[b].rotation_quaternion.copy() for b in bones}
for f, pose in baked.items():
    for b in bones:
        arm.pose.bones[b].rotation_quaternion = pose[b]
        arm.pose.bones[b].keyframe_insert("rotation_quaternion", frame=f)
arm.animation_data.action = None
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="AUTO", export_animation_mode="ACTIONS")
