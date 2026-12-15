"""Osiris C with his arms crossed as on board C (the user, 15/12: « fais en sorte qu'il tienne ses bras et ses accessoires
croisés comme sur l'image 2D »): upper arms down at his sides, elbows out, forearms in front of him, fists before the belt,
the crook in his right fist (-x) rising to his left shoulder, the flail in his left fist rising to his right one, the crook
in front where they cross. The Meshy body has no rig: each arm gets a chain of bones (upper arm, forearm, hand, fingers)
weighted along the arm's own axis, posed (law of cosines, elbow out), the fingers curled shut, blended on the mesh.
Usage: Blender -b --factory-startup -P osirispose.py -- osiriscorps-out.glb out.glb [name=value ...]
The v5 stills (15/12), fists from the Blender Studio pack: wy=-0.34 wz=1.70 lean=3 wx=0.16 dy=0.03 bk=0.04 kn=0.45 flip=1 cut=0.05 ins=0.03 hs=1.25 gc=0.22 gf=0.22
The v6 stills (15/12), fingers rolled round the staff Seth-style, thumb opposite: the v5 ones and fz=0.7 fth=1.6
kc=-0.12 ths=1.6 thr=0.2 cl=0.04 (no fist vertex inside a staff)
The v7 stills (15/12), the gods' common fist (godfist.py, Odin v7's) instead of a built one: the v5 pose with
wx=0.16 wz=1.62 (the wrist bends 3 and 8 degrees off Odin's) mains=0 cut=0.04 gw=0.16, which prints each arm's
godfist arguments; then godfist.py --side=right ... --radius=0.024, godfist_arm.py L, godfist.py --side=left ...
--radius=0.021 (both --hand=0.24 --colour=0.365,0.463,0.224 --object=corps), godfist_trim.py with no trim
(TRIM_AL=-1, sink gw-cut: its skin disc closes each cuff), the staffs set on each grip along its axis.
The v8 stills (15/12), the wrists made over (the user on v7: « pas bien reliés aux avant bras »): as v7 but cut=0.16
(the forearm cut where the fist's wrist begins, the old open cuff with it) and godfist_cuff.py in godfist_trim.py's
place: a closed gold cuff over each join.
The v9 stills (15/12), the forearms straight (the user on v8: « les avant-bras soient droits ... les redresser entre le
coude et la main »): the forearm turns rigidly (Rf carries W-E exactly onto W2-E2, it used to miss by 7-11 cm and the
twist to the hand bent it back), as v8 with twf=0; godfist's --elbow/--wrist come from the posed forearm's own ring
centroids. axe.py renders each forearm square to its axis, side and top.
The v10 stills (15/12), the v9 model and godfist_veines.py (its defaults): the fists' skin cleaned, the face's gold
veins drawn on them."""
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


def build_fist(rs):
    """The Blender Studio primitive male right hand (Human Base Meshes v1.4.1, CC0), closed round a staff of radius
    rs (in hand lengths) as Seth's hand is (tools/meshy/sethouas-grip.mjs): past the knuckles each finger rolls round a
    rod lying across the palm, by as much as it lies along the finger, so the fingers wrap the rod and never cross it;
    the thumb rolls round it the other way, from the wrist's side, its tip over the index's: a pinch. Returned in the hand
    frame (X wrist to fingertips, Y the palm's side, Z = X x Y, wrist at 0, length 1), with the rod's centre (the staff
    runs along Z through it)."""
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
    Y = nz(ev - X * (ev @ X)) * f("hflip", 1)  # checked on stills: the palm's side
    Bf = np.stack([X, Y, np.cross(X, Y)])
    P = {n: (np.array([v.co[:] for v in BM[n].verts]) - wrist) @ Bf.T / Lh for n in names}
    O = {n: (np.array(obs[n].matrix_world.translation) - wrist) @ Bf.T / Lh for n in names}
    # the wrist's centre on the forearm's axis
    wr = P["hand"][P["hand"][:, 0] < 0.08].mean(0)
    for n in names: P[n][:, 1:] -= wr[1:]; O[n][1:] -= wr[1:]
    fingers = names[1:5]
    for n in fingers:  # as thick as his
        o = O[n]; a = nz(P[n][np.argmax(np.linalg.norm(P[n] - o, axis=1))] - o); u = (P[n] - o) @ a
        P[n] = o + np.outer(u, a) + ((P[n] - o) - np.outer(u, a)) * f("fth", 1.45)
    zc = float(np.mean([O[n][2] for n in fingers]))  # drawn together side by side, no gaps between them
    for n in fingers:
        dz = (O[n][2] - zc) * (f("fz", 0.8) - 1); P[n][:, 2] += dz; O[n][2] += dz
    K0 = float(np.mean([O[n][0] for n in fingers]))  # the knuckles' line
    K = K0 + f("kc", 0.0)  # where the fingers start to bend: kc < 0 puts the staff back into the palm
    # the rod's centre: the fingers' own thickness plus the staff's radius off their middle line, palm side, so they
    # close on it tightly
    root = np.concatenate([P[n][(P[n][:, 0] > K0) & (P[n][:, 0] < K0 + 0.1)] for n in fingers])
    fr = float(np.median([np.ptp(P[n][(P[n][:, 0] > K0) & (P[n][:, 0] < K0 + 0.1)][:, 1]) for n in fingers])) / 2
    C = np.array([K, float(np.median(root[:, 1])) + rs + fr + f("cl", 0.0), 0.0])  # cl: room between rod and palm
    # the curl: N the back of the hand (-Y), D the fingers' way (X); angle th = length past the knuckles / RM
    RM = (rs + fr) * f("rm", 0.7)  # tighter than the fingers' middle line: they close round about 270 degrees
    for n in fingers:
        V_ = P[n]; m = V_[:, 0] > K
        # each finger's tip stops at thmax: a long finger rolls more slowly, none closes into a ring
        th = (V_[m, 0] - K) / max(RM, (V_[m, 0].max() - K) / math.radians(f("thmax", 250))); r = C[1] - V_[m, 1]
        V_[m, 0] = K + r * np.sin(th); V_[m, 1] = C[1] - r * np.cos(th)
    # the thumb: past its base it rolls round the rod the other way, from the wrist's side round the palm's side to
    # the fingertips, outside them, its tip over the index; its width along the rod kept
    T_ = P["thumb"]; tb = O["thumb"]
    ta = nz(T_[np.argmax(np.linalg.norm(T_ - tb, axis=1))] - tb)
    tl = nz(np.array([0, 0, 1.0]) - ta * ta[2])
    sv = (T_ - tb) @ ta; lv = (T_ - tb) @ tl; hv = -(T_[:, 1] - tb[1])
    phi0 = math.atan2(tb[0] - K, C[1] - tb[1]); r0 = math.hypot(tb[0] - K, C[1] - tb[1])
    TL = float(sv.max()); thr = f("thr", 0.0) or (rs + 3 * fr); zi = O["finger_index"][2]
    for i in np.flatnonzero(sv > 0):
        k = min(1, sv[i] / TL); wt = min(1, sv[i] / f("thb", 0.08)); bl = wt * wt * (3 - 2 * wt)
        Rr = r0 + (thr - r0) * k; ph = phi0 - sv[i] / Rr * f("ths", 1.6)
        z = tb[2] + (zi + f("tz", 0.0) - tb[2]) * k + lv[i]
        q = np.array([K + (Rr + hv[i]) * math.sin(ph), C[1] - (Rr + hv[i]) * math.cos(ph), z])
        T_[i] = T_[i] * (1 - bl) + q * bl
    print("in the rod:", {n: int((np.hypot(P[n][:, 0] - C[0], P[n][:, 1] - C[1]) < rs).sum()) for n in names}, flush=True)
    verts, faces = [], []
    for n in names:
        base = len(verts); verts += P[n].tolist()
        faces += [[base + v.index for v in fc.verts] for fc in BM[n].faces]
    for o in obs.values(): bpy.data.objects.remove(o)
    print("fist rod", np.round(C, 3), "rs", round(rs, 3), "finger r", round(fr, 3), "knuckles", round(K, 3), flush=True)
    return np.array(verts), faces, C


HL = float(np.linalg.norm(np.array(J["R"][4]) - np.array(J["R"][2]))) * f("hs", 1.0)  # the fist's length
FISTMESH = build_fist(f("staff", 0.027) / HL) if A.get("mains", "1") == "1" else None
GRAFT = {}


# Weights: along each arm's polyline, a vertex near it (beyond the torso) belongs to the segment it projects on,
# blended across each joint; the rest stays.
R = 0.2
out = V.copy(); total = np.zeros(len(V))
moved = np.zeros_like(V)
FIST = {}; MARK = {}; FORE = {}; RING = {}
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
    Rf = frame(W2 - E2, h1) @ frame(W - E, h0).T  # rigid: carries W-E exactly onto W2-E2 (v9)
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
    # for godfist (mains=0): this arm's forearm end and hand marked, and the wrist where the gold cuff ends
    MARK[side] = near & (best_s > cum[2] - f("cut", 0.025))  # what godfist cuts: the hand (and, cut=gw, the cuff)
    FORE[side] = near & (best_s > cum[1])  # the forearm, for godfist_cuff.py's measures
    RING[side] = (near & (best_d < 0.09), best_s.copy(), cum.copy(), E2, W2 - d * f("gw", 0.07), g)
    print(side, "posed elbow", E2.round(3), "wrist", W2.round(3), "knuckles", K2.round(3), "tips", T2.round(3), flush=True)
out = moved + V * (1 - total)[:, None]
# godfist's arguments, from the posed forearm itself: its line through the middles of two of its rings (near the
# elbow, at the cut), not the joints' polyline, which need not run down the mesh's middle
for side, (nr, bs, cm, E2, Wg, g) in RING.items():
    ring = lambda s0: out[nr & (np.abs(bs - s0) < 0.012)].mean(0)
    cw, ce = ring(cm[2] - f("gw", 0.07)), ring(cm[1] + 0.06)
    dm = nz(cw - ce)
    print(side, "godfist --elbow=" + ",".join(f"{v:.3f}" for v in cw - dm * np.linalg.norm(Wg - E2)),
          "--wrist=" + ",".join(f"{v:.3f}" for v in cw), "--axis=" + ",".join(f"{v:.3f}" for v in g),
          "(polyline wrist off by", round(float(np.linalg.norm(cw - Wg)), 3), ")", flush=True)
me.vertices.foreach_set("co", out.ravel()); me.update()
if FISTMESH is None:  # godfist cuts only what `_arm` marks: one arm at a time (godfist_arm.py copies _armL to it)
    for side in "RL":
        me.attributes.new("_arm" + side, "FLOAT", "POINT").data.foreach_set("value", MARK[side].astype(np.float32))
        me.attributes.new("_fore" + side, "FLOAT", "POINT").data.foreach_set("value", FORE[side].astype(np.float32))
    me.attributes.new("_arm", "FLOAT", "POINT").data.foreach_set("value", MARK["R"].astype(np.float32))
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
        GRAFT[side] = GRAFT[side] + ([list(v.co) for v in nv],)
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
    if FISTMESH is not None:  # check: the fist's vertices against the staff's axis
        gg = np.array(rm @ Vector((0, 0, 1))); c0 = np.array(FIST[side]); FV = np.array(GRAFT[side][5])
        dd = FV - c0; dl = np.linalg.norm(dd - np.outer(dd @ gg, gg), axis=1); near_ = np.abs(dd @ gg) < 0.12
        print(name, "fist to staff axis: min", round(float(dl[near_].min()), 4), "staff r", f("staff", 0.027),
              "within r", int((dl[near_] < f("staff", 0.027)).sum()), flush=True)
    print(name, "foot", [round(v, 3) for v in p.location], "top", [round(v, 3) for v in p.location + rm @ Vector((0, 0, p.dimensions.z))], flush=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=88,
                          export_apply=True, export_attributes=True)
print("->", dst)
