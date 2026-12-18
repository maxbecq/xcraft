"""Apollon of board B (validated in 2D the 14/12, xcraft-revues/dieux/nuit-1312/apollon-B.png), made the way Thor's armour
was (tools/meshy/thorarmure.py, xcraft-revues/dieux/methode-thor.md): Meshy t2.5 smart topology (20 000 faces) and
meshy-n1 2K paint from the face view without his accessories (xcraft-revues/dieux/apollon/b-3d-1512/vues/face.png: no
cape, no bow, no quiver, no wreath, no sun disc); those are made apart (tools/blender/dieux/apollon_b_pieces.py,
apollonb-cape.py) and put back on him after (apollonb-assemble.py). Made ready for the game:
- welded, 3.5 high with the feet on the ground, the torso on x = 0 and y = 0;
- matte, painted: no metal, roughness 1, no normal map;
- the colours put back to the board's, kind by kind (the reds, the warm skin and leather, the gold, the rest), each
  texel by its rank of brightness within its kind, so its shading stays; the table measured on the face view itself;
- the board's shine painted on the gold (lit from above, front and his right: a pale streak where a curve faces it);
- his only lights of his own: the glowing greek key round the skirt's hem, the sun on his belt and his eyes;
- the marks for godrig.ts procRig: the arms' skin `_arm`, the bracers `_fore`, the skirt and the cuirass `_robe`.
Usage: Blender -b --factory-startup -P apollonb.py -- in.glb out.glb face.png"""
import sys, math, bpy, bmesh, numpy as np

src, dst, facef = sys.argv[sys.argv.index("--") + 1:][:3]
TOP = 3.5
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
o = bpy.context.view_layer.objects.active
o.parent = None
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=1e-4); bpy.ops.object.mode_set(mode="OBJECT")
o.name = "corps"
me = o.data
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
lo, hi = co.min(0), co.max(0)
co = (co - [0, 0, lo[2]]) * (TOP / (hi[2] - lo[2]))
chest = co[(co[:, 2] > 0.62 * TOP) & (co[:, 2] < 0.72 * TOP) & (np.abs(co[:, 0] - co[:, 0].mean()) < 0.25)]
co -= [chest[:, 0].mean(), chest[:, 1].mean(), 0]
me.vertices.foreach_set("co", co.ravel()); me.update()
print("size", np.round(co.max(0) - co.min(0), 3).tolist(), "faces", len(me.polygons), flush=True)
# Meshy's own key sculpted in relief round the skirt's hem taken off (the user on v7, 15/12: « on sent qu'il y a
# l'ancien motif qui reste un peu inscrit en relief »; on v9: « Pourquoi reste-t-il comme une trace de l'ancien motif
# derrière le nouveau motif? »; the key is painted anew below). Smoothing it (v8, v9) only softened it: the hem's band is
# rebuilt from the plain cloth above it. Its outer face read angle by angle (a ray toward his axis every half degree,
# at four heights over the band), a straight line in height fitted at each angle (its pleat and its flare) and carried
# down over the band; each point of the band's outer face put on it, at its own angle and height, eased in at the top.
from mathutils.bvhtree import BVHTree
from mathutils import Vector
polys = [tuple(p.vertices) for p in me.polygons]
bvh = BVHTree.FromPolygons([tuple(c) for c in co], polys)
NA = 720; ang = (np.arange(NA) + 0.5) / NA * 2 * np.pi - np.pi  # (0 his front, -y; + toward his left, +x)
ZF = np.array([1.68, 1.72, 1.76, 1.80])
rf = np.full((NA, len(ZF)), np.nan)
for a_i, a in enumerate(ang):
    dv = Vector((-math.sin(a), math.cos(a), 0.0))
    for z_i, z in enumerate(ZF):
        hit = bvh.ray_cast(Vector((math.sin(a) * 0.7, -math.cos(a) * 0.7, z)), dv)
        if hit[0] is not None: rf[a_i, z_i] = math.hypot(hit[0].x, hit[0].y)
okf = ~np.isnan(rf).any(1)
zm = ZF.mean(); slope = np.full(NA, np.nan); r0 = np.full(NA, np.nan)
slope[okf] = ((rf[okf] - rf[okf].mean(1, keepdims=True)) * (ZF - zm)).sum(1) / ((ZF - zm) ** 2).sum()
r0[okf] = rf[okf].mean(1)
idx = np.arange(NA)
slope = np.interp(idx, idx[okf], slope[okf], period=NA); r0 = np.interp(idx, idx[okf], r0[okf], period=NA)
slope = np.minimum(slope, 0.0)  # (never narrowing toward the hem)
th_v = np.arctan2(co[:, 0], -co[:, 1]); rv = np.hypot(co[:, 0], co[:, 1])
ai = (th_v + np.pi) / (2 * np.pi) * NA - 0.5
r_fit = np.interp(ai, idx, r0, period=NA) + np.interp(ai, idx, slope, period=NA) * (co[:, 2] - zm)
outer = (co[:, 2] > 1.33) & (co[:, 2] < 1.70) & (rv > r_fit - 0.075) & (rv < r_fit + 0.05) & (rv > 0.15)  # (the key's grooves sink up to 6 cm; his thighs lie further in)
ease = 1 - np.clip((co[:, 2] - 1.64) / 0.06, 0, 1)
wgt = outer * ease
co[:, :2] *= (1 + wgt * (r_fit / np.maximum(rv, 1e-6) - 1))[:, None]
# then untangled over that face (the relief's folds stood on as creases once pressed flat): its points eased toward
# their neighbours' middle and put back on the face, again and again (its paint is laid after, by each texel's place)
ed = np.empty(len(me.edges) * 2, np.int64); me.edges.foreach_get("vertices", ed); ed = ed.reshape(-1, 2)
deg = np.maximum(np.bincount(ed.ravel(), minlength=len(co)), 1).astype(np.float64)
for _ in range(40):
    acc = np.zeros_like(co); np.add.at(acc, ed[:, 0], co[ed[:, 1]]); np.add.at(acc, ed[:, 1], co[ed[:, 0]])
    co = co + (0.6 * wgt)[:, None] * (acc / deg[:, None] - co)
    th_v = np.arctan2(co[:, 0], -co[:, 1]); rv = np.hypot(co[:, 0], co[:, 1]); ai = (th_v + np.pi) / (2 * np.pi) * NA - 0.5
    r_fit = np.interp(ai, idx, r0, period=NA) + np.interp(ai, idx, slope, period=NA) * (co[:, 2] - zm)
    co[:, :2] *= (1 + wgt * (r_fit / np.maximum(rv, 1e-6) - 1))[:, None]
# His thighs' tops slimmed just under the skirt (the user on v9d, 16/12: « Diminuer le côté des cuisses, qui est
# exagérément gonflé »; on v9e: « tu as trop creusé [...] c'était la partie plus haute que je trouve trop gonflée »; on
# v9f, the spot circled: « C'est précisément ici qu'il faut amincir la cuisse, en repartant de la v9d »): Meshy joined
# each thigh's outer side to the hem's edge by a slope flaring out under it. Mid thigh and below are left as in v9d; from
# 1.30 up to under the hem, whatever stands out past the thigh's own outer line (read lower down, 1.18 to 1.30) is drawn
# back onto it, the hem's own edge left where it is: the slope turns into the skirt's underside, out of sight
for sd in (-1, 1):
    ref = co[(co[:, 2] > 1.18) & (co[:, 2] < 1.30) & (co[:, 0] * sd > 0.2) & (np.abs(co[:, 0]) < 0.5), 0] * sd
    xr = float(np.percentile(ref, 95))
    wz = np.clip((co[:, 2] - 1.28) / 0.06, 0, 1) * np.clip((1.52 - co[:, 2]) / 0.02, 0, 1)
    sel = (co[:, 0] * sd > xr) & (np.abs(co[:, 0]) < 0.55) & (wz > 0)
    sel &= np.hypot(co[:, 0], co[:, 1]) < r_fit - 0.02  # (not the hem's edge: it is on the skirt's face)
    xs = co[sel, 0] * sd
    co[sel, 0] = sd * (xs - (xs - xr) * 0.85 * wz[sel])
    # Meshy's mesh is coarse there: one long face runs from the thigh's last points straight up to the hem's edge, the
    # flaring slope itself. The thigh's points joined to the hem's edge are lifted on the thigh's line to 2 cm above
    # it, into the skirt: that face goes up behind the cloth, the thigh straight up into the skirt (lifted to just under
    # the hem, on v9g, it lay as a shelf, its corner seen under the hem at his side: « Il faut maintenant couper cette
    # partie également. »)
    rimv = (np.hypot(co[:, 0], co[:, 1]) >= r_fit - 0.02) & (co[:, 2] > 1.38) & (co[:, 2] < 1.56)
    # (the hem's edge at his side hung lower than the rest in a corner, the slope's end below it: « Il faut maintenant
    # couper cette partie également. », on v9g; that corner taken up to the hem's line about it)
    low = rimv & (co[:, 0] * sd > 0.40) & (np.abs(co[:, 1]) < 0.12) & (co[:, 2] < 1.51)
    co[low, 2] = 1.512
    th_ = (co[:, 0] * sd > 0.25) & (np.abs(co[:, 0]) < 0.55) & (co[:, 2] > 1.2) & (co[:, 2] < 1.47) & ~rimv
    a_, b_ = ed[:, 0], ed[:, 1]
    lift = np.full(len(co), np.inf)
    for u_, v_ in ((a_, b_), (b_, a_)):
        m_ = th_[u_] & rimv[v_]
        np.minimum.at(lift, u_[m_], co[v_[m_], 2] + 0.02)
    up_ = np.isfinite(lift) & (lift > co[:, 2])
    co[up_, 2] = lift[up_]
    co[up_, 0] = sd * np.minimum(co[up_, 0] * sd, xr)
    # (and the thigh's last points hanging there just under the hem, toward his front, that held a dark wedge from them
    # to the hem: up into the skirt too)
    hang = ~rimv & (co[:, 0] * sd > 0.33) & (np.abs(co[:, 1]) < 0.13) & (co[:, 2] > 1.47) & (co[:, 2] < 1.512)
    co[hang, 2] = 1.525
    print("thigh", sd, "top drawn in onto", round(xr, 3), ":", int(sel.sum()), "vertices,", int(up_.sum()), "lifted under the hem,", int(low.sum()), "of its corner taken up,", int(hang.sum()), "hanging taken up", flush=True)
me.vertices.foreach_set("co", co.ravel()); me.update()
print("hem band rebuilt from the cloth above:", int(outer.sum()), "vertices, rays", int(okf.sum()), "of", NA, flush=True)

mat = o.data.materials[0]
mat.name = "meshy"
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
for name in ("Normal", "Metallic", "Roughness"):
    for l in list(bsdf.inputs[name].links): nt.links.remove(l)
bsdf.inputs["Metallic"].default_value = 0.0
bsdf.inputs["Roughness"].default_value = 1.0
img = bsdf.inputs["Base Color"].links[0].from_node.image
w, h = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)


def raster(ob, keep, at=None, nrm=None):
    """The texels under the UV triangles of `ob`'s faces where keep(face centre) holds, a texel and a half wider all
    round; `at` (h, w, 3), if given, takes each texel's place on the mesh, `nrm` its smooth normal (thorarmure.py)."""
    m = np.zeros((h, w), dtype=bool)
    vs = ob.data.vertices
    uvl = ob.data.uv_layers.active.data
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
            tri = (0, k, k + 1)
            if at is not None:
                pa, pb, pc = (np.array(vs[vi[j]].co[:]) for j in tri)
                at[y0:y1 + 1, x0:x1 + 1][inside] = (l1[..., None] * pa + l2[..., None] * pb + (1 - l1 - l2)[..., None] * pc)[inside]
            if nrm is not None:
                na, nb, nc = (np.array(vs[vi[j]].normal[:]) for j in tri)
                nrm[y0:y1 + 1, x0:x1 + 1][inside] = (l1[..., None] * na + l2[..., None] * nb + (1 - l1 - l2)[..., None] * nc)[inside]
    return m


def hsv(a):
    mx, mn = a.max(-1), a.min(-1); d = mx - mn + 1e-9
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    hh = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return hh, (mx - mn) / np.maximum(mx, 1e-6), mx


def kinds_of(a):
    hh, s, v = hsv(a)
    return {
        "red": (s >= 0.3) & ((hh < 14) | (hh >= 330)),
        "warm": (s >= 0.3) & (hh >= 14) & (hh < 31) & (v >= 0.6),
        # (the bracers', belt's and strap's brown leather apart from the skin: mapped with it, it came out tan)
        "leather": (s >= 0.3) & (hh >= 14) & (hh < 31) & (v < 0.6),
        "gold": (s >= 0.3) & (hh >= 31) & (hh < 70),
        "neutral": (s < 0.3) | ((hh >= 70) & (hh < 330)),
    }


# The board's table, kind by kind: its brightness at each percentile, its mean colour at each of 32 brightnesses.
fim = bpy.data.images.load(facef); fw, fh = fim.size
F = np.array(fim.pixels[:], np.float32).reshape(fh, fw, 4)[..., :3]
fh_, fs_, fv_ = hsv(F)
fg = (fs_ > 0.15) | (np.abs(fv_ - np.median(F[:20, :20].mean(-1))) > 0.08)
lut = {}
for k, m in kinds_of(F).items():
    m = m & fg
    v = fv_[m]
    if len(v) < 200: continue
    bins = np.minimum((v * 32).astype(int), 31)
    lut[k] = {"q": np.percentile(v, np.arange(101)), "lut": [F[m][bins == b].mean(0) if (bins == b).sum() > 20 else None for b in range(32)]}
    print("board", k, int(m.sum()), "px, v median", round(float(np.median(v)), 2), flush=True)

used = raster(o, lambda c: True)
P_ = np.full((h, w, 3), np.nan, dtype=np.float32); N_ = np.zeros((h, w, 3), dtype=np.float32)
raster(o, lambda c: True, P_, N_)
# (each texel's face, for choices made face by face: their edges follow the mesh's, not the atlas's steps)
FI_ = np.full((h, w), -1, dtype=np.int64)
for f in o.data.polygons:
    t = np.array([o.data.uv_layers.active.data[i].uv[:] for i in f.loop_indices]) * [w, h]
    for k in range(1, len(t) - 1):
        a, b_, c = t[0], t[k], t[k + 1]
        x0, x1 = int(max(0, min(a[0], b_[0], c[0]) - 1)), int(min(w - 1, max(a[0], b_[0], c[0]) + 1))
        y0, y1 = int(max(0, min(a[1], b_[1], c[1]) - 1)), int(min(h - 1, max(a[1], b_[1], c[1]) + 1))
        if x1 < x0 or y1 < y0: continue
        yy, xx = np.mgrid[y0:y1 + 1, x0:x1 + 1] + 0.5
        d = (b_[1] - c[1]) * (a[0] - c[0]) + (c[0] - b_[0]) * (a[1] - c[1])
        if abs(d) < 1e-9: continue
        l1 = ((b_[1] - c[1]) * (xx - c[0]) + (c[0] - b_[0]) * (yy - c[1])) / d
        l2 = ((c[1] - a[1]) * (xx - c[0]) + (a[0] - c[0]) * (yy - c[1])) / d
        FI_[y0:y1 + 1, x0:x1 + 1][(l1 >= 0) & (l2 >= 0) & (1 - l1 - l2 >= 0)] = f.index
FC_ = np.array([f.center[:] for f in o.data.polygons], np.float32); FN_ = np.array([f.normal[:] for f in o.data.polygons], np.float32)
N_ /= np.maximum(np.linalg.norm(N_, axis=-1, keepdims=True), 1e-6)
rgb = px[..., :3].copy()
src_rgb = rgb.copy()
# His glows, read off Meshy's own paint before it changes: the brightest yellow, on the skirt's hem, the belt's sun and
# the eyes (by their place: his gold hair and greaves are bright too)
gh, gs, gv = hsv(src_rgb)
Z = P_[..., 2]; X = P_[..., 0]; Y = P_[..., 1]
hot = used & (gv > 0.9) & (gs > 0.35) & (gh > 30) & (gh < 62)
key = hot & (Z > 0.41 * TOP) & (Z < 0.53 * TOP) & (gh >= 42)  # (its lines yellow; its ground, orange under Meshy's glow, below)
sun = hot & (Z > 0.58 * TOP) & (Z < 0.71 * TOP) & (np.abs(X) < 0.28) & (N_[..., 1] < -0.3)
face_front = np.nanmin(np.where(used & (Z > 0.9 * TOP) & (Z < 0.95 * TOP), Y, np.nan))
eyes = hot & (Z > 0.915 * TOP) & (Z < 0.945 * TOP) & (np.abs(X) < 0.1) & (N_[..., 1] < -0.5) & (Y < face_front + 0.08)
glow = key | sun | eyes
print("glow texels: key", int(key.sum()), "sun", int(sun.sum()), "eyes", int(eyes.sum()), flush=True)

K = kinds_of(src_rgb)
for k, m in K.items():
    m = m & used & ~glow
    if k not in lut or not m.any(): continue
    L = lut[k]
    v = gv[m]
    r = np.argsort(np.argsort(v)) / max(1, len(v) - 1)
    nv = np.interp(r, np.linspace(0, 1, 101), L["q"])
    bins = np.array([c if c is not None else [np.nan] * 3 for c in L["lut"]], dtype=np.float64)
    ok = ~np.isnan(bins[:, 0]); centre = (np.arange(32) + 0.5) / 32
    col = np.stack([np.interp(nv, centre[ok], bins[ok, j]) for j in range(3)], -1)
    col *= (nv / np.maximum(col.max(-1), 1e-3))[:, None]
    rgb[m] = np.clip(col, 0, 1)
    print(k, int(m.sum()), "texels, after", np.round(rgb[m].mean(0), 3).tolist(), flush=True)
# The board's gold is an orange gold, deep in its shadows (its greaves and curls); the table gave a pale lemon (most of
# the board's gold-hued pixels are its highlights, its mid golds fall with the warm skin): taken to orange, its shadows
# deepened by rank as the board paints them.
gk = K["gold"] & used & ~glow
v_ = rgb[gk].max(-1); r_ = np.argsort(np.argsort(v_)) / max(1, len(v_) - 1)
rgb[gk] = np.clip(rgb[gk] * np.array([0.97, 0.8, 0.55]) * (0.5 + 0.5 * r_ ** 0.7)[:, None], 0, 1)
# ...but his armour's gold a true gold, not orange (the user 16/12: « Ses accessoires dorées (jambières) apparaissent
# oranges et pas en bronze ou en or »): below his hair, its hue brought to a yellow gold, kept from the liveliness below
gA = gk & (Z < 0.88 * TOP)
lum_ = rgb[gA].max(-1, keepdims=True)
rgb[gA] = np.clip(lum_ * np.array([1.0, 0.79, 0.38]) * 1.05, 0, 1)
# The board's shine on the gold: lit as the board is (from above, front and his right), a pale streak where a curve
# faces the light, its far side toward bronze.
Ld = np.array([-0.45, -0.55, 0.7]); Ld /= np.linalg.norm(Ld)
Vd = np.array([0.0, -0.75, 0.66]); Vd /= np.linalg.norm(Vd)
Hd = (Ld + Vd) / np.linalg.norm(Ld + Vd)
lam = np.clip(N_ @ Ld, 0, 1); spec = np.clip(N_ @ Hd, 0, 1)
g = K["gold"] & used & ~glow & (np.abs(N_).sum(-1) > 0.5) & (Z < 0.88 * TOP)  # (not his hair: its curls are painted)
rgb[g] = rgb[g] * (0.72 + 0.4 * lam[g])[:, None]
rgb[g] = rgb[g] + (spec[g] ** 18 * 0.35)[:, None] * np.array([1.0, 0.88, 0.6])
rgb[g] = np.clip(rgb[g], 0, 1)
# The key's ground the board's dark red (Meshy painted it orange, its glow spread over it): the texels round the key's
# lines in the atlas, not lit themselves, warm or gold, taken to the skirt's red by their rank
def box(m, rad):
    c = np.pad(m.astype(np.float32), rad + 1).cumsum(0).cumsum(1); n_ = 2 * rad + 1
    return (c[n_:, n_:] - c[:-n_, n_:] - c[n_:, :-n_] + c[:-n_, :-n_])[:h, :w] / n_ / n_
ground = used & ~glow & (box(key, 30) > 0) & (Z > 0.415 * TOP) & (Z < 0.52 * TOP) & (np.abs(X) < 0.5) & (gh < 42) & (gs > 0.45)
v_ = gv[ground]; r_ = np.argsort(np.argsort(v_)) / max(1, len(v_) - 1)
rgb[ground] = np.array([0.42, 0.11, 0.06]) * (0.7 + 0.5 * r_)[:, None]
print("key ground texels", int(ground.sum()), flush=True)
# Livelier (the user on v5, 15/12: « Couleurs un peu terne »): every colour pulled away from its grey and a little
# lighter, the board's saturated reds and golds
for lv, k_ in ((used & ~glow & ~K["warm"] & ~gA, 1.35), (used & ~glow & K["warm"] & ~gA, 1.1)):  # (the skin less: at 1.35 its lights went yellow in patches)
    mu = rgb[lv].mean(-1, keepdims=True)
    rgb[lv] = np.clip((mu + k_ * (rgb[lv] - mu)) * 1.06, 0, 1)
# His skin less orange (the user on v9f, 16/12: « Rendre la peau moins orangée. »): a fifth of its colour taken away
# toward its own grey, then a little of the orange turned toward a rosier warm (more blue, less green)
sk_ = used & ~glow & K["warm"]
mu = rgb[sk_].mean(-1, keepdims=True)
rgb[sk_] = np.clip((mu + 0.8 * (rgb[sk_] - mu)) * np.array([1.0, 0.98, 1.05]), 0, 1)
print("skin less orange", int(sk_.sum()), "texels", flush=True)
# (his skin since v9k, APOLLON_PEAU=meshy for Meshy's: cream going pink, marbled with gold, apollonb_marbre.py; the light and shade
# kept, Meshy's own, about the skin's middle)
sys.path.insert(0, __import__("os").path.dirname(__import__("os").path.abspath(__file__)))
import apollonb_marbre
if apollonb_marbre.ON:
    lum = rgb[sk_] @ np.array([0.3, 0.59, 0.11])
    rgb[sk_] = apollonb_marbre.marble(P_[sk_], lum / np.median(lum))
    print("skin marbled", int(sk_.sum()), "texels", flush=True)
# His clothes as Athena's read (the user 16/12, on the analysis beside her: « Vas-y pour les quatre propositions A. B. C. D »):
# A the red smoothed: Meshy's fine noise (the pleats' thin stripes, specks, wear) taken off, its broad shading kept, a deeper red
red_ = (K["red"] | K["leather"]) & used & ~glow & (Z > 0.35 * TOP) & (Z < 0.85 * TOP)  # (the belt's and bracers' rusty paint is Meshy's "leather")
red_ &= ~(K["leather"] & (np.abs(X) < 0.62) & (Z > 0.8 * TOP))  # (not his neck's shadows)
def bmean_(v, m, rad): return box(v * m, rad) / np.maximum(box(m.astype(np.float32), rad), 1e-6)
RS = max(4, w // 400)
for c_ in range(3):
    rgb[..., c_][red_] = (0.15 * rgb[..., c_] + 0.85 * bmean_(rgb[..., c_], red_, RS))[red_]
rgb[red_] = np.clip(rgb[red_] * np.array([0.92, 0.8, 0.8]), 0, 1)
# C two values: the cuirass, its strap, the belt and the bracers a dark red-brown leather (above the skirt, or out on his
# arms), the skirt a lighter red, as Athena's dark brown and blue
# (the user on v9m, 16/12: the skirt red right up to the belt, « ce petit triangle sous la ceinture en rouge », and its two
# side flaps, rimmed with gold, leather, « Ce pan devrait aussi être couleur cuir »): read on a map of his waist, the
# angle about his axis (0 at his back, 450 at his front, 900 round again) across, the height down (0 at 0.72 TOP, 500
# at 0.40 TOP): the belt's lower rim a broken line, each flap a polygon within the rims Meshy painted round it.
mx_ = (np.arctan2(X, -Y) / np.pi + 1) * 450
my_ = (0.72 * TOP - Z) / (0.32 * TOP) * 500
BELT = np.array([(0, 159), (225, 162), (275, 167), (350, 187), (437, 222), (450, 215), (500, 200), (550, 182), (625, 165),
                 (725, 160), (900, 159)], np.float32)
def inpoly(x, y, poly):
    ins = np.zeros(x.shape, bool)
    for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
        c = ((y0 > y) != (y1 > y)) & (x < (x1 - x0) * (y - y0) / ((y1 - y0) or 1e-9) + x0)
        ins ^= c
    return ins
FLAPS = [[(33, 155), (200, 306), (343, 194), (360, 182), (300, 165), (200, 158)],
         [(523, 184), (542, 196), (700, 304), (884, 156), (800, 156), (650, 158), (560, 170)]]
under = (my_ > np.interp(mx_, BELT[:, 0], BELT[:, 1]) + 2) & ~inpoly(mx_, my_, FLAPS[0]) & ~inpoly(mx_, my_, FLAPS[1])
lea = red_ & (((Z > 0.5 * TOP) & ~under) | (np.abs(X) > 0.62))
# (and Meshy's other specks within the flaps, greyish or dark reds of no kind above, leather too: they read as stains)
inflap = (inpoly(mx_, my_, FLAPS[0]) | inpoly(mx_, my_, FLAPS[1])) & (np.abs(X) < 0.49) & (Z > 0.5 * TOP)
lea |= inflap & used & ~glow & ~K["gold"] & ~K["warm"] & ~red_
lv_ = rgb[lea].max(-1, keepdims=True)
rgb[lea] = np.clip(lv_ * np.array([0.55, 0.24, 0.13]), 0, 1)
print("red smoothed", int(red_.sum()), "texels, leather", int(lea.sum()), flush=True)
# D the gold rims thick and clean: the cuirass's and belt's gold spread a few texels over the leather beside it, and its
# wear (darker specks) brought up to its neighbourhood
# (the belt's and cuirass's rims are worn to a pale grey, Meshy's "neutral": taken back to gold, the sun's plate apart)
hh_, ss_, vv_ = hsv(rgb)
# (the sun's plate, its pale grey disc, apart: a diamond between the belt's rims on the waist's map)
plate = inpoly(mx_, my_, [(352, 140), (436, 70), (528, 140), (436, 220)]) & (Z > 0.55 * TOP) & (Z < 0.72 * TOP)
pale = K["neutral"] & used & ~glow & (vv_ > 0.35) & (Z > 0.5 * TOP) & (Z < 0.8 * TOP) & (np.abs(X) < 0.62) & ~plate & ~sk_
# (and the pale fringes along them, Meshy's warm highlights taken for his skin and marbled: thin, by the gold, the
# user on v9m: « des petits glitches le long du sertissage doré, à rendre plus propre »)
# (on the belt, between its rims, all of them: his arms hang further out)
nearg = box(gA, 4) > 0
yb = np.interp(mx_, BELT[:, 0], BELT[:, 1])
onbelt = (my_ > 75) & (my_ < yb + 6) & (np.abs(X) < 0.46) & (Z > 0.55 * TOP)
pale |= K["warm"] & used & ~glow & ~plate & (((Z > 0.5 * TOP) & (Z < 0.8 * TOP) & (np.abs(X) < 0.62) & nearg & (box(K["warm"] & used, 8) < 0.5)) | onbelt)
# (those by the gold gold, the others, the plate's ragged fringe past its diamond, leather)
lpale = pale & ~nearg & (np.abs(X) < 0.49) & ~K["warm"] | (pale & onbelt & ~nearg)
rgb[lpale] = np.median(rgb[lea], 0)
pale &= nearg
rgb[pale] = np.clip(vv_[pale, None] * np.array([1.0, 0.79, 0.38]) * 1.05, 0, 1)
gA = gA | pale
rim = gA & (Z > 0.5 * TOP) & (Z < 0.8 * TOP) & (np.abs(X) < 0.62)
GW = max(3, w // 700)
grow = (box(rim, GW) > 0) & lea
src_g = rim | grow
for c_ in range(3):
    gm = bmean_(rgb[..., c_], rim, GW + 3)
    rgb[..., c_][grow] = gm[grow]
    rgb[..., c_][rim] = (0.3 * rgb[..., c_] + 0.7 * np.maximum(rgb[..., c_], bmean_(rgb[..., c_], rim, 4)))[rim]
gA = gA | grow
rg = rim | grow  # (one clean gold, no pale grey left: its light kept, never below a mid gold)
lg = np.maximum(rgb[rg].max(-1, keepdims=True), 0.6)
rgb[rg] = np.clip(lg * np.array([1.0, 0.76, 0.32]) * 1.05, 0, 1)
print("gold rims", int(rim.sum()), "texels, widened by", int(grow.sum()), flush=True)
# The side flaps' lower rims drawn whole (Meshy's were worn to specks, half lost in the leather once the flaps were
# leather: « Ici les textures ne sont pas propres »): a band 7 wide on the waist's map along each of their two edges
# (v9q: the two inner ones carried on up to the belt's lower rim, to its corner over the flaps, the user on v9p: « La
# couture doit rejoindre simplement la ceinture, enlever les petits crochets ou dents »)
FRIM = [((45, 160), (197, 298)), ((197, 298), (368, 172)), ((504, 170), (700, 300)), ((700, 300), (882, 158))]
# the belt's lower rim's line (on the waist's map, _belt draws it)
LWR_ = np.array([(0, 153), (100, 154), (180, 155), (220, 159), (260, 162), (300, 164), (330, 166), (372, 170), (437, 214),
                 (505, 170), (560, 166), (620, 160), (660, 158), (720, 156), (780, 154), (900, 153)], np.float32)
fz = used & ~glow & ~eyes & (np.abs(X) < 0.49) & (Z > 0.5 * TOP) & (Z < 0.66 * TOP) & (box(K["warm"] & used, 8) < 0.6)
qx, qy = mx_[fz], my_[fz]; dmin = np.full(qx.shape, np.inf, np.float32); inner = np.zeros(qx.shape, bool)
for (x0, y0), (x1, y1) in FRIM:
    ex, ey = x1 - x0, y1 - y0
    t = np.clip(((qx - x0) * ex + (qy - y0) * ey) / (ex * ex + ey * ey), 0, 1)
    d_ = np.hypot(qx - x0 - t * ex, qy - y0 - t * ey)
    near_ = d_ < dmin; dmin = np.where(near_, d_, dmin)
    inner = np.where(near_, (ex * (qy - y0) - ey * (qx - x0)) < 0, inner)  # (the flap's side of its edge: above it)
fr = np.zeros_like(fz); fr[fz] = np.where(inner, dmin < 4, dmin < 7.5)  # (its lower lip further out: red streaks along it)
fr[fz] |= ~inner & (dmin < 12) & ~K["red"][fz]  # (and Meshy's rim paint past it, never the skirt's red)
# (and the flaps' edges, their thickness facing down, a little further out: red speckled under the rim)
fr[fz] |= (dmin < 6) & ~inner & (N_[fz][:, 2] < -0.4)
# (the flap's own red left along the inside of its rim, its polygon a little short of it: leather)
fl2 = np.zeros_like(fz); fl2[fz] = (dmin < 10) & inner
fl2 &= ~fr & ~gA & (K["red"] | K["leather"] | K["neutral"])
rgb[fl2] = np.clip(rgb[fl2].max(-1, keepdims=True) * np.array([0.55, 0.24, 0.13]), 0, 0.45)
# and the belt's lower rim along its foot, where Meshy left a pale or dark fringe under it (« des petits glitches le long
# du sertissage doré »): a band from 2 above the rim's foot to 5 below it, but the sun's plate
# (v9o: the belt's lower rim drawn anew below, _belt; this band, along the old rim's foot, ran under its new point on his
# front as a second gold border, the user: « Ici, la bordure dorée n'est pas claire »: there no more)
fr |= used & ~glow & ~eyes & ~sun & (np.abs(X) < 0.49) & (my_ > yb - 2) & (my_ < yb + 5) & (box(K["warm"] & used, 8) < 0.6) & (box(sun, 6) == 0) & ((mx_ < 365) | (mx_ > 512)) \
    & (my_ < np.interp(mx_, LWR_[:, 0], LWR_[:, 1]) + 11)  # (v9q: never below the new rim: it stood out under it as a hook where the flaps meet it)
lg = np.maximum(rgb[fr].max(-1, keepdims=True), 0.7)
rgb[fr] = np.clip(lg * np.array([1.0, 0.76, 0.32]) * 1.05, 0, 1)
gA = gA | fr
# The strap across his chest, its rims drawn whole (Meshy's were dashes: « Ce pan de ceinture est pas propre »): on a map
# of his chest (angle across as the waist's, height down from 0.90 TOP, 0, to 0.66 TOP, 500), the brooch to the clasp
# along both its edges, 6 wide
cy_ = (0.90 * TOP - Z) / (0.24 * TOP) * 500
SRIM = [((318, 205), (452, 305)), ((313, 227), (437, 337))]
# (the gold Meshy ran from the clasp down to his left side, drawn as a rim on v9n, taken off: « Tache dorée sur la
# ceinture à enlever »; it and the specks past its end, round to his side, given the cuirass's leather about them)
tz = used & ~glow & ~eyes & (Z > 0.66 * TOP) & (Z < 0.9 * TOP) & (mx_ > 465) & (mx_ < 725) & (np.abs(X) < 0.42)  # (not his arm)
qx, qy = mx_[tz], cy_[tz]
x0, y0, x1, y1 = 470, 343, 618, 420; ex, ey = x1 - x0, y1 - y0
t = np.clip(((qx - x0) * ex + (qy - y0) * ey) / (ex * ex + ey * ey), 0, 1)
tk = np.zeros_like(tz); tk[tz] = (np.hypot(qx - x0 - t * ex, qy - y0 - t * ey) < 12) | ((qx > 598) & (qx < 722) & (qy > 410) & (qy < 462))
tk &= (gA | K["gold"] | K["neutral"] | K["warm"]) & (box(K["warm"] & used, 8) < 0.6)  # (its pale specks too, Meshy's warm highlights: not his skin)
lsrc = lea & ~gA & ~tk & (Z > 0.66 * TOP) & (Z < 0.9 * TOP)
# (where the leather about it can be read, its mean; elsewhere, on the strap's thin edges turned back, islands of their
# own in the atlas, v9q « Encore une tâche dorée », the cuirass's leather)
tkf = tk & (box(lsrc, 12) <= 0.05)
tk &= ~tkf
for c_ in range(3):
    rgb[..., c_][tk] = bmean_(rgb[..., c_], lsrc, 12)[tk]
rgb[tkf] = np.median(rgb[lsrc], 0)
tk |= tkf
gA &= ~tk
# (v9q, the user on v9p: « Encore une tâche dorée »: Meshy's thin slivers of gold left under the cuirass's V on his left,
# over the strap's top; the V's own rim, broad, kept)
gk_ = gA | K["gold"]
sl = used & ~glow & ~eyes & (gk_ | K["neutral"]) & (box(gk_, 5) < 0.4) & (mx_ > 495) & (mx_ < 580) & (cy_ > 336) & (cy_ < 395) & (np.abs(X) < 0.42) & (Z > 0.66 * TOP)
sl &= box(lsrc, 12) > 0.05
for c_ in range(3):
    rgb[..., c_][sl] = bmean_(rgb[..., c_], lsrc, 12)[sl]
gA &= ~sl
tk |= sl
# (v9q, « Encore une tâche dorée ici »: the cuirass's top edge by the V's outer arm on his left, turned up, Meshy's dull
# gold on it; the cuirass's leather)
FN4 = FN_[np.maximum(FI_, 0)]  # (by faces: turned up, or to his left side, unseen from his front)
up_ = used & ~glow & ~eyes & (mx_ > 470) & (mx_ < 525) & (cy_ > 312) & (cy_ < 352) & (FI_ >= 0) & (np.abs(X) < 0.42) \
    & (((FN4[..., 2] > 0.45) & (FN4[..., 1] > -0.15)) | ((FN4[..., 0] > 0.5) & (mx_ < 505)))
rgb[up_] = np.median(rgb[lsrc], 0)
gA &= ~up_
tk |= up_
print("strap's stray gold taken off", int(tk.sum()), "texels, slivers", int(sl.sum()), flush=True)
fz = used & ~glow & ~eyes & (Z > 0.66 * TOP) & (Z < 0.9 * TOP) & (box(K["warm"] & used, 8) < 0.6) & (mx_ > 290) & (mx_ < 630)
qx, qy = mx_[fz], cy_[fz]; dmin = np.full(qx.shape, np.inf, np.float32)
for (x0, y0), (x1, y1) in SRIM:
    ex, ey = x1 - x0, y1 - y0
    t = np.clip(((qx - x0) * ex + (qy - y0) * ey) / (ex * ex + ey * ey), 0, 1)
    dmin = np.minimum(dmin, np.hypot(qx - x0 - t * ex, qy - y0 - t * ey))
sr = np.zeros_like(fz); sr[fz] = dmin < 3
lg = np.maximum(rgb[sr].max(-1, keepdims=True), 0.7)
rgb[sr] = np.clip(lg * np.array([1.0, 0.76, 0.32]) * 1.05, 0, 1)
gA = gA | sr
print("flap rims", int(fr.sum()), "texels, strap rims", int(sr.sum()), "pale to gold", int(pale.sum()), "to leather", int(lpale.sum()), flush=True)
# The belt drawn anew (the user on v9n, 16/12: « Refaire la ceinture : ses lignes dorées ne sont pas délimitées
# proprement », « Le motif en étoile et son fond gris ne sont pas non plus bien définis »), as board B has it: its two
# gold rims clean bands of one width along lines read off Meshy's (on the waist's map), the upper one rising to a peak
# and the lower one falling to a point over his front, the plate's diamond framed by them; between them the belt's
# leather of one colour (the plate's grey disc gone: the board's plate is the belt's leather); on the plate the board's
# sun, a glowing ring about a deep orange disc and sixteen rays (long up, down and to the sides, shorter between), drawn
# on his front (its height and across) at full sharpness.
def _belt():
    global gA, sun, sunw, skirt_fix, jkeep, jpart, jaw, jgc
    UPR = np.array([(0, 95), (100, 96), (180, 97), (220, 102), (260, 108), (300, 110), (330, 111), (352, 108), (437, 68),
                    (525, 106), (560, 108), (620, 107), (660, 103), (700, 101), (740, 98), (800, 98), (900, 95)], np.float32)
    LWR = LWR_
    HWU, HWL = 9.0, 10.0  # their half widths on the map (the mouldings Meshy made them on)
    KX = 0.75  # across the map against down it, in length (his waist's radius about 0.24)
    bz = used & ~eyes & (np.abs(X) < 0.47) & (Z > 0.55 * TOP) & (Z < 0.72 * TOP) & (np.hypot(X, Y) < 0.4)
    def pdist(qx, qy, line):  # the distance to a broken line, on the map made even
        dm = np.full(qx.shape, np.inf, np.float32)
        for (x0, y0), (x1, y1) in zip(line[:-1], line[1:]):
            ex, ey = (x1 - x0) * KX, y1 - y0
            t = np.clip(((qx - x0) * KX * ex + (qy - y0) * ey) / (ex * ex + ey * ey), 0, 1)
            dm = np.minimum(dm, np.hypot((qx - x0) * KX - t * ex, qy - y0 - t * ey))
        return dm
    qx, qy = mx_[bz], my_[bz]
    du, dl = pdist(qx, qy, UPR), pdist(qx, qy, LWR)
    yu, yl = np.interp(qx, UPR[:, 0], UPR[:, 1]), np.interp(qx, LWR[:, 0], LWR[:, 1])
    LEA = np.median(rgb[lea & bz], 0)
    btw = np.zeros_like(bz); btw[bz] = (qy > yu) & (qy < yl)
    rgb[btw] = LEA
    # (the fringe just over the upper rim, on the cuirass: pale or gold specks there taken to its leather)
    fu = np.zeros_like(bz); fu[bz] = (qy < yu) & (du < HWU + 8)
    fu &= np.abs(rgb - LEA).max(-1) > 0.12  # (Meshy's red there too: a red stripe showed over the rim)
    rgb[fu] = LEA
    # the rims, bevelled: lightest along their middles, a darker line at each edge
    for dd, hw in ((du, HWU), (dl, HWL)):
        on = np.zeros_like(bz); on[bz] = dd < hw
        s_ = np.zeros(bz.shape, np.float32); s_[bz] = np.clip(dd / hw, 0, 1)
        v_ = (0.8 + 0.2 * (1 - s_ ** 2)) * np.where(s_ > 0.8, 0.82, 1.0)
        if hw == HWL: v_[:] = 1 / 1.05  # (v9t, « c'est le dessus du cerclage qu'il faut dorer uniformément »: the lower rim of one gold, its edges' darker lines read as a dark streak along its top from his side)
        rgb[on] = np.clip(v_[on, None] * np.array([1.0, 0.76, 0.32]) * 1.05, 0, 1)
        gA = gA | on
    # (v9q, the user: « Mettre la couleur cuir sur le vêtement qui est sous l'arceau », « tout ce qui n'est pas l'arceau
    # ne doit pas être doré »: the rims' gold painted, by their place on the map, on the surfaces beneath their mouldings
    # too, the cuirass and the flaps' edges, seen from his side; there the leather: the rims on the outermost faces only)
    # (face by face, their edges the mesh's: a face of the cuirass or a flap's edge under a moulding, by his front's
    # sides, is one lying well within the moulding's faces about it on the map, or turned to his side across the belt)
    fx_, fy_ = FC_[:, 0], FC_[:, 1]; fr_ = np.hypot(fx_, fy_)
    fmx = (np.arctan2(fx_, -fy_) / np.pi + 1) * 450; fmy = (0.72 * TOP - FC_[:, 2]) / (0.32 * TOP) * 500
    fdu, fdl = pdist(fmx, fmy, UPR), pdist(fmx, fmy, LWR)
    fon = ((fdu < HWU + 2) | (fdl < HWL + 2)) & (np.abs(fx_) < 0.47) & (fr_ < 0.4) & (FC_[:, 2] > 0.55 * TOP) & (FC_[:, 2] < 0.72 * TOP)
    fside = ((fmx > 460) & (fmx < 540)) | ((fmx > 360) & (fmx < 440))
    fk = (np.floor(fmx / 8) * 1000 + (fdu < fdl)).astype(np.int64)  # (across, 8 on the map, all along each rim's width)
    uk, ik = np.unique(fk[fon], return_inverse=True)
    lo = np.full(len(uk), 9.0); np.minimum.at(lo, ik, fr_[fon]); hi = np.full(len(uk), -1.0); np.maximum.at(hi, ik, fr_[fon])
    flo = np.full(len(fr_), 9.0); fhi = np.full(len(fr_), -1.0); flo[fon] = lo[ik]; fhi[fon] = hi[ik]
    fnz, fnx, fny = FN_[:, 2], FN_[:, 0], FN_[:, 1]
    fyu = np.interp(fmx, UPR[:, 0], UPR[:, 1])
    fup = (fdu < fdl) & ((fmy < fyu - 6) | (np.abs(fnz) > 0.2))  # (not the upper moulding's own bevel above, from his front it bit into it)
    fund = fon & fside & ~fup & (fnz > -0.3) & (((fr_ < fhi - 0.012) & (fnz < 0.3)) | ((np.abs(fnx) > 0.85) & (np.abs(fny) < 0.45) & (fdl < HWL + 2)))
    ur = bz & (FI_ >= 0) & fund[np.maximum(FI_, 0)]
    rgb[ur] = LEA
    gA = gA & ~ur
    print("under the rims' mouldings, to leather:", int(ur.sum()), flush=True)
    # the sun, on his front: across and up from its middle, in metres
    SC = np.array([-0.021, 2.205])
    inner = np.zeros_like(bz); inner[bz] = (qy > yu) & (qy < yl) & (du > HWU) & (dl > HWL)
    ps = inner & (N_[..., 1] < -0.2) & (Y < -0.08)
    sx_, sz_ = X - SC[0], Z - SC[1]
    rr_ = np.hypot(sx_, sz_); an_ = np.arctan2(sx_, sz_)  # 0 straight up
    FE = 0.0012  # the edges' softness
    def cov(d): return np.clip(0.5 - d / FE, 0, 1)  # inside where d < 0
    R0, R1, R2 = 0.033, 0.047, 0.052  # the disc, the ring's outer edge, the rays' feet
    disc = cov(rr_ - R0)
    ring_ = np.clip(cov(rr_ - R1) - disc, 0, 1)
    ray = np.zeros_like(rr_); rcore = np.zeros_like(rr_)
    for i in range(16):
        L, W0 = ((0.128, 0.014) if i % 4 == 0 else (0.098, 0.011) if i % 2 == 0 else (0.075, 0.008))
        a0 = i * np.pi / 8
        al = (an_ - a0 + np.pi) % (2 * np.pi) - np.pi
        along, acr = rr_ * np.cos(al), np.abs(rr_ * np.sin(al))
        f = np.clip((along - R2) / (L - R2), 0, 1)
        wd = W0 * (1 - f)  # a spike from its foot to its tip
        c_ = cov(acr - wd) * cov(R2 - along) * cov(along - L)
        ray = np.maximum(ray, c_)
        rcore = np.maximum(rcore, c_ * np.clip(1 - acr / np.maximum(wd, 1e-6), 0, 1))
    ray *= (1 - cov(rr_ - R1))
    base = rgb.copy()
    col = base * 1.0
    ringc = np.array([1.0, 0.86, 0.42]) * (1 - np.abs(rr_ - (R0 + R1) / 2)[..., None] / ((R1 - R0) / 2) * 0.3)
    discc = np.array([0.92, 0.42, 0.06]) * (0.8 + 0.2 * np.clip(rr_ / R0, 0, 1))[..., None]
    rayc = np.array([1.0, 0.62, 0.12]) * (1 - rcore[..., None]) + np.array([1.0, 0.9, 0.5]) * rcore[..., None]
    for wgt, c_ in ((disc, discc), (ring_, ringc), (ray, rayc)):
        col = col * (1 - wgt[..., None]) + c_ * wgt[..., None]
    rgb[ps] = np.clip(col[ps], 0, 1)
    sunw = np.zeros(bz.shape, np.float32); sunw[ps] = np.maximum(np.maximum(ring_, ray), 0.55 * disc)[ps]
    sun = sunw > 0.02
    # Under the lower rim (« Ici, la bordure dorée n'est pas claire »): Meshy's gold and the old rim's gold left below the
    # new one, as a second blurred border along its point and where the flaps meet it, taken to what lies there: the
    # flaps' leather, the skirt's red (the red also up to the new rim, where the old one stood lower), the flaps' own
    # gold rims kept
    fq = np.full(qx.shape, np.inf, np.float32)
    for (x0, y0), (x1, y1) in FRIM:
        ex, ey = x1 - x0, y1 - y0
        t = np.clip(((qx - x0) * ex + (qy - y0) * ey) / (ex * ex + ey * ey), 0, 1)
        fq = np.minimum(fq, np.hypot(qx - x0 - t * ex, qy - y0 - t * ey))
    flp = inpoly(qx, qy, FLAPS[0]) | inpoly(qx, qy, FLAPS[1])
    ybq = np.interp(qx, BELT[:, 0], BELT[:, 1])
    below = (qy > yl) & (dl >= HWL) & (fq > 9) & (np.abs(X[bz]) < 0.47)
    goldish = (gA | K["gold"] | K["neutral"])[bz] & ~K["warm"][bz]
    tofl = np.zeros_like(bz); tofl[bz] = below & flp & goldish & (dl < HWL + 14)
    rgb[tofl] = LEA
    skirt_fix = np.zeros_like(bz); skirt_fix[bz] = below & ~flp & ((goldish & (dl < HWL + 14)) | (qy < ybq + 6))
    gA = gA & ~tofl & ~skirt_fix
    # Where the flaps' inner rims meet it (v9q, the user on v9p: « Il y a encore un peu de glitch ici », « la couture
    # dorée semble faire un zig zag soudain », « La couture doit rejoindre simplement la ceinture, enlever les petits
    # crochets ou dents », « Ici ça doit être doré, dans ce repli sous l'arceau doré de ceinture »): under the rim, about
    # each meeting, all drawn anew: the flap's rim along its line up into the belt's, the fold under the belt's rim (its
    # faces turned down) gold, the flap's leather above its rim, the skirt's red below it
    dj = np.full(qx.shape, np.inf, np.float32); inj = np.zeros(qx.shape, bool)
    for (x0, y0), (x1, y1) in FRIM[1:3]:
        ex, ey = x1 - x0, y1 - y0
        t = np.clip(((qx - x0) * ex + (qy - y0) * ey) / (ex * ex + ey * ey), 0, 1)
        d_ = np.hypot(qx - x0 - t * ex, qy - y0 - t * ey)
        near_ = d_ < dj; dj = np.where(near_, d_, dj)
        inj = np.where(near_, (ex * (qy - y0) - ey * (qx - x0)) < 0, inj)
    jz = (qy > yl) & (dl >= HWL) & (qy < yl + HWL + 35) & (((qx > 295) & (qx < 390)) | ((qx > 485) & (qx < 580))) & (np.abs(X[bz]) < 0.47)
    # (the surfaces under the outermost at the same place, the skirt's top beneath the flap's edge, painted alike they
    # showed past its edge as gold steps: there the skirt's red, in shade)
    rq = np.hypot(X[bz], Y[bz]); kb = (np.floor(qx / 2) * 1000 + np.floor(qy / 2)).astype(np.int64)
    rmx = np.full(qx.shape, -1.0, np.float32)
    if jz.any():
        fc = jz & (N_[bz][:, 2] > -0.3)  # (the outermost among faces turned out: the belt's moulding, turned down, stands out past the flap)
        u_, inv_ = np.unique(kb[fc], return_inverse=True); mx_r = np.full(len(u_), -1.0); np.maximum.at(mx_r, inv_, rq[fc])
        rmx[fc] = mx_r[inv_]
    deep = jz & (rq < rmx - 0.012)
    # (v9v, « la couture dorée entre la partie rouge et la partie cuir n'est pas très claire »: that test, texel by texel,
    # bit small red teeth into the rim along the flap's edge; v9w, « Il faut enlever toute cette partie dorée, elle
    # appartient au pan rouge »: the teeth taken into the red, the red pan's top below the flap's edge all red)
    dF = np.zeros(bz.shape, np.float32); dF[bz] = deep; deep = jz & (box(dF, 4)[bz] > 0.2)
    inj0 = inj.copy(); inj &= ~deep
    hwj = np.where(inj, 4.0, 7.5)
    AA = 3.0  # (its edges soft over half a texel or so: the atlas is coarse there, a hard edge read as steps)
    aj = np.clip((hwj - dj) / AA + 0.5, 0, 1)
    rimj = (aj > 0.02) & ~deep
    # (and an outer face alone among deeper ones along the rim's line, a gold speck on the red: the rim where most of
    # the band about it, on the map, is outer)
    kb4 = (np.floor(qx / 4) * 1000 + np.floor(qy / 4)).astype(np.int64)
    inb = jz & (dj < np.where(inj0, 4.0, 7.5) + AA / 2)
    if inb.any():
        u_, inv_ = np.unique(kb4[inb], return_inverse=True)
        frac = np.bincount(inv_, rimj[inb].astype(np.float64)) / np.bincount(inv_)
        ok = np.ones(qx.shape, bool); ok[inb] = frac[inv_] > 0.2
        rimj &= ok
    # (on the skirt's side, faces turned down and to his side, as seen from his side: on the flap's, or turned to his front,
    # they showed as gold teeth into the leather and the red)
    fold = ~rimj & ~inj0 & (N_[bz][:, 2] < -0.3) & (N_[bz][:, 1] > -0.35)
    # (and the skirt's corner between the two rims, close under both, the fold one sees from his side)
    fold |= ~rimj & ~inj0 & (dl < HWL + 10) & (dj < 24)
    def on_(m): a = np.zeros_like(bz); a[bz] = jz & m; return a
    J, gj, fj, lj, rj = on_(np.ones_like(jz)), on_(rimj), on_(fold), on_(~rimj & ~fold & inj), on_(~rimj & ~fold & ~inj)
    rgb[lj] = LEA
    rgb[rj] = np.array([0.42, 0.1, 0.05])
    sj = np.zeros(bz.shape, np.float32); sj[bz] = np.clip(dj / hwj, 0, 1)
    vj = (0.8 + 0.2 * (1 - sj ** 2)) * np.where(sj > 0.8, 0.82, 1.0)
    aw = np.zeros(bz.shape, np.float32); aw[bz] = aj
    ib = np.zeros_like(bz); ib[bz] = inj
    base_j = np.where(ib[..., None], LEA, np.array([0.42, 0.1, 0.05]))
    jgc = np.zeros_like(rgb); jgc[gj] = np.clip(vj[gj, None] * np.array([1.0, 0.76, 0.32]) * 1.05, 0, 1)
    rgb[gj] = jgc[gj] * aw[gj, None] + base_j[gj] * (1 - aw[gj, None])
    jaw = aw
    # (« Ici c'est l'arceau, ça doit être uniformément doré »: the lower rim's underside, its faces turned down, all round
    # under it, the rim's own gold)
    FNb = FN_[np.maximum(FI_, 0)][bz]  # (the faces' own normals: the texels' smoothed ones left their edges red)
    fa = np.zeros_like(bz); fa[bz] = jz & (FI_[bz] >= 0) & (dl < HWL + 12) & (FNb[:, 2] < -0.3) & (np.abs(FNb[:, 0]) > 0.4) & (FNb[:, 1] > -0.3)  # (turned to his side: from his front they showed as spikes)
    # (v9s, « Ici tout doit être doré sur le cerclage »: those faces whole, by their own centres, red was left at their edges)
    fyl = np.interp(fmx, LWR[:, 0], LWR[:, 1])
    FA = (np.abs(fx_) < 0.47) & (fr_ < 0.4) & (FC_[:, 2] > 0.55 * TOP) & (FC_[:, 2] < 0.72 * TOP) & (fdl < HWL + 14) & (fmy > fyl) & (((fmx > 455) & (fmx < 590)) | ((fmx > 285) & (fmx < 445))) \
        & (fnz < -0.3) & (np.abs(fnx) > 0.4) & (fny > -0.3)
    fa = fa | (bz & (FI_ >= 0) & FA[np.maximum(FI_, 0)])
    fj = fj | fa
    gj = gj & ~fj; lj = lj & ~fj; rj = rj & ~fj; tofl &= ~fj
    rgb[fj] = np.array([1.0, 0.76, 0.32]) * 1.0
    skirt_fix = ((skirt_fix & ~J) | rj) & ~fj
    gA = (gA & ~J) | gj | fj
    # (kept from the skirt's velvet below, Meshy painted them red; the rims' soft outer edges blended into it after)
    jpart = gj & ~ib & (aw < 0.999)
    # (v9w: their soft edges, blended into the velvet's red after, showed as pale points along the red pan's top; there
    # the edge hard, gold or the skirt's red)
    hg = jpart & (aw >= 0.5); hr = jpart & (aw < 0.5)
    rgb[hg] = jgc[hg]; rgb[hr] = np.array([0.42, 0.1, 0.05])
    gA = gA & ~hr; skirt_fix = skirt_fix | hr; gj = gj & ~hr; jpart = np.zeros_like(jpart)
    jkeep = fj | lj | (gj & ~jpart)
    # (the cuirass's shell under the upper moulding: lying no higher than the shell just over the rim, across the same
    # place, where the moulding stands 0.01 and more proud of it)
    qr = np.hypot(X, Y)[bz]
    kb = np.floor(qx / 4).astype(np.int64)
    ab = (qy < yu) & (du > HWU + 4) & (du < HWU + 16)
    base = np.full(kb.max() + 2, np.nan)
    for k_ in np.unique(kb[ab]): base[k_] = np.median(qr[ab & (kb == k_)])
    bk = base[kb]
    sh = np.zeros_like(bz); sh[bz] = (du < HWU + 3) & np.isfinite(bk) & (qr < bk + 0.006)
    rgb[sh] = LEA; gA = gA & ~sh; jkeep = jkeep & ~sh; jpart = jpart & ~sh
    print("cuirass under the upper moulding, to leather:", int(sh.sum()), flush=True)
    # (v9s, « Rendre plus propre cette ligne dorée entre la partie en cuir et la partie rouge »: the lower rim likewise, over
    # its middle the belt's leather wherever no moulding stands proud of the belt just over it)
    al = (qy < yl) & (dl > HWL + 4) & (dl < HWL + 16) & ~sun[bz]
    basel = np.full(kb.max() + 2, np.nan)
    for k_ in np.unique(kb[al]): basel[k_] = np.median(qr[al & (kb == k_)])
    bl = basel[kb]
    sl_ = np.zeros_like(bz); sl_[bz] = (qy < yl) & (dl < HWL + 3) & np.isfinite(bl) & (qr < bl + 0.006) & ~jz
    sl_[bz] |= (qy < yl) & (dl < HWL + 3) & (qx > 392) & (qx < 519) & (qr > 0.222)  # (the sun's plate: the rim goes under it)
    sl_[bz] |= (qy < yl - 2) & (dl < HWL + 3) & (qx > 355) & (qx <= 392) & (qr > 0.242)  # (its left edge, standing over the rim)
    sl_ &= ~sun
    rgb[sl_] = LEA; gA = gA & ~sl_; jkeep = jkeep & ~sl_; jpart = jpart & ~sl_
    # (v9w, « Enlever ce dépassement de doré sur le pan de cuir avec des petites pointes »: below it likewise, by his sides,
    # what lies deeper than the moulding's middle in the same place is the flap's leather or the skirt's red)
    am_ = (dl < 4) & ~sun[bz]
    basec = np.full(kb.max() + 2, np.nan)
    for k_ in np.unique(kb[am_]): basec[k_] = np.median(qr[am_ & (kb == k_)])
    bc = basec[kb]
    sb = np.zeros_like(bz); sb[bz] = (qy > yl) & (dl < HWL + 3) & np.isfinite(bc) & (qr < bc - 0.006) & (((qx > 505) & (qx < 600)) | ((qx > 275) & (qx < 370)))
    sb &= ~(fj | sun)
    sbl = sb & ib; sbr = sb & ~ib
    rgb[sbl] = LEA; rgb[sbr] = np.array([0.42, 0.1, 0.05])
    gA = gA & ~sb; jkeep = (jkeep & ~sbr) | sbl; jpart = jpart & ~sb; skirt_fix = skirt_fix | sbr
    print("under the lower moulding, by his sides, to leather", int(sbl.sum()), "to red", int(sbr.sum()), flush=True)
    # (v9t, « le dessus du cerclage qu'il faut dorer uniformément »: by his sides, under the rim's line on the map, a face
    # mostly the rim's or the fold's gold is the cerclage's whole: its other texels, Meshy's dark orange, gold too)
    rim_g = (on | fj) & ~sl_
    zf = bz & (FI_ >= 0) & (my_ > np.interp(mx_, LWR[:, 0], LWR[:, 1])) & (((mx_ > 480) & (mx_ < 590)) | ((mx_ > 285) & (mx_ < 394)))  # (v9u, « Retirer cette tache rouge »: down to the V's sides; the teeth on the red there were the skirt's deep faces, left out below)
    fid = FI_[zf]; nf = np.bincount(fid, minlength=len(FC_)); ng = np.bincount(fid, rim_g[zf].astype(np.float64), minlength=len(FC_))
    fg = (nf > 0) & (ng > 0.5 * nf) & (fr_ > 0.212)  # (the skirt's faces deep under it, painted gold by their place on the map, left out)
    # (v9u, « Retirer ces taches marrons »: under the rim by the flap, its underside's faces turned down, gold whole)
    fzn = ((fmx > 480) & (fmx < 590)) | ((fmx > 285) & (fmx < 394))
    fg |= fzn & (fnz < -0.5) & (fdl < HWL + 14) & (fr_ > 0.212) & (fmy > np.interp(fmx, LWR[:, 0], LWR[:, 1])) & (np.abs(fx_) < 0.47) & (FC_[:, 2] > 0.55 * TOP) & (FC_[:, 2] < 0.72 * TOP)
    cg = zf & fg[np.maximum(FI_, 0)] & ~rim_g & ~sun
    rgb[cg] = np.array([1.0, 0.76, 0.32]); gA = gA | cg; jkeep = jkeep | cg; jpart = jpart & ~cg
    print("cerclage's faces made whole gold:", int(fg.sum()), "faces,", int(cg.sum()), "texels", flush=True)
    # (v9v, « une petite tache marron et une petite tache ... qui déborde », in the corner between the cerclage and the red
    # skirt by his side: the skirt's faces deep within that corner, turned to his side, Meshy's brown and a pale fleck on
    # them, the skirt's red)
    dk = bz & (np.hypot(X, Y) < 0.2) & ~((fj | cg) & (FN_[np.maximum(FI_, 0)][..., 2] < -0.4)) & (my_ > np.interp(mx_, LWR[:, 0], LWR[:, 1])) & (my_ < np.interp(mx_, LWR[:, 0], LWR[:, 1]) + 40) \
        & (((mx_ > 470) & (mx_ < 520)) | ((mx_ > 354) & (mx_ < 404))) & ~sun  # (v9w, « un pan de doré dépasse sur le pan rouge »: up to under the V's lower point)
    # (the rim's underside, turned down, kept gold)
    rgb[dk] = np.array([0.5, 0.12, 0.08]); gA = gA & ~dk; jkeep = jkeep | dk; jpart = jpart & ~dk; skirt_fix = skirt_fix & ~dk  # (kept from the velvet: its sheen, on faces turned to his side, made the pale fleck)
    # (« quelques petites taches marrons sur le rebord du cerclage », « la couture dorée ... n'est pas très claire »: the
    # texels just past each face's own, read when the map is sampled at its edges, kept Meshy's paint where the faces were
    # repainted whole: there each takes its neighbours' new colour)
    own = used & (FI_ >= 0); mg = bz & used & ~own; acc = own.copy()
    for _ in range(3):
        r_ = mg & ~acc & (box(acc, 1) > 0)
        if not r_.any(): break
        # (v9w: from the gold neighbours alone or the others alone, whichever more: their mean, gold and red, made orange points)
        ag, ao = acc & gA, acc & ~gA
        tg = r_ & (box(ag, 1) >= box(ao, 1)); to = r_ & ~tg
        for c_ in range(3):
            rgb[..., c_][tg] = (box(rgb[..., c_] * ag, 1) / np.maximum(box(ag, 1), 1e-6))[tg]
            rgb[..., c_][to] = (box(rgb[..., c_] * ao, 1) / np.maximum(box(ao, 1), 1e-6))[to]
        gA = gA | tg
        acc |= r_
    # (and their place in what follows with them: the skirt's velvet, painted after, took them back to red)
    mgd = mg & acc
    kf = box(jkeep & own, 3) / np.maximum(box(own, 3), 1e-6); gf = box(gA & own, 3) / np.maximum(box(own, 3), 1e-6)
    gl_ = mgd & (rgb[..., 1] > 0.6 * rgb[..., 0]) & (rgb[..., 2] < 0.5 * rgb[..., 0]) & (rgb[..., 0] > 0.6)  # (gold ones out of the velvet too: its sheen made them pale points)
    jkeep = jkeep | (mgd & (kf > 0.5)) | gl_; gA = gA | (mgd & (gf > 0.5)) | gl_; jpart = jpart & ~((mgd & (kf > 0.5)) | gl_)
    print("corner's deep faces to red:", int(dk.sum()), "texels; faces' margins recoloured:", int((mg & acc).sum()), flush=True)
    print("belt under the lower moulding, to leather:", int(sl_.sum()), flush=True)
    print("flaps meeting the belt redrawn:", int(J.sum()), "texels, rims", int(gj.sum()), "fold", int(fj.sum()), flush=True)
    print("under the lower rim: to the flaps' leather", int(tofl.sum()), "to the skirt's red", int(skirt_fix.sum()), flush=True)
    print("belt redrawn: between its rims", int(btw.sum()), "fringe", int(fu.sum()), "sun", int(sun.sum()), "texels", flush=True)
_belt()
# The bracers drawn anew (« Texture pas propre », « Limite haute du brassard pas nette », « Ici l'arceau doré qui fait le
# tour du bras doit être mieux dessiné »): read about each forearm's own line, the angle round it and the length along
# it, the bracer's top where Meshy's skin gives way to its leather and the gold hoop where its gold runs, each smoothed into a
# clean ring (two harmonics round the arm); below the top the leather of one colour down to the wrist's cuff, a darker
# edge at the lip, the skin over it, the hoop a bevelled gold band of one width.
def _bracers():
    global gA
    def fourier(a, v):
        A = np.stack([np.ones_like(a), np.cos(a), np.sin(a), np.cos(2 * a), np.sin(2 * a)], -1)
        return np.linalg.lstsq(A, v, rcond=None)[0]
    def four_at(cf, a): return cf[0] + cf[1] * np.cos(a) + cf[2] * np.sin(a) + cf[3] * np.cos(2 * a) + cf[4] * np.sin(2 * a)
    for sg in (1, -1):
        am = used & (X * sg > 0.5) & (Z > 1.55) & (Z < 2.45)
        Q = P_[am]; c0 = Q.mean(0); ax = np.linalg.svd(Q - c0, full_matrices=False)[2][0]
        if ax[2] < 0: ax = -ax
        e1 = np.array([0, -1, 0.]) - ax * -ax[1]; e1 /= np.linalg.norm(e1); e2 = np.cross(ax, e1)
        t_ = (Q - c0) @ ax; Rr = Q - c0 - np.outer(t_, ax)
        a_ = np.arctan2(Rr @ e2, Rr @ e1); r_ = np.linalg.norm(Rr, axis=1)
        g_ = gA[am]; na = N_[am] @ ax
        bins = ((a_ + np.pi) / (2 * np.pi) * 36).astype(int) % 36
        la, lt, ba, bt = [], [], [], []
        w_ = K["warm"][am]
        for b in range(36):  # (going down the arm, the first height where Meshy's skin gives way to its leather for good)
            sb = bins == b
            steps = np.arange(0.42, 0.10, -0.005)
            fw = np.array([w_[sb & (t_ < u) & (t_ >= u - 0.01)].mean() if (sb & (t_ < u) & (t_ >= u - 0.01)).sum() > 4 else 1.0 for u in steps])
            low_ = fw < 0.4
            k = next((i for i in range(len(steps) - 3) if low_[i:i + 4].all()), None)
            if k is not None: la.append(np.median(a_[sb])); lt.append(steps[k])
        cl = fourier(np.array(la), np.array(lt))
        tl = four_at(cl, a_)
        for b in range(36):
            s = (bins == b) & g_ & (t_ > 0.04) & (t_ < tl - 0.02)
            if s.sum() > 10: ba.append(np.median(a_[s])); bt.append(np.median(t_[s]))
        cb = fourier(np.array(ba), np.array(bt))
        tb = four_at(cb, a_)
        print("bracer", sg, "lip", np.round(cl, 3).tolist(), "hoop", np.round(cb, 3).tolist(), flush=True)
        LEAa = np.median(rgb[am][(t_ < tl - 0.02) & (t_ > -0.04) & ~g_ & lea[am]], 0)
        SKa = np.median(rgb[am][(t_ > tl + 0.03) & K["warm"][am]], 0)
        out = rgb[am]
        brc = (t_ < tl) & (t_ > -0.04) & ~(g_ & (t_ < 0.0))
        out[brc] = LEAa
        edge = (t_ < tl) & (t_ > tl - 0.006)
        out[edge] = LEAa * 0.7
        # (the skin just over the lip: Meshy's pale or leather fringe taken to the skin's own colour about it)
        over = (t_ >= tl) & (t_ < tl + 0.03) & ~edge & (np.abs(out - SKa).max(-1) > 0.15)
        out[over] = SKa
        d_ = np.abs(t_ - tb); HB = 0.009
        hoop = d_ < HB
        s_ = np.clip(d_ / HB, 0, 1)
        v_ = (0.8 + 0.2 * (1 - s_ ** 2)) * np.where(s_ > 0.8, 0.82, 1.0)
        out[hoop] = LEAa  # (v9y: the hoop is cut in the mesh further on, gold faces of their own; painted, it blurred)
        rgb[am] = out
        gq = gA[am]; gq[brc] = False; gA[am] = gq
        print("bracer", sg, "leather", int(brc.sum()), "lip", int(edge.sum()), "skin over", int(over.sum()), "hoop", int(hoop.sum()), flush=True)
        BR_.append((c0, ax, e1, e2, cb, float(np.median(r_)), HB, float(np.median(tl))))
BR_ = []
_bracers()
# The key round the skirt's hem drawn anew (« Les clefs du bas de la jupe sont à refaire plus précisément »): Meshy's
# blurred one replaced by the board's running key, a square spiral a tile between two rules, glowing yellow on the dark
# red, laid round him by each texel's place on the mesh (its angle about his axis, its height) between the rules Meshy
# painted. Not on his skin (the thighs under the skirt, away from the key's islands in the atlas) nor his hands.
KEY = np.array([[c == "#" for c in row] for row in (
    "########", "........", "#######.", "#.....#.", "#.###.#.", "#.#.#.#.", "#.#...#.", "#.#####.", "#.......", "########")], np.float32)
kz = Z[key]; zlo, zhi = np.percentile(kz, 1), np.percentile(kz, 99); bh = zhi - zlo
skin_src = K["warm"] & (box(key, 10) == 0)
th = np.arctan2(X, -Y)  # 0 at his front
# The band follows the hem (the user on v6, 15/12: « ça ne suit pas la courbe de la jupe »; a level band between two
# heights cut across it where the hem dips and rises): the skirt's lowest edge read angle by angle off its own texels
# (its reds and Meshy's key, never his skin), eased round him, and the key laid at a height above it.
NB = 90
skirt = used & ~sun & ~eyes & (K["red"] | (box(key, 10) > 0)) & ~skin_src & (np.abs(X) < 0.62) & (Z > zlo - 0.4) & (Z < zhi + 0.1)
bi = (((th[skirt] / (2 * np.pi) + 0.5) * NB).astype(int)) % NB
zs = Z[skirt]
hem_b = np.array([np.percentile(zs[bi == k], 1.5) if (bi == k).sum() > 50 else np.nan for k in range(NB)])
ok_ = ~np.isnan(hem_b)
hem_b = np.interp(np.arange(NB), np.flatnonzero(ok_), hem_b[ok_], period=NB)
for _ in range(4): hem_b = (np.roll(hem_b, 1) + 2 * hem_b + np.roll(hem_b, -1)) / 4
tf = (np.nan_to_num(th) / (2 * np.pi) + 0.5) * NB - 0.5
k0 = np.floor(tf).astype(int); t_ = tf - k0
hem_at = hem_b[k0 % NB] * (1 - t_) + hem_b[(k0 + 1) % NB] * t_
print("hem round him", np.round(hem_b[::9], 3).tolist(), flush=True)
MARGIN = 0.12 * bh  # the red below the lower rule, as on the board
Zr = Z - hem_at
band = used & ~sun & ~eyes & (Zr > -0.02) & (Zr < MARGIN + bh * 1.12) & (np.abs(X) < 0.62) & ~(skin_src & (Zr < MARGIN))
# along it the tiles spaced by the hem's own length (it is wider at his sides than at his front: spaced by the angle
# they came out narrow on his front and back, wide at his sides): its radius angle by angle, the length run round
rad_ = np.hypot(X[band], Y[band]); bb_ = (((th[band] / (2 * np.pi) + 0.5) * NB).astype(int)) % NB
R_b = np.array([np.median(rad_[bb_ == k]) if (bb_ == k).sum() > 50 else np.nan for k in range(NB)])
ok_ = ~np.isnan(R_b); R_b = np.interp(np.arange(NB), np.flatnonzero(ok_), R_b[ok_], period=NB)
for _ in range(4): R_b = (np.roll(R_b, 1) + 2 * R_b + np.roll(R_b, -1)) / 4
dth = 2 * np.pi / NB
seg = np.sqrt(R_b ** 2 + ((np.roll(R_b, -1) - R_b) / dth) ** 2) * dth  # (bin k to k+1)
cum = np.r_[0, np.cumsum(seg)]; L_ = cum[-1]
ntile = max(8, int(round(L_ / (0.8 * bh))))
s_at = cum[k0 % NB] + seg[k0 % NB] * t_  # the length from his back's middle (bin 0 at -pi)
s_front = np.interp(NB / 2 - 0.5, np.arange(NB + 1), cum)
R = L_ / (2 * np.pi)
fu = (((s_at - s_front) / L_ * ntile + 0.5) % 1) * 8  # (a tile centred on his front)
fv = np.clip((MARGIN + bh - Zr) / bh, 0, 0.9999) * 10
def key_at(fu, fv, aa=0.02):  # the tile's square cells, their edges smoothed over `aa` of a cell (about a texel)
    # (v9o, the user: « Rendre le dessin des clefs plus preci »: read bilinearly and sharpened threefold, its edges
    # spread over a third of a cell and its corners came out rounded; now each cell square, read at 3 x 3 points)
    g = lambda u, v: KEY[np.clip(np.floor(v), 0, 9).astype(int), np.floor(u).astype(int) % 8]
    o = (-aa, 0.0, aa)
    return sum(g(fu + a, fv + b) for a in o for b in o) / 9.0
kv = np.zeros((h, w), np.float32)
kv[band] = key_at(fu[band], fv[band])
inside = band & (Zr >= MARGIN) & (Zr <= MARGIN + bh)
kv[band & ~inside] = 0
zlo, zhi = float(hem_b.min()), float(hem_b.max())  # (for the print below: the hem's range)
line = np.array([1.0, 0.82, 0.3]); red = np.array([0.42, 0.1, 0.05])
rgb[band] = red * (1 - kv[band, None]) + line * kv[band, None]
# Meshy's old key's paint left past the new band (pale streaks over its top rule and at its sides once the hem's relief
# was smoothed, v8): its texels about the hem, outside the band, given the skirt's own red there
old = (box(key, 3) > 0) & used & ~band & (Zr > -0.05) & (Zr < MARGIN + 2.2 * bh) & (np.abs(X) < 0.62) & ~skin_src
sk_red = K["red"] & used & ~glow & (Zr > MARGIN + 1.3 * bh) & (Zr < MARGIN + 2.5 * bh) & (np.abs(X) < 0.5)
if old.any() and sk_red.any():
    rgb[old] = np.median(rgb[sk_red], 0)
print("old key texels repainted", int(old.sum()), flush=True)
# Meshy's dark red stains on the skirt's cloth (« Il y a aussi une tâche rouge sombre un peu plus haut »): the texels
# speckled darker than their close neighbourhood, where such specks crowd (the pleats' broad shadows left alone:
# taking those too lit them in pale wedges), given their neighbourhood's colour
cloth = K["red"] & used & ~glow & ~band & (Zr > MARGIN + 1.15 * bh) & ~lea & (np.abs(X) < 0.62) & ~jkeep & ~jpart
lum = rgb.mean(-1)
def bmean(v, m, rad): return box(v * m, rad) / np.maximum(box(m.astype(np.float32), rad), 1e-6)
loc = bmean(lum, cloth, 20)
speck = cloth & (lum < 0.8 * bmean(lum, cloth, 4))
stain = cloth & (box(speck, 6) > 0.2) & (lum < 0.92 * loc)
stain = (box(stain, 2) > 0) & cloth
clean = cloth & ~stain
far = stain & (box(clean, 12) < 0.05)  # (a stain's heart, no clean texel near: read further out)
for c_ in range(3):
    rgb[..., c_][stain & ~far] = bmean(rgb[..., c_], clean, 12)[stain & ~far]
    rgb[..., c_][far] = bmean(rgb[..., c_], clean, 40)[far]
print("skirt stains repainted", int(stain.sum()), "texels", flush=True)
# The skirt painted as a cloth one can see (the user on v9e, 16/12: « Est il possible d'améliorer la texture de la jupe,
# soit sous forme de velours ou de tissu un peu plus visible? »): a velvet, by paint (« on se repose davantage sur la
# peinture que sur le rendu 3D des matériaux »): its pile lighter where the pleats turn away (velvet catches the light
# on its edges), crushed in soft patches, and a fine twill read on it, laid by each texel's place round him (its
# length along the hem, its height), so that the key's strip below carries on the same weave
def weave(s, z):
    """The cloth's paint factor at a length s round him and a height z (metres, his 3.5 tall)."""
    tw = ((s + z) / 0.02) % 1  # the twill's diagonal ribs, 2 cm apart
    rib = 1 - np.abs(tw * 2 - 1)
    thread = 0.5 + 0.5 * np.sin(2 * np.pi * (s - z) / 0.005)  # the weft across them
    crush = sum(np.sin(a * s + b * z + c) for a, b, c in ((23.0, 9.0, 0.3), (-11.0, 31.0, 1.7), (37.0, -17.0, 4.1), (7.0, 47.0, 2.2))) / 4
    return 0.9 + 0.1 * rib + 0.02 * thread + 0.08 * crush  # (v9m, A: finer ribs fainter, they flickered from afar)
vel = cloth | (K["red"] & used & ~glow & ~band & (Zr > MARGIN + bh) & ~lea & (np.abs(X) < 0.62))
rad_v = np.stack([X, Y], -1); rad_v /= np.maximum(np.linalg.norm(rad_v, axis=-1, keepdims=True), 1e-6)
facing = np.abs((N_[..., :2] * rad_v).sum(-1))  # (1 where the cloth faces straight out, 0 on a pleat's turn)
sheen = np.clip(1 - facing, 0, 1) ** 1.5
fac = weave(np.nan_to_num(s_at), np.nan_to_num(Z))
pile = np.array([1.0, 0.55, 0.5])  # (velvet's sheen: its red going pinker and lighter)
# (its paint evened out first, the user on v9m: « Taches présentes »: Meshy's darker patches, cut square by its
# atlas, still showed above the key; the cloth one red, a little darker where a pleat turns away, its own paint a trace)
vel |= used & ~glow & (Zr > MARGIN + bh + 0.004) & ~lea & ~gA & ~K["gold"] & ~K["warm"] & (np.abs(X) < 0.47) & under & (Z < 0.62 * TOP)  # (its dark shadows painted in, of no kind, and the band's plain red above the key's upper rule, on faces left out of the strip)
vel |= skirt_fix  # (and the skirt's top under the belt's new lower rim, _belt)
vel = (vel & ~jkeep) | jpart
fl_ = np.median(rgb[vel], 0) * (0.86 + 0.14 * facing[vel, None])
rgb[vel] = np.clip(0.85 * fl_ + 0.15 * rgb[vel], 0, 1)
rgb_cloth = rgb.copy()  # (the cloth before its weave: the key's strip reads it, and lays the weave on in its own place)
rgb[vel] = np.clip(rgb[vel] * fac[vel, None] * (0.88 + 0.12 * facing[vel, None]) + pile * (0.45 * sheen[vel, None]) * rgb[vel].max(-1, keepdims=True), 0, 1)
rgb[jpart] = jgc[jpart] * jaw[jpart, None] + rgb[jpart] * (1 - jaw[jpart, None])
# (the strip reads the cloth with its sheen, all but the weave it lays on itself: without, its top edge showed darker
# in teeth across the pleats, the user on v9m: « Taches présentes »)
rgb_cloth[vel] = np.clip(rgb_cloth[vel] * (0.88 + 0.12 * facing[vel, None]) + pile * (0.45 * sheen[vel, None]) * rgb_cloth[vel].max(-1, keepdims=True), 0, 1)
print("skirt painted as velvet", int(vel.sum()), "texels", flush=True)
# (v9w: the red pan's top along the gold, repainted under the belt, its normals turned every way at the crease: the
# velvet's sheen speckled it in pale points; there the velvet's colour about it, away from the gold)
sm_ = skirt_fix & vel & (box(gA, 3) > 0)
for c_ in range(3): rgb[..., c_][sm_] = bmean(rgb[..., c_], vel & ~sm_ & ~gA, 8)[sm_]
print("red along the gold evened:", int(sm_.sum()), flush=True)
# (v9w: the gold and the red there still met in a ragged edge, red flecks in the gold, pale ones in the red; each
# texel takes its neighbourhood's majority, gold or red, and that side's colour about it)
zj = used & (((mx_ > 295) & (mx_ < 390)) | ((mx_ > 485) & (mx_ < 580))) & (my_ > 165) & (my_ < 245) & (np.abs(X) < 0.47) & ~sun
re_, ge_ = rgb[..., 0], rgb[..., 1]
pk_ = zj & (re_ > 0.5) & (ge_ > 0.3) & (rgb[..., 2] > 0.6 * ge_)  # pale or pink flecks, neither gold nor red
pr_ = zj & (re_ > 0.25) & (ge_ < 0.38 * re_)
for c_ in range(3): rgb[..., c_][pk_] = bmean(rgb[..., c_], pr_, 5)[pk_]
re_, ge_ = rgb[..., 0], rgb[..., 1]
print("pale flecks to red:", int(pk_.sum()), flush=True)
isg = zj & (re_ > 0.45) & (ge_ > 0.5 * re_)
isr = zj & (re_ > 0.25) & (ge_ < 0.38 * re_)
nflip = 0
for _ in range(2):
    ng, nr = box(isg.astype(np.float32), 2), box(isr.astype(np.float32), 2)
    g3, r3 = box(isg.astype(np.float32), 3), box(isr.astype(np.float32), 3)
    tg_ = isr & (ng > 1.6 * nr); tr_ = isg & ((nr > 1.6 * ng) | ((g3 < 0.36) & (r3 > g3)))  # (and gold threads two texels thin in the red)
    for c_ in range(3):
        cg_ = bmean(rgb[..., c_], isg & ~tg_ & ~tr_, 3); cr_ = bmean(rgb[..., c_], isr & ~tg_ & ~tr_, 3)
        rgb[..., c_][tg_] = cg_[tg_]; rgb[..., c_][tr_] = cr_[tr_]
    isg = (isg & ~tr_) | tg_; isr = (isr & ~tg_) | tr_; nflip += int(tg_.sum() + tr_.sum())
for _ in range(3):  # red islands inside the gold rims (wider than a fleck): to the gold about them
    ng, nr = box(isg.astype(np.float32), 5), box(isr.astype(np.float32), 5)
    tg_ = isr & (ng > 2.2 * nr)
    for c_ in range(3): rgb[..., c_][tg_] = bmean(rgb[..., c_], isg, 4)[tg_]
    isg = isg | tg_; isr = isr & ~tg_; nflip += int(tg_.sum())
print("gold/red edge flecks evened:", nflip, flush=True)
# (v9x: still teeth and pale flecks where the gold meets the red or the leather, the map's islands cut there so a
# texel's neighbours on the map are not its neighbours on him: each texel at such an edge takes the majority of the
# texels about it in space, gold, red or leather, and that class's colour; pale or pink ones, of no class, likewise)
from mathutils.kdtree import KDTree as _KD
zb_ = used & ~sun & ~glow & np.isfinite(P_[..., 0]) & (my_ > 135) & (my_ < 265) & (np.abs(X) < 0.5) & (np.hypot(X, Y) < 0.33)
def _cls(c):
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    k = np.full(r.shape, -1, np.int8)
    k[(r > 0.45) & (g > 0.5 * r) & (b < 0.52 * g)] = 0  # gold
    k[(r > 0.25) & (g < 0.3 * r)] = 1  # red
    k[(r < 0.45) & (g >= 0.3 * r) & (g < 0.6 * r)] = 2  # leather
    k[(r > 0.6) & (g > 0.35) & (b >= 0.52 * g)] = 3  # pale, pink: none
    return k
zy, zx = np.nonzero(zb_)
kz = _cls(rgb[zy, zx]); PZ = P_[zy, zx]
ok_ = np.abs(P_[zy, np.minimum(zx + 1, w - 1)] - PZ).sum(-1)
dtx = float(np.median(np.linalg.norm(P_[zy, np.minimum(zx + 1, w - 1)] - PZ, axis=-1)[np.isfinite(ok_)]))
km = np.full((h, w), -1, np.int8); km[zy, zx] = kz
mix = np.zeros((h, w), bool)
for k_ in range(3):
    f_ = box((km == k_).astype(np.float32), 2); mix |= (f_ > 0) & (f_ < 0.999)
# gold painted flat on the skirt (not on any rim's relief, the user: « elle appartient au pan rouge »): a gold texel lying
# on the red surface next to it (within 1.5 mm of its plane, facing the same way) is red
rI = np.nonzero(kz == 1)[0]; kdr = _KD(len(rI))
for n_, i_ in enumerate(rI): kdr.insert(PZ[i_], n_)
kdr.balance()
NZ = N_[zy, zx]; nflat = 0; mxz, myz = mx_[zy, zx], my_[zy, zx]  # (under the belt, before him: elsewhere the gold lies flush on purpose)
for _ in range(3):
    flat = []
    for i_ in np.nonzero((kz == 0) & ((NZ[:, 2] > -0.72) | (mxz < 440) | (mxz > 505)) & (mxz > 280) & (mxz < 600) & (myz > 172))[0]:  # (not the V tip's underside, gold all over)
        q = kdr.find_n(PZ[i_], 6)
        if not q or q[0][2] > 0.006: continue
        js = rI[[j for (_, j, _) in q]]
        nr_ = NZ[js].mean(0); nr_ /= max(np.linalg.norm(nr_), 1e-6)
        if np.dot(NZ[i_], nr_) > 0.85 and abs(np.dot(PZ[i_] - PZ[js].mean(0), nr_)) < 0.0025: flat.append((i_, js))
    for i_, js in flat: rgb[zy[i_], zx[i_]] = rgb[zy[js], zx[js]].mean(0); kz[i_] = 1
    nflat += len(flat)
    if not flat: break
    rI = np.nonzero(kz == 1)[0]; kdr = _KD(len(rI))
    for n_, i_ in enumerate(rI): kdr.insert(PZ[i_], n_)
    kdr.balance()
print("flat gold on the red:", nflat, flush=True)
stray = (kz == 0) & ~gA[zy, zx]  # gold left of Meshy's own paint, outside every gold drawn here: of no class, voted like the pale
print("stray gold outside the drawn gold:", int(stray.sum()), flush=True)
kz[stray] = 3
cand = np.nonzero((mix & zb_)[zy, zx] | (kz == 3))[0]
kd3 = _KD(len(zy))
for i_, p_ in enumerate(PZ): kd3.insert(p_, i_)
kd3.balance()
RAD = 3.2 * dtx; nre = 0
for _ in range(2):
    new = {}
    for i_ in cand:
        nb = [j for (_, j, _) in kd3.find_range(PZ[i_], RAD) if kz[j] in (0, 1, 2)]
        if len(nb) < 4: continue
        cnt = np.bincount(kz[nb], minlength=3); top = int(cnt.argmax())
        if kz[i_] == 3 or cnt[kz[i_]] < 0.35 * len(nb):
            sel = [j for j in nb if kz[j] == top]
            new[i_] = (top, rgb[zy[sel], zx[sel]].mean(0))
    for i_, (k_, c_) in new.items(): kz[i_] = k_; rgb[zy[i_], zx[i_]] = c_
    nre += len(new)
print("edges by their neighbours in space:", nre, "texels of", len(cand), "texel", round(dtx * 1000, 2), "mm", flush=True)
km = np.full((h, w), -1, np.int8); km[zy, zx] = kz
# v9y, the gold on the belt's mouldings and the flaps' rims by the mesh's own faces (the user on v9x: « le doré
# strictement limité au relief du cerclage et des coutures, frontières nettes qui suivent l'arête »; painted on the map,
# its edge was a texel's steps, teeth, or blurred, a smear): the faces under the belt grouped in patches bounded by the
# mesh's sharp edges (the mouldings' arêtes), a patch mostly painted gold all gold in a flat gold of its own, the
# others keep no gold paint (their gold texels their own patch's red or leather)
import bmesh as _bm
NFc = len(me.polygons)
fin = np.zeros(NFc, bool); fbelt = np.zeros(NFc, bool); myF = np.zeros(NFc)
for f in me.polygons:
    c = f.center; myf = (0.72 * TOP - c.z) / (0.32 * TOP) * 500
    myF[f.index] = myf
    fbelt[f.index] = (80 < myf < 265) and math.hypot(c.x, c.y) < 0.38 and abs(c.x) < 0.5
    fin[f.index] = ((80 < myf < 265) and math.hypot(c.x, c.y) < 0.38 and abs(c.x) < 0.5) or (abs(c.x) > 0.45 and 0.41 * TOP < c.z < 0.62 * TOP)  # (and the bracers' rings, v9x: « flous »)
kt = _cls(rgb); vt = used & (FI_ >= 0)
fiv = FI_[vt]; ktv = kt[vt]
fcnt = np.stack([np.bincount(fiv, (ktv == k_).astype(np.float64), NFc) for k_ in range(4)], 1)
fsun = np.bincount(FI_[vt & (sun | glow)], minlength=NFc) > 0.5 * np.maximum(np.bincount(fiv, minlength=NFc), 1)  # (faces mostly of the sun's disc or the glows; its halo reached the V's moulding)
fin &= ~fsun
farea = np.array([f.area for f in me.polygons])
bmx = _bm.new(); bmx.from_mesh(me); bmx.faces.ensure_lookup_table()
plab = -np.ones(NFc, int); npc = 0
for f0 in bmx.faces:
    if not fin[f0.index] or plab[f0.index] >= 0: continue
    st = [f0]; plab[f0.index] = npc
    while st:
        f = st.pop()
        for e in f.edges:
            if len(e.link_faces) != 2 or math.degrees(e.calc_face_angle(0)) > 30: continue
            for g in e.link_faces:
                if fin[g.index] and plab[g.index] < 0: plab[g.index] = npc; st.append(g)
    npc += 1
bmx.free()
ftot = np.maximum(fcnt[:, :3].sum(1), 1)
pgf = np.bincount(plab[fin], (farea * fcnt[:, 0] / ftot)[fin], npc) / np.maximum(np.bincount(plab[fin], farea[fin], npc), 1e-12)
# (v9z: the belt's top rim, above the sun, left to its paint as in v9x, the whole of each of its patches: its mesh there
# a saw's teeth)
topp = np.unique(plab[fin & (plab >= 0) & (myF < 108)]); topp = topp[pgf[topp] > 0.5]  # (its gold patches only: the leather's own reach up to it too)
ftop = fin & np.isin(plab, topp); fin &= ~ftop; fbelt &= ~ftop
gface = fin & (plab >= 0) & (pgf[np.maximum(plab, 0)] > 0.5)
gtex = vt & gface[np.maximum(FI_, 0)]
GOLDC = np.median(rgb[gtex & (kt == 0)], 0)
# the gold paint on the other faces: their patch's own red or leather (the more of the two in it)
ofc = fin & ~gface
prl = np.stack([np.bincount(plab[ofc], (farea * fcnt[:, k_] / ftot)[ofc], npc) for k_ in (1, 2)], 1)
pcol = np.zeros((npc, 2, 3))
for k_, kk in enumerate((1, 2)):
    m_ = vt & (kt == kk) & ofc[np.maximum(FI_, 0)]
    pl_ = plab[FI_[m_]]
    n_ = np.bincount(pl_, minlength=npc)
    for c_ in range(3): pcol[:, k_, c_] = np.bincount(pl_, rgb[m_][:, c_], npc) / np.maximum(n_, 1)
    pcol[n_ == 0, k_] = np.array([0.5, 0.12, 0.08]) if kk == 1 else np.array([0.2, 0.09, 0.05])
pcl = np.bincount(plab[ofc], (farea * (fcnt[:, 1] + fcnt[:, 2]) / np.maximum(fcnt.sum(1), 1))[ofc], npc) / np.maximum(np.bincount(plab[ofc], farea[ofc], npc), 1e-12)
_r, _g, _b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
rp = vt & (ofc & fbelt)[np.maximum(FI_, 0)] & (_r > 0.4) & (_g > 0.3 * _r) & (_b < 0.75 * _g) & ~(sun | glow)  # (gold, and its pale or orange edges) & (pcl[np.maximum(plab[np.maximum(FI_, 0)], 0)] > 0.6)  # (cloth or leather patches only: his skin keeps its gold veins)
pl_ = plab[FI_[rp]]; ch = (prl[pl_, 1] > prl[pl_, 0]).astype(int)
rgb[rp] = pcol[pl_, ch]
# along the gold faces, the cloth and leather faces' own colour, even (their rows of texels next to the gold, darker or
# paler, showed as teeth against its straight edge)
cnd_ = vt & (ofc & fbelt)[np.maximum(FI_, 0)] & ~(sun | glow) & np.isfinite(P_[..., 0])
gy_, gx_ = np.nonzero(gtex & np.isfinite(P_[..., 0])); kdg = _KD(len(gy_))
for n_, (y_, x_) in enumerate(zip(gy_, gx_)): kdg.insert(P_[y_, x_], n_)
kdg.balance()
cy_, cx_ = np.nonzero(cnd_); near_ = np.array([kdg.find(P_[y_, x_])[2] < 0.004 for y_, x_ in zip(cy_, cx_)], bool)
bnd = np.zeros_like(cnd_); bnd[cy_[near_], cx_[near_]] = True  # (by their place on him: the gold face next to them may lie on another island of the map)
# (each takes the mean of the nearest cloth or leather texels beyond the rows, on him: the patch's flat mean, lighter or
# darker than the grain about it, drew a toothed line of its own where the rows ended)
oy_, ox_ = np.nonzero(cnd_ & ~bnd & (kt != 0)); kdo = _KD(len(oy_))
for n_, (y_, x_) in enumerate(zip(oy_, ox_)): kdo.insert(P_[y_, x_], n_)
kdo.balance()
by_, bx_ = np.nonzero(bnd); src_ = rgb[oy_, ox_].copy()
rgb[by_, bx_] = np.array([src_[[i_ for _, i_, _ in kdo.find_n(P_[y_, x_], 12)]].mean(0) for y_, x_ in zip(by_, bx_)])
# the gold faces' own texels by the others (their paint unseen now, the faces flat gold) likewise: read across the
# edge by the texture's filtering, they drew a fine toothed line of gold on the leather or red face beside
gb_ = gtex & (box((vt & ofc[np.maximum(FI_, 0)]).astype(np.float32), 3) > 0) & np.isfinite(P_[..., 0])
by_, bx_ = np.nonzero(gb_)
rgb[by_, bx_] = np.array([src_[[i_ for _, i_, _ in kdo.find_n(P_[y_, x_], 12)]].mean(0) for y_, x_ in zip(by_, bx_)])
# the pale texels of the sun's halo on the faces beside the gold ones their neighbours' colour (a pale wedge where the
# V's moulding meets a ray);
# lone pale texels of the sun's mask on the leather or red faces their neighbours' colour (a pale speck)
_l = rgb.mean(-1)
fsn = vt & (ofc & fbelt & ~fsun)[np.maximum(FI_, 0)] & (_l > 0.55) & np.isfinite(P_[..., 0])  # (v9z: any pale texel there, of the halo or not)
sy_, sx_ = np.nonzero(fsn); nsg = np.array([kdg.find(P_[y_, x_])[2] < 0.003 for y_, x_ in zip(sy_, sx_)], bool)
if nsg.any(): rgb[sy_[nsg], sx_[nsg]] = np.array([src_[[i_ for _, i_, _ in kdo.find_n(P_[y_, x_], 12)]].mean(0) for y_, x_ in zip(sy_[nsg], sx_[nsg])])
lone = vt & (ofc & fbelt)[np.maximum(FI_, 0)] & (sun | glow) & np.isfinite(P_[..., 0]) & ((box((sun | glow).astype(np.float32), 1) < 2.5 / 9) | ((kt == 0) & (box((kt == 0).astype(np.float32), 2) < 4 / 25)))
# (and the sun's texels on the leather or red faces more than 4 mm from its own faces: strays of its mask)
sy2, sx2 = np.nonzero(vt & fsun[np.maximum(FI_, 0)] & np.isfinite(P_[..., 0])); kds = _KD(len(sy2))
for n_, (y_, x_) in enumerate(zip(sy2, sx2)): kds.insert(P_[y_, x_], n_)
kds.balance()
oy2, ox2 = np.nonzero(vt & (ofc & fbelt)[np.maximum(FI_, 0)] & (sun | glow) & np.isfinite(P_[..., 0]))
far_ = np.array([kds.find(P_[y_, x_])[2] > 0.004 for y_, x_ in zip(oy2, ox2)], bool) & (box((sun | glow).astype(np.float32), 3)[oy2, ox2] < 0.15)  # (v9z: small strays only: the rays' tips crossing the leather's faces kept)
lone[oy2[far_], ox2[far_]] = True
ly_, lx_ = np.nonzero(lone)
if len(ly_): rgb[ly_, lx_] = np.array([src_[[i_ for _, i_, _ in kdo.find_n(P_[y_, x_], 12)]].mean(0) for y_, x_ in zip(ly_, lx_)])
# the sun's faces against the V's moulding, all gold paint: gold faces too (painted gold, beside the gold of the
# moulding's own material, they showed as a paler wedge where it meets a ray)
fg_ = np.bincount(FI_[vt & (kt == 0)], minlength=NFc) / np.maximum(np.bincount(FI_[vt], minlength=NFc), 1)
fsr_ = np.bincount(FI_[vt & sun], minlength=NFc) / np.maximum(np.bincount(FI_[vt], minlength=NFc), 1)
for f_ in np.nonzero(fsun & fbelt & ~gface & (fg_ > 0.85) & ((fsr_ < 0.2) | (myF > 150)))[0]:  # (v9z: the halo's faces, and the lower rays' tips lying on the V's moulding, gold on its gold; not the rays' own faces above: their paint sharper)
    if min(kdg.find(me.vertices[v_].co)[2] for v_ in me.polygons[f_].vertices) < 0.002: gface[f_] = True
# and the sun's glow off there: off its lone specks, and within 3 mm of the gold faces (lit past the moulding's own gold,
# it made the pale wedge where the moulding meets a ray)
sunoff = np.zeros_like(sun); sunoff[ly_, lx_] = True
qy_, qx_ = np.nonzero(sun & vt & np.isfinite(P_[..., 0]))
nq_ = np.array([kdg.find(P_[y_, x_])[2] < 0.003 for y_, x_ in zip(qy_, qx_)], bool)
sunoff[qy_[nq_], qx_[nq_]] = True
sunoff |= sun & vt & ~fsun[np.maximum(FI_, 0)] & fbelt[np.maximum(FI_, 0)] & (rgb.mean(-1) < 0.3)  # (v9z: its glow off the leather repainted under it: a pale dot by the V)
# (v9z: and a lone gold texel left on the leather or red faces, gold or pale round it none: a pale dot by the V)
k2_ = _cls(rgb); g1_ = (k2_ == 0) | (rgb.mean(-1) > 0.6)
lg_ = vt & (ofc & fbelt & ~fsun)[np.maximum(FI_, 0)] & g1_ & (box(g1_.astype(np.float32), 1) < 3.5 / 9) & np.isfinite(P_[..., 0])
gy3, gx3 = np.nonzero(lg_)
if len(gy3): rgb[gy3, gx3] = np.array([src_[[i_ for _, i_, _ in kdo.find_n(P_[y_, x_], 12)]].mean(0) for y_, x_ in zip(gy3, gx3)])
print("lone gold texels on the leather and red", len(gy3), flush=True)
print("sun's pale texels by the gold", int(nsg.sum()), "; lone specks", len(ly_), "; its glow off by the gold", int(nq_.sum()), flush=True)
print("edge rows evened", int(bnd.sum()), "+", int(gb_.sum()), flush=True)
print("gold by the faces:", int(gface.sum()), "faces in", npc, "patches, gold", np.round(GOLDC, 3), "; gold paint off the others", int(rp.sum()), "texels", flush=True)
key = band & (kv > 0.5)
glow = key | sun | eyes
print("key redrawn:", ntile, "tiles round", round(R, 3), "hem from", round(zlo, 3), "to", round(zhi, 3), "texels", int(band.sum()), flush=True)
# The neck's skin evened out (« les veines du cou sont beaucoup trop marquées »): the rank mapping above stretches its
# faint tendons to the board's whole range of skin; there each texel is drawn most of the way to its neighbourhood's
# mean, fading in and out over the neck's height.
nk = (K["warm"] | K["leather"]) & used & ~glow & (Z > 0.80 * TOP) & (Z < 0.90 * TOP)
if nk.any():
    fade = np.clip(np.minimum(Z - 0.80 * TOP, 0.90 * TOP - Z) / (0.02 * TOP), 0, 1)
    den = box(nk, 24)
    low = np.stack([box(np.where(nk, rgb[..., j], 0), 24) for j in range(3)], -1) / np.maximum(den, 1e-6)[..., None]
    a = (0.75 * fade)[nk][:, None]
    rgb[nk] = rgb[nk] * (1 - a) + low[nk] * a
    print("neck texels evened", int(nk.sum()), flush=True)
# the glows: the board's bright yellow, a little deeper at their edges
# (the key and the belt's sun painted above)
# His eyes a bright gold glow as on board B (the user on v7, 15/12: « donne un éclat jaune à ses yeux, comme sur l'image
# 2D »): Meshy's pale yellow irises a little wider (their texels' neighbours on the face's front, not his skin's darks),
# a hot yellow core fading to gold at their rims
ring = (box(eyes, 3) > 0) & ~eyes & used & (Z > 0.915 * TOP) & (Z < 0.945 * TOP) & (np.abs(X) < 0.1) & (N_[..., 1] < -0.5) & (gv > 0.45)
# v9l cyan (the user 16/12 on the game's video: « Mettre les yeux cyan, on ne distingue pas »; the old Apollon's
# were cyan too, models.ts irisTexture), still lit as lamps (v9k: « comme des lampes »): a near-white core, a cyan rim
rgb[eyes] = np.array([0.85, 1.0, 1.0])
rgb[ring] = np.array([0.05, 0.85, 1.0])
eyes = eyes | ring
glow = key | sun | eyes
em = np.zeros_like(px); em[..., 3] = 1
EK = 2.5  # the emission's strength; the key and sun's own glow divided by it, his eyes alone lit past 1 (« comme des lampes »)
em[sun, :3] = np.array([1.0, 0.72, 0.25]) * 0.9 / EK * sunw[sun, None]
em[sunoff, :3] = 0
em[key, :3] = np.array([1.0, 0.8, 0.4]) * 0.85 / EK  # (v9q: lit as the strip, Athéna's glow)
em[eyes, :3] = np.array([0.75, 1.0, 1.0])  # (the map is 8-bit: full, the brightest it holds, times EK)
em[ring, :3] = np.array([0.1, 0.8, 1.0])
# Both paints bled a few texels past their islands' edges (the hem's band, pressed flat, now spans long thin triangles
# whose texture is read up to their islands' borders: Meshy's old paint there showed as pale claws over the key)
fill = used.copy()
for _ in range(6):
    ring_ = (box(fill, 1) > 0) & ~fill
    if not ring_.any(): break
    for c_ in range(3):
        rgb[..., c_][ring_] = (box(rgb[..., c_] * fill, 1) / np.maximum(box(fill, 1), 1e-6))[ring_]
        em[..., c_][ring_] = (box(em[..., c_] * fill, 1) / np.maximum(box(fill, 1), 1e-6))[ring_]
    fill |= ring_
TOPR = MARGIN + 1.45 * bh  # (the key's strip below reaches up to here, past the upper rule into the plain cloth)
from mathutils.kdtree import KDTree
px[..., :3] = rgb
img.pixels.foreach_set(px.ravel()); img.pack()
ei = bpy.data.images.new("apollon_lueurs", w, h); ei.pixels.foreach_set(em.ravel()); ei.pack()
tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = ei
uvn = bsdf.inputs["Base Color"].links[0].from_node.inputs["Vector"].links
if uvn: nt.links.new(uvn[0].from_socket, tn.inputs["Vector"])
nt.links.new(tn.outputs["Color"], bsdf.inputs["Emission Color"])
bsdf.inputs["Emission Strength"].default_value = EK
# The hem's band given a paint of its own (the user on v9: « Pourquoi reste-t-il comme une trace de l'ancien motif
# derrière le nouveau motif? ... Refaire la texture? »): pressed flat, its faces span Meshy's atlas in long thin slivers
# read across its islands' edges (pale patches, hairy fringes over the key). Its outer faces unwrapped on a strip of
# their own, u the length round the hem (the same length the tiles are spaced by), v the height, and the same key
# painted there, its rules and glow, at full sharpness.
ZB, ZT = 1.30, 1.86  # (v9n: to 1.80 its top faces, up to 1.806, wrapped round to the dark hem below: « Taches présentes »)
WI = 4096; HI = int(2 ** round(math.log2(WI * (ZT - ZB) / L_)))
def s_of(theta):
    tf_ = (theta / (2 * np.pi) + 0.5) * NB - 0.5; k_ = np.floor(tf_).astype(int); t2 = tf_ - k_
    return cum[k_ % NB] + seg[k_ % NB] * t2 + np.where(k_ < 0, -L_, 0.0)
Vb = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", Vb); Vb = Vb.reshape(-1, 3)
uv_s = s_of(np.arctan2(Vb[:, 0], -Vb[:, 1])) / L_
uv_v = (Vb[:, 2] - ZB) / (ZT - ZB)
mat2 = mat.copy(); mat2.name = "meshy_cle"; me.materials.append(mat2)
next(n for n in mat2.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Emission Strength"].default_value = 1.0  # (only his eyes past 1)
uvl = me.uv_layers.active.data
nb_ = 0
# (up past the upper rule into the plain cloth, so the strip's edge falls on plain red, not across the rule)
th_b = np.arctan2(Vb[:, 0], -Vb[:, 1]); tf_b = (th_b / (2 * np.pi) + 0.5) * NB - 0.5
Zr_v = Vb[:, 2] - np.interp(tf_b % NB, np.arange(NB + 1), np.r_[hem_b, hem_b[0]])
rv_b = np.hypot(Vb[:, 0], Vb[:, 1])
r_fb = np.interp((th_b + np.pi) / (2 * np.pi) * NA - 0.5, idx, r0, period=NA) + np.interp((th_b + np.pi) / (2 * np.pi) * NA - 0.5, idx, slope, period=NA) * (Vb[:, 2] - zm)
instrip = (wgt > 0) | ((Vb[:, 2] > 1.33) & (Zr_v < TOPR) & (rv_b > r_fb - 0.05) & (rv_b < r_fb + 0.05) & (np.abs(Vb[:, 0]) < 0.62))
for f in me.polygons:
    if not all(instrip[v] for v in f.vertices): continue
    us = np.array([uv_s[me.loops[i].vertex_index] for i in f.loop_indices])
    if us.max() - us.min() > 0.5: us = np.where(us < 0.5, us + 1, us)  # (across his back's seam)
    for i, u_ in zip(f.loop_indices, us): uvl[i].uv = (u_, uv_v[me.loops[i].vertex_index])
    f.material_index = 1; nb_ += 1
gmat = bpy.data.materials.new("meshy_or"); gmat.use_nodes = True
_gb = gmat.node_tree.nodes["Principled BSDF"]; _sb = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
for _k in ("Metallic", "Roughness", "Specular IOR Level"):
    if _k in _sb.inputs and not _sb.inputs[_k].is_linked: _gb.inputs[_k].default_value = _sb.inputs[_k].default_value
_gb.inputs["Base Color"].default_value = (*(np.clip(GOLDC, 0, 1) ** 2.2), 1)  # (the atlas is sRGB, a colour here linear)
me.materials.append(gmat); _gi = len(me.materials) - 1; ng_ = 0
for f in me.polygons:
    if gface[f.index] and f.material_index == 0: f.material_index = _gi; ng_ += 1
print("gold faces on their own material:", ng_, flush=True)
# the gold's edges smoothed along themselves (the user on v9y: the moulding's top « une courbe continue et pas avec plein
# de petits à-coups »: the edge between the gold faces and the others ran along the mesh's triangles, steps and notches
# of a millimetre or two): each vertex of that edge, between two others of it, moved towards their middle, a few times,
# at most 5 mm in all; the belt's only, the bracers left
bms = bmesh.new(); bms.from_mesh(me); bms.faces.ensure_lookup_table(); bms.verts.ensure_lookup_table()
def _gl(f): return f.material_index == _gi
ebd = [e for e in bms.edges if len(e.link_faces) == 2 and _gl(e.link_faces[0]) != _gl(e.link_faces[1])
       and all(fbelt[f_.index] or gface[f_.index] for f_ in e.link_faces)
       and all(abs(f_.calc_center_median().x) < 0.45 for f_ in e.link_faces)]
nbv = {}
for e in ebd:
    a_, b_ = e.verts; nbv.setdefault(a_.index, []).append(b_.index); nbv.setdefault(b_.index, []).append(a_.index)
ch_ = [v_ for v_, n_ in nbv.items() if len(n_) == 2]
P0 = np.array([bms.verts[v_].co[:] for v_ in range(len(bms.verts))]); Pc = P0.copy()
ia_ = np.array(ch_); na_ = np.array([nbv[v_][0] for v_ in ch_]); nb2 = np.array([nbv[v_][1] for v_ in ch_])
for _ in range(30):
    Pn = 0.5 * Pc[ia_] + 0.25 * (Pc[na_] + Pc[nb2])
    dsm_ = Pn - P0[ia_]; Lsm_ = np.linalg.norm(dsm_, axis=1, keepdims=True)
    Pc[ia_] = P0[ia_] + dsm_ * np.minimum(1, 0.005 / np.maximum(Lsm_, 1e-9))
for v_ in ch_: bms.verts[v_].co = Vector(Pc[v_])
bms.to_mesh(me); bms.free(); me.update()
print("gold edges smoothed:", len(ebd), "edges,", len(ch_), "vertices, moved", round(float(np.linalg.norm(Pc - P0, axis=1).max()) * 1000, 2), "mm at most", flush=True)
# The bracers' hoops cut into the mesh (the user on v9x: « les bouts de l'anneau entourant le bras sont flous »: painted,
# read aslant the map blurred it): two planes along each hoop's edges (its fit round the arm is a tilted ring, the plane
# of its first harmonic), the faces between them on the bracer gold, the cut their edge
bmh = bmesh.new(); bmh.from_mesh(me); nh_ = 0
for (c0_, ax_, e1_, e2_, cb_, R_, HB_, tl_) in BR_:
    nrm = ax_ - (cb_[1] / R_) * e1_ - (cb_[2] / R_) * e2_; L_n = np.linalg.norm(nrm); nrm = nrm / L_n
    off = cb_[0] / L_n  # (the plane: (p - c0) . nrm = off)
    def _near(f):
        q = np.array(f.calc_center_median()) - c0_
        return f.material_index == 0 and abs(q @ nrm - off) < 0.05 and abs(q @ ax_) < 0.5 and np.linalg.norm(q - (q @ ax_) * ax_) < R_ * 1.6
    for d_off in (-HB_, HB_):
        fs = [f for f in bmh.faces if _near(f)]
        es = list({e for f in fs for e in f.edges})
        bmesh.ops.bisect_plane(bmh, geom=fs + es + list({v for f in fs for v in f.verts}), plane_co=Vector(c0_ + nrm * (off + d_off)), plane_no=Vector(nrm))
    for f in bmh.faces:
        if f.material_index != 0: continue
        q = np.array(f.calc_center_median()) - c0_
        tq = q @ ax_
        if abs(q @ nrm - off) < HB_ and tq < tl_ and np.linalg.norm(q - tq * ax_) < R_ * 1.6: f.material_index = _gi; nh_ += 1
bmh.to_mesh(me); bmh.free(); me.update()
print("bracers' hoops cut in the mesh:", nh_, "faces gold", flush=True)
jj, ii = np.meshgrid(np.arange(WI), np.arange(HI))
s_t = (jj + 0.5) / WI * L_; z_t = ZB + (ii + 0.5) / HI * (ZT - ZB)
tf_t = np.interp(s_t, cum, np.arange(NB + 1))
Zr_t = z_t - np.interp(tf_t, np.arange(NB + 1), np.r_[hem_b, hem_b[0]])
fu_t = (((s_t - s_front) / L_ * ntile + 0.5) % 1) * 8
fv_t = np.clip((MARGIN + bh - Zr_t) / bh, 0, 0.9999) * 10
kv_t = key_at(fu_t, fv_t) * ((Zr_t >= MARGIN) & (Zr_t <= MARGIN + bh))
px2 = np.ones((HI, WI, 4), np.float32); px2[..., :3] = red * (1 - kv_t[..., None]) + line * kv_t[..., None]
# above the upper rule, the cloth's own paint as the atlas has it at the same place (its pleats' shading goes on across
# the strip's edge), read on a coarser grid at the nearest atlas texel
from mathutils.kdtree import KDTree
src_ = used & ~band & ~sun & ~eyes & ~K["warm"] & (np.abs(X) < 0.62) & (Zr > TOPR + 0.0) & (Zr < TOPR + 0.15) & ~gA & ~lea & ~K["gold"]  # (v9n: not the flaps' gold nor leather, read at their tips)
sy, sx = np.nonzero(src_); sy, sx = sy[::3], sx[::3]
kd = KDTree(len(sy))
for n_, (y_, x_) in enumerate(zip(sy, sx)): kd.insert(P_[y_, x_], n_)
kd.balance()
CW, CH = WI // 4, HI // 4
cj, ci = np.meshgrid(np.arange(CW), np.arange(CH))
cs = (cj + 0.5) / CW * L_; cz = ZB + (ci + 0.5) / CH * (ZT - ZB)
ctf = np.interp(cs, cum, np.arange(NB + 1)); cth = (ctf + 0.5) / NB * 2 * np.pi - np.pi
cai = (cth + np.pi) / (2 * np.pi) * NA - 0.5
cr = np.interp(cai, idx, r0, period=NA) + np.interp(cai, idx, slope, period=NA) * (cz - zm)
# (read from over Meshy's dark border above its old key, straight above: the pleats run down)
cq = np.maximum(cz, np.interp(ctf, np.arange(NB + 1), np.r_[hem_b, hem_b[0]]) + TOPR + 0.03)
cc = np.zeros((CH, CW, 3), np.float32)
for i_ in range(CH):
    for j_ in range(CW):
        _, n_, _d = kd.find((math.sin(cth[i_, j_]) * cr[i_, j_], -math.cos(cth[i_, j_]) * cr[i_, j_], cq[i_, j_]))
        cc[i_, j_] = rgb_cloth[sy[n_], sx[n_]]
up_c = np.repeat(np.repeat(cc, 4, 0), 4, 1)
up_ = np.clip((Zr_t - (MARGIN + bh + 0.004)) / 0.025, 0, 1)[..., None]  # (the cloth from just over the upper rule)
px2[..., :3] = px2[..., :3] * (1 - up_) + up_c * up_
# The key painted bright, with its halo (the user on v9d, 16/12: « Rendre le jaune plus brillant, avec halo. Faire une
# belle peinture : rappel : on se repose davantage sur la peinture que sur le rendu 3D des matériaux. »): its lines a
# hot pale yellow at their hearts going to gold at their edges, an orange glow painted over the red round them
def sblur(a, rx, ry):  # box blur, wrapping round him (the strip's ends meet at his back)
    c = np.cumsum(np.concatenate([a[:, -rx - 1:], a, a[:, :rx]], 1), 1); a = (c[:, 2 * rx + 1:] - c[:, :-2 * rx - 1]) / (2 * rx + 1)
    c = np.cumsum(np.pad(a, ((ry + 1, ry), (0, 0)), mode="edge"), 0); return (c[2 * ry + 1:] - c[:-2 * ry - 1]) / (2 * ry + 1)
px2[..., :3] = np.clip(px2[..., :3] * weave(s_t, z_t)[..., None], 0, 1)  # (the skirt's velvet weave on, its lines painted over it below)
halo = np.clip(sblur(sblur(kv_t, 14, 24), 14, 24) * 2.0, 0, 1) * (1 - kv_t)
core = np.clip((sblur(kv_t, 4, 7) - 0.8) / 0.2, 0, 1) * kv_t
# (v9q, the user on v9p: « Ajouter le même effet de halo/lueur que sur le motif similaire d'Athéna »: as her hem's key,
# its lines lit pale at their hearts, gold at their edges, and a glow about them lit too, over the band's red and a
# little past its rules)
line_c = np.array([1.0, 0.68, 0.16]) * (1 - core[..., None]) + np.array([1.0, 0.93, 0.62]) * core[..., None]
hal_c = np.array([1.0, 0.5, 0.08])
px2[..., :3] = px2[..., :3] * (1 - 0.6 * halo[..., None]) + hal_c * (0.6 * halo[..., None])
px2[..., :3] = px2[..., :3] * (1 - kv_t[..., None]) + line_c * kv_t[..., None]
em2 = np.zeros((HI, WI, 4), np.float32); em2[..., 3] = 1
em2[..., :3] = np.array([1.0, 0.85, 0.45])[None, None] * kv_t[..., None] * (0.75 + 0.25 * core[..., None]) + hal_c * (0.45 * halo[..., None])
print("key painted bright: halo over", int((halo > 0.1).sum()), "texels", flush=True)
img2 = bpy.data.images.new("apollon_cle", WI, HI); img2.pixels.foreach_set(px2.ravel()); img2.pack()
ei2 = bpy.data.images.new("apollon_cle_lueurs", WI, HI); ei2.pixels.foreach_set(em2.ravel()); ei2.pack()
for n in mat2.node_tree.nodes:
    if n.type == "TEX_IMAGE": n.image = img2 if n.image == img else ei2
print("hem band on its own strip:", nb_, "faces,", WI, "x", HI, "texels", flush=True)

# The body's marks (godrig.ts procRig), as Thor's: the arms' skin whole on them, the bracers on the forearms, the skirt
# and cuirass kept off the arms. The arms by their parts' place (Meshy's smart topology comes in loose parts).
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)
uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
lv = np.empty(len(me.loops), dtype=np.int64); me.loops.foreach_get("vertex_index", lv)
li = (np.clip((uv[:, 1] * h).astype(int), 0, h - 1), np.clip((uv[:, 0] * w).astype(int), 0, w - 1))
def per_vertex(mask):
    out = np.zeros(len(V), dtype=bool); out[lv[mask]] = True; return out
for z0 in np.arange(0.2, TOP, 0.2):
    b = V[(V[:, 2] >= z0) & (V[:, 2] < z0 + 0.2)]
    print("band", round(float(z0), 1), "x", np.round(np.percentile(b[:, 0], [0, 100]), 2).tolist() if len(b) else None, flush=True)
skin = per_vertex(K["warm"][li])  # (the bracers' leather apart: "leather")
SH = 0.76 * TOP  # the shoulders
ELBOW = 0.6 * TOP
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
lab = -np.ones(len(V), dtype=np.int64); n = 0
for v in bm.verts:
    if lab[v.index] >= 0: continue
    st = [v]; lab[v.index] = n
    while st:
        x = st.pop()
        for e in x.link_edges:
            y = e.other_vert(x)
            if lab[y.index] < 0: lab[y.index] = n; st.append(y)
    n += 1
bm.free()
cen = np.stack([np.bincount(lab, V[:, j], n) for j in range(3)], -1) / np.bincount(lab, minlength=n)[:, None]
pc = cen[lab]
# (one piece, the arms off the torso by their place: the A pose holds them clear of it; the torso and the flared skirt
# within |x| 0.48 below the belt, 0.44 at the ribs, the shoulders' deltoids beyond 0.38)
z_ = V[:, 2]
lim = np.where(z_ < 0.57 * TOP, 0.5, np.where(z_ < 0.7 * TOP, 0.44, 0.38))
region = (np.abs(V[:, 0]) > lim) & (z_ > 0.35 * TOP) & (z_ < SH + 0.1)
arm = (region & skin).astype(np.float32)
fore = (region & (z_ < ELBOW) & ~skin).astype(np.float32)
robe = (~region & (z_ > 0.4 * TOP) & (z_ < SH) & ~skin).astype(np.float32)
me.attributes.new("_robe", "FLOAT", "POINT").data.foreach_set("value", robe)
me.attributes.new("_arm", "FLOAT", "POINT").data.foreach_set("value", arm)
me.attributes.new("_fore", "FLOAT", "POINT").data.foreach_set("value", fore)
print("parts", n, "robe", int(robe.sum()), "arm", int(arm.sum()), "fore", int(fore.sum()), "of", len(V), flush=True)
def at(sel): P = V[sel]; return np.round([P[:, 0].mean(), P[:, 2].mean(), -P[:, 1].mean()], 2).tolist() if sel.any() else None
hand = (np.abs(V[:, 0]) > 0.5) & (V[:, 2] < 0.45 * TOP) & (V[:, 2] > 0.3 * TOP)
print("right fist (game frame)", at(hand & (V[:, 0] < 0)), "left hand", at(hand & (V[:, 0] > 0)), flush=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_apply=True, export_attributes=True)
print("->", dst)








