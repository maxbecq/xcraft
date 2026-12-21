"""The Sphinx at rest as the Sphinx of Gizeh (backlog 417, Adrien's mail of 20/12: « le mettre automatiquement dans la
pose du Sphinx de Gizeh », « au repos ses pattes disparaissent dans le sol »; the user's annotation of 21/12: « les pattes
doivent être au sol, le buste droit, les pattes arrière pliées vers l'avant »), in place of sitting on its rump:
  sit:  lying down from standing (1.3 s): the hind legs folding under the haunch, the chest coming down, the fore legs
        reaching forward flat on the ground, the head coming up, the tail laid round.
  rest: as at Gizeh: fore legs flat on the ground before it (the forearm lengthened 1.3 times so they reach it), chest
        just above the ground and upright, back nearly level, rump on the ground, hind legs folded under the haunch with
        the foot forward along the flank, head high and looking ahead; it breathes. The Forme de statue holds its first
        frame.
Its other clips are left as they are. Runs on the rigged model (tools/meshy/lion.py), decoded of its meshopt first
(Blender reads none); only the two clips are taken from what it writes, by tools/meshy/splice-clips.mjs.
Usage: Blender -b --factory-startup -P tools/meshy/lion_couche.py -- plain.glb out.glb [preview-prefix]
"""
import math
import sys

import bpy
from mathutils import Euler, Matrix, Vector

src, dst, *preview = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
mesh = next(o for o in bpy.context.scene.objects if o.type == "MESH")
H = max(v.co.z for v in mesh.data.vertices) / 1.05
V = lambda x, y, z: Vector((x, y, z)) * H  # noqa: E731
P = arm.pose.bones
for pb in P:
    pb.rotation_mode = "QUATERNION"
bpy.context.scene.render.fps = 30
REST = {pb.name: pb.bone.matrix_local.copy() for pb in P}
upd = bpy.context.view_layer.update
LEG = {n: ((f"{n}_scap", f"{n}_low", None, f"{n}_paw") if n[0] == "f" else (f"{n}_thigh", f"{n}_shin", f"{n}_meta", f"{n}_paw")) for n in ("fl", "fr", "bl", "br")}
B = arm.data.bones
FOOT = {n: B[LEG[n][3]].head_local.copy() for n in LEG}  # wrist or ankle, standing
HOCK = {n: B[LEG[n][2]].head_local.copy() for n in LEG if LEG[n][2]}


def turn(n, x=0.0, y=0.0, z=0.0):
    R = REST[n].to_quaternion()
    P[n].rotation_quaternion = R.inverted() @ Euler((x, y, z)).to_quaternion() @ R @ P[n].rotation_quaternion


def shift(n, d):
    upd()
    P[n].matrix = Matrix.Translation(d) @ P[n].matrix


def aim(n, t):
    upd()
    pb = P[n]
    q = (pb.tail - pb.head).rotation_difference(t - pb.head)
    pb.matrix = Matrix.Translation(pb.head) @ q.to_matrix().to_4x4() @ Matrix.Translation(-pb.head) @ pb.matrix


def reach(a, b, t, pole):
    upd()
    S = P[a].head.copy()
    l1, l2 = P[a].length, P[b].length
    d = t - S
    dist = max(1e-4, min(d.length, (l1 + l2) * 0.999))
    u = d.normalized()
    perp = pole - u * pole.dot(u)
    perp.normalize()
    al = math.acos(max(-1, min(1, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist))))
    aim(a, S + (u * math.cos(al) + perp * math.sin(al)) * l1)
    aim(b, t)


def ik(a, b, t, pole, l2):
    """Two bones from a's head to t, a of its own length, b of l2 (b drawn out by its scale), the joint toward pole."""
    upd()
    S = P[a].head.copy()
    l1 = P[a].length
    d = t - S
    dist = max(1e-4, min(d.length, (l1 + l2) * 0.999))
    u = d.normalized()
    perp = pole - u * pole.dot(u)
    perp.normalize()
    al = math.acos(max(-1, min(1, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist))))
    aim(a, S + (u * math.cos(al) + perp * math.sin(al)) * l1)
    aim(b, t)


def rest_dir(n):
    return (B[n].tail_local - B[n].head_local).normalized()


def paw(n, pitch=0.0):
    upd()
    pb = P[n]
    pb.matrix = Matrix.Translation(pb.head) @ Euler((pitch, 0, 0)).to_matrix().to_4x4() @ REST[n].to_3x3().to_4x4()


def smooth(e):
    e = max(0.0, min(1.0, e))
    return e * e * e * (e * (6 * e - 15) + 10)


# Lying as at Gizeh: the rear down on the ground, the chest kept up on the upper arms (elbows on the ground under the
# shoulders), the fore arms and paws flat out before it, the neck upright and the head level; the hind legs folded under
# the haunch, the long rear foot flat along the flank, pointing forward.
env = __import__("os").environ.get
DROP = float(env("SPHINX_DROP", "0.36"))  # the hips come down by this much (H): the rump on the ground, as a lion lies
PITCH = float(env("SPHINX_PITCH", "0.33"))  # the spine raised at the front (rad)
NECK = float(env("SPHINX_NECK", "0.55"))  # the neck drawn up (rad)
HEAD = float(env("SPHINX_HEAD", "0.0"))  # the head pitched in the world (rad; + nose up)
HEADZ = float(env("SPHINX_HEADZ", "0.5"))  # the head turned back from its modelled +x turn (rad)
ELBOW = float(env("SPHINX_ELBOW", "0.1"))  # the elbow joint's height: its skin then rests on the ground (H)
FORE_LEN = float(env("SPHINX_FORE_LEN", "1.3"))  # the fore arms drawn out (the Meshy's are short to lie flat)
STRETCH = ("fl_low", "fr_low")  # the bones scaled (their scale is keyed)
WIDE = float(env("SPHINX_WIDE", "1.75"))  # the hind feet out from the flank (x of the standing foot): seen beside the belly
HOCK_Y = float(env("SPHINX_HOCK_Y", "0.24"))  # where the hocks lie (H; + back): on the ground under the rump, the leg folded
# in a Z as a lying lion's (thigh forward to the knee, shin back to the hock, the foot flat forward to the paw beside the
# belly; the user, 21/12: « la position du sphinx n'est toujours pas la bonne pour le train arrière »)
HIND_HOCK = {n: V(FOOT[n].x / H * WIDE, HOCK_Y, 0.06) for n in ("bl", "br")}
# Down off the rump and round the +x haunch at once, forward along the flank: nothing out behind but its root.
TAIL_LAY = [(0.2, 0.15, -1.0), (0.7, 0.1, -0.7), (0.6, -0.6, 0.0), (0.2, -1.0, 0.0), (-0.2, -1.0, 0.0)]


def ground_tail(k):
    """The tail laid on the ground along the +x hind leg, curling forward, by k."""
    upd()
    at = P["tail0"].head.copy()
    for i, d in enumerate(TAIL_LAY):
        n = f"tail{i}"
        upd()
        to = at + Vector(d).normalized() * P[n].length
        to.z = max(0.05 * H, to.z) if i == 0 else 0.05 * H
        go = P[n].tail.lerp(to, k)
        go.z = max(go.z, 0.05 * H)  # never through the ground on its way
        aim(n, go)
        upd()
        at = P[n].tail.copy()


BOW = float(env("SPHINX_BOW", "0.42"))  # the spine bowed down at the front while the rear still stands (rad)
BOW_Y = float(env("SPHINX_BOW_Y", "0.06"))  # the hips forward meanwhile: the shoulders stay over the fore paws (H)
LIFT_F, LIFT_H = 0.12, 0.06  # how high a fore paw, a hock, is lifted on its way (H)


def fore(n, e):
    """Fore leg n by e (0 standing, its paw where it stood; 1 lying as at Gizeh), lifted on its way, never under it."""
    a, b, _, d = LEG[n]
    upd()
    S = P[a].head.copy()
    l1, l2 = P[a].length, P[b].length
    sc = 1 + (FORE_LEN - 1) * smooth(e)
    # Lying: the elbow on the ground a little before the shoulder, the fore arm flat beyond it, drawn out by FORE_LEN.
    dz = min(l1 * 0.999, S.z - ELBOW * H)
    elbow = Vector((math.copysign(0.13 * H, FOOT[n].x), S.y - math.sqrt(max(0.0, l1 * l1 - dz * dz)), ELBOW * H))
    down = elbow + Vector((0, -l2, 0.085 * H - ELBOW * H)).normalized() * l2 * FORE_LEN
    w = FOOT[n].lerp(down, smooth(e))
    w.z += LIFT_F * H * math.sin(math.pi * e)
    pole = rest_dir(a).lerp((elbow - S).normalized(), smooth(e))
    P[b].scale = (1, sc, 1)
    ik(a, b, w, pole, l2 * sc)
    upd()
    W = P[d].head.copy()
    go = rest_dir(d).lerp(Vector((0, -1, 0)), smooth(e)).normalized()
    aim(d, W + go * P[d].length * sc)


def hind(n, e):
    """Hind leg n by e (0 standing on its foot; 1 folded under the haunch, the foot forward along the flank)."""
    a, b, c, d = LEG[n]
    hock = HOCK[n].lerp(HIND_HOCK[n], smooth(e))
    hock.z += LIFT_H * H * math.sin(math.pi * e)
    reach(a, b, hock, Vector((0, -1, 0.3)))
    for bone, end in ((c, -0.005), (d, -0.02)):
        upd()
        A = P[bone].head.copy()
        go = rest_dir(bone).lerp(Vector((0, -P[bone].length, end * H)).normalized(), smooth(e)).normalized()
        aim(bone, A + go * P[bone].length)


def couch(k, legs=None, front=None, rear=None, breath=0.0, look=0.0):
    """Lying by k (0 standing, 1 down: head, neck, tail); legs: how far each leg has gone, front and rear: how far the
    chest and the rump have come down (all default k). The chest first, bowed over the rear still standing, then the rump."""
    legs = legs or {n: k for n in LEG}
    front = k if front is None else front
    rear = k if rear is None else rear
    bow = smooth(front) * (1 - smooth(rear))
    shift("hips", V(0, -BOW_Y * bow, -DROP * smooth(rear) + 0.004 * breath))
    turn("spine", x=BOW * bow - PITCH * smooth(rear) + 0.008 * breath)
    # The neck upright, the head (modelled turned to +x) set straight and level, looking ahead.
    turn("neck", x=-NECK * k, z=0.04 * look)
    # The head set in the world, not on the raised neck: as modelled (rest), turned back by HEADZ, pitched by HEAD.
    upd()
    hb = P["head"]
    want = Euler((HEAD, 0, -HEADZ + 0.05 * look)).to_quaternion() @ REST["head"].to_quaternion()
    q = hb.matrix.to_quaternion().slerp(want, k)
    hb.matrix = Matrix.Translation(hb.head) @ q.to_matrix().to_4x4()
    for n in ("fl", "fr"):
        fore(n, legs[n])
    for n in ("bl", "br"):
        hind(n, legs[n])
    ground_tail(smooth(rear))


WORST = {}  # the lowest point of each clip, after the lift
LIFT = {}  # the most each clip had to be lifted


def lowest():
    """The lowest point of the skin (H) and the leg it belongs to."""
    ev = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    i, z = min(enumerate(mesh.matrix_world @ v.co for v in ev.vertices), key=lambda p: p[1].z)
    g = max(mesh.data.vertices[i].groups, key=lambda g: g.weight)
    mesh.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh_clear()
    return z.z / H, mesh.vertex_groups[g.group].name


def clip(name, frames, pose):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data.action = act
    for f in range(frames + 1):
        for pb in P:
            pb.rotation_quaternion = (1, 0, 0, 0)
            pb.location = (0, 0, 0)
            pb.scale = (1, 1, 1)
        upd()
        pose(f / frames)
        upd()
        # Whatever would still go under the ground lifts the whole body by as much: nothing sinks, at any frame.
        low = sank = lowest()
        if low[0] < 0:
            shift("hips", V(0, 0, 0.001 - low[0]))
            upd()
            low = lowest()
        WORST[name] = min(WORST.get(name, (9, 0)), (low[0], f))
        LIFT[name] = min(LIFT.get(name, (9, 0)), (sank[0], f))
        if name == "sit" and env("SPHINX_TRACE"):
            print(f"TRACE {f} {sank[0]:.3f} {sank[1]}")
        for pb in P:
            pb.keyframe_insert("rotation_quaternion", frame=f + 1)
            pb.keyframe_insert("location", frame=f + 1)
            if pb.name in STRETCH:
                pb.keyframe_insert("scale", frame=f + 1)
    return act


# Lying down in four steps, one paw after the other (the user, 22/12: « qu'il pose au sol les pattes avant d'abord, l'une
# après l'autre, puis les pattes arrières, l'une après l'autre »): left fore, right fore, left hind, right hind; the chest
# comes down with the fore paws, the rump with the hind ones.
STEPS = {"fl": (0.02, 0.24), "fr": (0.26, 0.48), "bl": (0.54, 0.75), "br": (0.77, 0.98)}


def sit(t):
    legs = {n: max(0.0, min(1.0, (t - a) / (b - a))) for n, (a, b) in STEPS.items()}
    couch(smooth(t), legs=legs, front=(t - 0.02) / 0.48, rear=(t - 0.52) / 0.46)


def stand(t):
    """Getting up: lying down played back, right hind, left hind, right fore, left fore."""
    sit(1 - t)


def rest(t):
    couch(1.0, breath=math.sin(2 * math.pi * t), look=math.sin(2 * math.pi * t))
    turn("tail4", z=0.2 * max(0, math.sin(4 * math.pi * t)) ** 2)


# Kept for the check (min height of the lying body) before the clips are written.
for pb in P:
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.location = (0, 0, 0)
couch(1.0)
upd()
ev = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
zs = [(mesh.matrix_world @ v.co) for v in ev.vertices]
low = min(p.z for p in zs)
belly = min(p.z for p in zs if abs(p.x) < 0.06 * H and -0.4 * H < p.y < 0.25 * H)
rump = min(p.z for p in zs if p.y > 0.25 * H and abs(p.x) < 0.1 * H)
chest = min(p.z for p in zs if -0.55 * H < p.y < -0.3 * H and abs(p.x) < 0.06 * H)
print(f"COUCHE lowest {low / H:.3f} belly {belly / H:.3f} rump {rump / H:.3f} chest {chest / H:.3f} (H units)")
groups = {g.index: g.name for g in mesh.vertex_groups}
under = {}
for v, p in zip(mesh.data.vertices, zs):
    if p.z < -0.015 * H:
        g = max(v.groups, key=lambda g: g.weight)
        under.setdefault(groups[g.group], []).append(p.z / H)
print("COUCHE under", {k: (len(v), round(min(v), 3)) for k, v in under.items()})
mesh.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh_clear()

arm.animation_data_create()
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)
mine = [clip("sit", 70, sit), clip("stand", 70, stand), clip("rest", 120, rest)]
print("COUCHE lowest per clip (H, frame):", {k: (round(v[0], 4), v[1]) for k, v in WORST.items()})
print("COUCHE before the lift:", {k: (round(v[0], 4), v[1]) for k, v in LIFT.items()})
for a in mine:
    for s in a.slots:
        s.name_display = arm.name
# Only the two new clips are exported (the splice takes them by name).
for a in list(bpy.data.actions):
    if a not in mine:
        bpy.data.actions.remove(a)
arm.animation_data.action = None
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_animation_mode="ACTIONS")
print("COUCHE", dst)

if preview:
    s = bpy.context.scene
    # SPHINX_ALPHA: no floor, a see-through background (the views laid on a sheet at the reference's scale).
    alpha = env("SPHINX_ALPHA") == "1"
    s.render.film_transparent = alpha
    s.render.engine = "BLENDER_EEVEE"
    s.render.resolution_x, s.render.resolution_y = 1040, 720
    s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (0.8, 0.8, 0.8, 1)
    s.world.node_tree.nodes["Background"].inputs[1].default_value = 1.5
    floor = bpy.data.objects.new("floor", bpy.data.meshes.new("floor"))
    bm = __import__("bmesh").new()
    __import__("bmesh").ops.create_grid(bm, x_segments=1, y_segments=1, size=2 * H)
    bm.to_mesh(floor.data)
    if not alpha:
        s.collection.objects.link(floor)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    s.collection.objects.link(cam)
    s.camera = cam
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 2.2 * H
    # SPHINX_STEPS: lying down step by step (each paw half way and set down), from either side.
    steps = env("SPHINX_STEPS") == "1"
    views = (("profil", Vector((1, 0, 0.0001))), ("34", Vector((1, -1, 0.7))), ("dessus", Vector((0.0001, 0.0001, 1))), ("face", Vector((0.0001, -1, 0.15))))
    if steps:
        views = (("34g", Vector((-1, -1, 0.7))), ("profil", Vector((1, 0, 0.0001))), ("34", Vector((1, -1, 0.7))))
    for view, d in views:
        d = d.normalized()
        cam.location = Vector((0, -0.2 * H, 0.3 * H)) + d * 6
        cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
        for a, fr in ((mine[0], (1, 9, 18, 26, 35, 46, 54, 62, 71)),) if steps else ((mine[0], (1, 24, 47)), (mine[2], (1,))):
            arm.animation_data.action = a
            if a.slots:
                arm.animation_data.action_slot = a.slots[0]
            for f in fr:
                s.frame_set(f)
                s.render.filepath = f"{preview[0]}{view}-{a.name}-{f:02d}.png"
                bpy.ops.render.render(write_still=True)
