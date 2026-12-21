"""Rigs and animates the Sphinx (piste F, a lion in a nemes, Meshy t2.5; Meshy rigs only humanoids), after saurian.py,
as a real feline: a spine in two, neck, head, a tail in five, shoulder blades that slide on the ribcage, elbows,
stifles and hocks, paws. Each vertex is weighted to its nearest bones. The legs are placed by two-bone IK solved here,
frame by frame, so planted paws do not slide.
Clips:
  walk:   a stalking walk, the user's « jaguar ou guépard en chasse » (04/12): lateral sequence (left hind, left fore,
          right hind, right fore), body low, the shoulder blade of the bearing leg riding up over the back line, head
          low and held level, paws lifted and placed with care, the tail low.
  idle:   standing, breathing, the head looking about, the tail tip flicking.
  attack: the sand breath: drawn up, then the head thrust forward and down.
  die:    the legs give, it rolls on its side.
  rest:   sitting as on the board (sphinx-F-2.png): on its haunches, fore legs straight, head high, tail curled round.
          Then replaced by lying as at Gizeh, sit and rest both (tools/meshy/lion_couche.py, then splice-clips.mjs; 21/12).
The model faces -Y (glTF +Z), feet on the ground, height 1.05 (tools/meshy/normalize.py, then teamred.py).
Usage: Blender -b --factory-startup -P tools/meshy/lion.py -- in.glb out.glb [preview-prefix]
"""
import math
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector
from mathutils.geometry import intersect_point_line

src, dst, *rest = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
mesh = next(o for o in bpy.context.scene.objects if o.type == "MESH")
bpy.ops.object.select_all(action="DESELECT")
mesh.select_set(True)
bpy.context.view_layer.objects.active = mesh
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
mesh.parent = None
for o in [o for o in bpy.context.scene.objects if o is not mesh]:
    bpy.data.objects.remove(o, do_unlink=True)

vs = [v.co.copy() for v in mesh.data.vertices]
h = max(v.z for v in vs)
low = [v for v in vs if v.z < 0.04 * h]
feet = {}
for name, sx, front in (("fl", -1, True), ("fr", 1, True), ("bl", -1, False), ("br", 1, False)):
    pts = [v for v in low if v.x * sx > 0.02 and (v.y < 0) == front and -0.75 < v.y / (h / 1.05) < 0.35]  # not the tail's tuft on the ground
    feet[name] = Vector((sum(p.x for p in pts) / len(pts), sum(p.y for p in pts) / len(pts), 0))
print("feet", {k: tuple(round(c, 3) for c in v) for k, v in feet.items()})
# Joints read off this model (side and slice probes), in its units: withers and pelvis, the tail's centre line.
H = h / 1.05
V = lambda x, y, z: Vector((x, y, z)) * H  # noqa: E731
PELVIS, MID, WITHERS = V(0, 0.3, 0.57), V(0, -0.02, 0.6), V(0, -0.44, 0.63)
NECK_TOP, SNOUT = V(0, -0.62, 0.84), V(0.08, -0.83, 0.8)
# The lower jaw, under the mouth's line (z 0.765), its hinge at the back of the mouth; the head is turned a little to +x.
HINGE, CHIN, MOUTH = V(0.12, -0.7, 0.765), V(0.12, -0.8, 0.725), V(0.12, -0.8, 0.752)
TAIL = [V(0, 0.33, 0.6), V(0.004, 0.42, 0.55), V(0.028, 0.49, 0.36), V(0.055, 0.56, 0.19), V(0.087, 0.63, 0.09), V(0.15, 0.77, 0.06)]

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


bone("root", V(0, 0, 0), V(0, 0, 0.25))
bone("hips", MID, PELVIS, "root")  # the body's pivot, mid-back: the pelvis behind it
bone("spine", MID, WITHERS, "hips")
bone("neck", WITHERS, NECK_TOP, "spine", True)
bone("head", NECK_TOP, SNOUT, "neck", True)
bone("jaw", HINGE, CHIN, "head")
bone("mouth", MOUTH, MOUTH + V(0, -0.03, 0), "head").use_deform = False  # where the sand breath leaves (render/units.ts handAt)
for i in range(5):
    bone(f"tail{i}", TAIL[i], TAIL[i + 1], "hips" if i == 0 else f"tail{i - 1}", i > 0)
LEG = {}
for name, f in feet.items():
    x = f.x
    if name[0] == "f":  # shoulder blade (with the upper arm) down to the elbow, forearm to the wrist, paw
        top, elbow, wrist, toe = V(0, -0.47, 0.66), V(0, -0.47, 0.33), V(0, f.y / H + 0.04, 0.08), V(0, f.y / H - 0.07, 0.02)
        top.x = 0.6 * x
        for p in (elbow, wrist, toe):
            p.x = x
        bone(f"{name}_scap", top, elbow, "spine")
        bone(f"{name}_low", elbow, wrist, f"{name}_scap", True)
        bone(f"{name}_paw", wrist, toe, f"{name}_low", True)
        LEG[name] = (f"{name}_scap", f"{name}_low", None, f"{name}_paw")
    else:  # thigh to the stifle, shin to the hock, the long rear foot to the ankle, paw
        hip, stifle, hock, ankle, toe = V(0, 0.24, 0.55), V(0, 0.13, 0.36), V(0, f.y / H + 0.1, 0.19), V(0, f.y / H + 0.04, 0.05), V(0, f.y / H - 0.06, 0.02)
        hip.x = 0.75 * x
        for p in (stifle, hock, ankle, toe):
            p.x = x
        bone(f"{name}_thigh", hip, stifle, "hips")
        bone(f"{name}_shin", stifle, hock, f"{name}_thigh", True)
        bone(f"{name}_meta", hock, ankle, f"{name}_shin", True)
        bone(f"{name}_paw", ankle, toe, f"{name}_meta", True)
        LEG[name] = (f"{name}_thigh", f"{name}_shin", f"{name}_meta", f"{name}_paw")
bpy.ops.object.mode_set(mode="OBJECT")

# Weights: the two or three nearest bones by 1/d^4; a leg's bones only for its own side, below the belly, except the
# shoulder blade and the thigh, which carry the cape and the haunch above them.
segs = {b.name: (b.head_local.copy(), b.tail_local.copy()) for b in arm.data.bones if b.name not in ("root", "jaw", "mouth")}
for n in segs:
    mesh.vertex_groups.new(name=n)
for v in mesh.data.vertices:
    p = v.co
    ds = []
    for n, (a, b) in segs.items():
        side = n[:2] in feet
        if side and p.x * (1 if n[1] == "r" else -1) < -0.03 * H:
            continue
        if side and not n.endswith(("_scap", "_thigh")) and p.z > 0.4 * H:
            continue
        if n.startswith("tail") and p.y < 0.3 * H:
            continue
        q, t = intersect_point_line(p, a, b)
        q = a if t < 0 else b if t > 1 else q
        ds.append(((p - q).length + 1e-4, n))
    ds.sort()
    best = ds[:2] if p.z < 0.4 * H or p.y > 0.33 * H else ds[:3]
    w = [1 / d ** 4 for d, _ in best]
    s = sum(w)
    for (d, n), wi in zip(best, w):
        mesh.vertex_groups[n].add([v.index], wi / s, "REPLACE")
# The lower jaw, eased in from its hinge: chin and lower lip, not the nemes' lappets hanging beside it.
mesh.vertex_groups.new(name="jaw")
for v in mesh.data.vertices:
    p = v.co / H
    f = max(0.0, min(1.0, (-0.7 - p.y) / 0.03)) * max(0.0, min(1.0, (0.765 - p.z) / 0.008)) * (0.03 < p.x < 0.21) * (p.z > 0.66)
    if f <= 0:
        continue
    for g in v.groups:
        mesh.vertex_groups[g.group].add([v.index], g.weight * (1 - f), "REPLACE")
    mesh.vertex_groups["jaw"].add([v.index], f, "REPLACE")
# Inside the mouth, dark: a flattened ball behind the lips, its upper half on the head and its lower half on the jaw,
# textured with the darkest spot of the skin (the nose), so the open mouth is not a hole into the hollow head.
img = next(i for i in bpy.data.images if i.size[0])
W, Hh = img.size
lum = np.array(img.pixels[:], dtype=np.float32).reshape(Hh, W, 4)[..., :3].sum(2)
k = 4
best = min(((lum[r - k:r + k + 1, c - k:c + k + 1].max(), r, c) for r in range(k + 8, Hh - k - 8, 4) for c in range(k + 8, W - k - 8, 4)))
dark = ((best[2] + 0.5) / W, (best[1] + 0.5) / Hh)
bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=1.0)
c0 = V(0.12, -0.752, 0.757)
for vt in bm.verts:
    vt.co = c0 + Vector((vt.co.x * 0.045, vt.co.y * 0.038, vt.co.z * 0.022)) * H
uv = bm.loops.layers.uv.verify()
for fc in bm.faces:
    for lp in fc.loops:
        lp[uv].uv = dark
base = len(mesh.data.vertices)
cav = bpy.data.meshes.new("cavity")
bm.to_mesh(cav)
bm.free()
cob = bpy.data.objects.new("cavity", cav)
bpy.context.scene.collection.objects.link(cob)
cav.materials.append(mesh.data.materials[0])
bpy.ops.object.select_all(action="DESELECT")
cob.select_set(True)
mesh.select_set(True)
bpy.context.view_layer.objects.active = mesh
bpy.ops.object.join()
for v in mesh.data.vertices[base:]:
    mesh.vertex_groups["head" if v.co.z > c0.z else "jaw"].add([v.index], 1.0, "REPLACE")
mod = mesh.modifiers.new("Armature", "ARMATURE")
mod.object = arm
mesh.parent = arm

scene = bpy.context.scene
scene.render.fps = 30
arm.animation_data_create()
P = arm.pose.bones
for pb in P:
    pb.rotation_mode = "QUATERNION"
TAU = 2 * math.pi
REST = {pb.name: pb.bone.matrix_local.copy() for pb in P}
upd = bpy.context.view_layer.update


def turn(n, x=0.0, y=0.0, z=0.0):
    """Turns bone n about its head by angles in the model's axes (x: + pitches the front down, z: yaw), over its parent."""
    R = REST[n].to_quaternion()
    P[n].rotation_quaternion = R.inverted() @ Euler((x, y, z)).to_quaternion() @ R @ P[n].rotation_quaternion


def shift(n, d):
    """Moves bone n by d in the model's axes."""
    upd()
    P[n].matrix = Matrix.Translation(d) @ P[n].matrix


def aim(n, t):
    upd()
    pb = P[n]
    q = (pb.tail - pb.head).rotation_difference(t - pb.head)
    pb.matrix = Matrix.Translation(pb.head) @ q.to_matrix().to_4x4() @ Matrix.Translation(-pb.head) @ pb.matrix


def reach(a, b, t, pole):
    """Two-bone IK: bones a, b so that b's tail is at t, the joint bent toward pole (a direction)."""
    upd()
    S = P[a].head.copy()
    l1, l2 = P[a].length, P[b].length
    d = t - S
    dist = max(1e-4, min(d.length, (l1 + l2) * 0.999))
    u = d.normalized()
    perp = pole - u * pole.dot(u)
    perp.normalize()
    alpha = math.acos(max(-1, min(1, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist))))
    aim(a, S + (u * math.cos(alpha) + perp * math.sin(alpha)) * l1)
    aim(b, t)


def paw(n, pitch=0.0):
    """The paw flat on the ground as at rest, or curled by pitch (+: toes down)."""
    upd()
    pb = P[n]
    pb.matrix = Matrix.Translation(pb.head) @ Euler((pitch, 0, 0)).to_matrix().to_4x4() @ REST[n].to_3x3().to_4x4()


REST_PTS = {}
for name, (a, b, c, d) in LEG.items():
    bb = arm.data.bones
    REST_PTS[name] = (bb[d].head_local.copy(), (bb[c].head_local.copy() if c else None))


def leg(name, foot, curl=0.0, heel=0.0):
    """Puts a leg's paw at foot (the wrist or ankle point); heel lifts the hind foot's hock about the ankle."""
    a, b, c, d = LEG[name]
    if c:  # hind: the hock above and behind the ankle, as at rest, turned up by heel
        ankle0, hock0 = REST_PTS[name]
        off = Euler((-heel, 0, 0)).to_matrix() @ (hock0 - ankle0)
        reach(a, b, foot + off, Vector((0, -1, 0)))
        aim(c, foot)
    else:
        reach(a, b, foot, Vector((0, 1, 0.2)))
    paw(d, curl)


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


def tail(lift, sway, tip=0.0):
    for i in range(5):
        turn(f"tail{i}", x=lift * (1.0 if i == 0 else 0.25), z=sway * (0.3 + 0.25 * i) + (tip if i >= 3 else 0))


def smooth(e):
    e = max(0.0, min(1.0, e))
    return e * e * e * (e * (6 * e - 15) + 10)


# The stalk. One cycle covers STRIDE of ground (the game's SPHINX stride, render/units.ts, must match), DUTY of it
# with the paw down; lateral sequence: each fore paw lands a quarter cycle after the hind paw on its side.
STRIDE, DUTY = 0.9 * H, 0.66
OFF = {"bl": 0.0, "fl": 0.25, "br": 0.5, "fr": 0.75}
CROUCH = 0.08 * H


def foot_at(name, t):
    u = (t - OFF[name]) % 1
    a = STRIDE * DUTY / 2
    base = REST_PTS[name][0]
    if u < DUTY:  # planted, the body passing over it
        return base + Vector((0, -a + 2 * a * u / DUTY, 0)), 0.0, u / DUTY, False
    s = (u - DUTY) / (1 - DUTY)  # lifted high and drawn under, then reached forward and set down with care
    y = a - 2 * a * smooth(s * 1.1 - 0.05)
    up = (0.11 if name[0] == "f" else 0.08) * H * math.sin(math.pi * min(1, s * 1.15)) ** 0.7
    return base + Vector((0, y, up)), s, s, True


def walk(t):
    # Body low and level, a slight sway toward the bearing side; the pelvis dips as each hind paw takes the weight.
    shift("hips", Vector((0.012 * H * math.sin(TAU * t), 0, -CROUCH + 0.008 * H * math.cos(2 * TAU * t))))
    turn("hips", y=0.03 * math.sin(TAU * t), z=0.025 * math.sin(TAU * t))
    turn("spine", x=0.02, z=-0.05 * math.sin(TAU * t + 0.8))  # the chest a little lower than the back, swinging
    # Head low and held still in the world: the neck down, the head up again, both against the spine's sway.
    turn("neck", x=0.62, z=0.05 * math.sin(TAU * t + 0.8))
    turn("head", x=-0.5)
    tail(0.18, 0.08 * math.sin(TAU * t - 1.0), 0.12 * math.sin(2 * TAU * t))
    for name in ("fl", "fr", "bl", "br"):
        foot, s, k, swing = foot_at(name, t)
        if name[0] == "f":
            # The shoulder blade slides forward as the leg reaches and rides up over the back while the leg bears.
            rise = 0.0 if swing else math.sin(math.pi * min(1, k * 1.1)) ** 1.5
            slide = -0.05 * H * math.cos(math.pi * k) if not swing else 0.05 * H * math.cos(math.pi * s)
            shift(f"{name}_scap", Vector((0, slide, 0.08 * H * rise)))
            leg(name, foot, curl=1.0 * math.sin(math.pi * min(1, s * 1.3)) if swing else 0.0)
        else:
            heel = 0.35 * max(0, k - 0.6) / 0.4 if not swing else 0.5 * math.sin(math.pi * min(1, s * 1.4))
            leg(name, foot, curl=0.8 * math.sin(math.pi * min(1, s * 1.3)) if swing else 0.15 * heel, heel=heel)


def stand(dip=0.0):
    for name in feet:
        leg(name, REST_PTS[name][0])


def idle(t):
    br = math.sin(TAU * t)
    shift("hips", Vector((0, 0, -0.006 * H * (1 + br))))
    turn("spine", x=0.012 * br)
    look = math.sin(TAU * t) * 0.25 + math.sin(2 * TAU * t) * 0.05
    turn("neck", x=0.12, z=look * 0.5)
    turn("head", x=-0.08 + 0.04 * math.sin(2 * TAU * t), z=look * 0.6)
    tail(0.1, 0.12 * math.sin(TAU * t), 0.3 * max(0, math.sin(3 * TAU * t)) ** 2)
    stand()


def attack(t):
    """The sand breath (the board): the head thrust forward and down, the jaw wide open as the sand pours, then drawn up
    again for the next. The game plays it in time with the blows (render/units.ts): the blow lands at 0.1."""
    out = smooth(t / 0.1) * (1 - smooth((t - 0.7) / 0.3))
    up = math.sin(math.pi * max(0, (t - 0.7) / 0.3))
    shift("hips", Vector((0, 0.04 * H * up - 0.05 * H * out, -0.02 * H * up - 0.03 * H * out)))
    turn("spine", x=-0.1 * up + 0.06 * out)
    turn("neck", x=-0.3 * up + 0.55 * out)
    turn("head", x=0.2 * up - 0.4 * out)
    turn("jaw", x=0.75 * out)
    tail(0.25 * up, 0.15 * out)
    for name in feet:
        leg(name, REST_PTS[name][0], heel=0.15 * out if name[0] == "b" else 0)


def die(t):
    k = smooth(min(1.0, t * 1.4))
    shift("hips", Vector((0.12 * H * k, 0, -0.3 * H * k)))
    turn("hips", y=1.4 * k)  # over on its right side
    turn("neck", x=0.3 * k, z=0.2 * k)
    turn("head", x=-0.1 * k)
    tail(-0.2 * k, 0.4 * k)
    for name in feet:
        a, b, c, d = LEG[name]
        turn(a, x=(-0.3 if name[0] == "f" else 0.3) * k)
        turn(b, x=(0.6 if name[0] == "f" else -0.6) * k)


SIT_PITCH = 0.78
# Sat as on the board: the rump set down behind the hind paws, which step forward beside the haunch, the chest raised
# high over the fore paws, which step back under it. The body's shift sets the rump down on the ground (the user, 04/12).
SIT_SHIFT = V(0, 0.094, -0.27)
FORE_BACK, HIND_FORTH = 0.3, 0.22
TAIL_CURL = [(0.0, 0.3, -1.0), (1.0, 0.35, 0.0), (0.6, -1.0, 0.0), (0.15, -1.0, 0.0), (-0.25, -1.0, 0.0)]


def ground_tail(k):
    """The tail laid on the ground, curled round the hind paw on the +x side as on the board, by k (0: as it is)."""
    upd()
    at = P["tail0"].head.copy()
    for i, d in enumerate(TAIL_CURL):
        n = f"tail{i}"
        upd()
        to = at + Vector(d).normalized() * P[n].length
        if i == 0:
            to.z = max(0.04 * H, to.z)
        else:
            to.z = 0.035 * H
        aim(n, P[n].tail.lerp(to, k))
        upd()
        at = P[n].tail.copy()


def seat(k, steps=(1.0, 1.0, 1.0, 1.0), tk=1.0, breath=0.0, look=0.0):
    """The sitting pose by k (0 standing, 1 sat); steps: how far each paw has stepped (fl, fr, bl, br); tk: the tail."""
    turn("hips", x=-SIT_PITCH * k)
    shift("hips", SIT_SHIFT * k)
    turn("spine", x=0.006 * breath)
    # The head carried forward, low before the shoulders, looking ahead and a little down, as on the board.
    turn("neck", x=0.68 * k, z=0.05 * look)
    turn("head", x=0.12 * k + 0.01 * breath, z=-0.22 * k + 0.06 * look)  # its head, modelled turned to +x, set straight
    upd()
    for name in feet:
        a, b, c, d = LEG[name]
        foot = REST_PTS[name][0]
        if name[0] == "f":
            s = steps[0 if name == "fl" else 1]
            # Under the shoulder by the end, stepped back from where it stood; lifted on the way.
            to = foot + Vector((0, FORE_BACK * H * smooth(s), 0.06 * H * math.sin(math.pi * s)))
            # The shoulder blade slides down the ribcage as far as the leg needs to reach the ground (the chest sinks).
            upd()
            gap = (P[a].head - to).length - (P[a].length + P[b].length) * 0.995
            if gap > 0:
                shift(a, (to - P[a].head).normalized() * gap)
            reach(a, b, to, Vector((0, 1, 0)))
            paw(d, 0.4 * math.sin(math.pi * s))
        else:  # the hock lowered to the ground behind the planted paw, the stifle coming forward along the flank
            ankle0, hock0 = REST_PTS[name]
            s = steps[2 if name == "bl" else 3]
            ankle = ankle0 + Vector((0.1 * foot.x * smooth(s), -HIND_FORTH * H * smooth(s), 0.05 * H * math.sin(math.pi * s)))
            hock = (hock0 + ankle - ankle0).lerp(ankle + V(0, 0.15, 0.0), smooth(k))
            hock.z = max(hock.z, ankle.z + 0.01 * H)
            reach(a, b, hock, Vector((0, -1, 0.4 * k)))
            aim(c, ankle)
            paw(d, 0.4 * math.sin(math.pi * s))
    ground_tail(tk)


def sit(t):
    """Sitting down, from standing (1.3 s): the rump lowered over folding hind legs, the chest rising, then the fore paws
    stepping back under it one after the other, the head coming up, the tail curling round on the ground."""
    k = smooth(t / 0.6)
    step = lambda t0: max(0.0, min(1.0, (t - t0) / 0.22))  # noqa: E731
    seat(k, (step(0.38), step(0.58), step(0.08), step(0.2)), smooth(t / 0.8))


def rest_pose(t):
    """Sat as on the board, breathing, the head turning slowly, the tip of the tail flicking now and then."""
    seat(1.0, breath=math.sin(TAU * t), look=math.sin(TAU * t))
    turn("tail4", z=0.25 * max(0, math.sin(2 * TAU * t)) ** 2)


clips = [clip("walk", 30, walk), clip("idle", 90, idle), clip("attack", 24, attack), clip("die", 36, die), clip("sit", 40, sit), clip("rest", 120, rest_pose)]
arm.animation_data.action = None
for a in clips:
    for s in a.slots:
        s.name_display = arm.name
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85, export_animation_mode="ACTIONS")
print("LION", dst, [a.name for a in clips])

if rest:  # preview frames from the side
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
    cam.data.ortho_scale = 2.0 * H
    d = Vector((1, 0, 0.0001)).normalized()
    cam.location = Vector((0, 0, 0.5 * H)) + d * 6
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    for a, fr in ((clips[0], (1, 5, 9, 13, 17, 21, 25, 29)), (clips[2], (1, 10, 17)), (clips[3], (37,)), (clips[4], (1, 60))):
        arm.animation_data.action = a
        if a.slots:
            arm.animation_data.action_slot = a.slots[0]
        for f in fr:
            s.frame_set(f)
            s.render.filepath = f"{rest[0]}{a.name}-{f:02d}.png"
            bpy.ops.render.render(write_still=True)
