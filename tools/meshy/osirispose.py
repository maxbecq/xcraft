"""Osiris C with his arms crossed as on board C (the user, 15/12: « fais en sorte qu'il tienne ses bras et ses accessoires
croisés comme sur l'image 2D »): upper arms down at his sides, elbows out, forearms in front of him, fists before the belt,
the crook in his right fist (-x) rising to his left shoulder, the flail in his left fist rising to his right one, the crook
in front where they cross. The Meshy body has no rig: each arm gets a chain of bones (upper arm, forearm, hand, fingers)
weighted along the arm's own axis, posed (law of cosines, elbow out), the fingers curled shut, blended on the mesh.
Usage: Blender -b --factory-startup -P osirispose.py -- osiriscorps-out.glb out.glb [name=value ...]
The v5 stills (15/12), fists from the Blender Studio pack: wy=-0.34 wz=1.70 lean=3 wx=0.16 dy=0.03 bk=0.04 kn=0.45 flip=1 cut=0.05 ins=0.03 hs=1.25 gc=0.22 gf=0.22"""
import sys, math, bpy, numpy as np
from mathutils import Vector, Matrix
src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
A = dict(a.split("=") for a in sys.argv[sys.argv.index("--") + 3:])  # tuning, name=value
f = lambda k, d: float(A.get(k, d))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = bpy.data.objects["corps"]
for p in bpy.data.objects:
    if p.type == "MESH": p.parent = None
me = o.data
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)


def chain(sx):
    """shoulder, elbow, wrist, knuckles, fingertip of one arm (A-pose), from its slices"""
    arm = V[(sx * V[:, 0] > 0.36) & (V[:, 2] > 1.1) & (V[:, 2] < 2.05)]
    zs = np.arange(1.55, 2.0, 0.05)
    c = np.array([arm[(arm[:, 2] > z) & (arm[:, 2] < z + 0.05)].mean(0) for z in zs])
    d = c[0] - c[-1]; d /= np.linalg.norm(d)  # down the arm
    tip = arm[arm[:, 2] < arm[:, 2].min() + 0.02].mean(0)
    S = c[-1] - d * ((2.2 - c[-1][2]) / -d[2])  # the axis up to the shoulder's height
    W = c[-1] + d * ((1.46 - c[-1][2]) / d[2])
    E = S + (W - S) * 0.52
    K = W + (tip - W) * float(A.get("kn", 0.5))
    return [Vector(x) for x in (S, E, W, K, tip)]


J = {s: chain(sx) for sx, s in ((-1, "R"), (1, "L"))}
for s in "RL": print(s, "joints", [[round(v, 3) for v in p] for p in J[s]], flush=True)
FWD = np.array([0, -1.0, 0])
nz = lambda v: v / np.linalg.norm(v)


def rot(axis, deg):
    return np.array(Matrix.Rotation(math.radians(deg), 3, Vector(axis)))


def frame(a, h):
    """rotation whose columns are a, h, a x h"""
    a = nz(a); h = nz(h - a * (h @ a)); return np.column_stack([a, h, np.cross(a, h)])


LIB = A.get("lib", "/Users/keub/Documents/INFORMATIQUE/xcraft-revues/dieux/frigg/3d-1512/main-libre/dl/x/"
                   "human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend")


def build_fist():
    """The Blender Studio primitive male right hand (Human Base Meshes v1.4.1, CC0), each finger an object of its own
    hinged at its knuckle: every finger bent at three joints, the thumb folded over them, a fist. Returned in the hand
    frame (X wrist to fingertips, Y the palm's side, Z = X x Y, wrist at 0, length 1), with the hole's centre."""
    import bmesh
    names = ["hand", "finger_index", "finger_middle", "finger_ring", "finger_pinky", "thumb"]
    with bpy.data.libraries.load(LIB) as (lsrc, ldst):
        ldst.objects = [f"GEO-{n}_male_primitive_realistic.R" for n in names]
    obs = dict(zip(names, ldst.objects))
    for o in obs.values(): bpy.context.scene.collection.objects.link(o)
    dg = bpy.context.evaluated_depsgraph_get()
    BM = {}
    for n, o in obs.items():
        e = o.evaluated_get(dg); m = e.to_mesh(); bm = bmesh.new(); bm.from_mesh(m); bm.transform(o.matrix_world)
        e.to_mesh_clear(); BM[n] = bm
    wrist = np.array(obs["hand"].matrix_world.translation)
    mid = np.array([v.co[:] for v in BM["finger_middle"].verts])
    tip = mid[np.argmax(np.linalg.norm(mid - wrist, axis=1))]
    Lh = float(np.linalg.norm(tip - wrist)); X = (tip - wrist) / Lh
    Vh = np.array([v.co[:] for v in BM["hand"].verts])
    ev = np.linalg.svd(Vh - Vh.mean(0), full_matrices=False)[2][2]
    Y = nz(ev - X * (ev @ X)) * f("hflip", 1)  # checked on stills: the fingers close to this side with the thumb
    Bf = np.stack([X, Y, np.cross(X, Y)])
    verts, faces, hole = [], [], None
    for n in names:
        bm = BM[n]; Vn = (np.array([v.co[:] for v in bm.verts]) - wrist) @ Bf.T / Lh
        o = (np.array(obs[n].matrix_world.translation) - wrist) @ Bf.T / Lh  # its knuckle
        if n.startswith("finger"):
            a = Vn[np.argmax(np.linalg.norm(Vn - o, axis=1))] - o; L = np.linalg.norm(a); a /= L
            c = nz(np.cross(a, [0, 1, 0])); u = (Vn - o) @ a; ti = int(np.argmax(u))
            Vn = o + np.outer(u, a) + ((Vn - o) - np.outer(u, a)) * f("fth", 1.35)  # fingers as thick as his
            for j, ang in reversed([(0.0, f("k0", 90)), (f("j1", 0.45) * L, f("k1", 100)), (f("j2", 0.72) * L, f("k2", 80))]):
                pj = o + a * j; m = u > j
                Vn[m] = (Vn[m] - pj) @ rot(c, ang).T + pj
            if n == "finger_middle": hole = (o + Vn[ti]) / 2  # halfway from the knuckle to the curled tip
        if n == "thumb":
            Vn = (Vn - o) @ rot([1, 0, 0], f("t0", 70)).T @ rot([0, 1, 0], f("t1", -60)).T + o  # under the fingers
        base = len(verts); verts += Vn.tolist()
        faces += [[base + v.index for v in fc.verts] for fc in bm.faces]
    for o in obs.values(): bpy.data.objects.remove(o)
    verts = np.array(verts)
    wr = verts[:len(BM["hand"].verts)]; wr = wr[wr[:, 0] < 0.08].mean(0)  # the wrist's centre, on the forearm's axis
    verts[:, 1:] -= wr[1:]
    # the hole: the centre of the circle the four curled fingers wrap round (least squares, in the X-Y plane)
    nf = len(BM["hand"].verts)
    q = verts[nf:nf + sum(len(BM[n].verts) for n in names[1:5])][:, :2]
    Aq = np.column_stack([2 * q, np.ones(len(q))]); cx, cy, cc = np.linalg.lstsq(Aq, (q ** 2).sum(1), rcond=None)[0]
    best = math.sqrt(cc + cx * cx + cy * cy); hole = np.array([cx, cy, np.median(verts[nf:, 2])])
    print("fist hole", np.round(hole, 3), "radius", round(best, 3), flush=True)
    return verts, faces, hole


FISTMESH = build_fist() if A.get("mains", "1") == "1" else None
GRAFT = {}


# Weights: along each arm's polyline, a vertex near it (beyond the torso) belongs to the segment it projects on,
# blended across each joint; the rest stays.
R = 0.2
out = V.copy(); total = np.zeros(len(V))
moved = np.zeros_like(V)
FIST = {}
for sx, side in ((-1, "R"), (1, "L")):
    P = np.array([list(p) for p in J[side]]); S, E, W, K, T = P
    L = np.linalg.norm(np.diff(P, axis=0), axis=1); cum = np.concatenate([[0], np.cumsum(L)])
    best_d = np.full(len(V), 9.0); best_s = np.zeros(len(V))
    for i in range(4):
        a, b = P[i], P[i + 1]; ab = b - a
        t = np.clip(((V - a) @ ab) / (ab @ ab), -0.3 if i == 0 else 0, 1.2 if i == 3 else 1)
        d = np.linalg.norm(V - (a + t[:, None] * ab), axis=1)
        m = d < best_d; best_d[m] = d[m]; best_s[m] = cum[i] + t[m] * L[i]
    near = (best_d < R) & (sx * V[:, 0] > 0) & (V[:, 2] > 1.0)
    ws = np.clip((best_s + 0.06) / 0.14, 0, 1) * near  # the shoulder: none 0.06 above the joint, all 0.08 below
    seg = np.zeros((len(V), 4)); lo = np.zeros(len(V))
    for i, bl in enumerate((0.07, f("bw", 0.035), f("bk", 0.02))):
        u = np.clip((best_s - cum[i + 1]) / bl + 0.5, 0, 1)
        seg[:, i] = (1 - u) - lo; lo = 1 - u
    seg[:, 3] = 1 - lo
    seg = np.clip(seg, 0, 1) * ws[:, None]
    # The pose: the wrist to its target, the elbow out and back (law of cosines); each segment turned as a frame
    # (its direction and its bend axis) so the arm does not twist on itself.
    Wt = np.array([sx * f("wx", 0.22), f("wy", -0.2) + sx * f("dy", 0.0), f("wz", 1.66)])
    Lu, Lf = L[0], L[1]
    dv = Wt - S; dist = min(np.linalg.norm(dv), Lu + Lf - 1e-3); u = nz(dv)
    pole = nz(np.array([sx * f("px", 1.0), f("py", 0.6), f("pz", 0.0)]))
    n = nz(pole - u * (pole @ u))
    ca = (Lu * Lu + dist * dist - Lf * Lf) / (2 * Lu * dist); al = math.acos(max(-1, min(1, ca)))
    E2 = S + Lu * (math.cos(al) * u + math.sin(al) * n)
    W2 = E2 + Lf * nz(Wt - E2)
    h0 = np.cross(E - S, FWD); h1 = np.cross(E2 - S, W2 - E2)
    Ru = frame(E2 - S, h1) @ frame(E - S, h0).T
    Rf = frame(W2 - E2, h1) @ frame(W - E, Ru @ h0).T @ Ru
    # The hand: its own frame measured on the mesh (wrist to fingertips, and the palm's normal, the hand's thinnest
    # axis), set straight on the forearm, turned so the fingers close round the staff: the staff runs along
    # d x p, the palm faces the body. The forearm takes that turn little by little from the elbow to the wrist.
    hv = V[(seg[:, 2] + seg[:, 3]) > 0.5]
    ah = nz(T - W)
    ev = np.linalg.eigh(np.cov((hv - hv.mean(0)).T))[1][:, 0]
    nh = nz(ev - ah * (ev @ ah))
    # the eigenvector's sign is arbitrary: the right palm's (flip to turn it) mirrored for the left
    nh = nh * f("flip", 1) * np.sign(nh[1] or 1) if side == "R" else np.sign(PALM @ nh) * nh
    if side == "R": PALM = nh * [-1, 1, 1]
    g = np.array(Matrix.Rotation(math.radians(-f("lean", 7)), 3, "X") @ Matrix.Rotation(math.radians(-sx * f("tilt", 37)), 3, "Y") @ Vector((0, 0, 1)))
    d = nz(W2 - E2)
    pp = nz(np.cross(g, d))
    if pp[1] < 0: pp = -pp  # palm to the body, the back of the hand forward
    Rh = frame(d, pp) @ frame(ah, nh).T
    K2 = W2 + Rh @ (K - W)
    Rc = rot(np.cross(d, pp), f("curl", 90)) @ Rh
    qf, qh = Matrix(Rf.tolist()).to_quaternion(), Matrix(Rh.tolist()).to_quaternion()
    sf = np.clip((best_s - cum[1]) / L[1], 0, 1)  # how far down the forearm
    for q in range(11):
        m = (np.abs(sf * 10 - q) <= 0.5) if q else (sf * 10 <= 0.5)
        Rq = np.array(qf.slerp(qh, f("twf", 0.8) * q / 10).to_matrix())
        moved[m] += seg[m, 1:2] * ((V[m] - E) @ Rq.T + E2)
    for i, (Rm, p0, p1) in ((0, (Ru, S, S)), (2, (Rh, W, W2)), (3, (Rc, K, K2))):
        moved += seg[:, i:i + 1] * ((V - p0) @ Rm.T + p1)
    total += ws
    T2 = K2 + Rc @ (T - K)
    FIST[side] = Vector((K2 + (W2 + T2) / 2) / 2)
    if FISTMESH is not None:
        # the Meshy hand goes; the fist takes its place, its wrist sunk into the gold cuff, in the forearm's axis,
        # palm to the body, its length the Meshy hand's; the left one the right one mirrored (Z turned over)
        hs = float(np.linalg.norm(T - W)) * f("hs", 1.0)
        Zf = np.cross(d, pp) if side == "R" else -np.cross(d, pp)
        M = np.column_stack([d, pp, Zf]) * hs
        o0 = W2 - d * f("sink", 0.03)
        GRAFT[side] = (near & (best_s > cum[2] - f("cut", 0.0)), M, o0, near, d)
        FIST[side] = Vector(o0 + M @ FISTMESH[2] + pp * f("hp", 0.0))  # the staff in the hole, not on the knuckles
    print(side, "posed elbow", E2.round(3), "wrist", W2.round(3), "knuckles", K2.round(3), "tips", T2.round(3), flush=True)
out = moved + V * (1 - total)[:, None]
me.vertices.foreach_set("co", out.ravel()); me.update()
if FISTMESH is not None:
    import bmesh
    fv, ff, _ = FISTMESH
    # the skin: the median of the Meshy hand's green texels
    img = me.materials[0].node_tree.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node.image
    IW, IH = img.size; PX = np.array(img.pixels[:], np.float32).reshape(IH, IW, 4)
    lu = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", lu); lu = lu.reshape(-1, 2)
    lv = np.empty(len(me.loops), np.int64); me.loops.foreach_get("vertex_index", lv)
    gone = GRAFT["R"][0] | GRAFT["L"][0]
    cl = PX[(lu[:, 1] * (IH - 1)).astype(int), (lu[:, 0] * (IW - 1)).astype(int), :3][gone[lv]]
    cl = cl[(cl[:, 1] > cl[:, 0]) & (cl[:, 1] > cl[:, 2])]
    skin = np.median(cl, 0); print("skin", skin.round(3), flush=True)
    skin = np.where(skin <= 0.04045, skin / 12.92, ((skin + 0.055) / 1.055) ** 2.4)  # the texture's sRGB to linear
    pm = bpy.data.materials.new("peau"); pm.use_nodes = True
    pb_ = pm.node_tree.nodes["Principled BSDF"]
    pb_.inputs["Base Color"].default_value = (*skin, 1); pb_.inputs["Roughness"].default_value = 1.0
    pb_.inputs["Metallic"].default_value = 0.0
    me.materials.append(pm); mi = len(me.materials) - 1
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.flatnonzero(gone)], context="VERTS")
    for side in "RL":
        gone_s, M, o0, near_s, d = GRAFT[side]
        # the fist's wrist set in the cut forearm's open end: on that end's centre, sunk `ins` into it
        rem = out[near_s & ~gone_s]; pr = (rem - o0) @ d
        ring = rem[pr > pr.max() - 0.03].mean(0)
        o1 = ring - d * f("ins", 0.03)
        FIST[side] = FIST[side] + Vector(o1 - o0); o0 = o1
        nv = [bm.verts.new(o0 + M @ p) for p in fv]
        for fc in ff:
            q = [nv[i] for i in fc]
            if side == "L": q = q[::-1]  # mirrored: the faces turned over
            try: bm.faces.new(q).material_index = mi
            except ValueError: pass
    bm.normal_update(); bm.to_mesh(me); me.update()
    for p in me.polygons:
        if p.material_index == mi: p.use_smooth = True

# The staffs through the fists, crossed: each tilted toward the other shoulder, its top leaning back a little;
# the crook in front where they cross. A staff's origin is its foot; the fist grips it `grip` up from there.
for name, side, tilt, grip in (("crosse", "R", f("tilt", 37), f("gc", 0.33)), ("fleau", "L", -f("tilt", 37), f("gf", 0.33))):
    p = bpy.data.objects[name]
    rm = Matrix.Rotation(math.radians(-f("lean", 7)), 3, "X") @ Matrix.Rotation(math.radians(tilt), 3, "Y")
    p.rotation_mode = "QUATERNION"; p.rotation_quaternion = rm.to_quaternion()
    p.location = FIST[side] + Vector(((-1 if side == "R" else 1) * f("gx", 0), f("gy", 0), 0)) - rm @ Vector((0, 0, grip))
    print(name, "foot", [round(v, 3) for v in p.location], "top", [round(v, 3) for v in p.location + rm @ Vector((0, 0, p.dimensions.z))], flush=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=88,
                          export_apply=True, export_attributes=True)
print("->", dst)
