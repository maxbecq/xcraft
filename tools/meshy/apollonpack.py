"""Apollon v5 (05/12) packed for the game's clip path (models.ts CHARACTERS): the Meshy rig with its clips renamed to
the game's roles (idle, walk, attack, die), the shot (Archery Shot 1, the bow in its left hand) mirrored left to right
so the bow is in his right fist as on the ChatGPT views, and the v4 golden bow (material 'arc') bound whole to that
hand. The red cape turned to the team colour as tools/meshy/teamred.py does (not run after: Blender's reimport loses
the bow bound to the bone).
Usage: blender -b --factory-startup -P apollonpack.py -- clips.glb walk.glb bow_from.glb out.glb [texture_px]
  clips.glb: the rig with Idle, Archery_Shot_1, dying_backwards (meshy_animate, actions 0, 225, 189)
  walk.glb: the rig's free walk; bow_from.glb: a model whose 'arc' object is the bow, standing upright (the v4 apollon-meshy.glb)
"""
import sys

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

args = sys.argv[sys.argv.index("--") + 1:]
clips, walk, bow_from, dst = args[:4]
tex_px = int(args[4]) if len(args) > 4 else 2048
BOW_MODEL_HEIGHT = 3.5  # the v4 model the bow comes from, feet at 0

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=clips)
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body = next(o for o in bpy.data.objects if o.type == "MESH")
sc = bpy.context.scene
roles = {"Idle": "idle", "Archery_Shot_1": "shot", "dying_backwards": "die"}
for a in list(bpy.data.actions):
    name = next((r for k, r in roles.items() if a.name.startswith(k)), None)
    if name: a.name = name
    else: bpy.data.actions.remove(a)

# the walk, from the same rig
before, objs = set(bpy.data.actions), set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=walk)
for a in set(bpy.data.actions) - before: a.name = "walk"
for o in set(bpy.data.objects) - objs: bpy.data.objects.remove(o, do_unlink=True)


def use(action):
    arm.animation_data_create()
    arm.animation_data.action = action
    if action.slots: arm.animation_data.action_slot = action.slots[0]


# the shot mirrored: each bone takes its twin's posed frame mirrored (armature space), turned about its own axis by the
# twist between the two rests. Not Blender's flipped paste: his arms' rests are not mirror images (the right one holds
# the drawings' fist up), and that paste mirrors local rotations as if they were.
shot = bpy.data.actions["shot"]
f0, f1 = map(int, shot.frame_range)
bones = arm.pose.bones
x0 = sum(b.head_local.x for b in arm.data.bones) / len(arm.data.bones)  # the rig's middle
S = Matrix.Translation((x0, 0, 0)) @ Matrix.Diagonal((-1, 1, 1, 1)) @ Matrix.Translation((-x0, 0, 0))
use(shot)
twist = {}
for pb in bones:
    q = ((S @ arm.data.bones[bpy.utils.flip_name(pb.name)].matrix_local @ S).to_3x3().inverted() @
         pb.bone.matrix_local.to_3x3()).to_quaternion()
    twist[pb.name] = Quaternion((q.w, 0, q.y, 0)).normalized().to_matrix().to_4x4()
frames = []
for fr in range(f0, f1 + 1):
    sc.frame_set(fr)
    frames.append({pb.name: pb.matrix.copy() for pb in bones})
attack = bpy.data.actions.new("attack")
use(attack)
order = sorted(bones, key=lambda pb: len(pb.parent_recursive))
for fr, posed in zip(range(f0, f1 + 1), frames):
    for pb in order:
        pb.matrix = S @ posed[bpy.utils.flip_name(pb.name)] @ S @ twist[pb.name]
        bpy.context.view_layer.update()
    for pb in bones:
        for path in ("location", "rotation_quaternion", "scale"): pb.keyframe_insert(path, frame=fr)
bpy.data.actions.remove(shot)

# rest pose to place the bow
arm.animation_data.action = None
for pb in arm.pose.bones: pb.matrix_basis = Matrix()
bpy.context.view_layer.update()
V = np.array([body.matrix_world @ v.co for v in body.data.vertices])
height = V[:, 2].max() - V[:, 2].min()
gi = body.vertex_groups["RightHand"].index
fist = np.array([any(g.group == gi and g.weight > 0.6 for g in v.groups) for v in body.data.vertices])
centre = Vector(V[fist].mean(0))
print("height", round(height, 3), "fist verts", int(fist.sum()), "centre", [round(c, 3) for c in centre])

before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=bow_from)
new = set(bpy.data.objects) - before
bow = next(o for o in new if o.type == "MESH" and o.data.materials and o.data.materials[0].name == "arc")
for o in new:
    if o is not bow: bpy.data.objects.remove(o, do_unlink=True)
bow.parent = None
B = np.array([bow.matrix_world @ v.co for v in bow.data.vertices])
mid = (B[:, 2].min() + B[:, 2].max()) / 2
grip = Vector(B[np.abs(B[:, 2] - mid) < 0.06].mean(0))  # the stave's middle, where the fist closes
s = height / BOW_MODEL_HEIGHT
bow.matrix_world = Matrix.Translation(centre) @ Matrix.Diagonal((s, s, s, 1)) @ Matrix.Translation(-grip) @ bow.matrix_world
bow.name = "arc"
world = bow.matrix_world.copy()
bow.parent = arm
bow.parent_type = "BONE"
bow.parent_bone = "RightHand"
bpy.context.view_layer.update()
bow.matrix_world = world


arm.animation_data.action = None
for a in bpy.data.actions:
    a.use_fake_user = True
    for slot in a.slots: slot.name_display = arm.name
for img in bpy.data.images:
    if not img.size[0]: continue
    if img.size[0] > tex_px: img.scale(tex_px, tex_px)
    W, H = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)
    r, g, b = px[..., 0], px[..., 1], px[..., 2]
    blue = (b - np.maximum(r * 1.5, g)) > 0.02  # teamred.py: blues out of the team mask, reds into it
    red = (r > 0.3) & (r > g * 2.2) & (r > b * 2.2)
    lift = np.minimum(1.0, r * 1.4)
    px[..., 0] = np.where(red, lift * 0.15, np.where(blue, np.maximum(r, (b - 0.01) / 1.5), r))
    px[..., 1] = np.where(red, lift * 0.3, g)
    px[..., 2] = np.where(red, lift, b)
    print("team", img.name, "red", round(float(red.mean()), 4), "blue", round(float(blue.mean()), 4))
    img.pixels[:] = px.ravel()
    img.pack()
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=88,
                          export_animation_mode="ACTIONS")
print("packed", dst, sorted(a.name for a in bpy.data.actions))
