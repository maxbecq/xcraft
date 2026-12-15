"""The Druide's staff arm held still at a right angle (the user, 15/12: « le bras qui tient le bâton doit toujours faire un
angle à 90° pour que la main puisse saisir le bâton en laissant celui-ci vertical »): the upper arm hanging by the side,
a little out, the forearm straight ahead and level, the hand in line with it (its palm then faces in, thumb up); set again at
every key of every clip but the death, so the chest's sway never tips it. The game stands the staff upright in that hand (units.ts standStaff).
Usage: Blender -b --factory-startup -P tools/meshy/druidebras.py -- in.glb out.glb [out]
"""
import sys

import bpy
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
src, dst = a[:2]
OUT = float(a[2]) if len(a) > 2 else 0.15
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
pb = arm.pose.bones
arm.animation_data.action = None
for b in pb:
    b.matrix_basis.identity()
bpy.context.view_layer.update()
fwd, down, out = Vector((0, -1, 0)), Vector((0, 0, -1)), Vector((-1, 0, 0))  # faces -Y; its right hand on -X


def point(name, d):
    """Turn the bone so it runs along d (armature axes, no rotation on the armature), its head kept."""
    b = pb[name]
    m = b.matrix.copy()
    q = m.col[1].xyz.normalized().rotation_difference(d.normalized())
    r = q.to_matrix().to_4x4() @ m
    r.translation = m.translation
    b.matrix = r
    bpy.context.view_layer.update()


def hold():
    """The arm set in the armature's axes at the frame shown: a level forearm whatever the chest does."""
    point("RightArm", down + out * OUT)
    point("RightForeArm", fwd)
    point("RightHand", fwd)
    return {n: pb[n].matrix_basis.to_quaternion() for n in NAMES}


NAMES = ("RightArm", "RightForeArm", "RightHand")
held = hold()
print("ELBOW %.1f deg" % (180 - pb["RightArm"].matrix.col[1].xyz.angle(pb["RightForeArm"].matrix.col[1].xyz) * 57.2958))
sc = bpy.context.scene
arm.animation_data_create()
for act in bpy.data.actions:
    if act.name == "die":
        continue
    arm.animation_data.action = act
    if hasattr(arm.animation_data, "action_slot") and act.slots:
        arm.animation_data.action_slot = act.slots[0]
    curves = act.fcurves if hasattr(act, "fcurves") else act.layers[0].strips[0].channelbags[0].fcurves
    fc = {(n, i): next((c for c in curves if c.data_path == f'pose.bones["{n}"].rotation_quaternion' and c.array_index == i), None)
          for n in NAMES for i in range(4)}
    assert all(fc.values()), f"{act.name}: an arm curve is missing"
    frames = sorted({round(k.co[0]) for c in fc.values() for k in c.keyframe_points})
    want = {}
    for f in frames:  # every key's arm worked out on the clip's own chest, then written once all are known
        sc.frame_set(f)
        want[f] = hold()
    for (n, i), c in fc.items():
        for k in c.keyframe_points:
            k.co[1] = k.handle_left[1] = k.handle_right[1] = want[round(k.co[0])][n][i]
arm.animation_data.action = None
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85,
                          export_animation_mode="ACTIONS")
