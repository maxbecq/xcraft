"""Athena's spear and shield (athena-armes.py) joined back to her body (athena-prep.py, then athena-cape.py), as on
board B3: the spear upright in her right fist (-x), its butt on the ground, its tip as high as her crest (0.98 of her
height on the board); the shield on her left forearm (+x), 0.8 across (0.23 of her height), its face turned forward
and out. Each stays a node of its own (`lance`, `bouclier`) on its own image, for godrig.ts to hang on an arm.
Prints the fist and the forearm in the game's frame (x, z, -y) for RIGS.athena.
Usage: Blender -b --factory-startup -P athena-assemble.py -- body.glb athena-lance.glb athena-bouclier.glb out.glb"""
import sys, math, json, bpy, numpy as np
from mathutils import Vector, Matrix

body_f, lance_f, bouc_f, dst = sys.argv[sys.argv.index("--") + 1:][:4]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=body_f)
body = bpy.data.objects["corps"]
V = np.array([body.matrix_world @ v.co for v in body.data.vertices])
TOP = max((o.matrix_world @ v.co).z for o in bpy.data.objects if o.type == "MESH" for v in o.data.vertices)  # (the crest's top)
if "_CAPE" in body.data.attributes:  # the cape's sides flare out by the hands: off
    cape = np.zeros(len(V), np.float32); body.data.attributes["_CAPE"].data.foreach_get("value", cape)
    V = V[cape < 0.5]


OPTS = dict(a[2:].split("=", 1) for a in sys.argv if a.startswith("--") and "=" in a)
FLEX = float(OPTS.get("flechi", "0"))  # (v12) the left forearm bent forward at the elbow, degrees
PRISE = OPTS.get("prise")  # (v12) the fist's json (godfist.py --side=left): the shield set on its grip, nothing else done


def hand(side):  # the hand's middle: its lowest 0.14, out beyond the gown, at the arm's end
    h = V[(V[:, 0] * side > 0.5) & (V[:, 2] > 1.3) & (V[:, 2] < 2.4)]
    low = h[h[:, 2] < h[:, 2].min() + 0.14]
    return low.mean(0), h


def place(path, name, M):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    ob = next(o for o in new if o.type == "MESH")
    for o in new:
        if o is not ob: bpy.data.objects.remove(o, do_unlink=True)
    ob.parent = None
    ob.matrix_world = M
    bpy.ops.object.select_all(action="DESELECT"); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ob.name = ob.data.name = name
    return ob


ELBOW = np.array([0.45, 0.05, 2.22])  # (her left elbow, read off the v3 body: just over her bracer's top)
WRIST0 = np.array([0.632, -0.03, 1.875])  # (her left bracer's lower end, read off its gold)
if FLEX and not PRISE:
    # (v12, the user: « Athéna doit mieux tenir son bouclier en le tenant avec le poing et l'avant bras légèrement
    # fléchi vers l'avant. »): her left forearm and hand turned forward about the elbow, blended over its crease
    me = body.data; inv = body.matrix_world.inverted()
    W_ = np.array([body.matrix_world @ v.co for v in me.vertices])
    def mark(n):
        a_ = np.zeros(len(W_), np.float32)
        if n in me.attributes: me.attributes[n].data.foreach_get("value", a_)
        return a_
    sel = (mark("_ARM") > 0.5) & (mark("_CAPE") < 0.5) & (W_[:, 0] > 0.3) & (W_[:, 2] < ELBOW[2] + 0.02)
    w = np.clip((ELBOW[2] + 0.02 - W_[:, 2]) / 0.1, 0, 1) ** 1.5
    a = -np.radians(FLEX) * w
    ry, rz = W_[:, 1] - ELBOW[1], W_[:, 2] - ELBOW[2]
    ny = ELBOW[1] + ry * np.cos(a) - rz * np.sin(a); nz = ELBOW[2] + ry * np.sin(a) + rz * np.cos(a)
    for i in np.nonzero(sel)[0]: me.vertices[int(i)].co = inv @ Vector((W_[i, 0], ny[i], nz[i]))
    me.update()
    t = -np.radians(FLEX); r_ = WRIST0 - ELBOW
    wrist = ELBOW + np.array([r_[0], r_[1] * np.cos(t) - r_[2] * np.sin(t), r_[1] * np.sin(t) + r_[2] * np.cos(t)])
    F_ = (wrist - ELBOW) / np.linalg.norm(wrist - ELBOW)
    up = np.array([0, 0, 1.0]); ax = up - (up @ F_) * F_; ax /= np.linalg.norm(ax)  # (the handle across her fist, thumb up)
    RED = math.radians(float(OPTS.get("redresse", "0")))  # (v14, « redresser un peu le poignet (et le bouclier) »:
    if RED:  # the handle turned toward the upright by RED, the wrist bent back that much, the shield less tipped forward)
        ax = ax * math.cos(RED) + np.cross(np.cross(ax, up), ax) / np.linalg.norm(np.cross(ax, up)) * math.sin(RED)
    TOUR = math.radians(float(OPTS.get("tourne", "0")))  # (v15, « une légère rotation vers l'intérieur »: the fist turned
    if TOUR:  # round the forearm's axis, the handle with it)
        ax = ax * math.cos(TOUR) + np.cross(F_, ax) * math.sin(TOUR); ax /= np.linalg.norm(ax)
    wrist = wrist - F_ * 0.025  # (the fist starts 2.5 cm inside the bracer: no gap at its rim; deeper tears the bracer)
    json.dump({"elbow": ELBOW.round(4).tolist(), "wrist": wrist.round(4).tolist(), "axis": ax.round(4).tolist()},
              open(dst.rsplit(".", 1)[0] + "-bras.json", "w"))
    print("left forearm bent", FLEX, "verts", int(sel.sum()), "wrist", np.round(wrist, 3), "axis", np.round(ax, 3), flush=True)
V = np.array([body.matrix_world @ v.co for v in body.data.vertices])
if "_CAPE" in body.data.attributes:
    cape = np.zeros(len(V), np.float32); body.data.attributes["_CAPE"].data.foreach_get("value", cape)
    V = V[cape < 0.5]
# the spear: 1 long along +z from its butt; upright through the right fist, its butt on the ground
fist, _ = hand(-1)
L = 0.98 * TOP
lance = None if PRISE else place(lance_f, "lance", Matrix.Translation((fist[0], fist[1], 0)) @ Matrix.Scale(L, 4))
# (v9b, fiche §1: her thumb stood up beside the shaft, apart; bent round its front, across from her fingers, in pinch)
lv = np.array([lance.matrix_world @ v.co for v in lance.data.vertices]) if lance else np.zeros((0, 3))
ring_ = lv[np.abs(lv[:, 2] - fist[2] - 0.08) < 0.04]
RS = float(np.median(np.hypot(ring_[:, 0] - fist[0], ring_[:, 1] - fist[1]))) if len(ring_) else 0.03
THUMB = 0.0 if PRISE else float(next((a.split("=")[1] for a in sys.argv if a.startswith("--pouce=")), "60"))
if THUMB:
    me = body.data; inv = body.matrix_world.inverted()
    W_ = np.array([body.matrix_world @ v.co for v in me.vertices])
    dx, dz, dy = W_[:, 0] - fist[0], W_[:, 2], W_[:, 1] - fist[1]
    z0 = fist[2] + 0.03
    th = (dx > RS * 0.3) & (dx < RS + 0.04) & (dz > z0) & (dz < z0 + 0.1) & (dy > -0.07) & (dy < 0.05)
    w = np.clip((dz - z0) / 0.05, 0, 1) ** 1.5
    a = np.radians(THUMB) * w
    px_, pz_ = fist[0] + RS + 0.012, z0
    rx, rz = W_[:, 0] - px_, W_[:, 2] - pz_
    nx = px_ + rx * np.cos(a) - rz * np.sin(a); nz = pz_ + rx * np.sin(a) + rz * np.cos(a)
    ny = W_[:, 1] - 0.05 * np.sqrt(w)  # (in front of the shaft)
    for i in np.nonzero(th)[0]:
        me.vertices[int(i)].co = inv @ Vector((nx[i], ny[i], nz[i]))
    me.update()
    # (bent, its tip folded in creases: smoothed, the copies of a point along the seams moving as one)
    lo = np.array([v.co[:] for v in me.vertices])
    _, grp = np.unique(np.round(lo / 5e-4), axis=0, return_inverse=True); grp = grp.ravel(); G = grp.max() + 1
    gm = np.zeros(G, bool); gm[grp[th & (w > 0.5)]] = True
    ed = np.array([e.vertices[:] for e in me.edges]); ge = grp[ed]; ge = ge[ge[:, 0] != ge[:, 1]]
    gp = np.zeros((G, 3)); np.add.at(gp, grp, lo); gp /= np.bincount(grp, minlength=G)[:, None]
    deg = np.bincount(ge.ravel(), minlength=G).astype(float)
    for _ in range(2):
        acc = np.zeros((G, 3)); np.add.at(acc, ge[:, 0], gp[ge[:, 1]]); np.add.at(acc, ge[:, 1], gp[ge[:, 0]])
        mv = gm & (deg > 0); gp[mv] = 0.5 * gp[mv] + 0.5 * acc[mv] / deg[mv, None]
    for i in np.nonzero(gm[grp])[0]: me.vertices[int(i)].co = Vector(gp[grp[i]])
    me.update()
    print("thumb bent", int(th.sum()), "shaft radius", round(RS, 3), flush=True)
# the shield: 1 across, face to -y; on the left forearm, between the elbow and the hand, in front of it
lh, arm = hand(1)
fore = arm[(arm[:, 2] > lh[2]) & (arm[:, 2] < lh[2] + 0.5)]
fc = fore.mean(0)
D = 0.8
TURN = math.radians(30)  # its face turned out to her left, as the board shows it
c = Vector((fc[0] + 0.06, fc[1] - 0.12, fc[2]))
if PRISE:  # (v12) its back on her fist's grip: a handle across the fist, the shield's face out to her left and forward
    pj = json.load(open(PRISE))
    gp_, Wa = np.array(pj["grip"]), np.array(pj["axis"]) / np.linalg.norm(pj["axis"])
    TF = math.radians(float(OPTS.get("face", "35")))  # (its face forward, turned out to her left by TF)
    n_ = np.array([math.sin(TF), -math.cos(TF), 0.0]); n_ -= (n_ @ Wa) * Wa; n_ /= np.linalg.norm(n_)
    X_ = np.cross(-n_, Wa)
    R3 = Matrix([list(X_), list(-n_), list(Wa)]).transposed()  # (its local x, y (back), z to these)
    GAP = 0.11 * D / 0.8 + 0.07  # (its back, and the fingers' depth round the handle)
    c = Vector(gp_ + n_ * GAP)
    bouc = place(bouc_f, "bouclier", Matrix.Translation(c) @ R3.to_4x4() @ Matrix.Scale(D, 4))
    # the handle: a leather bar through the fist, two posts to the shield's back
    import bmesh
    bm_ = bmesh.new(); HL = 0.16
    for a0, b0, rr in ((gp_ - Wa * HL / 2, gp_ + Wa * HL / 2, 0.022), (gp_ - Wa * HL / 2, gp_ - Wa * HL / 2 + n_ * GAP, 0.018),
                       (gp_ + Wa * HL / 2, gp_ + Wa * HL / 2 + n_ * GAP, 0.018)):
        ax_ = Vector(b0 - a0); ln = ax_.length
        res_ = bmesh.ops.create_cone(bm_, cap_ends=True, segments=12, radius1=rr, radius2=rr, depth=ln)
        rot = ax_.to_track_quat("Z", "Y").to_matrix().to_4x4()
        bmesh.ops.transform(bm_, matrix=Matrix.Translation(Vector((a0 + b0) / 2)) @ rot, verts=res_["verts"])
    hm = bpy.data.meshes.new("anse"); bm_.to_mesh(hm); bm_.free()
    hmat = bpy.data.materials.new("anse"); hmat.use_nodes = True
    hmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.16, 0.08, 0.035, 1)
    hm.materials.append(hmat)
    for p_ in hm.polygons: p_.use_smooth = True
    ho = bpy.data.objects.new("anse", hm); bpy.context.scene.collection.objects.link(ho)
    bpy.ops.object.select_all(action="DESELECT"); ho.select_set(True); bouc.select_set(True)
    bpy.context.view_layer.objects.active = bouc; bpy.ops.object.join()
    print("shield on the grip", np.round(gp_, 3), "face", np.round(n_, 3), flush=True)
    if OPTS.get("poignet"):  # (v13, « une jonction propre entre le brassard et la main ») a wrist of skin from inside
        # the bracer to the fist's base, painted from the fist's nearest skin (its UV, its material)
        pw = json.load(open(OPTS["poignet"])); E_, W0 = np.array(pw["elbow"]), np.array(pw["wrist"])
        F_ = (W0 - E_) / np.linalg.norm(W0 - E_)
        me = body.data; inv = body.matrix_world.inverted()
        Wv = np.array([body.matrix_world @ v.co for v in me.vertices]); r_ = Wv - W0; al_ = r_ @ F_
        rad_ = np.linalg.norm(r_ - np.outer(al_, F_), axis=1)
        uvl = me.uv_layers.active.data; vuv, vmat = {}, {}
        for p_ in me.polygons:
            for li in p_.loop_indices:
                vi = me.loops[li].vertex_index; vuv.setdefault(vi, uvl[li].uv[:]); vmat.setdefault(vi, p_.material_index)
        src = np.flatnonzero((al_ > 0.05) & (al_ < 0.09) & (rad_ < 0.07))  # (the fist's base: skin)
        RW0 = float(OPTS.get("rpoignet", "0.046"))
        src = np.array([j for j in src if int(j) in vuv])
        im_ = next(n.image for n in me.materials[vmat[int(src[0])]].node_tree.nodes if n.type == "TEX_IMAGE" and n.image)
        px_ = np.array(im_.pixels[:]).reshape(im_.size[1], im_.size[0], -1)
        lum = np.array([px_[min(int(vuv[int(j)][1] * im_.size[1]), im_.size[1] - 1) % im_.size[1],
                            min(int(vuv[int(j)][0] * im_.size[0]), im_.size[0] - 1) % im_.size[0], :3].mean() for j in src])
        col = np.array([px_[min(int(vuv[int(j)][1] * im_.size[1]), im_.size[1] - 1) % im_.size[1],
                            min(int(vuv[int(j)][0] * im_.size[0]), im_.size[0] - 1) % im_.size[0], :3] for j in src])
        sk_ = (col[:, 0] > col[:, 1]) & (col[:, 1] > col[:, 2]) & (col[:, 0] > 0.45) & (col[:, 0] - col[:, 2] > 0.2)
        cs = col[sk_] if sk_.sum() >= 5 else col  # (v14: skin only, not the bracer's gold nor the handle's leather)
        J0 = int(src[sk_][np.argsort(cs.mean(1))[int(len(cs) * 0.75)]] if sk_.sum() >= 5 else src[np.argsort(lum)[int(len(lum) * 0.6)]])
        import bmesh
        bm_ = bmesh.new(); bm_.from_mesh(me); uv_ = bm_.loops.layers.uv.active
        A0, A1, RW_ = -0.03, float(OPTS.get("lpoignet", "0.095")), float(OPTS.get("rpoignet", "0.046"))
        res_ = bmesh.ops.create_cone(bm_, cap_ends=False, segments=16, radius1=RW_, radius2=RW_ * float(OPTS.get("fpoignet", "0.85")), depth=A1 - A0)
        rot = Vector(F_).to_track_quat("Z", "Y").to_matrix().to_4x4()
        bmesh.ops.transform(bm_, matrix=inv @ Matrix.Translation(Vector(W0 + F_ * (A0 + A1) / 2)) @ rot, verts=res_["verts"])
        new = set(res_["verts"]); bm_.verts.ensure_lookup_table()
        for f_ in {f for v in new for f in v.link_faces}:
            f_.smooth = True
            f_.material_index = vmat[J0]
            for l_ in f_.loops: l_[uv_].uv = vuv[J0]  # (one texel of her skin: nearest-vertex UVs striped it across seams)
        bm_.to_mesh(me); bm_.free(); me.update()
        print("wrist sleeve", A0, A1, RW_, "from", len(src), "skin verts", flush=True)
else:
    bouc = place(bouc_f, "bouclier", Matrix.Translation(c) @ Matrix.Rotation(TURN, 4, "Z") @ Matrix.Scale(D, 4))
if FLEX and not PRISE and "--sans-bouclier" in sys.argv:
    bpy.data.objects.remove(bouc, do_unlink=True)
if "--mat" in sys.argv:  # (v15, « mettre un rendu mat »: Mint's crest kept a metal/roughness map, the handle a sheen)
    for m_ in bpy.data.materials:
        b_ = m_.node_tree and m_.node_tree.nodes.get("Principled BSDF")
        if not b_: continue
        for k_, v_ in (("Metallic", 0.0), ("Roughness", 1.0)):
            for l_ in list(b_.inputs[k_].links): m_.node_tree.links.remove(l_)
            b_.inputs[k_].default_value = v_
g = lambda p: np.round([p[0], p[2], -p[1]], 3).tolist()
print("height", round(TOP, 3), "spear", round(L, 3), "fist (game x, y, z)", g(fist), "left hand", g(lh), "forearm", g(fc), "shield centre", g(c), flush=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_apply=True, export_attributes=True)
