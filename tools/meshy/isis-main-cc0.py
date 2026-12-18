"""Isis's right hand from a real CC0 hand with a finger skeleton (18/12, the user: « Main CC0 avec squelette, sur la
page à curseurs »), in place of the Meshy hand bent by moving its vertices (v10 to v28).
Source: Blender Studio, Human Base Meshes v1.4.1 (CC0), « Body Female - Realistic », right hand at multires level 1
(xcraft-revues/dieux/frigg/3d-1512/main-libre/main-femme-n1.glb, as frigg-main.py and isis-poing-cc0.py).

construire: the hand rigged and set on Isis's wrist:
- 17 bones: avant_bras (the forearm's stub, never posed: it stays in the cuff), poignet (the palm, its pivot at the
  wrist's crease), three per finger (index, majeur, annulaire, auriculaire: knuckle, middle, last) and three for the
  thumb (its metacarpal from the base of the thumb's mound, then its two joints). Joints from each finger's centreline
  (slices past the web), at a finger's proportions (proximal 49 %, middle 28 %, distal 23 % of knuckle to tip).
- weights: each finger's own skin wholly on its chain, blended over a few millimetres at each joint (linear blend
  skinning: a bent joint never tears); the palm's skin between the knuckles shared by its place across the hand; the
  thumb's mound on the thumb's metacarpal; the wrist blended from the stub to the palm over 2 cm.
- by default (the user, 18/12: « juste une main non modifiée, positionnée dans l'axe de l'avant-bras, et j'ajusterai
  moi-même tout »): the hand as it is, fingers straight, its axis down the cuff's, the wrist's crease at the cuff's
  top, the palm towards the shaft, at Isis's scale (1.9: she is 2.15 times a 1.65 m woman). The line is all zeros.
- --prise: instead, the grip searched (rod across the palm, fingers wrapped, thumb over the index) and the hand fitted
  to v27b's fist about the shaft, the wrist bent back to the cuff by poignet0 (essais 1 to 14 of 18/12).
Written: <dir>/main-cc0.blend (armature « squelette », mesh « main »), <dir>/rig.json (bones, heads, the axes the page
turns them about, poignet0, the starting line, the skin colour).

poser: the .blend posed by a line of options (the page's), the hand baked (Isis's skin from v27b's hand texture, its
lit side, shaded by a soft light among the ankh and the arm), put in v27b in place of the material main_neuve, written
to <out>.glb. --page=<dir>: also the page's main.glb (skinned hand at rest with its bones, the ankh, the arm round it).
Line: --index=mcp,pip,dip,ecart --majeur=.. --annulaire=.. --auriculaire=.. (degrees)
      --pouce=paume,ecart,rot,mcp,ip (degrees; paume/ecart/rot: the metacarpal at the base of the thumb's mound)
      --main_pose=rx,ry,rz,tx,ty,tz (degrees about the world's axes, x towards Isis, z up, R = Rz Ry Rx, pivot at the
      wrist's crease; metres): the whole hand, its forearm stub with it, turned and moved as one, the ankh still
      --poignet=flex,ecart,rot (degrees): the wrist's bend, the palm against the stub
      --ankh=x,y (metres, x towards Isis, y towards her back): the ankh moved across, level
Usage: Blender -b --factory-startup -P isis-main-cc0.py -- construire main-femme-n1.glb isis-v27b.glb <dir> [--prise]
       Blender -b --factory-startup -P isis-main-cc0.py -- poser <dir> isis-v27b.glb <out.glb> "<line>" [--page=<dir>]"""
import sys, json, math, itertools, bpy, bmesh, numpy as np
from mathutils import Matrix, Vector, Quaternion

ARGS = sys.argv[sys.argv.index("--") + 1:]
MODE = ARGS[0]
opt = lambda k, d=None: next((a.split("=", 1)[1] for a in ARGS if a.startswith(f"--{k}=")), d)
SHAFT_R = 0.0225  # the ankh's shaft (x half-width of its slices between the crossbar and its foot)
DOIGTS = ["index", "majeur", "annulaire", "auriculaire"]
BONES = ["avant_bras", "poignet"] + [f"{d}_{i}" for d in DOIGTS for i in (1, 2, 3)] + ["pouce_1", "pouce_2", "pouce_3"]
PARENT = {b: (None if b == "avant_bras" else "avant_bras" if b == "poignet" else "poignet" if b.endswith("_1") else b[:-1] + str(int(b[-1]) - 1)) for b in BONES}


def smooth(x):
    x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)


def rot(axis, ang):
    k = np.asarray(axis, float); k = k / np.linalg.norm(k); c, s = math.cos(ang), math.sin(ang)
    K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + s * K + (1 - c) * K @ K


def pose_rots(rig, pose):
    """pose {bone: [flex, ecart, rot] degrees} -> {bone: 3x3 in the rest world}: R = R(ecart) R(flex) R(rot)."""
    out = {}
    for b in BONES[1:]:
        ax = rig["axes"][b]; f, e, r = (list(pose.get(b, [])) + [0, 0, 0])[:3]
        out[b] = rot(ax["ecart"], math.radians(e)) @ rot(ax["flex"], math.radians(f)) @ rot(ax["rot"], math.radians(r))
    out["poignet"] = out["poignet"] @ np.array(rig.get("poignet0", np.eye(3).tolist()))  # the fitted wrist's bend under it
    return out


def fk(rig, pose, root=(np.eye(3), np.zeros(3))):
    """each bone's world map x -> M x + o (rest world in, posed world out); root: the whole hand's rotation about the
    wrist's crease (the forearm stub with it) and its translation."""
    R = pose_rots(rig, pose); A = {}
    for b in BONES:
        h = np.array(rig["tete"][b])
        if b == "avant_bras":
            M, t = root; wj = np.array(rig["tete"]["poignet"]); A[b] = (M, wj - M @ wj + t); continue
        Mp, op = A[PARENT[b]]; Rj = R[b]
        A[b] = (Mp @ Rj, Mp @ (h - Rj @ h) + op)
    return A


def skin(V, W, A):
    out = np.zeros_like(V)
    for j, b in enumerate(BONES):
        w = W[:, j]
        if w.max() <= 0: continue
        M, o = A[b]; out += w[:, None] * (V @ M.T + o)
    return out


def lire_ligne(rig, ligne):
    o = {}
    for tok in ligne.split():
        if tok.startswith("--") and "=" in tok: k, v = tok[2:].split("=", 1); o[k] = [float(x) for x in v.split(",")]
    pose = {b: list(v) for b, v in rig["pose"].items()}
    for d in DOIGTS:
        if d in o:
            v = (o[d] + [0, 0, 0, 0])[:4]
            pose[f"{d}_1"] = [v[0], v[3], 0]; pose[f"{d}_2"] = [v[1], 0, 0]; pose[f"{d}_3"] = [v[2], 0, 0]
    if "pouce" in o:
        v = (o["pouce"] + [0] * 5)[:5]
        pose["pouce_1"] = [v[1], v[0], v[2]]; pose["pouce_2"] = [v[3], 0, 0]; pose["pouce_3"] = [v[4], 0, 0]
    pose["poignet"] = (o.get("poignet", []) + [0, 0, 0])[:3]
    mp = (o.get("main_pose", []) + [0] * 6)[:6]
    Rm = rot([0, 0, 1], math.radians(mp[2])) @ rot([0, 1, 0], math.radians(mp[1])) @ rot([1, 0, 0], math.radians(mp[0]))
    return pose, (Rm, np.array(mp[3:6]))


def ankh_de(ligne):
    """--ankh=x,y (metres) from a line."""
    for tok in ligne.split():
        if tok.startswith("--ankh="): return ([float(x) for x in tok[7:].split(",")] + [0, 0])[:2]
    return [0, 0]


def ligne_de(pose, mp=(0, 0, 0, 0, 0, 0), ankh=(0, 0)):
    f = lambda v: str(round(float(v), 1)).rstrip("0").rstrip(".") if abs(v) > 1e-9 else "0"
    L = [f"--{d}=" + ",".join(f(x) for x in (pose[f"{d}_1"][0], pose[f"{d}_2"][0], pose[f"{d}_3"][0], pose[f"{d}_1"][1])) for d in DOIGTS]
    p1 = pose["pouce_1"]
    L.append("--pouce=" + ",".join(f(x) for x in (p1[1], p1[0], p1[2], pose["pouce_2"][0], pose["pouce_3"][0])))
    L.append("--poignet=" + ",".join(f(x) for x in (list(pose.get("poignet", [])) + [0, 0, 0])[:3]))
    L.append("--main_pose=" + ",".join(str(round(float(x), 4)) for x in mp))
    L.append("--ankh=" + ",".join(str(round(float(x), 4)) for x in ankh))
    return " ".join(L)


def comps(sel, adj):
    sel = set(np.nonzero(sel)[0].tolist()); seen, out = set(), []
    for s in sel:
        if s in seen: continue
        st, cc = [s], []; seen.add(s)
        while st:
            x = st.pop(); cc.append(x)
            for y in adj[x]:
                if y in sel and y not in seen: seen.add(y); st.append(y)
        out.append(np.array(cc))
    return sorted(out, key=len, reverse=True)


def v27b_parts(path):
    """v27b's hand (the material main_neuve of corps) and the ankh's vertices, world."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    co = bpy.data.objects["corps"]; mi = [m.name for m in co.data.materials].index("main_neuve")
    hv = sorted({v for p in co.data.polygons if p.material_index == mi for v in p.vertices})
    Mw = np.array(co.matrix_world)
    H = np.array([co.data.vertices[i].co[:] for i in hv]) @ Mw[:3, :3].T + Mw[:3, 3]
    an = bpy.data.objects["ankh"]; Ma = np.array(an.matrix_world)
    A = np.array([v.co[:] for v in an.data.vertices]) @ Ma[:3, :3].T + Ma[:3, 3]
    bi = [m.name for m in co.data.materials].index("bracelet")
    B = np.array([co.data.vertices[v].co[:] for p in co.data.polygons if p.material_index == bi for v in p.vertices]) @ Mw[:3, :3].T + Mw[:3, 3]
    cb = B.mean(0); ax_ = np.linalg.svd(B - cb, full_matrices=False)[2][2]
    if ax_[2] < 0: ax_ = -ax_
    d = H - cb; sa = d @ ax_; out = ~((np.abs(sa) < 0.045) & (np.linalg.norm(d - np.outer(sa, ax_), axis=1) < 0.05))
    return H, A, cb, ax_, H[out]


# ---------------------------------------------------------------------------------------------------------------
def construire(src, v27b, out):
    H27, ANK, W27, CUFF_AX, H27o = v27b_parts(v27b); CUFF = W27 + CUFF_AX * float(opt("manchette", 0.02)); PEAU = peau(v27b)
    # the shaft: the ankh's vertices between its foot and its crossbar, round the hand's height
    sh = ANK[(ANK[:, 2] > 2.395) & (ANK[:, 2] < 2.705) & (np.abs(ANK[:, 0] + 0.45) < 0.05) & (np.abs(ANK[:, 1] + 0.02) < 0.05)]
    SC = np.array([(sh[:, 0].min() + sh[:, 0].max()) / 2, (sh[:, 1].min() + sh[:, 1].max()) / 2, 0.0])
    print("CC0 shaft centre", SC.round(4), "radius x", round((sh[:, 0].max() - sh[:, 0].min()) / 2, 4), "y", round((sh[:, 1].max() - sh[:, 1].min()) / 2, 4), flush=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    ob = next(o for o in bpy.context.scene.objects if o.type == "MESH")
    bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    # the wrist's opening closed (it may show above the cuff)
    hole = bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)["faces"]
    bmesh.ops.triangulate(bm, faces=hole)
    bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
    V0 = np.array([v.co[:] for v in bm.verts]); NV = len(V0)
    F = [[v.index for v in f.verts] for f in bm.faces]
    adj = [[e.other_vert(v).index for e in v.link_edges] for v in bm.verts]
    bnd = np.zeros(len(bm.verts), bool)
    for f in hole:
        for v in f.verts: bnd[v.index] = True
    c0 = V0.mean(0)
    ax = np.linalg.svd(V0 - c0, full_matrices=False)[2]
    a = ax[0] * (1 if ((V0[bnd] - c0) @ ax[0]).mean() < 0 else -1)
    t = (V0 - c0) @ a
    WRC = V0[bnd].mean(0)
    tw_ = np.linspace(t.min(), t.max(), 80)
    cut_th = next(x for x in tw_ if len(comps(t > x, adj)) >= 2 and len(comps(t > x, adj)[1]) > 60)
    thumb0 = comps(t > cut_th, adj)[1]
    cut_f = next(x for x in tw_ if len([c for c in comps(t > x, adj) if len(c) > 60]) >= 4)
    fingers = [c for c in comps(t > cut_f, adj) if len(c) > 60][:4]
    n = ax[2] - (ax[2] @ a) * a; n /= np.linalg.norm(n)
    tips = np.mean([V0[f][np.argmax(t[f])] for f in fingers], 0)
    bases = np.mean([V0[f][np.argmin(t[f])] for f in fingers], 0)
    if (tips - bases) @ n < 0: n = -n
    b = np.cross(a, n)
    fb = np.array([(V0[f] @ b).mean() for f in fingers]); order = np.argsort(fb)
    fingers = [fingers[i] for i in order]; fb = fb[order]
    if np.argmin(np.abs(fb - (V0[thumb0] @ b).mean())) != 0: fingers, fb = fingers[::-1], fb[::-1]
    in_thumb = np.zeros(NV, bool); in_thumb[thumb0] = True
    in_f = -np.ones(NV, int)
    for k, f in enumerate(fingers): in_f[f] = k
    # the wrist's cut goes in the bracelet's middle (v27b's hand ends inside it)
    W27p = W27[:2] - SC[:2]
    print("CC0 bracelet centre", W27.round(4), "axis", CUFF_AX.round(3), "hand out of the cuff", len(H27o), "of", len(H27), flush=True)
    print("CC0 verts", NV, "thumb", len(thumb0), "fingers", [len(f) for f in fingers], flush=True)

    # each finger's centreline (slices along it from the web), its joints at a finger's proportions
    tete, J = {}, {}
    for k, f in enumerate(fingers):
        P = V0[f]; fa = np.linalg.svd(P - P.mean(0), full_matrices=False)[2][0]
        if fa @ a < 0: fa = -fa
        s = (P - P.mean(0)) @ fa; s0, s1 = s.min(), s.max(); Lv = s1 - s0
        cl = []
        for u in np.linspace(s0 + 0.002, s1 - 0.003, 24):
            m = np.abs(s - u) < 0.0025
            if m.sum() >= 4: cl.append((u - s0, P[m].mean(0)))
        us = np.array([u for u, _ in cl]); cs = np.array([c for _, c in cl])
        at = lambda u: np.array([np.interp(u, us, cs[:, i]) for i in range(3)])
        d0 = at(0.012) - at(0.002); d0 /= np.linalg.norm(d0)
        web = at(0.0)
        mcp = web - d0 * 0.25 * Lv
        pip, dip = at(0.3625 * Lv), at(0.7125 * Lv)
        tip = P[np.argmax(s)]
        J[k] = [mcp, pip, dip, tip]
        nm = DOIGTS[k]
        tete[f"{nm}_1"], tete[f"{nm}_2"], tete[f"{nm}_3"] = mcp, pip, dip
    # the thumb: its island (past a cut a little below the web), its metacarpal from the base of the thumb's mound
    TP = V0[thumb0]; ta = np.linalg.svd(TP - TP.mean(0), full_matrices=False)[2][0]
    if (TP.mean(0) - c0) @ ta < 0: ta = -ta
    ts = (TP - TP.mean(0)) @ ta; TL = float(ts.max() - ts.min())
    mcpT = TP[np.argsort(ts)[:15]].mean(0)
    cmc = mcpT - ta * float(opt("cmc", 0.045))
    ipT = mcpT + ta * 0.55 * TL; tipT = TP[np.argmax(ts)]
    tete["pouce_1"], tete["pouce_2"], tete["pouce_3"] = cmc, mcpT, ipT
    WJ = WRC + a * float(opt("poignet_a", 0.025))  # the wrist's crease, past the forearm's stub
    tete["avant_bras"], tete["poignet"] = WRC, WJ
    queue = {f"{DOIGTS[k]}_{i + 1}": J[k][i + 1] for k in range(4) for i in range(3)}
    queue.update({"pouce_1": mcpT, "pouce_2": ipT, "pouce_3": tipT, "poignet": J[1][0], "avant_bras": WJ})

    # the axes each bone turns about (rest world): a finger bends about (its way) x (palm normal), spreads about the
    # palm normal; the thumb's metacarpal turns towards the palm about the hand's axis, spreads about the axis across,
    # rolls about itself; its joints bend about (its way) x (towards the little finger's knuckle)
    axes = {k: {"flex": b.tolist(), "ecart": n.tolist(), "rot": a.tolist()} for k in ("avant_bras", "poignet")}
    for bn in BONES[2:]:
        d = queue[bn] - tete[bn]; d /= np.linalg.norm(d)
        if bn.startswith("pouce"):
            if bn == "pouce_1":
                fl, ec = a, b
            else:
                m = J[3][0] - tete[bn]; m -= (m @ d) * d; m /= np.linalg.norm(m)
                fl = np.cross(d, m); ec = m
        else:
            fl = np.cross(d, n); fl /= np.linalg.norm(fl); ec = n
        axes[bn] = {"flex": fl.tolist(), "ecart": ec.tolist(), "rot": d.tolist()}

    # weights
    W = np.zeros((NV, len(BONES))); bi = {bn: i for i, bn in enumerate(BONES)}
    widths = [float(x) for x in opt("plis", "0.02,0.01,0.007").split(",")]
    chain = []
    for k in range(4):
        h = []
        for i in range(3):
            j = J[k][i]; d = J[k][i + 1] - j; d /= np.linalg.norm(d)
            h.append(smooth(((V0 - j) @ d) / widths[i] + 0.5))
        h1, h2, h3 = h
        chain.append(np.stack([1 - h1, h1 * (1 - h2), h1 * h2 * (1 - h3), h1 * h2 * h3], 1))
    vb = V0 @ b; lam = np.zeros((NV, 4))
    for i in range(NV):
        if in_f[i] >= 0: lam[i, in_f[i]] = 1; continue
        x = vb[i]
        if (x - fb[0]) * (fb[-1] - fb[0]) <= 0: lam[i, 0] = 1; continue
        if (x - fb[-1]) * (fb[0] - fb[-1]) <= 0: lam[i, 3] = 1; continue
        for k in range(3):
            if (x - fb[k]) * (x - fb[k + 1]) <= 0:
                r = (x - fb[k]) / (fb[k + 1] - fb[k]); lam[i, k] = 1 - r; lam[i, k + 1] = r; break
    for k in range(4):
        W[:, bi["poignet"]] += lam[:, k] * chain[k][:, 0]
        for i in range(3): W[:, bi[f"{DOIGTS[k]}_{i + 1}"]] += lam[:, k] * chain[k][:, i + 1]
    side = (V0 - c0) @ b * np.sign((TP.mean(0) - c0) @ b)
    side0 = np.sign((TP.mean(0) - c0) @ b) * ((J[0][0] - c0) @ b)
    tw = smooth(((V0 - cmc) @ ta) / float(opt("cmc_rampe", 0.04))) * smooth((side - side0 - 0.002) / 0.012)
    # the index's knuckle and metacarpal stay off the thumb: fade with the distance to that bone
    i0, i1 = J[0][0] - a * float(opt("index_meta", 0.05)), J[0][0] + (J[0][1] - J[0][0]) * 0.25
    u_ = np.clip(((V0 - i0) @ (i1 - i0)) / ((i1 - i0) @ (i1 - i0)), 0, 1)
    di = np.linalg.norm(V0 - (i0 + u_[:, None] * (i1 - i0)), axis=1)
    near_i = smooth((di - float(opt("index_garde", 0.012))) / float(opt("index_fondu", 0.012)))
    print("thumb weight near the index knuckle (<2 cm), before", tw[np.linalg.norm(V0 - J[0][0], axis=1) < 0.02].max().round(3), flush=True)
    tw *= near_i
    tw[in_thumb] = np.maximum(tw[in_thumb], smooth(((V0[in_thumb] - cmc) @ ta) / 0.03))
    tw[in_f >= 0] = 0
    print("thumb weight near the index knuckle (<2 cm), after", tw[np.linalg.norm(V0 - J[0][0], axis=1) < 0.02].max().round(3), flush=True)
    hm = smooth(((V0 - mcpT) @ ((ipT - mcpT) / np.linalg.norm(ipT - mcpT))) / 0.012 + 0.5)
    hi = smooth(((V0 - ipT) @ ((tipT - ipT) / np.linalg.norm(tipT - ipT))) / 0.008 + 0.5)
    W *= (1 - tw)[:, None]
    W[:, bi["pouce_1"]] = tw * (1 - hm); W[:, bi["pouce_2"]] = tw * hm * (1 - hi); W[:, bi["pouce_3"]] = tw * hm * hi
    hw = smooth(((V0 - WJ) @ a) / float(opt("poignet_pli", 0.02)) + 0.5)  # the wrist: the stub stays in the cuff
    W *= hw[:, None]; W[:, bi["avant_bras"]] = 1 - hw
    W /= W.sum(1, keepdims=True)

    rig = {"os": BONES, "parent": PARENT, "tete": {k: np.asarray(v).tolist() for k, v in tete.items()},
           "queue": {k: np.asarray(v).tolist() for k, v in queue.items()}, "axes": axes, "pose": {}}

    # --- the grip: the rod across the palm under the knuckles (isis-poing-cc0.py)
    kl = J[3][0] - J[0][0]; kl -= (kl @ a) * a; kl /= np.linalg.norm(kl)
    nn = n - (n @ kl) * kl; nn -= (nn @ a) * a; nn /= np.linalg.norm(nn)
    S_SCALE = float(opt("echelle", 1.9))
    # by default (18/12, the user: « juste une main non modifiée, positionnée dans l'axe de l'avant-bras, et j'ajusterai
    # moi-même tout, la pliure des doigts, y compris le degré de casse du poignet »): the hand as it is, fingers straight,
    # its axis down the cuff's, the wrist's crease at the cuff's top, the palm turned towards the shaft. --prise: the
    # grip searched and fitted to v27b (essais 1 to 14 of 18/12)
    MC = np.mean([J[k][0] for k in range(4)], 0)
    pose = {bn: [0, 0, 0] for bn in BONES[2:]}; Vp = V0; s_ = S_SCALE; C = WJ
    top = W27 + CUFF_AX * float(opt("sortie", 0.045))
    tosh = np.array([SC[0], SC[1], top[2]]) - top; tosh -= (tosh @ CUFF_AX) * CUFF_AX; tosh /= np.linalg.norm(tosh)
    Rg = np.stack([CUFF_AX, tosh, np.cross(CUFF_AX, tosh)], 1) @ np.stack([a, n, np.cross(a, n)], 1).T
    ORIG = top
    for it in range(4 if opt("prise") else 0):
        RR = SHAFT_R / S_SCALE + 0.0006
        palm_skin = np.percentile((V0[(t > cut_f - 0.05) & (t < cut_f) & ~in_thumb] - c0) @ nn, 92)
        MC = np.mean([J[k][0] for k in range(4)], 0)
        # the rod in the palm at the fingers' base: the knuckles' middle a rod's radius plus the palm's pad from its axis
        # as close as the palm lets it (its pad pressed 5 mm onto the rod, hidden inside the fist): no vertex of the palm itself (wholly on its bone) within the rod
        palm = V0[(W[:, bi["poignet"]] > 0.5) & ~in_thumb & (np.abs((V0 - MC) @ a) < float(opt("paume_bande", 0.02)))]
        for x in np.arange(0.0, 0.08, 0.0005):
            C = MC + nn * x + a * float(opt("rod_a", -0.015))
            dd = np.linalg.norm((palm - C) - np.outer((palm - C) @ kl, kl), axis=1)
            if dd.min() > RR + float(opt("jeu", -0.005)): break
        print("CC0 rod from the knuckles' middle", round(x, 4), flush=True)
        dist_rod = lambda P: np.linalg.norm((P - C) - np.outer((P - C) @ kl, kl), axis=1)
        pose = {bn: [0, 0, 0] for bn in BONES[2:]}
        # fingers drawn together: each spread about the palm normal towards the middle way
        fmid = np.mean([J[k][1] - J[k][0] for k in range(4)], 0); fmid -= (fmid @ n) * n; fmid /= np.linalg.norm(fmid)
        for k in range(4):
            fp = J[k][1] - J[k][0]; fp -= (fp @ n) * n; fp /= np.linalg.norm(fp)
            pose[f"{DOIGTS[k]}_1"][1] = float(np.clip(math.degrees(math.atan2(np.cross(fp, fmid) @ n, fp @ fmid)) * float(opt("serre", 1.0)), -10, 10))
        grid = np.arange(0, 116, 5)
        HT = [float(x) for x in opt("demi_epaisseurs", "0.0085,0.0075,0.0065").split(",")]
        for k in range(4):
            nm = DOIGTS[k]; cols = [bi[f"{nm}_{i}"] for i in (1, 2, 3)]
            sel = W[:, cols].sum(1) > 0.02; P = V0[sel]; Ws = W[sel]
            d1 = (J[k][1] - J[k][0]) / np.linalg.norm(J[k][1] - J[k][0])
            seg = [Ws[:, c] > 0.5 for c in cols]; own_ = (Ws[:, cols].sum(1) > 0.5) & ((P - J[k][0]) @ d1 > float(opt("base_libre", 0.02)))
            # the finger's centreline (its joints, the middles between them, its tip), each point carried by its bone:
            # wrapped on the rod at the rod's radius plus the finger's half thickness
            jp = J[k]; pts = [(f"{nm}_1", (jp[0] + jp[1]) / 2, HT[0]), (f"{nm}_2", jp[1], HT[1]), (f"{nm}_2", (jp[1] + jp[2]) / 2, HT[1]),
                              (f"{nm}_3", jp[2], HT[2]), (f"{nm}_3", (jp[2] + jp[3]) / 2, HT[2]), (f"{nm}_3", jp[3] - (jp[3] - jp[2]) / np.linalg.norm(jp[3] - jp[2]) * 0.006, HT[2])]
            best = None
            for angs in itertools.product(grid[:19], grid, grid[:19]):
                for i in range(3): pose[f"{nm}_{i + 1}"][0] = float(angs[i])
                A_ = fk(rig, pose); Q = skin(P, Ws, A_); d = dist_rod(Q)
                cl_ = np.array([A_[bn_][0] @ x + A_[bn_][1] for bn_, x, _ in pts]); ht = np.array([h_ for _, _, h_ in pts])
                # wrapped tight: the finger's own skin drawn onto the rod, hardly into it
                do = d[own_]; cost = np.mean(np.clip(do - RR, 0, None)) + float(opt("dur", 30000)) * np.mean(np.clip(RR - do, 0, None) ** 2) + 0.2 * np.mean(np.clip(RR + ht - dist_rod(cl_), 0, None))
                if best is None or cost < best[0]: best = (cost, angs)
            for i in range(3): pose[f"{nm}_{i + 1}"][0] = float(best[1][i])
            print("CC0 grip", nm, best[1], "cost", round(best[0] * 1e6, 2), flush=True)
            Qb = skin(P, Ws, fk(rig, pose)); db = dist_rod(Qb); pen = own_ & (db < RR - 0.0005)
            print("   pen", int(pen.sum()), "of", int(own_.sum()), "depth mm", round(float((RR - db[pen]).max() * 1000) if pen.any() else 0, 1),
                  "along mm", np.round(np.percentile((P[pen] - J[k][0]) @ d1, [0, 50, 100]) * 1000) if pen.any() else "", "in finger island", int((in_f[np.nonzero(sel)[0][pen]] == k).sum()), flush=True)
        # the thumb: tip over the index's middle phalanx, off the rod and off the fingers
        A = fk(rig, pose); Vp = skin(V0, W, A)
        idx = np.nonzero(W[:, bi["index_2"]] > 0.5)[0]
        top = idx[np.argsort(-((Vp[idx] - C) @ nn))[:30]]
        pm = Vp[top].mean(0); out_ = pm - C; out_ -= (out_ @ kl) * kl; out_ /= np.linalg.norm(out_)
        # the thumb over the index's middle phalanx, on the rod's top side (v26: the thumb round the shaft above the index)
        Ai = fk(rig, pose); mid2 = sum(Ai["index_2"][0] @ np.array(tete[x]) + Ai["index_2"][1] for x in ("index_2", "index_3")) / 2
        target = mid2 - kl * float(opt("pouce_haut", 0.016)) + out_ * float(opt("pouce_ecart", 0.0))
        tsel = W[:, [bi["pouce_1"], bi["pouce_2"], bi["pouce_3"]]].sum(1) > 0.02
        fsel = (in_f >= 0)
        Fs = Vp[fsel][:: max(1, fsel.sum() // 400)]
        P = V0[tsel]; Ws = W[tsel]; tipi = np.argmin(np.linalg.norm(P - tipT, axis=1))
        def tcost(x):
            al, be, ro, ga, de = x
            pose["pouce_1"] = [be, al, ro]; pose["pouce_2"] = [ga, 0, 0]; pose["pouce_3"] = [de, 0, 0]
            Q = skin(P, Ws, fk(rig, pose)); d = dist_rod(Q)
            th = Q[Ws[:, bi["pouce_2"]] + Ws[:, bi["pouce_3"]] > 0.5][::3]
            df = np.sqrt(((th[:, None, :] - Fs[None]) ** 2).sum(2)).min(1)
            return 10 * np.sum((Q[tipi] - target) ** 2) + 30 * np.sum(np.clip(RR - d, 0, None) ** 2) + 30 * np.sum(np.clip(0.005 - df, 0, None) ** 2)
        lo_, hi_ = np.array([-150, -150, -90, -10, -10]), np.array([150, 150, 90, 90, 90])
        rng = np.random.default_rng(1)
        best = min(((tcost(x), x) for x in rng.uniform(lo_, hi_, (2500, 5))), key=lambda z: z[0])
        for step in (10, 5, 2):
            for _ in range(3):
                for i in range(5):
                    for sg in (-1, 1):
                        x = best[1].copy(); x[i] = np.clip(x[i] + sg * step, lo_[i], hi_[i]); c_ = tcost(x)
                        if c_ < best[0]: best = (c_, x)
        al, be, ro, ga, de = [float(v) for v in best[1]]
        pose["pouce_1"] = [be, al, ro]; pose["pouce_2"] = [ga, 0, 0]; pose["pouce_3"] = [de, 0, 0]
        print("CC0 thumb", np.round(best[1]), "tip off target mm", round(float(np.sqrt(best[0] / 10)) * 1000, 1), "cost", round(best[0] * 1e6, 2), flush=True)

        # --- set on Isis: rod -> shaft (thumb up: the index's end of the rod up, as v26); the scale, the turn about
        # the shaft and the height fitted to v27b's fist (its part out of the cuff), the wrist's crease near the cuff
        up = -kl
        Ra = np.array(Vector(up.tolist()).rotation_difference(Vector((0, 0, 1))).to_matrix())
        Vp = skin(V0, W, fk(rig, pose))
        keep = ((V0 - WJ) @ a) > 0.01
        Ps = Vp[keep][:: max(1, keep.sum() // 350)]
        Hs = H27o[:: max(1, len(H27o) // 900)]
        best = None
        for s_ in [S_SCALE]:  # the scale: Isis is 2.15 times a woman of 1.65 m; 1.9 gives v27b's fist its size
            for ph in np.radians(np.arange(0, 360, 5)):
                Rg = rot([0, 0, 1], ph) @ Ra
                X0 = s_ * (Ps - C) @ Rg.T + [SC[0], SC[1], 0]; wj = s_ * Rg @ (WJ - C) + [SC[0], SC[1], 0]
                dz = np.median(Hs[:, 2]) - np.median(X0[:, 2])
                for hz in np.arange(dz - 0.05, dz + 0.051, 0.005):
                    D2 = ((X0[:, None, :] + [0, 0, hz] - Hs[None]) ** 2).sum(2)
                    cst = np.sqrt(D2.min(1)).mean() + np.sqrt(D2.min(0)).mean() + float(opt("poids_manchette", 0.2)) * np.linalg.norm(wj + [0, 0, hz] - CUFF)
                    if best is None or cst < best[0]: best = (cst, s_, ph, hz)
        cst, s_, ph, hz = best
        Rg = rot([0, 0, 1], ph) @ Ra; ORIG = np.array([SC[0], SC[1], hz])
        print("CC0 set", it, "cost mm", round(cst * 1000, 1), "scale", round(s_, 3), "turn", round(math.degrees(ph)), "rod height", round(hz, 3),
              "crease to cuff mm", round(float(np.linalg.norm(s_ * Rg @ (WJ - C) + [SC[0], SC[1], hz] - CUFF)) * 1000, 1), flush=True)
        if abs(s_ - S_SCALE) < 0.06: break
        S_SCALE = s_
    T = lambda X: s_ * (np.asarray(X) - C) @ Rg.T + ORIG
    # the rest: everything turned about the wrist's crease so the forearm's stub lies down the cuff; the palm's bone
    # turned back by poignet0 (the wrist bent), so the hand is where it was fitted
    WJw = T(WJ); us = Rg @ (-a); uc = -CUFF_AX
    Qw = np.array(Vector(uc.tolist()).rotation_difference(Vector(us.tolist())).to_matrix())
    T2 = lambda X: (T(X) - WJw) @ Qw + WJw  # Qw^-1 about the crease
    print("CC0 wrist bent", round(math.degrees(math.acos(np.clip(us @ uc, -1, 1)))), "deg", flush=True)
    Vw = T2(V0)
    rig["tete"] = {k: T2(v).tolist() for k, v in tete.items()}
    rig["queue"] = {k: T2(v).tolist() for k, v in queue.items()}
    rig["axes"] = {k: {kk: (Qw.T @ Rg @ np.array(vv)).tolist() for kk, vv in ax_.items()} for k, ax_ in axes.items()}
    rig["poignet0"] = Qw.tolist()
    rig["pose"] = {k: [round(x, 2) for x in v] for k, v in pose.items()}
    # the starting line: the hand at rest where the user set it against the sleeve (page, 18/12 08:40)
    rig["ligne"] = ligne_de(rig["pose"], [float(x) for x in opt("depart", "-25,-46.5,90,-0.021,-0.027,-0.014").split(",")])
    rig["peau"] = [round(float(x), 4) for x in PEAU]; rig["echelle"] = s_; rig["arbre"] = {"centre": T(C).tolist()}
    rig["reperes"] = {"centre": T(MC).tolist(), "vers_le_manche": (Rg @ n).tolist(), "vers_isis": [1, 0, 0], "haut": [0, 0, 1],
                      "manchette": {"centre": W27.tolist(), "axe": CUFF_AX.tolist()}}
    print("CC0 line", rig["ligne"], flush=True)

    # --- the Blender scene: the rest mesh (Isis's world), its own UVs, the armature, the weights
    for i, v in enumerate(bm.verts): v.co = Vector(Vw[i].tolist())
    me = bpy.data.meshes.new("main"); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    bpy.data.objects.remove(ob)
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    main = bpy.data.objects.new("main", me); bpy.context.collection.objects.link(main)
    bpy.context.view_layer.objects.active = main; main.select_set(True)
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.01)
    bpy.ops.object.mode_set(mode="OBJECT")
    arm = bpy.data.armatures.new("squelette"); ao = bpy.data.objects.new("squelette", arm)
    bpy.context.collection.objects.link(ao); bpy.context.view_layer.objects.active = ao
    bpy.ops.object.mode_set(mode="EDIT")
    for bn in BONES:
        eb = arm.edit_bones.new(bn); eb.head = rig["tete"][bn]; eb.tail = rig["queue"][bn]
        eb.align_roll(Vector(rig["axes"][bn]["ecart"]))
        if PARENT[bn]: eb.parent = arm.edit_bones[PARENT[bn]]
    bpy.ops.object.mode_set(mode="OBJECT")
    for j, bn in enumerate(BONES):
        g = main.vertex_groups.new(name=bn)
        for i in np.nonzero(W[:, j] > 1e-4)[0]: g.add([int(i)], float(W[i, j]), "REPLACE")
    main.parent = ao
    md = main.modifiers.new("squelette", "ARMATURE"); md.object = ao; md.use_deform_preserve_volume = False
    rig["triangles"] = len(F)
    json.dump(rig, open(f"{out}/rig.json", "w"), indent=1)
    appliquer(ao, rig, *lire_ligne(rig, rig["ligne"]))
    # check: Blender's armature against this script's skinning
    dg = bpy.context.evaluated_depsgraph_get(); ev = main.evaluated_get(dg)
    Vb = np.array([v.co[:] for v in ev.data.vertices]); Vs = skin(Vw, W, fk(rig, rig["pose"], lire_ligne(rig, rig["ligne"])[1]))
    print("CC0 hand back where fitted, max mm", round(float(np.abs(Vs - T(Vp)).max()) * 1000, 3), flush=True)
    print("CC0 blender vs numpy skinning, max mm", round(float(np.abs(Vb - Vs).max()) * 1000, 3), flush=True)
    bpy.ops.wm.save_as_mainfile(filepath=f"{out}/main-cc0.blend")
    print("CC0 OK", out)


def appliquer(ao, rig, pose, root):
    """the pose onto Blender's pose bones: each rotation, given in the rest world, turned into the bone's own frame."""
    R = pose_rots(rig, pose)
    for bn in BONES:
        pb = ao.pose.bones[bn]; pb.rotation_mode = "QUATERNION"
        B = np.array(ao.data.bones[bn].matrix_local)[:3, :3]
        if bn == "avant_bras":  # the whole hand about the wrist's crease (the root bone turns about its own head)
            Rm, tr = root; h = np.array(rig["tete"][bn]); wj = np.array(rig["tete"]["poignet"])
            pb.rotation_quaternion = Matrix((B.T @ Rm @ B).tolist()).to_quaternion()
            pb.location = Vector((B.T @ ((np.eye(3) - Rm) @ (wj - h) + tr)).tolist())
        else:
            pb.rotation_quaternion = Matrix((B.T @ R[bn] @ B).tolist()).to_quaternion(); pb.location = (0, 0, 0)
    bpy.context.view_layer.update()


# ---------------------------------------------------------------------------------------------------------------
def peau(v27b):
    """Isis's skin from v27b's hand texture over its faces: its lit side (the paint as on the body)."""
    co = bpy.data.objects["corps"]; mats = [m.name for m in co.data.materials]; mi = mats.index("main_neuve")
    m = co.data.materials[mi]
    img = next(n.image for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and "main" in n.image.name)
    w, h = img.size; px = np.array(img.pixels[:]).reshape(h, w, 4)
    uv = co.data.uv_layers.active.data
    U = np.array([uv[li].uv[:] for p in co.data.polygons if p.material_index == mi for li in p.loop_indices])
    c = px[np.clip((U[:, 1] % 1 * h).astype(int), 0, h - 1), np.clip((U[:, 0] % 1 * w).astype(int), 0, w - 1), :3]
    lum = c @ [0.3, 0.59, 0.11]
    print("CC0 v27b hand texture luminance p25/50/75/90", np.round(np.percentile(lum, [25, 50, 75, 90]), 3), flush=True)
    # the lit side as painted (the median falls in the texture's dark folds): the texels round the given percentile
    q = float(opt("peau_pct", 85)); sel = np.abs(lum - np.percentile(lum, q)) < 0.03
    return np.median(c[sel], 0)


def raccord(me, V_rest, rig, pose, root, co):
    """the wrist into the bracelet, the hand as posed: the stub turned and moved onto the bracelet's axis, the turn
    fading out up the palm (gone before the thumb), then the part inside the bracelet fitted to its inner wall."""
    from mathutils.bvhtree import BVHTree
    mc = rig["reperes"]["manchette"]; C, A = np.array(mc["centre"]), np.array(mc["axe"]); A = A / np.linalg.norm(A)
    wj, wr = np.array(rig["tete"]["poignet"]), np.array(rig["tete"]["avant_bras"]); ar = (wj - wr) / np.linalg.norm(wj - wr)
    M, o = fk(rig, pose, root)["avant_bras"]
    P = M @ wj + o; u = M @ ar  # the posed crease and the stub's way (towards the hand)
    h_e = float(opt("raccord_h", 0.035)); Pt = C + A * h_e  # where the crease goes: on the bracelet's axis, at its lip
    Q = Vector(u.tolist()).rotation_difference(Vector(A.tolist()))
    print("CC0 raccord: stub off the bracelet's axis mm", round(float(np.linalg.norm((P - C) - ((P - C) @ A) * A)) * 1000, 1),
          "turn deg", round(math.degrees(Q.angle), 1), flush=True)
    L = float(opt("raccord_l", 0.1)); s_ = (V_rest - wj) @ ar
    g = 1 - smooth(s_ / L)  # 1 at the crease and down the stub, 0 past L up the palm
    V = np.array([v.co[:] for v in me.vertices]); V_pose = V.copy(); I = Quaternion()
    for i in np.nonzero(g > 1e-4)[0]:
        R = np.array(I.slerp(Q, float(g[i])).to_matrix())
        V[i] = R @ (V[i] - P) + P + g[i] * (Pt - P)
    # inside the bracelet: each point pushed along its ray from the axis to just within the inner wall
    bi = [m.name for m in co.data.materials].index("bracelet"); Mc = np.array(co.matrix_world)
    BV = np.array([v.co[:] for v in co.data.vertices]) @ Mc[:3, :3].T + Mc[:3, 3]
    polys = [list(p.vertices) for p in co.data.polygons if p.material_index == bi]
    tree = BVHTree.FromPolygons([Vector(x) for x in BV.tolist()], polys)
    # the wrist's girth brought down to the bracelet's (evenly, about its axis) so the fit below squeezes no folds
    k = 1.0
    if opt("serrage"):  # off by default: the fit alone looked the same (essais j11, j13 of 18/12)
        hh_ = (V - C) @ A; R_ = np.linalg.norm((V - C) - np.outer(hh_, A), axis=1)
        Hm = float(((BV[sorted({v for p in polys for v in p})] - C) @ A).max())
        sel = (g > 0.5) & (hh_ > Hm - 0.03) & (hh_ < Hm)
        walls = []
        for i in np.nonzero(sel)[0]:
            d = V[i] - C; rv = d - hh_[i] * A
            hit = tree.ray_cast(Vector((C + hh_[i] * A).tolist()), Vector((rv / np.linalg.norm(rv)).tolist()), 0.2)
            if hit[0] is not None: walls.append(float(np.linalg.norm(np.array(hit[0][:]) - (C + hh_[i] * A))))
        if walls and sel.any(): k = float(np.clip((np.mean(walls) - 0.004) / R_[sel].mean(), 0.6, 1.0))
        q = g ** 2 * (k - 1) + 1
        V = C + np.outer(hh_, A) + ((V - C) - np.outer(hh_, A)) * q[:, None]
    print("CC0 raccord: wrist girth to the bracelet's, x", round(k, 3), flush=True)
    # the wall's radius along each point's ray, narrowed by the lip (it rolls inwards): the smallest from its height
    # up to the lip's top, so the skin passes under the lip; above the lip, back to the hand's own over 1.5 cm
    d_ = BV[sorted({v for p in polys for v in p})] - C; H_lip = float((d_ @ A).max()) + 0.002
    jeu = float(opt("raccord_jeu", 0.004)); fond = float(opt("raccord_fond", 0.03)); n_fit = 0; tenu = np.zeros(len(V)); paroi = np.zeros(len(V))
    for i in range(len(V)):
        d = V[i] - C; h = d @ A; rv = d - h * A; r = np.linalg.norm(rv)
        gw = smooth((g[i] - float(opt("raccord_g0", 0.05))) / 0.4)  # only the wrist: the palm stays the hand's own
        if h > H_lip + fond or r < 1e-6 or gw <= 0: continue
        # the lip's top differs with the way (the bracelet's top is not level): this way's wall from 2 cm under the point
        e = rv / r; hs = []
        for hh in np.arange(h - 0.02, H_lip, 0.002):
            hit = tree.ray_cast(Vector((C + hh * A).tolist()), Vector(e.tolist()), 0.2)
            if hit[0] is not None: hs.append((hh, float(np.linalg.norm(np.array(hit[0][:]) - (C + hh * A)))))
        if not hs: continue
        top = max(x for x, _ in hs)
        rw = min(x for hh, x in hs if hh >= min(h, top - 0.004))  # the narrowest wall from here (or the lip) upwards
        w = gw * (1 - smooth((h - top - 0.005) / fond))  # on the wall up to just over this way's lip, back to the hand's own above
        V[i] = C + h * A + e * (r + w * (rw - jeu - r)); n_fit += 1; tenu[i] = w; paroi[i] = rw - jeu
    # the move smoothed (not the shape: the hand's own relief stays) where it is free, so the wrist does not crease
    nb = [[] for _ in V]
    for e_ in me.edges: a_, b_ = e_.vertices; nb[a_].append(b_); nb[b_].append(a_)
    # the points held on the wall smoothed too, then put back on it along their new ray (the lip's edge without teeth)
    libre = (g > 1e-3) * np.maximum(1 - tenu, float(opt("raccord_glisse", 0.5)) * (tenu > 0)); D = V - V_pose
    for _ in range(int(opt("raccord_lisse", 12))):
        Dm = np.array([D[n].mean(0) if n else D[i] for i, n in enumerate(nb)])
        D = D + (0.5 * libre)[:, None] * (Dm - D)
    V = V_pose + D
    for i in np.nonzero(tenu > 0)[0]:
        d = V[i] - C; h = d @ A; rv = d - h * A; r = np.linalg.norm(rv)
        if r > 1e-6: V[i] = C + h * A + rv / r * (r + tenu[i] * (paroi[i] - r))
    for v, x in zip(me.vertices, V): v.co = x.tolist()
    me.update()
    print("CC0 raccord: points fitted to the bracelet", n_fit, flush=True)
    if opt("raccord_diag"):  # the points still through the wall: below the lip's top, between its inner and outer faces
        for i in range(len(V)):
            d = V[i] - C; h = d @ A; rv = d - h * A; r = np.linalg.norm(rv)
            if h > H_lip or r < 1e-6: continue
            hit = tree.ray_cast(Vector((C + h * A).tolist()), Vector((rv / r).tolist()), 0.2)
            if hit[0] is None and r < 0.1: print("CC0 nohit: h %.3f r %.3f g %.2f" % (h, r, g[i]), flush=True)
            if hit[0] is not None and np.linalg.norm(np.array(hit[0][:]) - (C + h * A)) < r - 0.0005 and r < 0.1:
                print("CC0 through: h %.3f r %.3f wall %.3f g %.2f s %.3f" % (h, r, np.linalg.norm(np.array(hit[0][:]) - (C + h * A)), g[i], s_[i]), flush=True)


def raccord_bande(me, co, rig):
    """the hand as posed, but what crosses the bracelet's wall below its lip pulled just inside it, and the skin's last
    1.5 cm over the lip eased in: only the band at the bracelet moves (the user's note on cc0-v3, 18/12)."""
    from mathutils.bvhtree import BVHTree
    mc = rig["reperes"]["manchette"]; C, A = np.array(mc["centre"]), np.array(mc["axe"]); A = A / np.linalg.norm(A)
    bi = [m.name for m in co.data.materials].index("bracelet"); Mc = np.array(co.matrix_world)
    BV = np.array([v.co[:] for v in co.data.vertices]) @ Mc[:3, :3].T + Mc[:3, 3]
    polys = [list(p.vertices) for p in co.data.polygons if p.material_index == bi]
    tree = BVHTree.FromPolygons([Vector(x) for x in BV.tolist()], polys)
    H_lip = float(((BV[sorted({v for p in polys for v in p})] - C) @ A).max()) + 0.002
    jeu = float(opt("raccord_jeu", 0.004)); fond = float(opt("raccord_fond", 0.015)); bande = float(opt("raccord_bande", 0.02))
    V = np.array([v.co[:] for v in me.vertices]); n = 0
    for i in range(len(V)):
        d = V[i] - C; h = d @ A; rv = d - h * A; r = np.linalg.norm(rv)
        if h > H_lip + fond or r < 1e-6: continue
        e = rv / r; hs = []
        for hh in np.arange(h - 0.02, H_lip, 0.002):
            o = C + hh * A; hit = tree.ray_cast(Vector(o.tolist()), Vector(e.tolist()), 0.2)
            if hit[0] is not None: hs.append((hh, float(np.linalg.norm(np.array(hit[0][:]) - o))))
        if not hs: continue
        top = max(x for x, _ in hs); rw = min(x for hh, x in hs if hh >= min(h, top - 0.004)) - jeu
        if r <= rw or r > rw + jeu + bande: continue  # inside already, or a part of the hand away from the bracelet
        w = 1 - smooth((h - top) / fond)  # pulled in fully below this way's lip, eased out above it
        V[i] = C + h * A + e * (r + w * (rw - r)); n += 1
    for v, x in zip(me.vertices, V): v.co = x.tolist()
    me.update()
    print("CC0 raccord bande: points pulled inside the bracelet", n, flush=True)


def fond_manchette(co, rig, hand, col):
    """a skin-coloured floor slid into the bracelet, under its lip, so the gap beside the wrist (the hand's base is off
    the bracelet's axis) shows skin from above: its rim on the inner wall, 1.2 cm under the lip's top along each way;
    its colour the baked hand's own at the wrist (the median of its texels inside the bracelet)."""
    from mathutils.bvhtree import BVHTree
    mc = rig["reperes"]["manchette"]; C, A = np.array(mc["centre"]), np.array(mc["axe"]); A = A / np.linalg.norm(A)
    bi = [m.name for m in co.data.materials].index("bracelet"); Mc = np.array(co.matrix_world)
    BV = np.array([v.co[:] for v in co.data.vertices]) @ Mc[:3, :3].T + Mc[:3, 3]
    polys = [list(p.vertices) for p in co.data.polygons if p.material_index == bi]
    tree = BVHTree.FromPolygons([Vector(x) for x in BV.tolist()], polys)
    hb = (BV[sorted({v for p in polys for v in p})] - C) @ A; h_bas, H_lip = float(hb.min()), float(hb.max())
    e1 = np.cross(A, [0, 0, 1.0]); e1 /= np.linalg.norm(e1); e2 = np.cross(A, e1)
    sous = float(opt("fond_sous", 0.012)); N = 64; rim = []
    for k in range(N):
        t = 2 * math.pi * k / N; e = math.cos(t) * e1 + math.sin(t) * e2; top = None
        for hh in np.arange(h_bas + 0.005, H_lip + 0.002, 0.002):  # this way's lip: the highest height the wall is hit
            if tree.ray_cast(Vector((C + hh * A).tolist()), Vector(e.tolist()), 0.2)[0] is not None: top = hh
        hd = (top if top is not None else H_lip) - sous; o = C + hd * A
        hit = tree.ray_cast(Vector(o.tolist()), Vector(e.tolist()), 0.2)
        rw = float(np.linalg.norm(np.array(hit[0][:]) - o)) if hit[0] is not None else 0.03
        rim.append(o + e * (rw - 0.001))
    rim = np.array(rim); cen = C + A * float(np.mean((rim - C) @ A))
    me = bpy.data.meshes.new("fond_manchette")
    me.from_pydata([cen.tolist()] + rim.tolist(), [], [(0, 1 + k, 1 + (k + 1) % N) for k in range(N)])
    for poly in me.polygons:  # facing up the bracelet (towards the hand)
        if np.array(poly.normal[:]) @ A < 0: poly.flip()
    me.update()
    # the colour: the baked hand's texels where its points lie inside the bracelet
    uv = hand.data.uv_layers.active.data; HV = np.array([v.co[:] for v in hand.data.vertices]); SZ = col.shape[0]
    inside = ((HV - C) @ A < H_lip) & (np.linalg.norm((HV - C) - np.outer((HV - C) @ A, A), axis=1) < 0.06)
    px = [col[min(int(uv[li].uv[1] % 1 * SZ), SZ - 1), min(int(uv[li].uv[0] % 1 * SZ), SZ - 1)]
          for p in hand.data.polygons for li, vi in zip(p.loop_indices, p.vertices) if inside[vi]]
    rgb = np.median(np.array(px), 0) if px else col.reshape(-1, 3).mean(0)
    rgb = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)  # the texture's sRGB, the socket's linear
    mat = bpy.data.materials.new("fond_manchette"); mat.use_nodes = True
    b = mat.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*rgb.tolist(), 1); b.inputs["Roughness"].default_value = 0.6
    me.materials.append(mat)
    ob = bpy.data.objects.new("fond_manchette", me); bpy.context.collection.objects.link(ob)
    print("CC0 fond: colour", np.round(rgb, 3), "rim under the lip, height", np.round((rim - C) @ A, 3).min(), np.round((rim - C) @ A, 3).max(), flush=True)


def poser(d, v27b, dst, ligne):
    rig = json.load(open(f"{d}/rig.json"))
    pose, root = lire_ligne(rig, ligne)
    bpy.ops.wm.open_mainfile(filepath=f"{d}/main-cc0.blend")
    ao, main = bpy.data.objects["squelette"], bpy.data.objects["main"]
    if opt("page"):  # the page's file: skinned hand at rest, the ankh, the arm round the hand
        page(rig, ao, main, v27b, opt("page"))
        bpy.ops.wm.open_mainfile(filepath=f"{d}/main-cc0.blend")
        ao, main = bpy.data.objects["squelette"], bpy.data.objects["main"]
    appliquer(ao, rig, pose, root)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(main.evaluated_get(dg))
    me.transform(main.matrix_world)
    Mm = np.array(main.matrix_world); V_rest = np.array([v.co[:] for v in main.data.vertices]) @ Mm[:3, :3].T + Mm[:3, 3]
    hand = bpy.data.objects.new("main_cc0", me)
    # Isis's model round it
    bpy.data.objects.remove(main); bpy.data.objects.remove(ao)
    bpy.ops.import_scene.gltf(filepath=v27b)
    ak = bpy.data.objects["ankh"]; dx, dy = ankh_de(ligne)
    ak.matrix_world = Matrix.Translation((dx, dy, 0)) @ ak.matrix_world  # --ankh: the ankh moved across, level
    bpy.context.collection.objects.link(hand)
    co = bpy.data.objects["corps"]; skin_rgb = peau(v27b)
    mi = [m.name for m in co.data.materials].index("main_neuve")
    bm = bmesh.new(); bm.from_mesh(co.data)
    # v27b's old wrist (its body's paint past the bracelet's lower part) goes with its hand: it stuck out round the cuff
    mc = rig["reperes"]["manchette"]; cc, ca = np.array(mc["centre"]), np.array(mc["axe"]); ca /= np.linalg.norm(ca)
    Mc = np.array(co.matrix_world); h0 = float(opt("coupe_bras", -0.03))
    def poignet27(f):
        p = Mc[:3, :3] @ np.array(f.calc_center_median()[:]) + Mc[:3, 3] - cc; h = p @ ca
        return h0 < h < 0.15 and np.linalg.norm(p - h * ca) < 0.075 and co.data.materials[f.material_index].name != "bracelet"
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index == mi or poignet27(f)], context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(co.data); bm.free()
    # the junction: by default only the band at the bracelet (the hand as posed); --raccord=axe turned the wrist into it
    if opt("raccord", "bande") == "axe": raccord(me, V_rest, rig, pose, root, co)
    elif opt("raccord", "bande") == "bande": raccord_bande(me, co, rig)
    for i in reversed(range(len(co.data.materials))):
        if co.data.materials[i].name == "main_neuve": co.data.materials.pop(index=i)
    # the bake: the light on the hand among the ankh and the arm (shadows, occlusion), then skin x (0.5 + 0.575 light)
    SZ = int(opt("taille", 1024))
    sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.samples = int(opt("ech", 96)); sc.cycles.device = "CPU"
    img = bpy.data.images.new("isis_main_cc0", SZ, SZ)
    mat = bpy.data.materials.new("main_cc0"); mat.use_nodes = True; nt = mat.node_tree
    tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = img; nt.nodes.active = tex
    hand.data.materials.clear(); hand.data.materials.append(mat)
    for o in bpy.data.objects: o.select_set(False)
    hand.select_set(True); bpy.context.view_layer.objects.active = hand
    sc.render.bake.margin = 8
    # the light painted in, as on the body: a soft sky and a sun from above, in front, on her right; diffuse light only
    w = bpy.data.worlds.new("ciel"); sc.world = w; w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 0.6
    sun = bpy.data.objects.new("soleil", bpy.data.lights.new("soleil", "SUN")); sc.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(40), 0, math.radians(-35)); sun.data.energy = 2.5; sun.data.angle = math.radians(20)
    sc.render.bake.use_pass_direct = sc.render.bake.use_pass_indirect = True; sc.render.bake.use_pass_color = False
    bpy.ops.object.bake(type="DIFFUSE")
    L = np.array(img.pixels[:]).reshape(SZ, SZ, 4)[:, :, 0]; L = L / max(np.percentile(L[L > 0], 95), 1e-6)
    k = float(opt("ombre", 0.5))
    col = np.clip(skin_rgb[None, None, :] * (1 - k + k * 1.15 * L[:, :, None]), 0, 1)
    img.pixels[:] = np.concatenate([col, np.ones((SZ, SZ, 1))], 2).ravel().tolist()
    img.filepath_raw = dst[:-4] + "-peau.png"; img.file_format = "PNG"; img.save()
    bsdf = nt.nodes["Principled BSDF"]; nt.links.new(tex.outputs[0], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.6
    if not opt("sans_fond"): fond_manchette(co, rig, hand, col)
    for o in bpy.data.objects: o.select_set(o.type == "MESH")
    bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", use_selection=True)
    print("CC0 skin", np.round(skin_rgb, 3), "triangles", sum(len(p.vertices) - 2 for p in hand.data.polygons), "->", dst, flush=True)


def page(rig, ao, main, v27b, pdir):
    """main.glb for the page: the skinned hand in rest pose (its bones), the ankh, v27b's body within 0.2 of the hand
    and its sleeve (the forearm below the bracelet, 0.3 down its axis)."""
    keep = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=v27b)
    new = [o for o in bpy.data.objects if o not in keep]
    co = bpy.data.objects["corps"]; mi = [m.name for m in co.data.materials].index("main_neuve")
    cen = np.array(rig["reperes"]["centre"])
    bm = bmesh.new(); bm.from_mesh(co.data); bm.transform(co.matrix_world)
    mc = rig["reperes"]["manchette"]; cc, ca = np.array(mc["centre"]), np.array(mc["axe"])

    def garde(f):
        p = np.array(f.calc_center_median()[:]); h = (p - cc) @ ca
        return np.linalg.norm(p - cen) < 0.2 or (-0.3 < h < 0.03 and np.linalg.norm(p - cc - h * ca) < 0.1)
    far = [f for f in bm.faces if f.material_index == mi or not garde(f)]
    bmesh.ops.delete(bm, geom=far, context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    co.matrix_world = Matrix.Identity(4); bm.to_mesh(co.data); bm.free(); co.name = "bras"
    for o in new:
        if o.name not in ("bras", "ankh") and o.type == "MESH": bpy.data.objects.remove(o)
    mat = bpy.data.materials.new("peau"); mat.use_nodes = True
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.8, 0.55, 0.45, 1)
    main.data.materials.clear(); main.data.materials.append(mat)
    for o in bpy.data.objects: o.select_set(o.name in ("bras", "ankh", "main", "squelette"))
    bpy.ops.export_scene.gltf(filepath=f"{pdir}/main.glb", export_format="GLB", use_selection=True, export_skins=True,
                              export_animations=False, export_def_bones=False, export_yup=True)
    print("CC0 page ->", f"{pdir}/main.glb", flush=True)


if MODE == "construire":
    construire(*ARGS[1:4])
elif MODE == "poser":
    poser(*ARGS[1:5])
