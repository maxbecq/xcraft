"""Rigs and animates the validated Drake (fiche v11, Meshy) in Blender, after lion.py, as a test Drake (?drake=blender):
a spine in two, a neck in three and a head with its jaw, a tail in five, legs folded under it in flight, and wings of
three bones each (arm, forearm, hand) whose beat runs out along the wing, each bone a little behind the one before.
Each vertex is weighted to its nearest bones; a wing's skin to its own wing's bones only.
Clips:
  idle, walk: flying, the body held level, one wing beat a second (the game plays it faster on the move).
  attack:     the breath: the same beat, the neck stretched forward and down, the jaws wide open (the game's fire
              leaves the mouth bone, render/units.ts handAt).
  die:        the wings fold, it rolls over, neck and tail limp (the game drops it out of the sky).
The model faces -Y (glTF +Z), standing, height 1.0, as public/models/drake-meshy.glb.
Usage: Blender -b --factory-startup -P tools/meshy/drakerig.py -- public/models/drake-meshy.glb out.glb [preview-prefix]
"""
import math
import sys

import bpy
from mathutils import Euler, Vector
from mathutils.geometry import intersect_point_line

src, dst, *rest = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
mesh = next(o for o in bpy.context.scene.objects if o.type == "MESH")
bpy.ops.object.select_all(action="DESELECT")
mesh.select_set(True)
bpy.context.view_layer.objects.active = mesh
mesh.matrix_world = mesh.matrix_world.copy()
mesh.parent = None
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in [o for o in bpy.context.scene.objects if o is not mesh]:
    bpy.data.objects.remove(o, do_unlink=True)

V = lambda x, y, z: Vector((x, y, z))  # noqa: E731
# Joints read off the model (slices along x, y and z): body pivot mid-back, the chest under the wings' roots.
PIVOT, HIP, CHEST = V(0, -0.15, 0.4), V(0, 0.05, 0.32), V(0, -0.38, 0.58)
NECK = [CHEST, V(0, -0.42, 0.66), V(0, -0.45, 0.74), V(0, -0.47, 0.8)]
SNOUT = V(0, -0.66, 0.74)
# The lower jaw under the mouth's line (z 0.735), hinged at the back of the mouth; the fire leaves between the jaws.
HINGE, CHIN, MOUTH = V(0, -0.5, 0.74), V(0, -0.64, 0.7), V(0, -0.65, 0.73)
TAIL = [V(0, 0.08, 0.3), V(0, 0.2, 0.24), V(0, 0.32, 0.18), V(0, 0.44, 0.15), V(0, 0.54, 0.24), V(0, 0.66, 0.32)]
# Left wing (+x): shoulder at the chest, the arm rising to the elbow's claw, the leading edge out to the tip.
WING = [V(0.2, -0.32, 0.62), V(0.34, -0.41, 0.97), V(0.62, -0.34, 0.98), V(1.05, -0.27, 0.88)]
FORE = [V(0.13, -0.42, 0.52), V(0.15, -0.44, 0.28), V(0.19, -0.42, 0.09), V(0.22, -0.52, 0.02)]
HIND = [V(0.13, -0.06, 0.42), V(0.14, -0.1, 0.24), V(0.17, 0.03, 0.12), V(0.21, -0.06, 0.01)]

arm = bpy.data.objects.new("Armature", bpy.data.armatures.new("Armature"))
bpy.context.scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
eb = arm.data.edit_bones


def bone(name, a, b, parent=None, connect=False):
    e = eb.new(name)
    e.head, e.tail = a, b
    e.roll = 0
    if parent:
        e.parent = eb[parent]
        e.use_connect = connect
    return e


mirror = lambda p: V(-p.x, p.y, p.z)  # noqa: E731
bone("root", PIVOT, PIVOT + V(0, 0, 0.1))
bone("hips", PIVOT, HIP, "root")
bone("chest", PIVOT, CHEST, "root")
for i in range(3):
    bone(f"neck{i}", NECK[i], NECK[i + 1], "chest" if i == 0 else f"neck{i - 1}", True)
bone("head", NECK[3], SNOUT, "neck2", True)
bone("jaw", HINGE, CHIN, "head")
bone("mouth", MOUTH, MOUTH + V(0, -0.03, 0), "head").use_deform = False
bone("tail0", HIP, TAIL[0], "hips")
for i in range(5):
    bone(f"tail{i + 1}", TAIL[i], TAIL[i + 1], f"tail{i}", True)
for s, f in (("l", lambda p: p), ("r", mirror)):
    for i, n in enumerate(("arm", "fore", "hand")):
        bone(f"w{s}_{n}", f(WING[i]), f(WING[i + 1]), "chest" if i == 0 else f"w{s}_{('arm', 'fore')[i - 1]}", i > 0)
    for i, n in enumerate(("up", "low", "paw")):
        bone(f"f{s}_{n}", f(FORE[i]), f(FORE[i + 1]), "chest" if i == 0 else f"f{s}_{('up', 'low')[i - 1]}", i > 0)
    for i, n in enumerate(("thigh", "shin", "foot")):
        bone(f"h{s}_{n}", f(HIND[i]), f(HIND[i + 1]), "hips" if i == 0 else f"h{s}_{('thigh', 'shin')[i - 1]}", i > 0)
bpy.ops.object.mode_set(mode="OBJECT")

# Weights: the two or three nearest bones by 1/d^4. A side's bones only for that side; a wing's skin (out past the
# body, above the legs) to its wing's bones and the chest; the tail behind the haunches to the tail and the hips.
segs = {b.name: (b.head_local.copy(), b.tail_local.copy()) for b in arm.data.bones if b.name not in ("root", "jaw", "mouth")}
for n in segs:
    mesh.vertex_groups.new(name=n)
for v in mesh.data.vertices:
    p = v.co
    side = "l" if p.x > 0 else "r"
    wing = abs(p.x) > 0.26 and p.z > 0.42
    ds = []
    for n, (a, b) in segs.items():
        if n[0] in "wfh" and n[2] == "_" and n[1] != side and abs(p.x) > 0.03:
            continue
        if wing != (n[0] == "w" and n[2] == "_") and not (wing and n == "chest"):
            continue
        if n.startswith("tail") and p.y < 0.06:
            continue
        if p.y > 0.12 and not (n.startswith("tail") or n == "hips"):
            continue
        q, t = intersect_point_line(p, a, b)
        q = a if t < 0 else b if t > 1 else q
        ds.append(((p - q).length + 1e-4, n))
    ds.sort()
    best = ds[:2] if p.z < 0.45 else ds[:3]
    w = [1 / d ** 4 for d, _ in best]
    s = sum(w)
    for (d, n), wi in zip(best, w):
        mesh.vertex_groups[n].add([v.index], wi / s, "REPLACE")
mesh.vertex_groups.new(name="jaw")
for v in mesh.data.vertices:
    p = v.co
    if p.y < -0.5 and 0.62 < p.z < 0.735 and abs(p.x) < 0.09:
        f = min(1.0, (-0.5 - p.y) / 0.04)  # eased in from the hinge
        for g in v.groups:
            mesh.vertex_groups[g.group].add([v.index], g.weight * (1 - f), "REPLACE")
        mesh.vertex_groups["jaw"].add([v.index], f, "REPLACE")
mod = mesh.modifiers.new("Armature", "ARMATURE")
mod.object = arm
mesh.parent = arm

scene = bpy.context.scene
scene.render.fps = 24
arm.animation_data_create()
P = arm.pose.bones
for pb in P:
    pb.rotation_mode = "QUATERNION"
TAU = 2 * math.pi
REST = {pb.name: pb.bone.matrix_local.copy() for pb in P}
upd = bpy.context.view_layer.update


def turn(n, x=0.0, y=0.0, z=0.0):
    """Turns bone n about its head by angles in the model's axes (x: + pitches the front down, y: + rolls the left side
    down), over its parent."""
    R = REST[n].to_quaternion()
    P[n].rotation_quaternion = R.inverted() @ Euler((x, y, z)).to_quaternion() @ R @ P[n].rotation_quaternion


def lift(d):
    P["root"].location = REST["root"].to_quaternion().inverted() @ d


def flap(t, open_=0.0, fold=0.0):
    """One beat at phase t (0 to 1): down from high to low and back, the forearm and the hand a beat behind the arm,
    so the beat runs out along the wing; on the upstroke the hand folds back a little. `fold`: wings folded (die)."""
    for s, sg in (("l", 1), ("r", -1)):
        # Up angles: the arm (whose rest rises 70 deg) from level to its rest, the forearm and hand beyond it.
        arm_u = (-0.4 + 0.5 * math.cos(TAU * t)) * (1 - fold) + 0.4 * fold
        fore_u = (0.3 + 0.4 * math.cos(TAU * t - 0.7)) * (1 - fold) - 1.4 * fold
        hand_u = (0.1 + 0.4 * math.cos(TAU * t - 1.4)) * (1 - fold) - 1.0 * fold
        sweep = 0.25 * max(0.0, math.sin(TAU * t - 1.4))  # the hand swept back on the upstroke
        # Left wing (+x): an upward turn is a negative roll about y.
        turn(f"w{s}_arm", y=-sg * arm_u, z=sg * 0.15 * math.sin(TAU * t) * (1 - fold))
        turn(f"w{s}_fore", y=-sg * fore_u, z=sg * 0.4 * fold)
        turn(f"w{s}_hand", y=-sg * hand_u, z=sg * (sweep + 0.6 * fold))


def flight(t, beat=1.0):
    """The body level in flight: the front pitched down to the line of the back, the neck forward, the head looking
    ahead, the legs folded back under it, the tail out behind, the body rising on each downstroke."""
    turn("root", x=0.45)
    lift(V(0, 0, 0.04 * math.sin(TAU * t - 0.5) * beat))
    turn("neck0", x=0.35 + 0.04 * math.sin(TAU * t - 1.2))
    turn("neck1", x=0.15)
    turn("neck2", x=-0.25)
    turn("head", x=-0.45)
    for s in "lr":
        turn(f"f{s}_up", x=1.1)
        turn(f"f{s}_low", x=-1.4)
        turn(f"f{s}_paw", x=0.9)
        turn(f"h{s}_thigh", x=0.6)
        turn(f"h{s}_shin", x=0.25)
        turn(f"h{s}_foot", x=0.5)
    for i in range(1, 6):
        turn(f"tail{i}", x=(-0.12 if i < 4 else -0.35) + 0.07 * math.sin(TAU * t - 0.6 * i), z=0.04 * math.sin(TAU * t - 0.5 * i))


def clip(name, frames, pose):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data.action = act
    for f in range(frames + 1):
        for pb in P:
            pb.rotation_quaternion = (1, 0, 0, 0)
            pb.location = (0, 0, 0)
        upd()
        pose(f / frames)
        upd()
        for pb in P:
            pb.keyframe_insert("rotation_quaternion", frame=f + 1)
            pb.keyframe_insert("location", frame=f + 1)
    return act


def smooth(e):
    e = min(1.0, max(0.0, e))
    return e * e * (3 - 2 * e)


def fly(t):
    flight(t)
    flap(t)


def attack(t):
    # Drawn back, then the neck thrust forward and down at the foe below, the jaws wide open as the fire leaves.
    out = smooth(t / 0.15) * (1 - smooth((t - 0.8) / 0.2))
    flight(t)
    flap(t)
    turn("neck0", x=0.25 * out)
    turn("neck1", x=0.15 * out)
    turn("head", x=0.2 * out)
    turn("jaw", x=0.7 * out)


def die(t):
    k = smooth(t / 0.7)
    flight(0.25, 1 - k)
    flap(0.25, fold=k)
    turn("root", y=1.6 * k, x=0.3 * k)
    turn("neck0", x=0.4 * k)
    turn("neck1", x=0.4 * k)
    turn("head", x=0.5 * k)
    turn("jaw", x=0.3 * k)
    for i in range(1, 6):
        turn(f"tail{i}", x=-0.15 * k)


clips = [clip("idle", 24, fly), clip("walk", 24, fly), clip("attack", 24, attack), clip("die", 24, die)]
arm.animation_data.action = None
for a in clips:
    for s in a.slots:
        s.name_display = arm.name
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85, export_animation_mode="ACTIONS")
print("DRAKE", dst, [a.name for a in clips])

if rest:  # preview frames: side and three-quarter
    s = bpy.context.scene
    s.render.engine = "BLENDER_EEVEE"
    s.render.resolution_x, s.render.resolution_y = 420, 300
    s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (0.8, 0.8, 0.8, 1)
    s.world.node_tree.nodes["Background"].inputs[1].default_value = 1.5
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    s.collection.objects.link(cam)
    s.camera = cam
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 2.6
    for view, d in (("cote", Vector((1, 0, 0.0001))), ("face", Vector((0, -1, 0.2))), ("tq", Vector((0.7, -0.7, 0.5)))):
        d = d.normalized()
        cam.location = Vector((0, 0, 0.5)) + d * 6
        cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
        for a, fr in ((clips[0], (1, 7, 13, 19)), (clips[2], (13,)), (clips[3], (25,))):
            arm.animation_data.action = a
            if a.slots:
                arm.animation_data.action_slot = a.slots[0]
            for f in fr:
                s.frame_set(f)
                s.render.filepath = f"{rest[0]}{view}-{a.name}-{f:02d}.png"
                bpy.ops.render.render(write_still=True)
