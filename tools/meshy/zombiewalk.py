"""The Cadavre réanimé's shamble (the user 21/12: « sa démarche doit être plus lente et proche de celle d'un zombie »),
made from the Serf's walk it was bound to (rigto.py): the legs' swing widened by `k` as foulee.py does, so one loop
covers more ground and the game plays it slower at the same speed (units.ts CLIP_STRIDE); then, baked frame by frame,
the back hunched, the body lurching onto the planted foot, the head hung to one side, the arms dangling with little
swing, the right knee kept nearly straight so that foot drags. Prints the loop's ground at the drawn height: its
CLIP_STRIDE.
Usage: Blender -b --factory-startup -P tools/meshy/zombiewalk.py -- in.glb out.glb k drawn_height
"""
import math
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

src, dst, k, drawn = sys.argv[sys.argv.index("--") + 1:][:4]
k, drawn = float(k), float(drawn)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for a in bpy.data.actions:
    a.use_fake_user = True
scene = bpy.context.scene
arm = next(o for o in scene.objects if o.type == "ARMATURE")
dg = bpy.context.evaluated_depsgraph_get()
zs = [(o.evaluated_get(dg).matrix_world @ v.co).z for o in scene.objects if o.type == "MESH" and o.parent == arm for v in o.evaluated_get(dg).data.vertices]
H = max(zs) - min(zs)
walk = bpy.data.actions["walk"]


def curves(action):
    return action.fcurves if hasattr(action, "fcurves") else action.layers[0].strips[0].channelbags[0].fcurves


def widen(bone, f):
    """The bone's turn about its mean over the loop scaled by f (foulee.py)."""
    fc = [next(c for c in curves(walk) if c.data_path == f'pose.bones["{bone}"].rotation_quaternion' and c.array_index == i) for i in range(4)]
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


for bone in ("LeftUpLeg", "RightUpLeg", "LeftLeg"):
    widen(bone, k)
widen("RightLeg", 0.3)  # the dragged leg: its knee hardly bends, the foot scrapes along
for bone in ("LeftArm", "RightArm", "LeftForeArm", "RightForeArm"):
    widen(bone, 0.35)  # arms hanging, swung by the body rather than the shoulders

arm.animation_data.action = walk
if hasattr(arm.animation_data, "action_slot") and walk.slots:
    arm.animation_data.action_slot = walk.slots[0]
f0, f1 = map(int, walk.frame_range)
W = arm.matrix_world
X, Y = Vector((1, 0, 0)), Vector((0, 1, 0))  # world: z up, the character faces -y; +x is its left


def turn(name, axis, deg):
    """Turns a bone in the world about its head (its children follow)."""
    pb = arm.pose.bones[name]
    m = W @ pb.matrix
    h = m.translation.copy()
    r = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-h)
    pb.matrix = W.inverted() @ r @ m
    bpy.context.view_layer.update()


def foot(side):
    return (W @ arm.pose.bones[f"{side}Foot"].head).z


# the lurch follows the feet: toward the planted one, by how high the other is
lift = []
for f in range(f0, f1 + 1):
    scene.frame_set(f)
    lift.append(foot("Right") - foot("Left"))
top = max(abs(d) for d in lift) or 1
baked = {}
for f in range(f0, f1 + 1):
    scene.frame_set(f)
    s = lift[f - f0] / top  # +1: right foot up, the weight on the left
    turn("Hips", Y, 10 * s)
    turn("Spine02", X, 16)
    turn("Spine01", X, 12)
    turn("Spine", X, 10)
    turn("Spine", Y, 7 * s)
    turn("neck", X, 4)
    turn("Head", Y, -24 + 5 * s)
    turn("Head", X, 14)
    turn("LeftArm", X, -40)  # the left arm a little ahead, reaching
    turn("RightArm", X, -22)
    turn("LeftForeArm", X, -18)
    turn("RightForeArm", X, -10)
    baked[f] = {pb.name: pb.rotation_quaternion.copy() for pb in arm.pose.bones}
for f, pose in baked.items():
    for pb in arm.pose.bones:
        pb.rotation_quaternion = pose[pb.name]
        pb.keyframe_insert("rotation_quaternion", frame=f)
reach = []
for side in ("Left", "Right"):
    ys = []
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        ys.append((W @ arm.pose.bones[f"{side}Foot"].head).y - (W @ arm.pose.bones["Hips"].head).y)
    reach.append(max(ys) - min(ys))
print("STRIDE %.2f (loop %.3f s, height %.3f)" % (sum(reach) * drawn / H, (f1 - f0) / scene.render.fps, H))
arm.animation_data.action = None
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="AUTO", export_animation_mode="ACTIONS")
