"""The gods' common fist (règles de posture des dieux, xcraft-revues/dieux/regles-posture-dieux.md, part 1): a god's
hand, whatever Meshy made of it (open, fused fingers, a solid fist with no hole, a mitten), cut off at the wrist and
replaced by one built fist closed round the accessory's grip, Seth's validated grip (sethouas-grip.mjs) rebuilt whole in
the shape of Odin's v7 fist (massive, the user 15/12):
- four short fingers, thick square bands each its own part, pressed one on the next, rolled round the rod across the palm by their phalanges (chords on a circle
  touching the rod), the middle one longest; past 250 degrees they stop, their tips against the palm;
- the thumb rolled round the rod the other way, from the wrist's side, its tip over the index's middle phalanx: the
  pinch;
- the palm against the rod at the knuckles' end, the back of the hand outward;
- nothing of the fist inside the rod: what reaches inside its radius is pushed out onto it.
The fist is set in line with the forearm (elbow to wrist), turned about it so that the rod lies along --axis (the
thumb's end); if --axis is not square to the forearm the wrist bends up to MAX_DEV toward it, and what is left over is
printed: then turn the forearm in the god's own script, never the fist (« Si c'est le cas, on réoriente la main et
l'avant-bras ; on ne triche pas sur la géométrie »).
The new vertices take the marks (`_arm`, `_fore`, ...) and vertex-group weights of the old hand's nearest vertex, so
godrig.ts procRig and skinned rigs move them as before; the fist has a material of its own, the old hand's median
lighter texels' colour (or --colour), matte.
Usage: Blender -b --factory-startup -P godfist.py -- in.glb out.glb --side=right --elbow=x,y,z --wrist=x,y,z
         --axis=x,y,z --radius=r [--hand=L] [--object=name] [--colour=r,g,b]
  Blender coordinates (z up, the god facing -y, his right at -x). --hand: his open hand's length (default 0.108 of his
  height). Writes out.json beside out.glb: the grip's middle, the rod's axis, the fingers' way, the radius, the wrist's
  bend and what is left of the axis's error (degrees)."""
import sys, json, math, bpy, bmesh, numpy as np
from mathutils import Vector, Quaternion, Matrix
from mathutils.kdtree import KDTree

ARGS = sys.argv[sys.argv.index("--") + 1:]
src, dst = ARGS[:2]
opt = dict(a[2:].split("=", 1) for a in ARGS[2:] if a.startswith("--"))
vec = lambda k: np.array([float(x) for x in opt[k].split(",")])
SIDE = opt.get("side", "right")
ELBOW, WRIST, AXIS, R = vec("elbow"), vec("wrist"), vec("axis"), float(opt["radius"])
MAX_DEV = math.radians(30)  # the wrist's bend toward the axis, at most (a real wrist: about 25 to 35 degrees)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if "object" in opt: body = bpy.data.objects[opt["object"]]
else:  # the mesh with most vertices near the wrist
    def near(o):
        V = np.array([o.matrix_world @ v.co for v in o.data.vertices])
        return int((np.linalg.norm(V - WRIST, axis=1) < 0.3).sum())
    body = max(meshes, key=near)
M = np.array(body.matrix_world); Mi = np.linalg.inv(M)
me = body.data
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)
VW = V @ M[:3, :3].T + M[:3, 3]
H = VW[:, 2].max() - VW[:, 2].min()
L = float(opt.get("hand", 0.108 * H))

# --- the hand's frame: D its fingers' way, W the rod (thumb's side), N the back of the hand (palm on -N)
F = (WRIST - ELBOW) / np.linalg.norm(WRIST - ELBOW)
A = AXIS / np.linalg.norm(AXIS)
D = F - (F @ A) * A
if np.linalg.norm(D) < 1e-6: raise SystemExit("--axis lies along the forearm: no fist can hold it so")
D /= np.linalg.norm(D)
dev = math.acos(np.clip(F @ D, -1, 1))
if dev > MAX_DEV:  # bent as far as a wrist goes; the rest is the forearm's to turn
    k = np.cross(F, D); k /= np.linalg.norm(k)
    D = np.array(Quaternion(Vector(k), MAX_DEV) @ Vector(F))
W = A - (A @ D) * D; W /= np.linalg.norm(W)
left = (A @ W)  # the axis's error left over
N = np.cross(D, W) if SIDE == "right" else np.cross(W, D)

# --- the forearm's section at the wrist: its radius
rel = VW - WRIST
along = rel @ F
radial = np.linalg.norm(rel - np.outer(along, F), axis=1)
ring = (np.abs(along) < 0.03 * L) & (radial < 0.35 * L)
RW = float(np.percentile(radial[ring], 70)) if ring.sum() > 8 else 0.17 * L

# --- the fist in its own frame (x along D, y along N, z along W; the rod along z through the origin), in metaballs:
# one family per finger (so the fingers stay apart: no mitten), the palm and the thumb each another
# Odin's fist (v7, the user 15/12 on v1 of this one: « Prend plutôt exemple sur le poing d'Odin »): massive, the
# four fingers thick square bands pressed one on the next (creases between them, no gaps), short, the back of the
# hand flat, the thumb thick and pressed along the index
ht = 0.062 * L                    # a finger's half thickness
pitch = 0.11 * L                  # one finger to the next across the palm (a band each, touching)
rc = R + ht                       # the fingers' middle line round the rod
TP = 0.17 * L                     # the palm's thickness
back = rc + ht                    # the back of the hand (y), the knuckles' top
ymid = back - TP / 2
FING = [  # z, knuckle's offset along x, length from the knuckle, half width (index to little finger)
    (1.5 * pitch, 0.000 * L, 0.36 * L, 0.56 * pitch),
    (0.5 * pitch, 0.010 * L, 0.40 * L, 0.56 * pitch),
    (-0.5 * pitch, -0.004 * L, 0.37 * L, 0.55 * pitch),
    (-1.5 * pitch, -0.025 * L, 0.30 * L, 0.50 * pitch),
]
PHAL = (0.46, 0.30, 0.24)
THETA_MAX = math.radians(250)
ROUND = 0.03 * L                  # the bands' rounded edges

def arc(theta, r): return np.array([r * math.sin(theta), r * math.cos(theta)])

def chain(theta0, lengths, radius_of):
    """Points along a circle round the rod, one chord per phalanx (rigid bones, not a bent rubber tube)."""
    pts, th, s = [theta0], theta0, 0.0
    for c in lengths:
        r = radius_of(s); s += c
        th = min(th + 2 * math.asin(min(1.0, c / (2 * r))), THETA_MAX)
        pts.append(th)
    return pts

parts = []  # (family, [(p0, p1, radius[, half thickness, half width]: a rounded box)])
for i, (z, dx, ln, hw) in enumerate(FING):
    th0 = math.asin(np.clip(dx / rc, -1, 1))
    ths = chain(th0, [ln * p for p in PHAL], lambda s: rc)
    P = [np.r_[arc(t, rc), z] for t in ths]
    segs = [(P[k], P[k + 1], ROUND, ht * (1 - 0.07 * k), hw * (1 - 0.06 * k)) for k in range(3)]
    # the knuckle: the first band reaching back into the palm's end
    segs.insert(0, (np.array([-0.08 * L, ymid + 0.01 * L, z]), P[0], ROUND, ht * 1.05, hw))
    parts.append((f"Doigt{i}", segs))
# the palm: one block from the wrist to the knuckles, flat on the back
palm = [(np.array([-0.5 * L, ymid, 0.02 * L]), np.array([-0.06 * L, ymid, 0.0]), ROUND * 1.3, TP / 2, 2.05 * pitch)]
# the wrist, filling the sleeve or bracer it comes out of
palm.append((np.array([-0.62 * L, ymid, 0.02 * L]), np.array([-0.45 * L, ymid, 0.02 * L]), 0.18 * L))
palm.append((np.array([-0.95 * L, ymid, 0.02 * L]), np.array([-0.72 * L, ymid, 0.02 * L]), 0.97 * min(RW, 0.26 * L)))
# the thumb: its base on the palm's side by the index, rolled the other way round the rod, pressed on the index
th_r = 0.075 * L
zb, ze = 1.5 * pitch + 0.56 * pitch + 0.5 * th_r, 1.35 * pitch
r0, r1 = R + th_r, rc + ht + th_r * 0.45
base = np.array([-0.30 * L, ymid - 0.04 * L, 0.21 * L])
TH_LEN = (0.16 * L, 0.13 * L)
# from the palm's side under the rod, round to the front, its tip on the index's middle band
thumb, th = [], math.radians(-140)
start = np.r_[arc(th, r0), zb]
# its metacarpal, the thenar, one mass with the palm (not a stick off it)
palm.append((base, start, th_r * 1.2))
palm.append((np.array([-0.42 * L, ymid - 0.02 * L, 0.12 * L]), base, th_r * 1.4))
parts.append(("Paume", palm))
s_, prev = 0.0, start
for k, c in enumerate(TH_LEN):
    s_ += c; f = s_ / sum(TH_LEN)
    r = r0 + (r1 - r0) * f
    th -= 2 * math.asin(min(1.0, c / (2 * r)))
    p = np.r_[arc(th, r), zb + (ze - zb) * f]
    thumb.append((prev, p, th_r * (1 - 0.06 * k))); prev = p
parts.append(("Pouce", thumb))

# metaball radius to its surface: measured once on a single ball
def metaball(name, segs, res):
    mb = bpy.data.metaballs.new(name); mb.resolution = mb.render_resolution = res; mb.threshold = 0.6
    ob = bpy.data.objects.new(name, mb); bpy.context.scene.collection.objects.link(ob)
    for p0, p1, r, *box in segs:
        p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
        d = p1 - p0; ln = float(np.linalg.norm(d))
        el = mb.elements.new(type="CUBE" if box else "CAPSULE" if ln > 1e-6 else "BALL")
        el.co = Vector(((p0 + p1) / 2).tolist()); el.radius = r / KR; el.stiffness = 2.0
        if ln > 1e-6:
            x = d / ln; z_ = np.array([0, 0, 1.0]) - x[2] * x; z_ /= np.linalg.norm(z_); y = np.cross(z_, x)
            el.rotation = Matrix(np.stack([x, y, z_], 1).tolist()).to_quaternion()
            el.size_x = ln / 2
            if box: el.size_y, el.size_z = max(box[0] - r, 1e-4), max(box[1] - r, 1e-4)
    return ob

RES = L / 70
KR = 1.0
cal = metaball("Cal", [((0, 0, 0), (0, 0, 0), 1.0)], 0.05)
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
cm = cal.evaluated_get(dg).to_mesh()
KR = max(v.co.length for v in cm.vertices); cal.evaluated_get(dg).to_mesh_clear()
bpy.data.objects.remove(cal)
fams = [metaball(n, segs, RES) for n, segs in parts]
bpy.ops.object.select_all(action="DESELECT")
for o in fams: o.select_set(True)
bpy.context.view_layer.objects.active = fams[0]
bpy.ops.object.convert(target="MESH")
fist_parts = [o for o in bpy.context.scene.objects if o.type == "MESH" and o not in meshes]
bpy.ops.object.select_all(action="DESELECT")
for o in fist_parts: o.select_set(True)
bpy.context.view_layer.objects.active = fist_parts[0]
bpy.ops.object.join()
fist = bpy.context.view_layer.objects.active; fist.name = "poing"
# one closed skin (the fingers touching their neighbours, each still its own shape), eased, lightened
rm = fist.modifiers.new("r", "REMESH"); rm.mode = "VOXEL"; rm.voxel_size = L / 90
sm = fist.modifiers.new("s", "CORRECTIVE_SMOOTH"); sm.iterations = 3; sm.factor = 0.5; sm.smooth_type = "LENGTH_WEIGHTED"
dc = fist.modifiers.new("d", "DECIMATE"); dc.ratio = 1.0
bpy.ops.object.modifier_apply(modifier="r"); bpy.ops.object.modifier_apply(modifier="s")
dc.ratio = min(1.0, 2200 / max(1, len(fist.data.polygons)))
bpy.ops.object.modifier_apply(modifier="d")
fm = fist.data
FV = np.empty(len(fm.vertices) * 3); fm.vertices.foreach_get("co", FV); FV = FV.reshape(-1, 3)
# nothing inside the rod: pushed out onto its surface (a hair beyond)
rad = np.linalg.norm(FV[:, :2], axis=1)
inside = rad < R * 1.03
FV[inside, :2] *= (R * 1.03 / np.maximum(rad[inside], 1e-9))[:, None]
pushed = int(inside.sum())
# into the god's space: the wrist's middle (local) onto WRIST
wrist_local = np.array([-0.5 * L, ymid, 0.02 * L])
B = np.stack([D, N, W], 1)
grip = WRIST - B @ wrist_local
FVW = FV @ B.T + grip
fm.vertices.foreach_set("co", (FVW @ Mi[:3, :3].T + Mi[:3, 3]).ravel())
if np.linalg.det(B) < 0: fm.flip_normals()
fm.update()
fist.matrix_world = body.matrix_world

# --- the old hand: past the wrist, near the forearm's line
gone = (along > 0) & (along < 1.6 * L) & (radial < 0.6 * L + 0.4 * along)
gone |= (along > -0.2 * L) & (along <= 0) & (radial > 1.15 * RW) & (radial < 0.5 * L)  # (bits of the old hand sticking out by the wrist)
arm = next((a for a in me.attributes if a.name.lower() == "_arm" and a.domain == "POINT"), None)
if arm:  # (marked arms: nothing else goes, the skirt or the torso near the fist)
    av = np.empty(len(me.vertices), np.float32); arm.data.foreach_get("value", av); gone &= av > 0.5
hand_idx = np.flatnonzero(gone)
kd = KDTree(len(hand_idx))
for j, i in enumerate(hand_idx): kd.insert(Vector(VW[i]), j)
kd.balance()
nearest = np.array([hand_idx[kd.find(Vector(p))[1]] for p in FVW])
# its colour, the median of its lighter texels
colour = opt.get("colour")
if colour: col = [float(x) for x in colour.split(",")]
else:
    col = [0.6, 0.45, 0.35]
    mat = me.materials[0] if me.materials else None
    img = None
    if mat and mat.node_tree:  # the image feeding the base colour (not the roughness's or the normals')
        pb = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        lk = pb.inputs["Base Color"].links if pb else []
        n = lk[0].from_node if lk else None
        while n is not None and n.type != "TEX_IMAGE":
            n = next((i.links[0].from_node for i in n.inputs if i.links), None)
        img = n.image if n is not None else None
    if img and me.uv_layers:
        if not img.has_data: img.reload()
        w_, h_ = img.size; px = np.empty(w_ * h_ * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(h_, w_, 4)
        uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
        lv = np.empty(len(me.loops), np.int64); me.loops.foreach_get("vertex_index", lv)
        sel = gone[lv]
        if sel.any():
            u = np.clip((uv[sel, 0] % 1) * w_, 0, w_ - 1).astype(int); v = np.clip((uv[sel, 1] % 1) * h_, 0, h_ - 1).astype(int)
            tx = px[v, u, :3]  # the lit side of its texels (Meshy's shading is baked in: the median read dark)
            lum = tx @ [0.3, 0.59, 0.11]
            col = np.median(tx[lum >= np.percentile(lum, 60)], 0)
            if img.colorspace_settings.name == "sRGB":  # (the texels as stored; the base colour is linear)
                col = np.where(col <= 0.04045, col / 12.92, ((col + 0.055) / 1.055) ** 2.4)
            col = col.tolist()
    print("godfist colour", np.round(col, 3).tolist(), "from", img.name if img else None, flush=True)
pm = bpy.data.materials.new("poing"); pm.use_nodes = True
bsdf = pm.node_tree.nodes["Principled BSDF"]
bsdf.inputs["Base Color"].default_value = (*col, 1); bsdf.inputs["Roughness"].default_value = 1.0; bsdf.inputs["Metallic"].default_value = 0.0
fm.materials.append(pm)
# its marks and weights, the old hand's nearest vertex's
for a in me.attributes:
    if a.domain == "POINT" and a.data_type == "FLOAT" and a.name.startswith("_"):
        src_v = np.empty(len(me.vertices), np.float32); a.data.foreach_get("value", src_v)
        fm.attributes.new(a.name, "FLOAT", "POINT").data.foreach_set("value", src_v[nearest])
if body.vertex_groups:
    for g in body.vertex_groups: fist.vertex_groups.new(name=g.name)
    for k, i in enumerate(nearest):
        for ge in me.vertices[i].groups:
            fist.vertex_groups[body.vertex_groups[ge.group].name].add([k], ge.weight, "REPLACE")
if body.parent: fist.parent = body.parent; fist.matrix_world = body.matrix_world
for mod in body.modifiers:
    if mod.type == "ARMATURE": fist.modifiers.new("Armature", "ARMATURE").object = mod.object
fm.uv_layers.new(name=me.uv_layers.active.name if me.uv_layers else "UVMap")
for p in fm.polygons: p.use_smooth = True

# the old hand off; the fist into the body
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
bmesh.ops.delete(bm, geom=[bm.verts[i] for i in hand_idx], context="VERTS"); bm.to_mesh(me); bm.free()
bpy.ops.object.select_all(action="DESELECT"); fist.select_set(True); body.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()

bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="AUTO", export_apply=True,
                          export_attributes=True)
out = {"grip": grip.tolist(), "axis": W.tolist(), "fingers": D.tolist(), "back": N.tolist(), "radius": R, "hand": L,
       "wrist_bend": round(math.degrees(dev), 1), "axis_error": round(math.degrees(math.acos(np.clip(left, -1, 1))), 1),
       "pushed_off_rod": pushed, "hand_removed": int(len(hand_idx))}
json.dump(out, open(dst.rsplit(".", 1)[0] + ".json", "w"), indent=1)
print("godfist", json.dumps(out), "->", dst, flush=True)
