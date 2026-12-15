"""Odin E2 (the user, 14/12) made for the game by Thor's way (methode-thor.md, the user 15/12: « textures et effets au
maximum peints », accessories modelled apart): Meshy t2.5 smart topology (20 000 faces) and meshy-n1 2K texture from
a face view drawn without cape nor spear (xcraft-revues/dieux/odin-3d-1512/vues/face.png), then:
- welded, fitted to TOP high with the feet on the ground, the torso on x = 0 and y = 0;
- matte, painted: no metal, roughness 1, no normal map, Meshy's photographic sheens smoothed into painted masses;
- the colours put back to the board's, by rank of brightness within each kind of texel (the pale skin and beard, the
  navy, the gold, the brown leather), so Meshy's shading stays; the table measured on the face view itself (written
  beside the output as board-lut.json);
- the gold's shine painted in (lit from above, the front and his right), as Thor's;
- the eye and the chest rune lit cyan, the only light of its own;
- Gungnir, the spear already in game (odin_lance_v3.py), upright in his right fist, its foot on the ground, the node
  "lance" on materials of its own (matte, its runes lit);
- the marks for godrig.ts procRig: `_arm` the arms whole (sleeves and fists), `_fore` past the elbow, `_robe` the
  skirt and the torso's plates, `_hair` the long hair at his back. The cape is put on after (odincape.py);
- his right forearm turned forward as the Odin in game holds the spear, Gungnir through the fist along its bore (its
  point forward), 1.173 of his height.
Usage: Blender -b --factory-startup -P odinarmure.py -- in.glb out.glb face.png lance.glb [--top=4.0]"""
import sys, json, os, colorsys, bpy, bmesh, numpy as np
from mathutils import Vector
ARGS = sys.argv[sys.argv.index("--") + 1:]
src, dst, facef, lancef = ARGS[:4]
TOP = float(next((a.split("=", 1)[1] for a in ARGS if a.startswith("--top=")), 4.0))
LANCE = 1.173  # the spear's length over his height, as the Odin in game (2.219 against 1.892; the board's 1.05 read short)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
o = bpy.context.view_layer.objects.active
o.parent = None; o.name = "corps"
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=1e-4); bpy.ops.object.mode_set(mode="OBJECT")
me = o.data
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
lo, hi = co.min(0), co.max(0)
co = (co - [0, 0, lo[2]]) * (TOP / (hi[2] - lo[2]))
chest = co[(co[:, 2] > 0.6 * TOP) & (co[:, 2] < 0.72 * TOP) & (np.abs(co[:, 0] - co[:, 0].mean()) < 0.3)]
co -= [(co[:, 0].min() + co[:, 0].max()) / 2, chest[:, 1].mean(), 0]
me.vertices.foreach_set("co", co.ravel()); me.update()
V = co

# --- the marks for godrig.ts procRig, by loose part (Meshy's smart topology): the arms beyond the chest
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
lab = -np.ones(len(V), dtype=np.int64); n = 0
for v_ in bm.verts:
    if lab[v_.index] >= 0: continue
    st = [v_]; lab[v_.index] = n
    while st:
        x = st.pop()
        for e in x.link_edges:
            y = e.other_vert(x)
            if lab[y.index] < 0: lab[y.index] = n; st.append(y)
    n += 1
bm.free()
cen = np.stack([np.bincount(lab, V[:, j], n) for j in range(3)], -1) / np.bincount(lab, minlength=n)[:, None]
pc = cen[lab]
LIMB, SHOULDER, ELBOW, HIP = 0.5, 0.74 * TOP, 0.58 * TOP, 0.3 * TOP
armv = (((np.abs(pc[:, 0]) > LIMB) | (np.abs(V[:, 0]) > LIMB + 0.1)) & (V[:, 2] > HIP + 0.05) & (V[:, 2] < SHOULDER)
        & (np.abs(V[:, 0]) > LIMB - 0.1))
fore = armv & (V[:, 2] < ELBOW)
robe = ~armv & (V[:, 2] > HIP - 0.1) & (V[:, 2] < SHOULDER) & (np.abs(V[:, 0]) < LIMB + 0.05)
me.attributes.new("_arm", "FLOAT", "POINT").data.foreach_set("value", armv.astype(np.float32))
me.attributes.new("_fore", "FLOAT", "POINT").data.foreach_set("value", fore.astype(np.float32))
me.attributes.new("_robe", "FLOAT", "POINT").data.foreach_set("value", robe.astype(np.float32))
print("parts", n, "arm", int(armv.sum()), "fore", int(fore.sum()), "robe", int(robe.sum()), "of", len(V), flush=True)
# --- his right arm bent as the Odin in game holds Gungnir (public/models/odin-meshy.glb at its idle's first frame, the
# vigie 15/12: « Lance mal tenue. Reprendre les paramètres du modèle actuellement en jeu »): the upper arm left
# hanging, the forearm turned at the elbow to point forward and out as there, the fist's grip then upright
# shortcut: elbow and wrist read off this Meshy run (TOP 4) by cross-sections, scaled with TOP; measure again for a new run
ELB = np.array([-0.77, 0.035, 2.38]) * TOP / 4
WRI = np.array([-0.89, -0.08, 2.02]) * TOP / 4
FORE_DIR = np.array([-0.442, -0.877, -0.188])  # in game: RightForeArm to RightHand, (-0.115, -0.228, -0.049) of 1.892
UPPER = np.array([-0.6, 0.1, 2.88]) * TOP / 4
up = (ELB - UPPER) / np.linalg.norm(ELB - UPPER)
d1 = (WRI - ELB) / np.linalg.norm(WRI - ELB)
Rm = np.array(Vector(d1.tolist()).rotation_difference(Vector(FORE_DIR.tolist())).to_matrix())
t = (V - ELB) @ up  # along the upper arm, from the elbow down
near = np.linalg.norm((V - ELB) - np.outer(t, up), axis=1) < 0.45 * TOP / 4
sel = armv & (V[:, 0] < 0) & near & (t > -0.12 * TOP / 4)
wgt = np.clip((t + 0.06 * TOP / 4) / (0.12 * TOP / 4), 0, 1); wgt = wgt * wgt * (3 - 2 * wgt) * sel
fistv = sel & (V[:, 2] < WRI[2] - 0.04 * TOP / 4)
V = V + wgt[:, None] * ((V - ELB) @ Rm.T + ELB - V)
me.vertices.foreach_set("co", V.ravel()); me.update()
fist = V[fistv].mean(0) + np.array([0.02, 0.04, 0]) * TOP / 4  # (the fist's mean lay at the fingers' front: the shaft showed over them, back into the curl)
# the fist's bore, where the shaft goes: its knuckles' row, the fist's longest reach across the forearm (the vigie
# 15/12: « Si la main est orientée comme ça, alors il faut que la lance soit de la pointe vers l'avant »)
Pf = V[fistv] - V[fistv].mean(0)
Pf -= np.outer(Pf @ FORE_DIR, FORE_DIR)
bore = np.linalg.svd(Pf, full_matrices=False)[2][0]
if bore[2] < 0: bore = -bore
# that bore crossed his body (56 degrees in, 15/12): the forearm turned on itself (a pronation, growing from the
# elbow to the wrist) until the bore leans forward 20 degrees and inward only as the forearm's line requires (the v3
# wrist: the user on v4, « il ne fallait pas changer l'orientation du poignet »)
A_ = np.radians(20)
want = np.array([(0.877 * np.sin(A_) - 0.188 * np.cos(A_)) / 0.442, -np.sin(A_), np.cos(A_)])
want -= (want @ FORE_DIR) * FORE_DIR; want /= np.linalg.norm(want)
phi = np.arctan2(np.cross(bore, want) @ FORE_DIR, bore @ want)
tf = np.clip(((V - ELB) @ FORE_DIR) / np.linalg.norm(WRI - ELB), 0, 1)
tw = wgt * tf * tf * (3 - 2 * tf)
for i in np.flatnonzero(tw > 0):
    Rt = np.array(__import__("mathutils").Matrix.Rotation(phi * tw[i], 3, Vector(FORE_DIR.tolist())))
    V[i] = Rt @ (V[i] - ELB) + ELB
want /= np.linalg.norm(want)
# then the whole forearm, fist and wrist as they are, swung at the elbow until that bore stands upright seen from the
# front and leans forward 12 degrees, as Gungnir in v4 (the user on v4: « Le poignet vu de face est légèrement de biais.
# Il doit être droit, comme la lance vue de face »)
A2 = np.arctan2(0.188, 0.877)
up_ = np.array([0.0, -np.sin(A2), np.cos(A2)])
# (not the shortest turn, which would be about the forearm itself, a twist again: first about his front-to-back axis
# until it stands upright seen from the front, then about his side-to-side axis to the 12 degrees)
M_ = __import__("mathutils").Matrix
Ry = np.array(M_.Rotation(-np.arctan2(want[0], want[2]), 3, "Y"))
w1 = Ry @ want
Rs = np.array(M_.Rotation(np.arctan2(w1[1], w1[2]) - np.arctan2(up_[1], up_[2]), 3, "X")) @ Ry
# and lowered 10 degrees at the elbow (the user on v5: « Abaisser l'angle du poignet de 10 degrés »; v6 raised it, on
# v6: « Le poignet a été relevé au lieu d'être abaissé »); Gungnir keeps its 12 degrees (« L'orientation de la lance
# est OK »)
Rs = np.array(M_.Rotation(np.radians(10), 3, "X")) @ Rs
V = V + wgt[:, None] * ((V - ELB) @ Rs.T + ELB - V)
print("forearm swung", round(float(np.degrees(np.arccos(np.clip(want @ up_, -1, 1)))), 1), "deg", flush=True)
print("bore after swing", np.round(Rs @ want, 3).tolist(), "forearm", np.round(Rs @ FORE_DIR, 3).tolist(), flush=True)
want = up_
# and the wrist turned a little clockwise as seen from the front, about the forearm, growing from the elbow to the fist
# (the user on v6: « Faire tourner le poignet légèrement dans le sens des aiguilles d'une montre »)
Fn = Rs @ FORE_DIR; Fn /= np.linalg.norm(Fn)
for i in np.flatnonzero(tw > 0):
    V[i] = np.array(M_.Rotation(np.radians(-10) * tw[i], 3, Vector(Fn.tolist()))) @ (V[i] - ELB) + ELB
me.vertices.foreach_set("co", V.ravel()); me.update()
fist = V[fistv].mean(0)  # (the shaft along the bore through the fist's middle)
bore = want
print("forearm twisted", round(float(np.degrees(phi)), 1), "deg", flush=True)
print("fist bore", np.round(bore, 3).tolist(), "tilt", round(float(np.degrees(np.arccos(bore[2]))), 1), "deg", flush=True)
print("forearm turned", int(sel.sum()), "vertices; elbow", np.round(ELB, 3).tolist(), "fist (grip)", np.round(fist, 3).tolist(), flush=True)

# --- the painted matte finish
mat = me.materials[0]; mat.name = "meshy"
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
for name in ("Normal", "Metallic", "Roughness"):
    for l in list(bsdf.inputs[name].links): nt.links.remove(l)
bsdf.inputs["Metallic"].default_value = 0.0
bsdf.inputs["Roughness"].default_value = 1.0
img = bsdf.inputs["Base Color"].links[0].from_node.image
w, h = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)


def raster(ob, keep, nrm=None, at=None):
    """The texels under the UV triangles of ob's faces where keep(face centre) holds, a texel and a half wider;
    nrm (h, w, 3), if given, takes each texel's smooth normal, at its place on the mesh."""
    m = np.zeros((h, w), dtype=bool)
    vs = ob.data.vertices; uvl = ob.data.uv_layers.active.data
    for f in ob.data.polygons:
        if not keep(f.center): continue
        t = np.array([uvl[i].uv[:] for i in f.loop_indices]) * [w, h]
        vi = [ob.data.loops[i].vertex_index for i in f.loop_indices]
        for k in range(1, len(t) - 1):
            a, b_, c = t[0], t[k], t[k + 1]
            x0, x1 = int(max(0, min(a[0], b_[0], c[0]) - 2)), int(min(w - 1, max(a[0], b_[0], c[0]) + 2))
            y0, y1 = int(max(0, min(a[1], b_[1], c[1]) - 2)), int(min(h - 1, max(a[1], b_[1], c[1]) + 2))
            if x1 < x0 or y1 < y0: continue
            yy, xx = np.mgrid[y0:y1 + 1, x0:x1 + 1] + 0.5
            d = (b_[1] - c[1]) * (a[0] - c[0]) + (c[0] - b_[0]) * (a[1] - c[1])
            if abs(d) < 1e-9: continue
            l1 = ((b_[1] - c[1]) * (xx - c[0]) + (c[0] - b_[0]) * (yy - c[1])) / d
            l2 = ((c[1] - a[1]) * (xx - c[0]) + (a[0] - c[0]) * (yy - c[1])) / d
            e = 1.5 / max(1.0, np.ptp(t[:, 0]), np.ptp(t[:, 1]))
            inside = (l1 > -e) & (l2 > -e) & (1 - l1 - l2 > -e)
            m[y0:y1 + 1, x0:x1 + 1] |= inside
            L = np.stack([l1, l2, 1 - l1 - l2], -1)
            if nrm is not None:
                nn = L @ np.array([vs[vi[j]].normal[:] for j in (0, k, k + 1)])
                nrm[y0:y1 + 1, x0:x1 + 1][inside] = nn[inside]
            if at is not None:
                pp = L @ np.array([vs[vi[j]].co[:] for j in (0, k, k + 1)])
                at[y0:y1 + 1, x0:x1 + 1][inside] = pp[inside]
    return m


def hsv_of(rgb):
    mx, mn = rgb.max(-1), rgb.min(-1)
    s = np.where(mx > 1e-6, (mx - mn) / np.maximum(mx, 1e-6), 0)
    hh = np.array(np.vectorize(colorsys.rgb_to_hsv, otypes=[float, float, float])(rgb[..., 0], rgb[..., 1], rgb[..., 2]))[0] * 360
    return hh, s, mx


def kinds_of(hue, sat, val):
    cyan = (hue >= 160) & (hue < 200) & (sat > 0.35) & (val > 0.55)
    return {
        "navy": (hue >= 190) & (hue < 290) & (sat >= 0.2) & ~cyan,
        "gold": (sat >= 0.35) & (hue >= 28) & (hue < 65),
        "warm": (sat >= 0.25) & ((hue < 28) | (hue >= 330)),
        "pale": ~cyan & ~(((hue >= 190) & (hue < 290) & (sat >= 0.2)) | ((sat >= 0.35) & (hue >= 28) & (hue < 65))
                          | ((sat >= 0.25) & ((hue < 28) | (hue >= 330)))),
    }, cyan


# --- the board's colours, measured on the face view: per kind, its brightness at each percentile and its mean
# colour at each of 32 brightness bins
fim = bpy.data.images.load(facef)
FW, FH = fim.size
F = np.array(fim.pixels[:], dtype=np.float32).reshape(FH, FW, 4)[..., :3]
bgc = np.median(np.concatenate([F[:40, :40].reshape(-1, 3), F[:40, -40:].reshape(-1, 3)]), 0)
fg = np.abs(F - bgc).max(-1) > 0.07
fh, fs, fv = hsv_of(F)
fk, _ = kinds_of(fh, fs, fv)
lut = {}
for k, m in fk.items():
    m = m & fg
    v = fv[m]; c = F[m]
    bins = []
    for b in range(32):
        s_ = (v >= b / 32) & (v < (b + 1) / 32)
        bins.append(c[s_].mean(0).tolist() if s_.sum() > 20 else None)
    lut[k] = {"q": np.percentile(v, np.linspace(0, 100, 101)).tolist(), "lut": bins, "n": int(m.sum())}
    print("board", k, lut[k]["n"], "median v", round(lut[k]["q"][50], 2), flush=True)
json.dump(lut, open(os.path.join(os.path.dirname(dst), "board-lut.json"), "w"))

rgb = px[..., :3]
hue, sat, val = hsv_of(rgb)
N_ = np.zeros((h, w, 3), dtype=np.float32); P_ = np.full((h, w, 3), np.nan, dtype=np.float32)
used = raster(o, lambda c: True, N_, P_)
mk, cyan = kinds_of(hue, sat, val)
kinds = {k: used & m for k, m in mk.items()}
# the helmet and its horns all gold (Meshy painted them orange-brown in places: taken for the leather, they came out
# brown, 15/12): above the beard's top, whatever is not the pale hair and skin
helm = used & (np.nan_to_num(P_[..., 2]) > 0.8 * TOP) & ~kinds["pale"] & ~cyan
for k in ("warm", "navy"): kinds[k] &= ~helm
kinds["gold"] |= helm
cyan &= used
for k, m in kinds.items():
    L = lut[k]; v = val[m]
    r = np.argsort(np.argsort(v)) / max(1, len(v) - 1)
    nv = np.interp(r, np.linspace(0, 1, 101), L["q"])
    if k == "pale": nv = np.maximum(nv, L["q"][25])  # (the board's marble has no dark cracks: Meshy's came out as dark seams)
    bins = np.array([c if c else [np.nan] * 3 for c in L["lut"]], dtype=np.float64)
    ok = ~np.isnan(bins[:, 0]); centre = (np.arange(32) + 0.5) / 32
    col = np.stack([np.interp(nv, centre[ok], bins[ok, j]) for j in range(3)], -1)
    col *= (nv / np.maximum(col.max(-1), 1e-3))[:, None]
    rgb[m] = np.clip(col, 0, 1)
    print(k, int(m.sum()), "texels, now", np.round(rgb[m].mean(0), 3).tolist(), flush=True)
# Painted, not photographed (the vigie 15/12: « brillantes, plastiques et non peintes »): within each kind but the
# gold, Meshy's fine shading smoothed into flat masses (a blur inside the kind's texels), some of its detail kept, its
# bright sheens pressed down, the light laid on as a painter does (from above, the front and his right), a brush's grain
def box(a, r):  # the mean over a (2r+1)^2 square
    c = np.pad(a, ((r + 1, r), (r + 1, r)) + ((0, 0),) * (a.ndim - 2), mode="edge").cumsum(0).cumsum(1)
    return (c[2 * r + 1:, 2 * r + 1:] - c[:-2 * r - 1, 2 * r + 1:] - c[2 * r + 1:, :-2 * r - 1] + c[:-2 * r - 1, :-2 * r - 1]) / (2 * r + 1) ** 2


def mblur(a, m, r):
    return box(a * m[..., None], r) / np.maximum(box(m.astype(np.float32), r), 1e-4)[..., None]


rng = np.random.default_rng(11)
grain = sum(box(np.kron(rng.random((n, n)), np.ones((w // n, w // n))), w // n // 2) - 0.5 for n in (32, 128))[:h, :w]
Nn = N_ / np.maximum(np.linalg.norm(N_, axis=-1, keepdims=True), 1e-6)
Lp = np.array([-0.45, -0.55, 0.7]); Lp /= np.linalg.norm(Lp)
lamp = np.clip(Nn @ Lp, 0, 1)
for k, keep, knee in (("navy", 0.3, 0.7), ("warm", 0.35, 0.75), ("pale", 0.6, 0.8)):
    m = kinds[k]
    flat = mblur(mblur(rgb, m, 4), m, 4)
    rgb[m] = flat[m] + keep * (rgb[m] - flat[m])
    v = rgb[m].max(-1); kv = np.quantile(v, knee)
    rgb[m] *= (np.where(v > kv, kv + (v - kv) * 0.35, v) / np.maximum(v, 1e-4))[:, None]
    rgb[m] *= (0.86 + 0.24 * lamp[m] + 0.12 * grain[m])[:, None]
    rgb[m] = np.clip(rgb[m], 0, 1)
    print("painted", k, int(m.sum()), "knee", round(float(kv), 3), flush=True)
# his clothes a little livelier (the user on v6: « Aviver un peu les couleurs de ses vêtements »): the tunic's blue and
# the skirt's brown more saturated and a step lighter
for k in ("navy", "warm"):
    m = kinds[k]; c = rgb[m]; gr = c.mean(-1, keepdims=True)
    rgb[m] = np.clip((gr + (c - gr) * 1.35) * 1.12, 0, 1)
# Thor's gold read lemon under the game's sun and was taken to bronze, its shadows deepened by rank (10/12)
g = kinds["gold"]
# (Odin's helmet is the board's bright gold: Thor's full bronze turned it brown, 15/12; a lighter step of it)
rgb[g] = rgb[g] * [0.97, 0.88, 0.72]
v = rgb[g].max(-1); r = np.argsort(np.argsort(v)) / max(1, len(v) - 1)
rgb[g] = rgb[g] * (0.7 + 0.3 * r ** 0.8)[:, None]
# the gold's shine painted in: lit as the board is, from above, the front and his right (Blender: front -y, his right -x)
N_ /= np.maximum(np.linalg.norm(N_, axis=-1, keepdims=True), 1e-6)
Ld = np.array([-0.45, -0.55, 0.7]); Ld /= np.linalg.norm(Ld)
Vd = np.array([0.0, -0.75, 0.66]); Vd /= np.linalg.norm(Vd)
Hd = (Ld + Vd) / np.linalg.norm(Ld + Vd)
gg = g & (np.abs(N_).sum(-1) > 0.5)
lam = np.clip(N_[gg] @ Ld, 0, 1); spec = np.clip(N_[gg] @ Hd, 0, 1)
rgb[gg] = rgb[gg] * (0.62 + 0.55 * lam)[:, None]
# a warm painted streak, no white heart (it read as plastic, 15/12)
rgb[gg] = rgb[gg] + (spec ** 14 * 0.4)[:, None] * np.array([1.0, 0.84, 0.5])
rgb[gg] = np.clip(rgb[gg], 0, 1)
print("gold shone", int(gg.sum()), flush=True)
px[..., :3] = rgb

# the hair (the pale texels above the chest) marked `_hair` for odincape.py: it lays the long hair over the cape
uvs = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", uvs); uvs = uvs.reshape(-1, 2)
lvi = np.empty(len(me.loops), dtype=np.int64); me.loops.foreach_get("vertex_index", lvi)
onpale = kinds["pale"][np.clip((uvs[:, 1] * h).astype(int), 0, h - 1), np.clip((uvs[:, 0] * w).astype(int), 0, w - 1)]
hairv = np.zeros(len(V), np.float32); hairv[np.unique(lvi[onpale])] = 1
hairv *= V[:, 2] > 0.55 * TOP
# grown four edges out within the head's back and shoulders: the shadows between the locks are darker texels, left
# behind unmoved they tore through the cape (15/12)
ed = np.empty(len(me.edges) * 2, np.int64); me.edges.foreach_get("vertices", ed); ed = ed.reshape(-1, 2)
zone = (V[:, 2] > 0.6 * TOP) & (V[:, 1] > -0.1) & ~armv
for _ in range(4):
    g = hairv.copy(); np.maximum.at(g, ed[:, 0], hairv[ed[:, 1]]); np.maximum.at(g, ed[:, 1], hairv[ed[:, 0]])
    hairv = np.where(zone, g, hairv)
# but never the tunic and its gold trims (pushed out with the hair, its back came through the cape) nor the beard and the locks before
# the shoulders (moved, they stretched against the beard, 15/12)
onnavy = (kinds["navy"] | kinds["gold"])[np.clip((uvs[:, 1] * h).astype(int), 0, h - 1), np.clip((uvs[:, 0] * w).astype(int), 0, w - 1)]
navyv = np.zeros(len(V), bool); navyv[np.unique(lvi[onnavy])] = True
hairv *= ~navyv & (V[:, 1] > -0.02) & (V[:, 2] > 0.65 * TOP)  # (below, pale bits on the tunic back came out on the cape as specks)
# nor the dark armour of his shoulders (grown into, its plates were laid out over the cape as dark shards, the user 15/12:
# « des bouts de son armure qui passent à travers la cape derrière son épaule »)
tx = px[np.clip((uvs[:, 1] * h).astype(int), 0, h - 1), np.clip((uvs[:, 0] * w).astype(int), 0, w - 1), :3]
ondark = (tx.max(-1) < 0.3) & (tx[:, 0] - tx[:, 2] < 0.05)
darkv = np.zeros(len(V), bool); darkv[np.unique(lvi[ondark])] = True
hairv *= ~darkv
me.attributes.new("_hair", "FLOAT", "POINT").data.foreach_set("value", hairv)
print("hair vertices", int(hairv.sum()), flush=True)
# --- the eye and the chest rune: their own light, cyan (the cyan texels on the head's front and the chest)
em = np.zeros_like(px); em[..., 3] = 1
front = ~np.isnan(P_[..., 1]) & (np.nan_to_num(P_[..., 1]) < -0.15)
z_ = np.nan_to_num(P_[..., 2])
eye = cyan & front & (z_ > 0.82 * TOP)
rune = cyan & front & (z_ > 0.6 * TOP) & (z_ < 0.78 * TOP) & (np.abs(np.nan_to_num(P_[..., 0])) < 0.2)
lit = eye | rune
c_ = np.array([0.3, 0.9, 1.0])
em[lit, :3] = c_ * 1.2
px[lit, :3] = [0.45, 0.92, 1.0]
print("eye texels", int(eye.sum()), "rune texels", int(rune.sum()), "other cyan", int((cyan & ~lit).sum()), flush=True)
img.pixels.foreach_set(px.ravel()); img.pack()
ei = bpy.data.images.new("odin_lueur", w, h); ei.pixels.foreach_set(em.ravel()); ei.pack()
tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = ei
uvn = bsdf.inputs["Base Color"].links[0].from_node.inputs["Vector"].links
if uvn: nt.links.new(uvn[0].from_socket, tn.inputs["Vector"])
nt.links.new(tn.outputs["Color"], bsdf.inputs["Emission Color"])
bsdf.inputs["Emission Strength"].default_value = 1.0
nt.nodes.active = bsdf.inputs["Base Color"].links[0].from_node  # (the active image is what a solid view shows)

rf = V[(V[:, 0] < V[:, 0].min() + 0.14)]
lf = V[(V[:, 0] > V[:, 0].max() - 0.14)]
print("right fist (Blender)", np.round(fist, 3).tolist(), "left hand", np.round(lf.mean(0), 3).tolist(), flush=True)
for z0 in np.arange(0.2, TOP, 0.2):
    b = V[(V[:, 2] >= z0) & (V[:, 2] < z0 + 0.2)]
    print("band", round(float(z0), 1), "x", np.round([b[:, 0].min(), b[:, 0].max()], 2).tolist() if len(b) else None, flush=True)

# --- Gungnir in his right fist, upright, its foot on the ground
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=lancef)
new = [x for x in bpy.data.objects if x not in before]
lm = [x for x in new if x.type == "MESH"]
bpy.ops.object.select_all(action="DESELECT")
for x in lm: x.select_set(True)
bpy.context.view_layer.objects.active = lm[0]
if len(lm) > 1: bpy.ops.object.join()
sp = bpy.context.view_layer.objects.active
for x in new:
    if x is not sp and x.name in bpy.data.objects: bpy.data.objects.remove(x, do_unlink=True)
sp.parent = None; sp.name = "lance"
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
S = np.array([v.co[:] for v in sp.data.vertices])
k_ = LANCE * TOP / np.ptp(S[:, 2])
foot = S[S[:, 2] < S[:, 2].min() + 0.3].mean(0)
for v in sp.data.vertices:
    p = (np.array(v.co[:]) - [foot[0], foot[1], S[:, 2].min()]) * k_
    v.co = Vector((p[0] + fist[0], p[1] + fist[1], p[2]))
# then turned about the grip into the fist's bore, its point forward (its foot off the ground behind)
Rb = Vector((0, 0, 1)).rotation_difference(Vector(bore.tolist())).to_matrix()
for v in sp.data.vertices:
    v.co = Rb @ (v.co - Vector(fist.tolist())) + Vector(fist.tolist())
print("spear scaled", round(float(k_), 3), "to", round(LANCE * TOP, 2), "at", np.round(fist[:2], 3).tolist(), flush=True)
for m in sp.data.materials:
    b = next((x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED"), None) if m and m.use_nodes else None
    if b is None: continue
    for name in ("Metallic", "Roughness"):
        for l in list(b.inputs[name].links): m.node_tree.links.remove(l)
    b.inputs["Metallic"].default_value = 0.0; b.inputs["Roughness"].default_value = 1.0
    m.name = "lance_" + m.name
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=88,
                          export_apply=True, export_attributes=True)
print("->", dst)
