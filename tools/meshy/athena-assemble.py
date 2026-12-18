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
    def base_img(m_):  # (the image on its base colour: not the first one, its glow's, black)
        l_ = m_.node_tree.nodes["Principled BSDF"].inputs["Base Color"].links
        return l_[0].from_node.image if l_ and l_[0].from_node.type == "TEX_IMAGE" else None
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
        im_ = base_img(me.materials[vmat[int(src[0])]])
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
        if "--mainnette" in sys.argv:  # (v18, « nettoyer les taches sur le dos de la main »: Meshy's smudges and patches
            # on the fist_f; its skin painted with the sleeve's one texel, its form left to the light)
            uvm = me.uv_layers.active.data; P2 = np.array([body.matrix_world @ v.co for v in me.vertices]) - W0
            a2 = P2 @ F_; d2 = np.linalg.norm(P2, axis=1); cache2 = {}; fist_f = []
            sl_uv = tuple(round(x, 6) for x in vuv[J0])
            for p_ in me.polygons:
                vs_ = list(p_.vertices)
                if not (a2[vs_].min() > -0.035 and d2[vs_].max() < 0.22): continue
                im3 = base_img(me.materials[p_.material_index])
                if im3 is None: continue
                if im3.name not in cache2: cache2[im3.name] = np.array(im3.pixels[:]).reshape(im3.size[1], im3.size[0], -1)
                a3 = cache2[im3.name]
                c3 = np.mean([a3[min(int(uvm[li].uv[1] * im3.size[1]), im3.size[1] - 1) % im3.size[1],
                                 min(int(uvm[li].uv[0] * im3.size[0]), im3.size[0] - 1) % im3.size[0], :3] for li in p_.loop_indices], 0)
                if not (c3[0] > c3[1] > c3[2] and c3[2] > 0.22 * c3[0]): continue  # (skin, its shadows too: not her gold (b < 0.2 r), not the leather)
                fist_f.append((p_.index, c3, p_.loop_indices[0]))
            # its tone: the fist_f's own (the sleeve's darker texel made it brown)
            cs3 = np.array([f[1] for f in fist_f]); lu3 = cs3.mean(1)
            print("fist tones", [np.round(cs3[np.argsort(lu3)[int(len(lu3) * q)]], 2).tolist() for q in (0.1, 0.3, 0.5, 0.7, 0.9, 0.99)], flush=True)
            med = cs3[np.argsort(lu3)[int(len(lu3) * 0.8)]]  # (a light tone: lit, the median read brown beside her right hand)
            best = (9.0, None, None)  # (a texel inside a patch of that tone: on an island's edge the texture's
            # mipmaps blended it with its dark surroundings, and at the game's distance it read brown)
            blur = {}
            def boxed(nm_, a3, R=10):
                if nm_ not in blur:
                    c_ = np.cumsum(np.cumsum(np.pad(a3[..., :3], ((1, 0), (1, 0), (0, 0))), 0), 1)
                    h_, w_ = a3.shape[:2]; y0, y1 = np.clip(np.arange(h_) - R, 0, h_), np.clip(np.arange(h_) + R + 1, 0, h_)
                    x0, x1 = np.clip(np.arange(w_) - R, 0, w_), np.clip(np.arange(w_) + R + 1, 0, w_)
                    sm = c_[y1][:, x1] - c_[y0][:, x1] - c_[y1][:, x0] + c_[y0][:, x0]
                    blur[nm_] = sm / ((y1 - y0)[:, None, None] * (x1 - x0)[None, :, None])
                return blur[nm_]
            for fi_, _c, _l in fist_f:
                p_ = me.polygons[fi_]; im3 = base_img(me.materials[p_.material_index]); a3 = cache2[im3.name]
                b3 = boxed(im3.name, a3)
                for li in p_.loop_indices:
                    u_, v_ = uvm[li].uv
                    yy, xx = min(int(v_ * im3.size[1]), im3.size[1] - 1) % im3.size[1], min(int(u_ * im3.size[0]), im3.size[0] - 1) % im3.size[0]
                    e3 = float(np.linalg.norm(b3[yy, xx] - med) + np.linalg.norm(a3[yy, xx, :3] - med))
                    if e3 < best[0]: best = (e3, p_.material_index, (u_, v_))
            mat3, uv3 = best[1], best[2]
            nm = 0
            for p_ in me.polygons:
                is_sl = all(tuple(round(x, 6) for x in uvm[li].uv) == sl_uv for li in p_.loop_indices)
                if p_.index in {f[0] for f in fist_f} or is_sl:
                    p_.material_index = mat3
                    for li in p_.loop_indices: uvm[li].uv = uv3
                    nm += 1
            print("fist and sleeve tone", np.round(cs3[np.argmin(np.linalg.norm(cs3 - med, axis=1))], 3), flush=True)
            me.update(); print("fist repainted one skin", nm, "faces", flush=True)
        # (v16, « faire faire le tour complet du poignet à la bordure du brassard »: Meshy's bracer rim stopped short
        # round her wrist; a ring of its gold all round at its lower edge)
        gold = []; uvl = me.uv_layers.active.data  # (anew: the sleeve's to_mesh)
        for p_ in me.polygons:
            for li in p_.loop_indices:
                vi = me.loops[li].vertex_index
                if vi < len(al_) and -0.12 < al_[vi] < 0.06 and rad_[vi] < 0.12: gold.append((vi, li, p_.material_index))
        gc = []
        for vi, li, mi_ in gold:
            img_ = base_img(me.materials[mi_])
            if img_ is None: continue
            gc.append((vi, li, mi_, img_))
        cache = {}
        def texel(img_, u, v):
            if img_.name not in cache: cache[img_.name] = np.array(img_.pixels[:]).reshape(img_.size[1], img_.size[0], -1)
            a_ = cache[img_.name]; return a_[min(int(v * img_.size[1]), img_.size[1] - 1) % img_.size[1], min(int(u * img_.size[0]), img_.size[0] - 1) % img_.size[0], :3]
        G_ = [(vi, li, mi_, texel(img_, *uvl[li].uv)) for vi, li, mi_, img_ in gc]
        G_ = [g for g in G_ if g[3][0] > 0.5 and g[3][1] > 0.45 * g[3][0] and g[3][2] < 0.2 * g[3][0]]  # (gold, not skin: its blue near none)
        gv = np.array(sorted({g[0] for g in G_}))
        RIM = float(np.percentile(al_[gv], 97))  # (its lower edge, along the forearm)
        RR = float(np.median(rad_[gv[al_[gv] > RIM - 0.02]]))
        gcol = np.array([g[3] for g in G_]); gm_ = np.median(gcol, 0)
        g0 = G_[int(np.argmin(np.linalg.norm(gcol - gm_, axis=1)))]
        RT = float(OPTS.get("rbord", "0.004"))  # (its thickness out from the bracer; along the forearm a band LB wide)
        LB = float(OPTS.get("lbord", "0.014"))
        bm_ = bmesh.new(); bm_.from_mesh(me); uv_ = bm_.loops.layers.uv.active
        SEG, RING = 48, 10
        e1 = np.cross(F_, [0, 0, 1.0]); e1 /= np.linalg.norm(e1); e2 = np.cross(F_, e1)
        # (v16b: the bracer's opening is tilted and not round; its lip read sector by sector, so the band is that lip
        # itself, flush to it and in its plane, not a round ring floating ahead of it)
        from mathutils.bvhtree import BVHTree
        bm_.faces.ensure_lookup_table(); bvh_ = BVHTree.FromBMesh(bm_); mw_ = body.matrix_world; i3 = inv.to_3x3()
        AS = np.linspace(-math.pi, math.pi, SEG, endpoint=False); ALS = np.linspace(-0.12, 0.03, 76)
        edge, rads = np.full(SEG, np.nan), np.full(SEG, np.nan)
        for i, a in enumerate(AS):  # (rays in from outside the forearm: where its cloth (gold, b < 0.3 r) still is)
            d_ = math.cos(a) * e1 + math.sin(a) * e2; hits = []
            for t in ALS:
                o_, dl_ = inv @ Vector(W0 + F_ * t + 0.16 * d_), (i3 @ Vector(-d_)).normalized()
                for _k in range(6):  # (through whatever is outside it first: her robe, her side)
                    loc, _n, fi, _d = bvh_.ray_cast(o_, dl_)
                    if loc is None: break
                    q = np.array(mw_ @ loc) - W0; rq = np.linalg.norm(q - (q @ F_) * F_)
                    if rq < 0.03: break
                    f_ = bm_.faces[fi]; l_ = min(f_.loops, key=lambda l: (l.vert.co - loc).length)
                    img_ = base_img(me.materials[f_.material_index])
                    c_ = texel(img_, *l_[uv_].uv) if img_ else np.ones(3)
                    if 0.042 < rq < 0.11 and c_[2] < 0.3 * c_[0]: hits.append((t, rq)); break
                    if rq < 0.11 and c_[0] > c_[1] > c_[2]: break  # (her skin: the sleeve, the fist)
                    o_ = loc + dl_ * 1e-4
            if hits: edge[i] = hits[-1][0]; rads[i] = float(np.median([h[1] for h in hits[-3:]]))
        ok = ~np.isnan(edge); ok &= ~(edge < np.nanmedian(edge) - 0.02)  # (a sector that saw only her upper forearm)
        for arr in (edge, rads):  # (sectors with no gold: between their neighbours, round the circle)
            arr[~ok] = np.interp(AS[~ok], AS[ok], arr[ok], period=2 * math.pi)
            arr[:] = np.median([np.roll(arr, k) for k in (-2, -1, 0, 1, 2)], 0)  # (a lone sector off: its neighbours')
            for _ in range(2): arr[:] = (np.roll(arr, 1) + 2 * arr + np.roll(arr, -1)) / 4
        M_ = np.stack([np.ones(SEG), np.cos(AS), np.sin(AS)], 1)  # (its opening is one plane: the lip fitted to it)
        edge = M_ @ np.linalg.lstsq(M_[ok], edge[ok], rcond=None)[0]
        print("bracer lip from", int(ok.sum()), "of", SEG, "sectors, along", np.round([edge.min(), edge.max()], 3),
              "radius", np.round([rads.min(), rads.max()], 3), flush=True)
        RIM, RR = float(edge.mean()), float(rads.mean())
        pl_ = np.linalg.lstsq(M_[ok], M_[ok] @ np.linalg.lstsq(M_[ok], edge[ok], rcond=None)[0], rcond=None)[0]
        bm_.verts.ensure_lookup_table(); nfl = 0
        for vi in np.flatnonzero((al_ > -0.06) & (al_ < 0.03) & (rad_ > 0.042) & (rad_ < 0.11)):
            if int(vi) not in vuv or int(vi) >= len(bm_.verts): continue
            im2 = base_img(me.materials[vmat[int(vi)]]); c_ = texel(im2, *vuv[int(vi)]) if im2 else np.ones(3)
            if not c_[2] < 0.3 * c_[0]: continue
            a_ = math.atan2(r_[vi] @ e2, r_[vi] @ e1); lim = pl_[0] + pl_[1] * math.cos(a_) + pl_[2] * math.sin(a_) - 0.001
            if al_[vi] > lim:  # (Meshy's flap past her bracer's opening: back to it, under the rim)
                bm_.verts[int(vi)].co = inv @ Vector(Wv[vi] - F_ * (al_[vi] - lim)); nfl += 1
        print("bracer flap points back to its opening", nfl, flush=True)
        rec = float(OPTS.get("reculbord", "-0.002"))  # (negative: just over the lip)
        FB = float(OPTS.get("fbord", "0"))  # (v17, « une large bande, comme la main côté droit »: a wide cuff over the
        # wrist from the bracer's lip, flaring by FB at its front, closing most of the gap to the hand)
        if "--pardessus" in sys.argv:  # (v18, « petite encoche en triangle »: the back of her hand came out through
            # the cuff's front edge; the cuff widened, sector by sector, over whatever is under it, smoothly)
            bm_.verts.ensure_lookup_table()
            Q_ = np.array([mw_ @ v.co for v in bm_.verts]) - W0; aq = Q_ @ F_
            fr = np.array([edge[i] - rec for i in range(SEG)])
            rq_ = np.linalg.norm(Q_ - np.outer(aq, F_), axis=1); angq = np.arctan2(Q_ @ e2, Q_ @ e1)
            need_ = rads.copy()
            for i, a in enumerate(AS):
                k = (np.abs((angq - a + math.pi) % (2 * math.pi) - math.pi) < 1.5 * math.pi / SEG) & (aq > fr[i] - LB) & (aq < fr[i] + 0.004) & (rq_ < 0.12)
                if k.any(): need_[i] = max(rads[i], float(rq_[k].max()) + 0.002 - FB * 0.5)
            grow = need_ - rads
            grow = np.max([np.roll(grow, k) for k in (-2, -1, 0, 1, 2)], 0)
            for _ in range(3): grow = (np.roll(grow, 1) + 2 * grow + np.roll(grow, -1)) / 4
            grow = np.maximum(grow, need_ - rads)
            print("cuff widened over her hand, max", round(float(grow.max()), 4), "in", int((grow > 0.001).sum()), "sectors", flush=True)
            rads = rads + grow
        ring = [[bm_.verts.new(Vector(inv @ Vector(W0 + F_ * (edge[i] - rec - LB / 2 + LB / 2 * math.sin(b))
                                                   + (rads[i] + 0.001 + RT * (1 + math.cos(b)) / 2 + FB * (1 + math.sin(b)) / 2)
                                                   * (math.cos(a) * e1 + math.sin(a) * e2))))
                 for b in np.linspace(0, 2 * math.pi, RING, endpoint=False)] for i, a in enumerate(AS)]
        for i in range(SEG):
            for j in range(RING):
                f_ = bm_.faces.new((ring[i][j], ring[(i + 1) % SEG][j], ring[(i + 1) % SEG][(j + 1) % RING], ring[i][(j + 1) % RING]))
                f_.smooth = True; f_.material_index = g0[2]
                for l_ in f_.loops: l_[uv_].uv = uvl[g0[1]].uv[:]
        bmesh.ops.recalc_face_normals(bm_, faces=list({f for r_ in ring for v_ in r_ for f in v_.link_faces}))
        bm_.normal_update(); bm_.to_mesh(me); bm_.free(); me.update()
        print("bracer rim ring at", round(RIM, 3), "radius", round(RR, 3), "from", len(gv), "gold verts", np.round(g0[3], 2), flush=True)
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
