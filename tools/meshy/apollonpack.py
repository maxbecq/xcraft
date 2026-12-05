"""Apollon v5 (05/12) packed for the game's clip path (models.ts CHARACTERS): the Meshy rig with its clips renamed to
the game's roles (idle, walk, attack, die), the shot (Archery Shot 1, the bow in its left hand) mirrored left to right
so the bow is in his right fist as on the ChatGPT views, and the v4 golden bow (material 'arc') bound whole to that
hand. The red cape turned to the team colour as tools/meshy/teamred.py does (not run after: Blender's reimport loses
the bow bound to the bone).
Usage: blender -b --factory-startup -P apollonpack.py -- clips.glb walk.glb bow_from.glb out.glb [texture_px [shot.glb]]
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
shot_from = args[5] if len(args) > 5 else None  # another shot clip from the same rig (Archery_Shot_3, action 227)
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

if shot_from:
    bpy.data.actions.remove(bpy.data.actions["shot"])
    before, objs = set(bpy.data.actions), set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=shot_from)
    for a in set(bpy.data.actions) - before: a.name = "shot"
    for o in set(bpy.data.objects) - objs: bpy.data.objects.remove(o, do_unlink=True)

# the walk, from the same rig
before, objs = set(bpy.data.actions), set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=walk)
for a in set(bpy.data.actions) - before: a.name = "walk"
for o in set(bpy.data.objects) - objs: bpy.data.objects.remove(o, do_unlink=True)


# His right arm as the drawings have it, bent, the fist up before him: Meshy's rig put a hanging arm in it (the forearm
# bone straight down, the hand bone 27 cm off the fist), so the walk and the shot twisted it. Its elbow and wrist moved
# to the mesh's (the centre line of its verts, 05/12), and the arms' verts shared out again along each arm: the weight
# Meshy gave the arm, forearm and hand together goes to whichever the vert lies along, blended at the joints; the
# shoulder's, the chest's and the rest are kept. The cape (red and night-blue texels) follows his back, not his arms.
R_ELBOW, R_WRIST = Vector((-0.272, 0.0, 1.175)), Vector((-0.37, -0.21, 1.07))
for pb in arm.pose.bones: pb.matrix_basis = Matrix()
bpy.context.view_layer.objects.active = arm
arm.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
inv = arm.matrix_world.inverted()
eb = arm.data.edit_bones
rolls = {n: eb[n].z_axis.copy() for n in ("RightArm", "RightForeArm", "RightHand")}
eb["RightArm"].tail = eb["RightForeArm"].head = inv @ R_ELBOW
eb["RightForeArm"].tail = eb["RightHand"].head = inv @ R_WRIST
eb["RightHand"].tail = inv @ (R_WRIST + (R_WRIST - R_ELBOW) * 0.6)
for n, z in rolls.items(): eb[n].align_roll(z)
bpy.ops.object.mode_set(mode="OBJECT")

V = np.array([body.matrix_world @ v.co for v in body.data.vertices])
img = next(n for n in body.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE").image
W_, H_ = img.size
px = np.array(img.pixels[:], np.float32).reshape(H_, W_, 4)
uvs = body.data.uv_layers.active.data
col = np.zeros((len(V), 3))
for loop in body.data.loops:
    u, v = uvs[loop.index].uv
    col[loop.vertex_index] = px[min(int(v % 1 * H_), H_ - 1), min(int(u % 1 * W_), W_ - 1), :3]
r, g, b = col.T
cape = ((r > 0.25) & (r > 2 * g) & (r > 2 * b)) | ((b > r + 0.05) & (b > g))
# Meshy's mesh is split along its UV seams: the copies of a vert get one weight, or the skin cracks open there
_, same = np.unique(np.round(V, 5), axis=0, return_inverse=True)
same = same.ravel()
seam = np.zeros(same.max() + 1, bool)
np.logical_or.at(seam, same, cape)
cape = seam[same]
groups = {vg.name: vg for vg in body.vertex_groups}
W = np.zeros((len(V), len(body.vertex_groups)))
for v in body.data.vertices:
    for e in v.groups: W[v.index, e.group] = e.weight


def head(n): return np.array(arm.matrix_world @ arm.data.bones[n].head_local)


def smooth(x): return np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))


x0_mesh = head("Hips")[0]  # his middle


for side in ("Left", "Right"):
    chain = [side + k for k in ("Shoulder", "Arm", "ForeArm", "Hand")]
    idx = [groups[n].index for n in chain]
    pts = [head(n) for n in chain]
    pts.append(pts[3] + 0.15 * (pts[3] - pts[2]) / np.linalg.norm(pts[3] - pts[2]))  # the hand (leaf tails are anywhere)
    lens = [np.linalg.norm(pts[i + 1] - pts[i]) for i in range(4)]
    # each vert's place along the arm: on its nearest bone, measured from the collarbone's root
    best, along = np.full(len(V), np.inf), np.zeros(len(V))
    for i in range(4):
        d = pts[i + 1] - pts[i]
        t = np.clip((V - pts[i]) @ d / (d @ d), 0, 1)
        dist = np.linalg.norm(V - (pts[i] + t[:, None] * d), axis=1)
        closer = dist < best
        best[closer], along[closer] = dist[closer], (sum(lens[:i]) + t * lens[i])[closer]
    total = W[:, idx].sum(1)
    hit = (total > 0) & ~cape
    # the deltoid goes with the arm (Meshy left it on the collarbone, and it stretched as the arm rose), blended at the
    # shoulder joint 8 cm wide; the elbow 7 cm, the wrist 6 cm
    up = smooth((along - lens[0] + 0.04) / 0.08)
    fore = smooth((along - lens[0] - lens[1] + 0.035) / 0.07)
    hand = smooth((along - sum(lens[:3]) + 0.03) / 0.06)
    for j, w in zip(idx, (1 - up, up * (1 - fore), up * fore * (1 - hand), up * fore * hand)): W[hit, j] = (total * w)[hit]
    print("arm weights", side, "verts", int(hit.sum()), "lengths", np.round(lens, 3))

# The cape (it tore: Meshy hung its hem on his legs and its drape on his forearms): its weight by where it hangs only,
# down his spine from the shoulders to the hips, never on a forearm, its hem only a little on the thighs; the drape's
# sides a little on the collarbone and the upper arm, so it rides his shoulders without tearing.
spine = ["Hips", "Spine02", "Spine01", "Spine"]
zs = np.array([head(n)[2] for n in spine])
cz = np.clip(V[cape, 2], zs[0], zs[-1])
W[cape] = 0
for k, n in enumerate(spine):
    hat = np.interp(cz, zs, np.eye(len(spine))[k])
    W[cape, groups[n].index] = hat
lateral = smooth((np.abs(V[cape, 0] - x0_mesh) - 0.08) / 0.15) * smooth((V[cape, 2] - 1.30) / 0.12)
for side, sg in (("Left", 1), ("Right", -1)):
    on = lateral * (np.sign(V[cape, 0] - x0_mesh) == sg)
    W[cape] *= (1 - on)[:, None]
    W[cape, groups[side + "Shoulder"].index] += 0.7 * on
    W[cape, groups[side + "Arm"].index] += 0.3 * on
# its hem a little the thighs', blended across his back, so a leg striding back pushes it instead of going through it
leg = 0.35 * smooth((1.0 - V[cape, 2]) / 0.4)
left = smooth((V[cape, 0] - x0_mesh + 0.1) / 0.2)
W[cape] *= (1 - leg)[:, None]
W[cape, groups["LeftUpLeg"].index] += leg * left
W[cape, groups["RightUpLeg"].index] += leg * (1 - left)
print("cape verts", int(cape.sum()))
# smoothed over the mesh (half its neighbours' mean, three passes), no sharp seam between two bones; four bones a vert
# at most, as glTF skins have, summing to 1
n = same.max() + 1
U = np.zeros((n, W.shape[1]))
np.add.at(U, same, W)
U /= np.bincount(same, minlength=n)[:, None]
E = same[np.array([e.vertices[:] for e in body.data.edges])]
E = np.unique(np.sort(E[E[:, 0] != E[:, 1]], 1), axis=0)
deg = np.bincount(E.ravel(), minlength=n)[:, None].clip(1)
for _ in range(3):
    S = np.zeros_like(U)
    np.add.at(S, E[:, 0], U[E[:, 1]])
    np.add.at(S, E[:, 1], U[E[:, 0]])
    U = 0.5 * U + 0.5 * S / deg
W = U[same]
# the sun shield on his back (gold texels behind him, under his head)
gold = (r > 0.35) & (b < 0.5 * r) & (g > 0.35 * r)
shield = gold & (V[:, 1] > 0.12) & (V[:, 2] > 1.0) & (V[:, 2] < 1.75)
seam[:] = False
np.logical_or.at(seam, same, shield)
# rigid, but glued to his back: all of it on the blend of bones his back has under its middle (on one bone alone it
# slid off his back as his chest turned, and its edges, against his hair, stretched), its rim two rings blended to it
ring = seam.copy()
grown = []
for _ in range(2):
    nxt = ring.copy()
    np.logical_or.at(nxt, E[:, 0], ring[E[:, 1]])
    np.logical_or.at(nxt, E[:, 1], ring[E[:, 0]])
    grown.append(nxt & ~ring)
    ring = nxt
shield = seam[same]
mid = V[shield].mean(0)
under = ~ring[same] & (np.linalg.norm(V - mid, axis=1) < 0.2) & (V[:, 2] < mid[2])  # his back, not his hair
blend = W[under].mean(0)
blend /= blend.sum()
W[shield] = blend
for k, g in enumerate(grown):
    on = g[same]
    W[on] = W[on] * (k + 1) / 3 + blend * (2 - k) / 3
print("shield verts", int(shield.sum()), "under", int(under.sum()), "blend", {vg.name: round(float(blend[vg.index]), 2) for vg in body.vertex_groups if blend[vg.index] > 0.01})
W[W < np.sort(W, 1)[:, -4:-3]] = 0
W /= W.sum(1, keepdims=True).clip(1e-9)
for vg in body.vertex_groups:
    j = vg.index
    vg.remove(list(range(len(V))))
    for i in np.nonzero(W[:, j] > 1e-4)[0]: vg.add([int(i)], float(W[i, j]), "REPLACE")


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
