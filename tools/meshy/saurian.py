"""Rigs and animates the Humans' saurians (Rodin models, one mesh, Meshy rigs only humanoids), after quadruped.py:
bones placed from the silhouette, each vertex weighted to its nearest bones, clips walk / idle / attack / die.
  ankylo: four legs, a long tail in three bones ending in its club; attack: a sweep of the club.
  allo:   two legs, a tail in three bones, a neck and head, little arms; attack: it rears, lunges and bites, arms out.
          Its lower jaw cut free on its own bone (jaw), a dark mouth inside: the game opens it wide for the Festin.
  raptor: the mounted Belluaire (Meshy t2.5, the user 07/12, piste A): the allo's legs, neck and tail, no jaw; its rider
          rigid on the spine and his lance on its own bone (lance) at his fist: upright at rest, couched and thrust to strike.
The model faces -Y (glTF +Z), feet on the ground; a rider on its back follows the spine.
Usage: Blender -b --factory-startup -P tools/meshy/saurian.py -- ankylo|allo|raptor in.glb out.glb [preview.png]
"""
import math
import sys

import bpy
from mathutils import Vector
from mathutils.geometry import intersect_point_line

kind, src, dst, *rest = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
mesh = next(o for o in bpy.context.scene.objects if o.type == "MESH")
bpy.ops.object.select_all(action="DESELECT")
mesh.select_set(True)
bpy.context.view_layer.objects.active = mesh
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
mesh.parent = None
z0 = min(v.co.z for v in mesh.data.vertices)  # feet on the ground (Meshy centres its models)
for v in mesh.data.vertices:
    v.co.z -= z0

if kind == "ankylo":
    # Its driver, modelled tiny in his howdah: drawn at a soldier's size, grown from his seat.
    zs0 = [v.co.z for v in mesh.data.vertices]
    top = max(zs0)
    seat = Vector((0, -0.05 * (top / 1.01), 0.6 * top))
    for v in mesh.data.vertices:
        c = v.co
        if c.z > seat.z + 0.02 * top and abs(c.y - seat.y) < 0.2 * top and abs(c.x) < 0.22 * top:
            v.co = seat + (c - seat) * 1.5
    # Its tail half as long again, and its club a third bigger: swept round, the club reaches the foe it fights.
    ys0 = [v.co.y for v in mesh.data.vertices]
    back, end = max(ys0) - 0.42 * (max(ys0) - min(ys0)), max(ys0)
    club = Vector((0, end - 0.08 * (max(ys0) - min(ys0)), 0))
    cz = [v.co for v in mesh.data.vertices if v.co.y > club.y]
    club.z = sum(c.z for c in cz) / len(cz)
    for v in mesh.data.vertices:
        c = v.co
        if c.y > club.y - 0.06:
            c.x, c.z = club.x + (c.x - club.x) * 1.35, club.z + (c.z - club.z) * 1.35
            c.y = club.y + (c.y - club.y) * 1.35
        if c.y > back:
            c.y = back + (c.y - back) * 1.5
vs = [v.co.copy() for v in mesh.data.vertices]
rider, lance = set(), set()
if kind == "raptor":
    # Fractions of the whole model's box (Meshy's, about 0.26 x 0.96 x 0.85, facing -Y): the rider sits from the
    # saddle up over the middle of the back, his legs hanging outside the raptor's; his lance stands at his right
    # (-x), a thin pole up past his helmet with its pennant.
    lo0 = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
    hi0 = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    d0 = hi0 - lo0
    def frac(c):
        return Vector(((c.x - lo0.x) / d0.x, (c.y - lo0.y) / d0.y, (c.z - lo0.z) / d0.z))
    for i, c in enumerate(vs):
        f = frac(c)
        if 0.23 < f.y < 0.57 and (f.z > 0.43 or (abs(f.x - 0.5) > 0.25 and f.z > 0.2)):
            rider.add(i)
        if f.x < 0.32 and 0.25 < f.y < 0.36 and f.z > 0.32:
            lance.add(i)
    # whole pieces: Meshy's lance is in a few, its tip and pennant reaching out of the box above
    links = {}
    for e in mesh.data.edges:
        a, b = e.vertices
        links.setdefault(a, []).append(b)
        links.setdefault(b, []).append(a)
    grown, todo = set(lance), list(lance)
    while todo:
        for n in links.get(todo.pop(), []):
            if n not in grown and frac(vs[n]).x < 0.3 and frac(vs[n]).z > 0.31 and (frac(vs[n]).y < 0.34 or frac(vs[n]).z > 0.7):  # its pennant, not up his arm
                grown.add(n)
                todo.append(n)
    # Its faces cut loose from the harness they touch (Meshy welds them): the lance turns alone, nothing stretched.
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(mesh.data)
    bm.verts.ensure_lookup_table()
    own = [f for f in bm.faces if all(v.index in grown for v in f.verts)]
    out = bmesh.ops.split(bm, geom=own, use_only_faces=True)["geom"]
    bm.to_mesh(mesh.data)
    lance = {g.index for g in out if isinstance(g, bmesh.types.BMVert)}
    bm.free()
    vs = [v.co.copy() for v in mesh.data.vertices]
    rider = {i for i, c in enumerate(vs) if i not in lance and 0.23 < frac(c).y < 0.57 and (frac(c).z > 0.43 or (abs(frac(c).x - 0.5) > 0.25 and frac(c).z > 0.2))}
    print("rider", len(rider), "lance", len(lance))
body = [c for i, c in enumerate(vs) if i not in rider and i not in lance]
lo = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
hi = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
h = (max(v.z for v in body) if rider else hi.z) - lo.z  # the beast's own height, not its rider's
L = hi.y - lo.y
cx = (lo.x + hi.x) / 2
low = [v for v in body if v.z < lo.z + 0.08 * h]
cy = sum(v.y for v in low) / len(low)
quad = kind == "ankylo"
feet = {}
for name, sx, sy in ((("fl", -1, -1), ("fr", 1, -1), ("bl", -1, 1), ("br", 1, 1)) if quad else (("l", -1, 0), ("r", 1, 0))):
    pts = [v for v in low if (v.x - cx) * sx > 0 and (sy == 0 or (v.y - cy) * sy > 0)] or low
    feet[name] = Vector((sum(p.x for p in pts) / len(pts), sum(p.y for p in pts) / len(pts), lo.z))
print("feet", {k: tuple(round(c, 3) for c in v) for k, v in feet.items()})

hip_z = lo.z + (0.42 if quad else 0.55 if rider else 0.48) * h
knee_z = lo.z + (0.2 if quad else 0.24) * h
fy = [f.y for f in feet.values()]
front_y, back_y = (min(fy), max(fy)) if quad else (cy - 0.12 * L, cy + 0.05 * L)
snout = min(body, key=lambda v: v.y)  # the frontmost point: its jaw
tail_end = max(body, key=lambda v: v.y)
jawed = kind == "allo"
if jawed:
    # The lower jaw (the user 07/12, Festin: « B, vraie mâchoire »): under a line from just below the tip of the snout
    # to the hinge behind the teeth. Rodin's mesh is in pieces at its seams: a piece wholly in front of the hinge goes
    # with the side its middle lies on; a tiny one (a tooth, all of them hang from the upper jaw, their tips below the
    # line) stays up, unless it lies wholly under the teeth's tips (the chin).
    # (the hinge well back, at the corner of the mouth: the user 07/12, « l'allosaure perd la moitié inférieure de sa
    # mâchoire » with it at 0.105, only its front opening)
    hinge = Vector((cx, snout.y + 0.14 * L, snout.z))
    chin = Vector((cx, snout.y + 0.035 * L, snout.z - 0.09 * h))
    def below(c):
        t = (c.y - snout.y) / (hinge.y - snout.y)
        return c.z < snout.z - 0.05 * h * (1 - t)
    links = {}
    for e in mesh.data.edges:
        a, b = e.vertices
        links.setdefault(a, []).append(b)
        links.setdefault(b, []).append(a)
    jaw_w = {}
    seen = set()
    for i in range(len(vs)):
        if i in seen:
            continue
        piece, todo = [], [i]
        seen.add(i)
        while todo:
            k = todo.pop()
            piece.append(k)
            for n in links.get(k, []):
                if n not in seen:
                    seen.add(n)
                    todo.append(n)
        ys = [vs[k].y for k in piece]
        if max(ys) < hinge.y + 0.01 * L and len(piece) <= 40:
            mid = sum((vs[k] for k in piece), Vector()) / len(piece)
            tiny = len(piece) <= 6
            if (max(vs[k].z for k in piece) < snout.z - 0.07 * h) if tiny else below(mid):
                for k in piece:
                    jaw_w[k] = 1.0
            continue
        for k in piece:  # skin running back past the hinge: wholly the jaw's in front of it, fading out behind
            c = vs[k]
            if c.y < hinge.y + 0.04 * L and below(Vector((c.x, min(c.y, hinge.y), c.z))):
                jaw_w[k] = 1.0 if c.y <= hinge.y else max(0.0, 1 - (c.y - hinge.y) / (0.04 * L))
    print("jaw", len(jaw_w), "vertices")

arm = bpy.data.objects.new("Armature", bpy.data.armatures.new("Armature"))
bpy.context.scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
eb = arm.data.edit_bones


def bone(name, a, b, parent=None, connect=False):
    e = eb.new(name)
    e.head, e.tail = a, b
    if parent:
        e.parent = eb[parent]
        e.use_connect = connect
    return e


bone("root", Vector((cx, cy, 0)), Vector((cx, cy, 0.25 * h)))
bone("spine", Vector((cx, back_y, hip_z)), Vector((cx, front_y, hip_z + 0.06 * h)), "root")
chest = Vector((cx, front_y, hip_z + 0.06 * h))
neck_top = Vector((cx, snout.y + 0.22 * (front_y - snout.y), max(snout.z, hip_z) + (0.02 if quad else 0.12) * h))
bone("neck", chest, neck_top, "spine", True)
bone("head", neck_top, Vector((cx, snout.y, snout.z)), "neck", True)
# The tip of its jaw, carrying no skin: the game keeps it out of the foe it bites (render/units.ts keepHeadOut).
bone("snout", Vector((cx, snout.y, snout.z)), Vector((cx, snout.y - 0.02 * L, snout.z)), "head", True)
if jawed:
    bone("jaw", hinge, chin, "head")
if lance:
    # his fist on the shaft, 0.7 of the way down from its tip: the lance turns about it
    lz = sorted(vs[i].z for i in lance)
    fist_z = lz[-1] - 0.7 * (lz[-1] - lz[0])
    near = sorted((vs[i] for i in lance), key=lambda c: abs(c.z - fist_z))[:12]  # its shaft has few vertices
    fist = Vector((sum(c.x for c in near) / len(near), sum(c.y for c in near) / len(near), fist_z))
    bone("lance", fist, fist + Vector((0, 0, 0.3 * h)), "spine")
t0 = Vector((cx, back_y + 0.04 * L, hip_z))
for i in range(3):  # the tail in three, down to its tip (the Ankylosaure's club)
    a = t0.lerp(tail_end, i / 3)
    b = t0.lerp(tail_end, (i + 1) / 3)
    bone(f"tail{i}", a, b, "spine" if i == 0 else f"tail{i - 1}", i > 0)
for name, f in feet.items():
    hip = Vector((cx + (f.x - cx) * 0.6, f.y + (0 if quad else 0.04 * L), hip_z))
    knee = Vector((f.x, f.y + (0.04 * h if quad and name[0] == "f" else -0.04 * h if quad else -0.06 * L), knee_z))
    bone(f"{name}_up", hip, knee, "spine")
    bone(f"{name}_low", knee, f, f"{name}_up", True)
if not quad:
    for name, sx in (("al", -1), ("ar", 1)):  # little arms under the chest
        a = Vector((cx + sx * 0.08 * (hi.x - lo.x), front_y - 0.02 * L, hip_z - 0.02 * h))
        bone(name, a, a + Vector((0, -0.08 * L, -0.12 * h)), "spine")
bpy.ops.object.mode_set(mode="OBJECT")

segs = {b.name: (b.head_local.copy(), b.tail_local.copy()) for b in arm.data.bones if b.name not in ("root", "snout", "jaw", "lance")}
for n in segs:
    mesh.vertex_groups.new(name=n)
legs = {n for n in segs if n.endswith(("_up", "_low"))}
for v in mesh.data.vertices:
    p = v.co
    ds = []
    for n, (a, b) in segs.items():
        if n in legs and p.z > hip_z + 0.04 * h:
            continue
        if n in ("al", "ar") and p.z > hip_z + 0.05 * h:
            continue
        q, t = intersect_point_line(p, a, b)
        q = a if t < 0 else b if t > 1 else q
        ds.append(((p - q).length + 1e-4, n))
    ds.sort()
    best = ds[:2]
    w = [1 / d ** 4 for d, _ in best]
    s = sum(w)
    for (d, n), wi in zip(best, w):
        mesh.vertex_groups[n].add([v.index], wi / s, "REPLACE")
if rider:
    # the rider rigid on the spine, his lance on its own bone
    mesh.vertex_groups.new(name="lance")
    for i in rider | lance:
        for g in mesh.vertex_groups:
            g.remove([i])
        mesh.vertex_groups["lance" if i in lance else "spine"].add([i], 1.0, "REPLACE")
    for i in rider:  # his right forearm follows his fist out on the thrust, more of it nearer the hand
        f = frac(vs[i])
        if f.x < 0.3 and 0.42 < f.z < 0.62 and f.y < 0.44:
            w = min(1.0, max(0.0, (0.44 - f.y) / 0.12))
            mesh.vertex_groups["lance"].add([i], w, "REPLACE")
            mesh.vertex_groups["spine"].add([i], 1 - w, "REPLACE")
if jawed:
    # the jaw's vertices on its bone, the rest of their weight on the head's
    mesh.vertex_groups.new(name="jaw")
    for i, w in jaw_w.items():
        for g in mesh.vertex_groups:
            g.remove([i])
        mesh.vertex_groups["jaw"].add([i], w, "REPLACE")
        if w < 1:
            mesh.vertex_groups["head"].add([i], 1 - w, "REPLACE")
    # The mouth inside, dark: a sheet down the middle from the palate to the jaw's floor, stretched as it opens.
    inner = bpy.data.meshes.new("mouth")
    pts, faces = [], []
    n = 6
    for j in range(n + 1):  # behind the teeth, from just inside the upper jaw to just inside the lower one
        t = 0.3 + 0.7 * j / n
        y = snout.y + t * (hinge.y - snout.y)
        line = snout.z - 0.05 * h * (1 - t)
        pts += [(cx, y, line + 0.025 * h), (cx, y, line - 0.025 * h)]
        if j:
            faces.append((2 * j - 2, 2 * j - 1, 2 * j + 1, 2 * j))
    inner.from_pydata(pts, [], faces)
    mouth = bpy.data.objects.new("mouth", inner)
    bpy.context.scene.collection.objects.link(mouth)
    # One material only (the game paints a model with several in its player's colour): the sheet's UVs all on the
    # darkest spot of the model's own texture.
    img = next(n.image for n in mesh.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE")
    px = img.pixels[:]
    W, H = img.size
    k = min(range(0, W * H, 7), key=lambda i: px[4 * i] + px[4 * i + 1] + px[4 * i + 2])
    uv = ((k % W + 0.5) / W, (k // W + 0.5) / H)
    inner.materials.append(mesh.data.materials[0])
    inner.uv_layers.new(name=mesh.data.uv_layers[0].name)
    for d in inner.uv_layers[0].data:
        d.uv = uv
    for name in ("head", "jaw"):
        mouth.vertex_groups.new(name=name)
    for k in range(len(pts)):
        mouth.vertex_groups["head" if k % 2 == 0 else "jaw"].add([k], 1.0, "REPLACE")
    bpy.ops.object.select_all(action="DESELECT")
    mouth.select_set(True)
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.object.join()
mod = mesh.modifiers.new("Armature", "ARMATURE")
mod.object = arm
mesh.parent = arm

scene = bpy.context.scene
scene.render.fps = 30
arm.animation_data_create()
for pb in arm.pose.bones:
    pb.rotation_mode = "XYZ"
P = arm.pose.bones
TAU = 2 * math.pi
RUN_SWING = 0.85  # the raptor's legs, swung from the hip either way (radians)
LANCE_COUCH = math.pi / 2 + 0.15  # the lance lowered level, its point forward and a little down, at a foe's chest: radians about its bone's x
JAW_OPEN = 0.8  # its jaw wide open: radians about its bone's x, + opens (the game opens it itself for the Festin)


def clip(name, frames, pose):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data.action = act
    for f in range(frames + 1):
        for pb in arm.pose.bones:
            pb.rotation_euler = (0, 0, 0)
            pb.location = (0, 0, 0)
        pose(f / frames)
        for pb in arm.pose.bones:
            pb.keyframe_insert("rotation_euler", frame=f + 1)
            if pb.name in ("root", "lance"):
                pb.keyframe_insert("location", frame=f + 1)
    return act


def tail(z, x=0.0):
    for i in range(3):
        P[f"tail{i}"].rotation_euler.z = z * (0.6 + 0.3 * i)
        P[f"tail{i}"].rotation_euler.x = x


def walk(t):
    if quad:  # heavy: diagonal pairs, short steps, the body rolling and the club swinging
        for name, off in (("fl", 0), ("br", 0), ("fr", 0.5), ("bl", 0.5)):
            ph = TAU * (t + off)
            P[f"{name}_up"].rotation_euler.x = 0.35 * math.sin(ph)
            P[f"{name}_low"].rotation_euler.x = -0.45 * max(0, math.cos(ph))
        P["root"].location.y = 0.02 * h * abs(math.sin(TAU * t))
        P["spine"].rotation_euler.y = 0.05 * math.sin(TAU * t)
        tail(0.22 * math.sin(TAU * t))
    elif rider:  # a raptor's run (the user 07/12: its legs went too fast for the ground it covered): long reaching
        # strides, the feet lifted high behind, the body bobbing once a step, the tail rippling a little side to side
        for name, off in (("l", 0), ("r", 0.5)):
            ph = TAU * (t + off)
            P[f"{name}_up"].rotation_euler.x = RUN_SWING * math.sin(ph)
            P[f"{name}_low"].rotation_euler.x = -1.2 * max(0, math.cos(ph) + 0.45) / 1.45  # down a third of the time
        P["root"].location.y = 0.03 * h * abs(math.sin(TAU * t))
        P["spine"].rotation_euler.x = 0.03 * math.sin(2 * TAU * t)
        P["neck"].rotation_euler.x = -0.06 * math.sin(2 * TAU * t)
        for i in range(3):  # a wave down the tail, each part a little later and wider than the one before
            P[f"tail{i}"].rotation_euler.z = (0.07 + 0.05 * i) * math.sin(TAU * t - 0.9 * i)
            P[f"tail{i}"].rotation_euler.x = 0.03 * math.sin(2 * TAU * t - 0.6 * i)
    else:  # strides on two legs, the tail swinging as a balance, the head bobbing against the steps
        for name, off in (("l", 0), ("r", 0.5)):
            ph = TAU * (t + off)
            P[f"{name}_up"].rotation_euler.x = 0.55 * math.sin(ph)
            P[f"{name}_low"].rotation_euler.x = -0.7 * max(0, math.cos(ph))
        P["root"].location.y = 0.008 * h * abs(math.sin(TAU * t))  # a stride, not a hop
        P["spine"].rotation_euler.y = 0.06 * math.sin(TAU * t)
        P["neck"].rotation_euler.x = 0.08 * math.sin(2 * TAU * t)
        tail(-0.28 * math.sin(TAU * t), 0.05 * math.sin(2 * TAU * t))


def idle(t):
    P["spine"].rotation_euler.x = 0.02 * math.sin(TAU * t)
    P["neck"].rotation_euler.z = (0.08 if quad else 0.2) * math.sin(TAU * t)
    P["head"].rotation_euler.x = 0.05 * math.sin(2 * TAU * t)
    tail(0.15 * math.sin(TAU * t))


def attack(t):
    if quad:  # the club drawn to one side, then swept hard across, the body turning into the blow
        w = -math.sin(math.pi * min(1, t / 0.35)) * 0.6 if t < 0.35 else 0
        s = math.sin(math.pi * min(1, max(0, (t - 0.3) / 0.45))) * 1.2
        tail(w + s if t >= 0.3 else w)
        P["spine"].rotation_euler.z = -0.12 * (s / 1.2)
        P["bl_up"].rotation_euler.x = 0.15 * (s / 1.2)
    elif rider:  # the lance level all along (the user 07/12: « prendre l'élan avec sa lance en la tenant à
        # l'horizontale pour planter son ennemi »): drawn back as the raptor gathers itself on its haunches, then driven
        # forward as it springs, the point home at mid-clip (the game lands the blow there), held, and eased back
        def ease(a, b):
            k = min(1, max(0, (t - a) / (b - a)))
            return k * k * (3 - 2 * k)
        # (the user 07/12 again: « pas assez vigoureux »): a long draw, a sharp drive, a moment held home, a slow recovery
        draw = ease(0.05, 0.4) - ease(0.4, 0.47)  # 0 -> 1 (back) -> 0
        drive = ease(0.4, 0.48) - ease(0.62, 1.0)  # 0 -> 1 (home) -> 0
        P["lance"].rotation_euler.x = LANCE_COUCH
        P["lance"].location.y = 0.42 * h * drive - 0.24 * h * draw  # along the shaft, level: back, then through
        fwd = 0.2 * h * drive - 0.1 * h * draw  # the whole beast: rocked back, then lunging
        P["root"].location.z = fwd  # the root bone stands up: its local z is the model's forward (-y)
        P["root"].location.y = -0.07 * h * draw + 0.02 * h * drive  # crouched on its haunches, then sprung up
        P["spine"].rotation_euler.x = -0.04 * draw  # the back kept level: the rider and his lance with it
        P["neck"].rotation_euler.x = 0.14 * drive - 0.12 * draw
        for n, k in (("l", 1), ("r", -1)):  # one leg reaching, the other pushing off
            P[f"{n}_up"].rotation_euler.x = 0.55 * k * drive - 0.3 * draw
            P[f"{n}_low"].rotation_euler.x = -0.6 * draw
        tail(0, 0.15 * draw - 0.2 * drive)
    else:  # rears up, lunges down and bites, arms reaching
        up = math.sin(math.pi * min(1, t / 0.45))
        bite = math.sin(math.pi * min(1, max(0, (t - 0.35) / 0.5)))
        P["spine"].rotation_euler.x = -0.35 * up + 0.15 * bite
        P["neck"].rotation_euler.x = -0.3 * up + 0.28 * bite
        P["head"].rotation_euler.x = 0.25 * bite
        if jawed:
            P["jaw"].rotation_euler.x = JAW_OPEN * 0.6 * math.sin(math.pi * min(1, max(0, (t - 0.25) / 0.45)))
        for n in ("al", "ar"):
            P[n].rotation_euler.x = -0.9 * max(up, bite)
        tail(0, 0.25 * up)
        P["root"].location.y = 0.05 * h * up


def die(t):
    k = min(1.0, t * 1.4)
    P["root"].rotation_euler.z = 1.5 * k  # over on its side
    P["root"].location.y = -0.12 * h * k
    for n in legs:
        if n.endswith("_low"):
            P[n].rotation_euler.x = -0.7 * k
    P["neck"].rotation_euler.x = 0.4 * k
    tail(0.3 * k)


clips = [clip("walk", 22 if quad else 20, walk), clip("idle", 60, idle), clip("attack", 24 if quad else 20, attack), clip("die", 30, die)]
arm.animation_data.action = None
for a in clips:
    for s in a.slots:
        s.name_display = arm.name
if rider:
    # Ground covered by one loop of the run, for render/units.ts SAURIAN_STRIDE, as a fraction of the model's
    # height: the game multiplies by its drawn height (models.ts CHARACTERS).
    arm.animation_data.action = clips[0]
    if clips[0].slots:
        arm.animation_data.action_slot = clips[0].slots[0]
    foot = []
    n = clips[0].frame_range[1] - clips[0].frame_range[0]
    for k in range(int(n * 4)):
        scene.frame_set(1 + k // 4, subframe=(k % 4) / 4)
        foot.append((arm.matrix_world @ arm.pose.bones["l_low"].tail).copy())
    # At its lowest the foot meets the ground: it must sweep back there exactly as fast as the body goes forward, so
    # the loop covers the foot's speed at that moment times the loop's length.
    k = min(range(len(foot)), key=lambda i: foot[i].z)
    speed = abs(foot[(k + 1) % len(foot)].y - foot[k - 1].y) / (2 / 4)  # per frame
    print("STRIDE", round(speed * n / (hi.z - lo.z), 3), "of the model's height")
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85, export_animation_mode="ACTIONS")
print("SAURIAN", kind, dst, [a.name for a in clips])

if rest:  # preview: frames of walk and attack, from the side
    s = bpy.context.scene
    s.render.engine = "BLENDER_EEVEE"
    s.render.resolution_x, s.render.resolution_y = 400, 300
    s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.75, 0.75, 1)
    s.world.node_tree.nodes["Background"].inputs[1].default_value = 1.5
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    s.collection.objects.link(cam)
    s.camera = cam
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = max(L, hi.z - lo.z) * 1.3
    d = Vector((math.sin(math.radians(70)), -math.cos(math.radians(70)), 0.35)).normalized()
    cam.location = Vector((cx, cy, (lo.z + hi.z) / 2)) + d * 6
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    n = 0
    for a, fr in ((clips[0], (1, 6, 11, 16)), (clips[2], (1, 6, 9, 11, 14, 19) if rider else (1, 8, 13, 18))):
        arm.animation_data.action = a
        if a.slots:
            arm.animation_data.action_slot = a.slots[0]
        for f in fr:
            s.frame_set(f)
            s.render.filepath = rest[0].replace(".png", f"-{n}.png")
            bpy.ops.render.render(write_still=True)
            n += 1
