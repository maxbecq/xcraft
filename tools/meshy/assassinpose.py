"""The Assassin crouched as on its board C (the user, 14/12): thighs opened wide, knees out to the sides, back bent
forward over them, hands down on the ground in front with the forearm blades along them (frog()). Replaces the packed model's `idle` (Meshy's "Combat Idel" stood
up) with that pose, breathing, and lowers its `walk`: each leg bent in its own swing plane, the hips down by what the
legs lose, the back leaning. `attack` and `die` are kept. Same bone tools as crouchpose.py.
Usage: Blender -b --factory-startup -P tools/meshy/assassinpose.py -- <packed assassin>.glb out.glb [preview.png]
"""
import math
import sys

import bpy
from mathutils import Matrix, Vector

src, dst, *rest = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"
bpy.ops.import_scene.gltf(filepath=src)
scene = bpy.context.scene
arm = next(o for o in scene.objects if o.type == "ARMATURE")
acts = {a.name: a for a in bpy.data.actions}
pb = arm.pose.bones
W = arm.matrix_world
for b in pb:
    b.rotation_mode = "QUATERNION"
fwd, right, up = Vector((0, -1, 0)), Vector((-1, 0, 0)), Vector((0, 0, 1))  # forward -Y (glTF +Z), right -X


def rest_pose():
    arm.animation_data.action = None
    for b in pb:
        b.matrix_basis.identity()
    bpy.context.view_layer.update()


def world(b):
    return W @ pb[b].head


def turn(bone, deg, axis="X"):
    b = pb[bone]
    pivot = b.head.copy()
    b.matrix = Matrix.Translation(pivot) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-pivot) @ b.matrix
    bpy.context.view_layer.update()


def ik(a, f, h, target, pole=None):
    # Two-bone IK on bone heads (the importer's tails are absurd), as crouchpose.py; the middle joint bends toward
    # `pole` (an armature-space direction), else the way it already bends.
    a, f, h = pb[a], pb[f], pb[h]
    t = W.inverted() @ target
    S, E, Hd = a.head.copy(), f.head.copy(), h.head.copy()
    l1, l2 = (E - S).length, (Hd - E).length
    d = min((t - S).length, (l1 + l2) * 0.999)
    u = (t - S).normalized()
    side = pole if pole is not None else (E - S)
    perp = side - u * side.dot(u)
    perp = perp.normalized() if perp.length > 1e-6 else Vector((0, 0, -1))
    al = math.acos(max(-1, min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))))
    E2 = S + (u * math.cos(al) + perp * math.sin(al)) * l1
    q = (E - S).rotation_difference(E2 - S)
    a.matrix = Matrix.Translation(S) @ q.to_matrix().to_4x4() @ Matrix.Translation(-S) @ a.matrix
    bpy.context.view_layer.update()
    E, Hd = f.head.copy(), h.head.copy()
    q = (Hd - E).rotation_difference(t - E)
    f.matrix = Matrix.Translation(E) @ q.to_matrix().to_4x4() @ Matrix.Translation(-E) @ f.matrix
    bpy.context.view_layer.update()


def reach(side, target):
    ik(f"{side}Arm", f"{side}ForeArm", f"{side}Hand", target)


def crouch(A, back, hands, spread=0):
    """From the rest pose: knees bent by A (thigh forward, shin back, foot level), hips down, back bent forward by
    `back` degrees over the spine, hands to the ground (hands=True), knees opened out by `spread` degrees (the feet
    put back on the ground). Returns each bone's local matrix_basis."""
    rest_pose()
    feet = (world("LeftFoot") + world("RightFoot")) / 2
    H = world("Head").z - feet.z
    for side in ("Left", "Right"):
        turn(f"{side}UpLeg", -A)
        turn(f"{side}Leg", 2 * A)
        turn(f"{side}Foot", -A)
    for side, s in (("Left", -1), ("Right", 1)):  # the left leg out to +X, the right to -X, the feet kept level
        turn(f"{side}UpLeg", s * spread, "Y")
        turn(f"{side}Foot", -s * spread, "Y")
    lift = min(world("LeftFoot").z, world("RightFoot").z) - feet.z  # how far the bent, opened legs lifted the feet
    hips = pb["Hips"]
    hips.matrix = Matrix.Translation((-up * lift) / arm.scale.x) @ hips.matrix
    bpy.context.view_layer.update()
    for bone, share in (("Spine", 0.4), ("Spine01", 0.35), ("Spine02", 0.25)):
        turn(bone, back * share)  # + : buste vers l'avant (-Y)
    turn("neck", -back * 0.55)  # the head lifted to look ahead
    if hands:
        turn("LeftArm", -55, "Z"); turn("RightArm", 55, "Z")
        turn("LeftArm", 30); turn("RightArm", 30)
        base = world("Hips").copy(); base.z = feet.z
        for _ in range(10):
            for side, s in (("Left", -1), ("Right", 1)):
                reach(side, base + fwd * 0.42 * H + right * s * 0.24 * H + up * 0.05 * H)
    return {b.name: b.matrix_basis.copy() for b in pb}, H


def frog(hip_h, wide, knee_out, tilt, back, hand_fwd, hand_side):
    """The board's crouch, seen from the front and at three-quarters (the user, 14/12: « les cuisses doivent être
    écartées et le buste penché vers l'avant »): the hips low (`hip_h` of the standing height above the ground), the
    feet `wide` apart each side and turned out, the knees pushed out to the sides (`knee_out`, 1 straight out), the
    pelvis tipped forward by `tilt` and the back by `back` degrees over the thighs, the hands down on the ground in
    front between the knees. Returns each bone's local matrix_basis, and the standing height."""
    rest_pose()
    feet = (world("LeftFoot") + world("RightFoot")) / 2
    H = world("Head").z - feet.z
    foot_rest = {s: pb[f"{s}Foot"].matrix.copy() for s in ("Left", "Right")}
    hips = pb["Hips"]
    hips.matrix = Matrix.Translation((-up * (world("Hips").z - feet.z - hip_h * H)) / arm.scale.x) @ hips.matrix
    bpy.context.view_layer.update()
    turn("Hips", tilt)
    for side, s in (("Left", -1), ("Right", 1)):  # the left leg out to +X, the right to -X
        target = Vector((feet.x, feet.y, feet.z)) + right * s * wide * H + fwd * 0.04 * H
        pole = W.inverted().to_3x3() @ (right * s * knee_out + fwd * (1 - knee_out) + up * 0.2)
        ik(f"{side}UpLeg", f"{side}Leg", f"{side}Foot", target, pole)
        fb = pb[f"{side}Foot"]
        m = foot_rest[side].copy(); m.translation = fb.head  # the foot flat on the ground as at rest
        fb.matrix = m
        bpy.context.view_layer.update()
        turn(f"{side}Foot", -s * 25, "Z")  # toes turned out with the knees
    for bone, share in (("Spine", 0.4), ("Spine01", 0.35), ("Spine02", 0.25)):
        turn(bone, back * share)  # + : buste vers l'avant (-Y)
    turn("neck", -(tilt + back) * 0.7)  # the head lifted to look ahead
    turn("LeftArm", -55, "Z"); turn("RightArm", 55, "Z")
    turn("LeftArm", 30); turn("RightArm", 30)
    base = Vector((feet.x, feet.y, feet.z))
    for _ in range(10):
        for side, s in (("Left", -1), ("Right", 1)):
            reach(side, base + fwd * hand_fwd * H + right * s * hand_side * H + up * 0.04 * H)
    return {b.name: b.matrix_basis.copy() for b in pb}, H


def key(bases, frame, act):
    for b in pb:
        loc, rot, sca = bases[b.name].decompose()
        b.location, b.rotation_quaternion, b.scale = loc, rot, sca
        for path in ("location", "rotation_quaternion", "scale"):
            b.keyframe_insert(path, frame=frame, group=b.name)


def new_action(name):
    old = acts.pop(name)
    old.name = name + "_meshy"
    a = bpy.data.actions.new(name)
    a.use_fake_user = True
    arm.animation_data.action = a
    if hasattr(arm.animation_data, "action_slot") and a.slots:
        arm.animation_data.action_slot = a.slots[0]
    return a, old


# --- idle: the board's crouch, breathing (the hips sink a little and the back rounds at mid-loop)
deep, H = frog(0.24, 0.30, 1.0, 30, 60, 0.36, 0.16)
low = dict(deep)
low["Hips"] = Matrix.Translation((0, -0.012 * H / arm.scale.x, 0)) @ deep["Hips"]  # hips' local Y is the world's up
idle, old_idle = new_action("idle")
key(deep, 0, idle); key(low, 20, idle); key(deep, 40, idle)

# --- walk: Meshy's walk with every frame bent low (each leg's delta in its own frame, so the stride is kept)
delta, _ = crouch(32, 26, False)
walk_src = acts["walk"]
frames = range(int(walk_src.frame_range[0]), int(walk_src.frame_range[1]) + 1)
poses = []
for f in frames:
    arm.animation_data.action = walk_src
    if hasattr(arm.animation_data, "action_slot") and walk_src.slots:
        arm.animation_data.action_slot = walk_src.slots[0]
    scene.frame_set(f)
    poses.append({b.name: b.matrix_basis.copy() for b in pb})
walk, old_walk = new_action("walk")
for f, p in zip(frames, poses):
    mixed = {}
    for n, m in p.items():
        d = delta[n]
        if n == "Hips":  # the walk's own bob and sway, then the crouch's drop and lean
            mixed[n] = Matrix.Translation(d.to_translation()) @ m @ Matrix(d.to_3x3()).to_4x4()
        elif n.endswith(("Arm", "ForeArm", "Hand", "Shoulder")):
            mixed[n] = m
        else:
            mixed[n] = m @ d
    key(mixed, f, walk)

for a in (old_idle, old_walk):
    bpy.data.actions.remove(a)
arm.animation_data.action = None
print("ACTIONS", [(a.name, a.frame_range[:]) for a in bpy.data.actions])
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85,
                          export_animation_mode="ACTIONS")
