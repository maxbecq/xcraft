"""The Sphinx lying down as the Sphinx of Gizeh (backlog 417, Adrien's mail of 20/12: « le mettre automatiquement dans la
pose du Sphinx de Gizeh », « au repos ses pattes disparaissent dans le sol »), in place of sitting on its rump:
  sit:  lying down from standing (1.3 s): the hind legs folding under the haunch, the chest coming down, the fore legs
        reaching forward flat on the ground, the head coming up, the tail laid round.
  rest: lying as at Gizeh: belly on the ground, fore legs stretched out flat before it, hind legs folded along its
        flanks, head high and looking ahead; it breathes. The Forme de statue holds its first frame.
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


def paw(n, pitch=0.0):
    upd()
    pb = P[n]
    pb.matrix = Matrix.Translation(pb.head) @ Euler((pitch, 0, 0)).to_matrix().to_4x4() @ REST[n].to_3x3().to_4x4()


def smooth(e):
    e = max(0.0, min(1.0, e))
    return e * e * e * (e * (6 * e - 15) + 10)


# Lying: how far the body comes down (its belly on the ground), where the fore wrists lie (flat, out before the chest),
# where the hind hocks and ankles lie (folded along the flank, the long rear foot flat, pointing forward).
DROP = float(__import__("os").environ.get("SPHINX_DROP", "0.35"))
SCAP = float(__import__("os").environ.get("SPHINX_SCAP", "0.09"))
PITCH = float(__import__("os").environ.get("SPHINX_PITCH", "0.18"))
FORE = {n: V(FOOT[n].x / H * 1.05, -0.86, 0.065) for n in ("fl", "fr")}
HIND_HOCK = {n: V(FOOT[n].x / H * 1.35, 0.36, 0.05) for n in ("bl", "br")}
HIND_ANKLE = {n: V(FOOT[n].x / H * 1.35, 0.2, 0.055) for n in ("bl", "br")}
TAIL_LAY = [(0.0, 0.3, -1.0), (0.6, 0.6, -0.4), (0.8, 0.2, 0.0), (0.5, -0.8, 0.0), (0.0, -1.0, 0.0)]


def ground_tail(k):
    """The tail laid on the ground along the +x hind leg, curling forward, by k."""
    upd()
    at = P["tail0"].head.copy()
    for i, d in enumerate(TAIL_LAY):
        n = f"tail{i}"
        upd()
        to = at + Vector(d).normalized() * P[n].length
        to.z = max(0.05 * H, to.z) if i == 0 else 0.05 * H
        aim(n, P[n].tail.lerp(to, k))
        upd()
        at = P[n].tail.copy()


def couch(k, fk=None, hk=None, breath=0.0, look=0.0):
    """Lying by k (0 standing, 1 down); fk, hk: how far the fore and hind legs have gone (default k)."""
    fk = k if fk is None else fk
    hk = k if hk is None else hk
    shift("hips", V(0, 0, -DROP * k + 0.004 * breath))
    turn("spine", x=-PITCH * k + 0.008 * breath)  # the chest raised a little: it is deeper than the belly
    # The head up and level, looking ahead: the neck drawn up, the head (modelled turned to +x) set straight.
    turn("neck", x=-0.25 * k, z=0.04 * look)
    turn("head", x=0.18 * k, z=-0.22 * k + 0.05 * look)
    upd()
    for n in ("fl", "fr"):
        a, b, _, d = LEG[n]
        to = FOOT[n].lerp(FORE[n], smooth(fk)) + V(0, 0, 0.05 * math.sin(math.pi * fk))
        shift(a, V(0, 0, SCAP * k))  # the shoulder blade rides up the ribcage as the chest settles: the brisket clears the ground
        reach(a, b, to, Vector((0, 1, 0.1)))
        paw(d, -0.1 * smooth(fk))
    for n in ("bl", "br"):
        a, b, c, d = LEG[n]
        e = smooth(hk)
        ankle = FOOT[n].lerp(HIND_ANKLE[n], e)
        hock = HOCK[n].lerp(HIND_HOCK[n], e)
        reach(a, b, hock, Vector((0, -1, 0.3)))
        aim(c, ankle)
        paw(d, 0.0)
    ground_tail(smooth(k))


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


def sit(t):
    k = smooth(t / 0.85)
    couch(k, fk=smooth((t - 0.15) / 0.75), hk=smooth(t / 0.6))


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
print(f"COUCHE lowest {low / H:.3f} belly {belly / H:.3f} (H units)")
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
mine = [clip("sit", 40, sit), clip("rest", 120, rest)]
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
    s.render.engine = "BLENDER_EEVEE"
    s.render.resolution_x, s.render.resolution_y = 520, 360
    s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (0.8, 0.8, 0.8, 1)
    s.world.node_tree.nodes["Background"].inputs[1].default_value = 1.5
    floor = bpy.data.objects.new("floor", bpy.data.meshes.new("floor"))
    bm = __import__("bmesh").new()
    __import__("bmesh").ops.create_grid(bm, x_segments=1, y_segments=1, size=2 * H)
    bm.to_mesh(floor.data)
    s.collection.objects.link(floor)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    s.collection.objects.link(cam)
    s.camera = cam
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 2.2 * H
    for view, d in (("profil", Vector((1, 0, 0.0001))), ("34", Vector((1, -1, 0.7))), ("dessus", Vector((0.0001, 0.0001, 1))), ("face", Vector((0.0001, -1, 0.15)))):
        d = d.normalized()
        cam.location = Vector((0, -0.2 * H, 0.3 * H)) + d * 6
        cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
        for a, fr in ((mine[0], (1, 14, 27)), (mine[1], (1,))):
            arm.animation_data.action = a
            if a.slots:
                arm.animation_data.action_slot = a.slots[0]
            for f in fr:
                s.frame_set(f)
                s.render.filepath = f"{preview[0]}{view}-{a.name}-{f:02d}.png"
                bpy.ops.render.render(write_still=True)
