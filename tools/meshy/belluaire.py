"""Seats a Meshy-rigged human rider on the Belluaire's raptor (the user 07/12, solution B: the rider moulded with the
raptor could not raise his lance without dragging his own knee and thigh along).
In: the raptor out of saurian.py (raptor), its old rider still on it, and the rider alone, rigged by Meshy (A-pose).
The old rider is cut away, the saddle kept; the new one sits in his place, his hips on the raptor's spine, legs fixed
astride it; at rest his right hand holds the lance through IK, his left the reins. His blow is a Meshy clip on the same
skeleton (the user 07/12: v5's arm « droit comme un bâton »), its upper body only (spine, right arm), the moment the
weapon lands put at mid-clip (the game lands the blow there); the lance follows his fist. One mesh, one material (both
textures side by side): the game tints a rigged character's single skin per team (render/models.ts makeModel).
Usage: Blender -b --factory-startup -P tools/meshy/belluaire.py -- raptor.glb rider.glb clips.glb:Clip out.glb [preview.png]
  (clips.glb: meshy_animate on the rider's rig, e.g. 237 Charged_Axe_Chop, 128 Heavy_Hammer_Swing)
"""
import math
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

RIDER_SCALE = 0.97  # of the old rider's seated height
LEG_OUT = 0.55  # thighs spread round the flanks
POLE = -90  # IK pole angle, degrees
HIP_UP = 0.03  # his hip joints over the saddle
REST_REACH = 0.7  # his fist on the shaft at rest, of his arm's length from the shoulder
MAX_REACH = 0.95  # and never further: a straight arm locks
HELPERS = ("grip", "pole_r", "reins_l", "pole_l")  # IK targets, gone once baked
# Meshy clips: (from, the weapon lands, to), in the clip's frames: its raise, its blow, a little after
STRIKES = {"Charged_Axe_Chop": (72, 107, 112), "Heavy_Hammer_Swing": (9, 36, 42)}
STRIKE_BONES = {"Spine": 0.5, "Spine01": 0.5, "Spine02": 0.5, "RightShoulder": 1, "RightArm": 1, "RightForeArm": 1,
                "RightHand": 1}  # how much of the clip each takes: half the spine, his hips stay seated
PALM_AT, PALM_DEPTH = 0.4, 0.12  # the shaft in his palm: along his hand from the wrist, and off it on the palm side
KNUCKLE, CURL = 0.55, 1.5  # his fingers bend there, by so much (radians), round the shaft
POINT_LEN, HALO_PUSH, HALO_GROW = 0.095, 0.004, 1.3  # the lance's blue point, from its tip down; its halo off it
ATTACK_FRAMES = 48  # the attack clip, sampled finer than saurian.py's 16 for the clip's quick blow

src, rider_src, strike, dst, *rest = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=src)
arm = next(o for o in scene.objects if o.type == "ARMATURE")
mesh = next(o for o in scene.objects if o.type == "MESH")
acts = list(bpy.data.actions)
print("raptor actions", [a.name for a in acts], "bones", [b.name for b in arm.data.bones])

# --- the old rider away, his lance and the saddle kept (fractions of the model's box, as saurian.py found him)
vs = [mesh.matrix_world @ v.co for v in mesh.data.vertices]
lo0 = Vector([min(v[i] for v in vs) for i in range(3)])
hi0 = Vector([max(v[i] for v in vs) for i in range(3)])
d0 = hi0 - lo0
lance_g = mesh.vertex_groups["lance"].index
def frac(c):
    return Vector(((c.x - lo0.x) / d0.x, (c.y - lo0.y) / d0.y, (c.z - lo0.z) / d0.z))
def lw(v):
    return next((g.weight for g in v.groups if g.group == lance_g), 0.0)
# The lance is the pieces saurian.py cut loose, wholly on its bone; his forearm, half on it, goes with him.
links = {}
for e in mesh.data.edges:
    x, y = e.vertices
    links.setdefault(x, []).append(y)
    links.setdefault(y, []).append(x)
fist = arm.matrix_world @ arm.data.bones["lance"].head_local
seen, lance, debris, shaft = set(), set(), set(), set()
for v in mesh.data.vertices:
    if v.index in seen or lw(v) < 0.999:
        continue
    piece, todo = {v.index}, [v.index]
    while todo:
        for n in links.get(todo.pop(), []):
            if n not in piece:
                piece.add(n)
                todo.append(n)
    seen |= piece
    if all(lw(mesh.data.vertices[i]) >= 0.999 for i in piece):
        lance |= piece
        zs = [vs[i].z for i in piece]
        if max(zs) - min(zs) > 0.4:  # its shaft, butt to point
            shaft |= piece
        if max(zs) < fist.z:  # bits of his old right leg saurian.py took for the lance's
            debris |= piece
        elif max(zs) - min(zs) < 0.1 and min(zs) < fist.z + 0.12:  # his old fist round the shaft
            debris |= piece
# saurian.py set the lance's bone among his old fist's vertices, off the shaft: where the shaft really passes there
sz = sorted((vs[i] for i in shaft), key=lambda c: c.z)
c_lo, c_hi = (sum(h, Vector()) / len(h) for h in (sz[:len(sz) // 2], sz[len(sz) // 2:]))
off_axis = c_lo.lerp(c_hi, (fist.z - c_lo.z) / (c_hi.z - c_lo.z)) - fist
print("shaft", len(shaft), "off axis", tuple(round(x, 4) for x in off_axis))
off_axis.z = 0
SADDLE = 0.47  # what lies above this (of the box's height) over the back is the rider; below, the saddle
old = []
for v in mesh.data.vertices:
    c = vs[v.index]
    f = frac(c)
    if v.index in lance:
        if v.index in debris:
            old.append(v.index)
    elif lw(v) > 0:  # his old forearm, half on the lance
        old.append(v.index)
    elif 0.23 < f.y < 0.57 and (f.z > SADDLE or (abs(f.x - 0.5) > 0.25 and f.z > 0.2)):
        old.append(v.index)
olds = [vs[i] for i in old]
mid = [c for c in olds if abs(frac(c).x - 0.5) < 0.12]
head_top = max(c.z for c in olds)
seat = Vector(((lo0.x + hi0.x) / 2, sum(c.y for c in mid) / len(mid), min(c.z for c in mid)))
# his left fist on the reins: the foremost of him on his left, over the saddle
near = sorted((c for c in olds if c.x > 0.02 and seat.z + 0.04 < c.z < seat.z + 0.2), key=lambda c: c.y)[:30]
reins = sum(near, Vector()) / len(near)
print("lance", len(lance), "debris", len(debris), "old rider", len(old), "seat", tuple(round(x, 3) for x in seat), "head", round(head_top, 3),
      "reins", tuple(round(x, 3) for x in reins), "fist", tuple(round(x, 3) for x in fist))
bm = bmesh.new()
bm.from_mesh(mesh.data)
bm.verts.ensure_lookup_table()
bmesh.ops.delete(bm, geom=[bm.verts[i] for i in old], context="VERTS")
bm.to_mesh(mesh.data)
bm.free()

# --- the new rider: his clip dropped, his bones apart from the raptor's (it has a neck too, and the game centres any
# « Hips » it finds: models.ts centerHips)
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=rider_src)
new = [o for o in bpy.data.objects if o not in before]
rarm = next(o for o in new if o.type == "ARMATURE")
rmesh = next(o for o in new if o.type == "MESH")
for a in list(bpy.data.actions):
    if a not in acts:
        bpy.data.actions.remove(a)
rarm.animation_data_clear()
for b in rarm.data.bones:
    b.name = "rider_" + b.name
for g in rmesh.vertex_groups:
    if not g.name.startswith("rider_"):
        g.name = "rider_" + g.name
mw = rmesh.matrix_world.copy()
rmesh.parent = None
rmesh.matrix_world = mw
rv = [rmesh.matrix_world @ v.co for v in rmesh.data.vertices]
rlo = Vector([min(v[i] for v in rv) for i in range(3)])
rhi = Vector([max(v[i] for v in rv) for i in range(3)])
stand = rhi.z - rlo.z
hips = rarm.matrix_world @ rarm.data.bones["rider_Hips"].head_local
hip_j = (rarm.matrix_world @ rarm.data.bones["rider_LeftUpLeg"].head_local).z  # his hip joints
# seated, his hip joints a little over the saddle, his crown where the old rider's helmet was
k = (head_top - seat.z - HIP_UP) / (rhi.z - hip_j) * RIDER_SCALE
M = Matrix.Translation(seat + Vector((0, 0, HIP_UP + (hips.z - hip_j) * k))) @ Matrix.Scale(k, 4) @ Matrix.Translation(-hips)
for o in (rarm, rmesh):
    o.matrix_world = M @ o.matrix_world
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
print("rider standing", round(stand * k, 3), "scale", round(k, 4))

# --- one armature: his hips on the raptor's spine
bpy.ops.object.select_all(action="DESELECT")
rarm.select_set(True)
arm.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.join()
for m in rmesh.modifiers:
    if m.type == "ARMATURE":
        m.object = arm
rmesh.parent = arm
rmesh.matrix_parent_inverse = arm.matrix_world.inverted()
bpy.ops.object.mode_set(mode="EDIT")
eb = arm.data.edit_bones
eb["rider_Hips"].parent = eb["spine"]
eb["rider_Hips"].use_connect = False
L = eb["lance"]
# His arm is shorter than the old rider's: the lance comes in to his fist, its shaft and pennant with it.
j = [eb[f"rider_Right{n}"].head for n in ("Arm", "ForeArm", "Hand")]  # (Meshy's bone tails are not its joints)
reach = (j[1] - j[0]).length + (j[2] - j[1]).length
sh = eb["rider_RightArm"].head.copy()
delta = sh + (L.head - sh).normalized() * REST_REACH * reach - L.head
L.translate(delta)
dl = mesh.matrix_world.inverted().to_3x3() @ (delta - off_axis)  # its shaft through the bone
for v in mesh.data.vertices:
    if any(g.group == lance_g for g in v.groups):
        v.co += dl
g = eb.new("grip")  # his fist on the shaft
g.head, g.tail, g.parent = L.head.copy(), L.head + (L.tail - L.head) * 0.3, L
p = eb.new("pole_r")  # his right elbow out and back
p.head = sh + Vector((-0.6, 0.5, -0.4)) * reach
p.tail, p.parent = p.head + Vector((0, 0, 0.02)), eb["spine"]
r = eb.new("reins_l")  # his left fist on the reins, in front of his belly, elbow bent: seen from above
reins = eb["rider_LeftArm"].head + Vector((-0.15, -0.6, -0.55)) * reach
r.head, r.tail, r.parent = reins, reins + Vector((0, -0.02, 0)), eb["spine"]
p = eb.new("pole_l")  # his left elbow out and back
p.head = eb["rider_LeftArm"].head + Vector((0.6, 0.5, -0.4)) * reach
p.tail, p.parent = p.head + Vector((0, 0, 0.02)), eb["spine"]
for b in eb:
    b.use_deform = b.name not in HELPERS
bpy.ops.object.mode_set(mode="POSE")
P = arm.pose.bones
rider = [b for b in P if b.name.startswith("rider_")]
for b in rider:
    b.rotation_mode = "QUATERNION"


def aim(name, d):
    """Turns a bone, as it stands now, to point along d (armature space)."""
    bpy.context.view_layer.update()
    b = P[name]
    m = b.matrix.copy()
    q = (m.to_3x3() @ Vector((0, 1, 0))).normalized().rotation_difference(Vector(d).normalized())
    b.matrix = Matrix.Translation(m.translation) @ q.to_matrix().to_4x4() @ Matrix.Translation(-m.translation) @ m
    bpy.context.view_layer.update()


# He faces -Y, his left at +X. Astride: thighs forward and out round the raptor's flanks, shins down by its sides,
# feet in the stirrups; body upright, a touch forward; left fist forward on the reins.
for s, side in ((1, "Left"), (-1, "Right")):
    aim(f"rider_{side}UpLeg", (s * LEG_OUT, -0.6, -0.65))
    aim(f"rider_{side}Leg", (s * 0.1, 0.1, -1))
    aim(f"rider_{side}Foot", (s * 0.15, -1, -0.25))
aim("rider_Spine", (0, -0.12, 1))
for fore, target, pole in (("rider_RightForeArm", "grip", "pole_r"), ("rider_LeftForeArm", "reins_l", "pole_l")):
    ik = P[fore].constraints.new("IK")
    ik.target, ik.subtarget = arm, target
    ik.pole_target, ik.pole_subtarget, ik.pole_angle = arm, pole, math.radians(POLE)
    ik.chain_count = 2

# --- each clip: the lance's fist kept within his reach (it was drawn for the old, longer arm), then its moves carry
# his arm, baked bone by bone
for a in acts:
    arm.animation_data.action = a
    if a.slots:
        arm.animation_data.action_slot = a.slots[0]
    f0, f1 = (int(x) for x in a.frame_range)
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        d = P["lance"].head - P["rider_RightArm"].head
        if d.length > MAX_REACH * reach:
            P["lance"].matrix = Matrix.Translation(d.normalized() * MAX_REACH * reach - d) @ P["lance"].matrix
            P["lance"].keyframe_insert("location", frame=f)
bpy.ops.pose.select_all(action="DESELECT")
for b in rider:
    b.select = True
for a in acts:
    arm.animation_data.action = a
    if a.slots:
        arm.animation_data.action_slot = a.slots[0]
    f0, f1 = (int(x) for x in a.frame_range)
    bpy.ops.nla.bake(frame_start=f0, frame_end=f1, only_selected=True, visual_keying=True, clear_constraints=False,
                     use_current_action=True, bake_types={"POSE"})
    print("baked", a.name, f0, f1)
for b in rider:
    for c in list(b.constraints):
        b.constraints.remove(c)
bpy.ops.object.mode_set(mode="EDIT")
for n in HELPERS:
    arm.data.edit_bones.remove(arm.data.edit_bones[n])
bpy.ops.object.mode_set(mode="OBJECT")


# --- his blow: the Meshy clip's upper body on the attack, the lance in his fist
def curves(a):
    return [fc for ly in a.layers for st in ly.strips for cb in st.channelbags for fc in cb.fcurves]


def use(a):
    arm.animation_data.action = a
    if a.slots:
        arm.animation_data.action_slot = a.slots[0]


clips_src, clip_name = strike.rsplit(":", 1)
w0, land, w1 = STRIKES[clip_name]
before = set(bpy.data.objects)
had = set(bpy.data.actions)
bpy.ops.import_scene.gltf(filepath=clips_src)
extra = [o for o in bpy.data.objects if o not in before]
sarm = next(o for o in extra if o.type == "ARMATURE")
sact = bpy.data.actions[clip_name]
sarm.animation_data.action = sact
if sact.slots:
    sarm.animation_data.action_slot = sact.slots[0]
for n in STRIKE_BONES:  # the same skeleton: its bones rest as his do
    a, b = sarm.data.bones[n].matrix_local.to_quaternion(), arm.data.bones["rider_" + n].matrix_local.to_quaternion()
    assert a.rotation_difference(b).angle < 0.01, n


def smooth(k):
    return k * k * (3 - 2 * k)


# each attack frame: where in the clip, and how much of it (eased in from his hold, and back)
plan = []
for f in range(ATTACK_FRAMES + 1):
    p = f / ATTACK_FRAMES
    if p < 0.12:
        plan.append((w0, smooth(p / 0.12)))
    elif p < 0.5:
        plan.append((w0 + (land - w0) * (p - 0.12) / 0.38, 1))
    elif p < 0.75:
        plan.append((land + (w1 - land) * (p - 0.5) / 0.25, 1))
    else:
        plan.append((w1, 1 - smooth((p - 0.75) / 0.25)))
taken = []
for t, _ in plan:
    scene.frame_set(int(t), subframe=t - int(t))
    taken.append({n: sarm.pose.bones[n].rotation_quaternion.copy() for n in STRIKE_BONES})
for o in extra:
    bpy.data.objects.remove(o)
for a in list(bpy.data.actions):
    if a not in had:
        bpy.data.actions.remove(a)

att = next(a for a in acts if a.name.startswith("attack"))
idl = next(a for a in acts if a.name.startswith("idle"))
use(att)
span = att.frame_range[1] - att.frame_range[0]
for fc in curves(att):  # saurian.py's raptor moves stretched over the finer clip
    for k in fc.keyframe_points:
        for pt in (k.co, k.handle_left, k.handle_right):
            pt.x *= ATTACK_FRAMES / span
scene.frame_set(0)
rest_q = {n: P["rider_" + n].rotation_quaternion.copy() for n in STRIKE_BONES}
for f, ((_, k), q) in enumerate(zip(plan, taken)):
    for n, w in STRIKE_BONES.items():
        b = P["rider_" + n]
        b.rotation_quaternion = rest_q[n].slerp(q[n], k * w)
        b.keyframe_insert("rotation_quaternion", frame=f)
# The lance in his palm, every frame of every clip: its shaft through the middle of his hand's vertices. Held rigidly
# as at rest, the clip's fist (an axe's, a hammer's) would swing the point back over his shoulder: as he strikes it
# turns, forward, then down at the foe before the raptor's snout.
# Meshy's hand has no finger bones: one is added, its fingers curled round the shaft, which lies in his palm.
hand_g = rmesh.vertex_groups["rider_RightHand"].index
hv = [v for v in rmesh.data.vertices if any(g.group == hand_g and g.weight > 0.6 for g in v.groups)]
wrist = arm.data.bones["rider_RightHand"].head_local
tip = max((v.co for v in hv), key=lambda c: (c - wrist).length)
hand_len = (tip - wrist).length
along = (tip - wrist).normalized()
pts = np.array([tuple(v.co) for v in hv])
normal = Vector(np.linalg.svd(pts - pts.mean(axis=0))[2][2])  # the flat hand's thinnest direction
if normal.x < 0:  # his palm, the side facing his thigh at rest (his right hand hangs at -x)
    normal = -normal
palm_local = arm.data.bones["rider_RightHand"].matrix_local.inverted() @ (
    wrist + along * PALM_AT * hand_len + normal * PALM_DEPTH * hand_len)
knuckle = wrist + along * KNUCKLE * hand_len
fg = rmesh.vertex_groups.new(name="rider_RightFingers")
for v in hv:
    t = (v.co - wrist).dot(along) / hand_len
    w = min(1, max(0, (t - KNUCKLE + 0.08) / 0.16))
    if w > 0:
        hw = next(g.weight for g in v.groups if g.group == hand_g)
        fg.add([v.index], hw * w, "REPLACE")
        rmesh.vertex_groups[hand_g].add([v.index], hw * (1 - w), "REPLACE")
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
fb = arm.data.edit_bones.new("rider_RightFingers")
fb.head, fb.tail, fb.parent = knuckle, tip, arm.data.edit_bones["rider_RightHand"]
bpy.ops.object.mode_set(mode="OBJECT")
curl_axis = arm.data.bones["rider_RightFingers"].matrix_local.to_3x3().inverted() @ along.cross(normal)
curl = Quaternion(curl_axis.normalized(), CURL)  # turns the fingers' tips toward the palm
P["rider_RightFingers"].rotation_mode = "QUATERNION"
foe = arm.data.bones["snout"].head_local + Vector((0, -0.25, -0.1))
up = Vector((0, 0, 1))
rest_rot = arm.data.bones["lance"].matrix_local.to_quaternion()
for a in acts:
    use(a)
    f0, f1 = (int(x) for x in a.frame_range)
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        palm = P["rider_RightHand"].matrix @ palm_local
        k = plan[f][1] if a == att else 0
        # raised, its point forward and a little up over the raptor's head; brought down onto the foe for the blow
        b = smooth(min(1, max(0, (f / ATTACK_FRAMES - 0.32) / 0.16)))
        aim = Vector((0, -1, 0.3)).normalized().lerp((foe - palm).normalized(), b).normalized()
        turn = Quaternion().slerp(up.rotation_difference(aim), k)
        P["lance"].matrix = Matrix.Translation(palm) @ (turn @ rest_rot).to_matrix().to_4x4()
        P["lance"].keyframe_insert("location", frame=f)
        P["lance"].keyframe_insert("rotation_quaternion", frame=f)
    P["rider_RightFingers"].rotation_quaternion = curl
    for f in (f0, f1):
        P["rider_RightFingers"].keyframe_insert("rotation_quaternion", frame=f)
print("strike", clip_name, "frames", w0, land, w1)

# --- one material: the raptor's texture left, the rider's right
def base_image(o):
    for n in o.active_material.node_tree.nodes:
        if n.type == "TEX_IMAGE" and any(l.to_socket.name == "Base Color" for l in n.outputs[0].links):
            return n
    raise SystemExit(f"no base colour on {o.name}")
for o in (mesh, rmesh):
    print(o.name, "images", [n.image.name for n in o.active_material.node_tree.nodes if n.type == "TEX_IMAGE"])
na, nb = base_image(mesh), base_image(rmesh)
S = 1024
halves = []
for n in (na, nb):
    im = n.image.copy()
    im.scale(S, S)
    px = np.empty(S * S * 4, dtype=np.float32)
    im.pixels.foreach_get(px)
    halves.append(px.reshape(S, S, 4))
atlas = bpy.data.images.new("belluaire", 2 * S, S)
atlas.pixels.foreach_set(np.concatenate(halves, axis=1).ravel())
atlas.pack()
na.image = atlas
for o, off in ((mesh, 0.0), (rmesh, 0.5)):
    uv = o.data.uv_layers.active
    uv.name = "UVMap"
    for d in uv.data:
        d.uv.x = off + 0.5 * d.uv.x
rmesh.data.materials.clear()
rmesh.data.materials.append(mesh.active_material)
bpy.ops.object.select_all(action="DESELECT")
rmesh.select_set(True)
mesh.select_set(True)
bpy.context.view_layer.objects.active = mesh
bpy.ops.object.join()

# --- the halo on the lance's point (the user 07/12): its blue point copied, pushed out along its normals, a mesh of its
# own hanging from the lance's bone (not skinned: the game gives it its glow, models.ts spearGlow, where every skinned
# mesh takes the team's skin)
lance_i = mesh.vertex_groups["lance"].index
on_l = [v for v in mesh.data.vertices if any(g.group == lance_i and g.weight > 0.99 for g in v.groups)]
top = max(v.co.z for v in on_l)
point = {v.index for v in on_l if v.co.z > top - POINT_LEN}
bm = bmesh.new()
bm.from_mesh(mesh.data)
bm.verts.ensure_lookup_table()
bm.faces.ensure_lookup_table()
keep = {f.index for f in bm.faces if all(v.index in point for v in f.verts)}
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index not in keep], context="FACES")
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)  # one shell, not the split pieces' seams
bm.normal_update()
mid = sum((v.co for v in bm.verts), Vector()) / len(bm.verts)
for v in bm.verts:  # a little larger all round, and off its faces: the glow wraps the point, past its tip
    v.co = mid + (v.co - mid) * HALO_GROW + v.normal * HALO_PUSH
halo = bpy.data.objects.new("lance_halo", bpy.data.meshes.new("lance_halo"))
bm.to_mesh(halo.data)
halo.data.validate()
bm.free()
glow = bpy.data.materials.new("lance_halo")
glow.diffuse_color = (0.3, 0.75, 1.0, 0.5)
halo.data.materials.append(glow)
scene.collection.objects.link(halo)
arm.data.pose_position = "REST"
bpy.context.view_layer.update()
halo.parent, halo.parent_type, halo.parent_bone = arm, "BONE", "lance"
halo.matrix_world = Matrix()
arm.data.pose_position = "POSE"
print("halo", len(halo.data.vertices), "vertices, point from z", round(top - POINT_LEN, 3))

arm.animation_data.action = None
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85,
                          export_animation_mode="ACTIONS")
print("BELLUAIRE", dst)

if rest:  # stills: side, front, three-quarter, at rest and through the blow
    s = scene
    s.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
    s.render.resolution_x = s.render.resolution_y = 600
    w = bpy.data.worlds.new("w")
    s.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.8, 0.8, 0.8, 1)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3
    sun.rotation_euler = (0.8, 0.2, 0.6)
    s.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = d0.y * 1.15
    s.collection.objects.link(cam)
    s.camera = cam
    c = (lo0 + hi0) / 2
    for act, frames in ((idl, (1,)), (att, tuple(range(0, ATTACK_FRAMES + 1, 3)))):
        arm.animation_data.action = act
        if act.slots:
            arm.animation_data.action_slot = act.slots[0]
        for fr in frames:
            s.frame_set(fr)
            for view, (az, el) in {"profil": (math.pi / 2, 0.05), "face": (0, 0.05), "34": (math.pi / 4, 0.4)}.items():
                d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
                cam.location = c + d * 3
                cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
                s.render.filepath = rest[0].replace(".png", f"-{act.name.split('_')[0]}{fr}-{view}.png")
                bpy.ops.render.render(write_still=True)
