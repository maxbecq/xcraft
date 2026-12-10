"""Thor in the armour of board 5 « Roi en armure » (the user, 10/12: « repartir depuis la base … en gardant la carrure,
le casque, le marteau », then « 5 Roi en armure », « Jupe anthracite »): Meshy t2.5 smart topology (some 20 000 faces)
and meshy-n1 2K texture from the face view (xcraft-revues/dieux/thor/tenues-1012/roi-armure/face-anthracite.png), no cape:
the cloth cape in the team colour is put back after (thornouveau-cape.py). Made ready for the game as thornouveau.py:
- welded, fitted to 4.18 high with the feet on the ground, the torso on x = 0 and y = 0; the hammer the node "marteau";
- matte, painted: no metal, roughness 1, no normal map;
- the colours put back to the board's: Meshy's n1 paint came out dark (blue-black steel, dull gold, brown skin); each
  kind of texel (the greys, the gold, the warm skin and copper) given the board's own, by rank of brightness within its
  kind, so its shading stays (board-lut.json beside the Meshy output in xcraft-revues/…/roi-armure/meshy, measured on the face view:
  per kind, its brightness at each percentile and its mean colour at each brightness);
- the helmet's eye slit lit cyan, its only light of its own;
- the marks for godrig.ts procRig: the arms' skin `_arm`, the gauntlets `_fore`, the skirt and the torso's plates `_robe`.
Usage: Blender -b --factory-startup -P thorarmure.py -- in.glb out.glb board-lut.json"""
import sys, bpy, bmesh, numpy as np
src, dst, lutf = sys.argv[sys.argv.index("--") + 1:][:3]
TOP = 4.18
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
me = o.data
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
lo, hi = co.min(0), co.max(0)
co = (co - [0, 0, lo[2]]) * (TOP / (hi[2] - lo[2]))
# The torso (the chest between the arms) on x = 0 and y = 0: the hammer held out in front skews the box.
chest = co[(co[:, 2] > 2.3) & (co[:, 2] < 2.9) & (np.abs(co[:, 0] - co[:, 0].mean()) < 0.3)]
co -= [(co[:, 0].min() + co[:, 0].max()) / 2, chest[:, 1].mean(), 0]
me.vertices.foreach_set("co", co.ravel()); me.update()

# Loose parts: the hammer's shaft (from the ground, all on the right hand's side, -x) and its head (above the fist).
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
part = -np.ones(len(bm.verts), dtype=np.int64); k = 0
for v in bm.verts:
    if part[v.index] >= 0: continue
    stack = [v]; part[v.index] = k
    while stack:
        x = stack.pop()
        for e in x.link_edges:
            y = e.other_vert(x)
            if part[y.index] < 0: part[y.index] = k; stack.append(y)
    k += 1
hammer = set()
for p in range(k):
    P = co[part == p]
    if P[:, 0].max() < -0.5 and (P[:, 2].min() < 0.1 or P[:, 2].min() > 3.1): hammer.add(p)
print("parts", k, "hammer parts", [(int((part == p).sum()), co[part == p].min(0).round(2).tolist(), co[part == p].max(0).round(2).tolist()) for p in hammer], flush=True)
for f in bm.faces: f.select_set(False)
for e in bm.edges: e.select_set(False)
for v in bm.verts: v.select_set(part[v.index] in hammer)
bm.select_flush(True); bm.to_mesh(me); bm.free()
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.separate(type="SELECTED"); bpy.ops.object.mode_set(mode="OBJECT")
hm = next(x for x in bpy.context.scene.objects if x.type == "MESH" and x is not o)
hm.name = "marteau"; o.name = "corps"
# The helmet's wings swept back (the vigie, 10/12: in profile and in 3/4 they read crushed, set in the face's plane,
# edge on): each turned WING about the upright through its root (|x| ROOT, at the helmet's side), its tip going back,
# and a little larger, eased in over the root so the helmet stays whole.
import math
WING, ROOT, GROW = math.radians(28), 0.22, 1.15
W_ = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get("co", W_); W_ = W_.reshape(-1, 3)
sel = (W_[:, 2] > 3.45) & (np.abs(W_[:, 0]) > ROOT - 0.02)
side = np.sign(W_[:, 0])
k = np.clip((np.abs(W_[:, 0]) - (ROOT - 0.02)) / 0.06, 0, 1); k = k * k * (3 - 2 * k)
dx, dy = np.abs(W_[:, 0]) - ROOT, W_[:, 1] - 0.05
c, s_ = math.cos(WING * 1), math.sin(WING * 1)
nx = ROOT + GROW * (dx * c - dy * s_)
ny = 0.05 + GROW * (dx * s_ + dy * c)
nz = 3.45 + (W_[:, 2] - 3.45) * GROW
# and tilted outward, their tips away from the helmet, as the board's spread wings
TILT = math.radians(40)  # (18: a high V, not the board's fan, the user 10/12)
ox, oz = nx - ROOT, nz - 3.55
nx, nz = ROOT + ox * math.cos(TILT) + oz * math.sin(TILT), 3.55 - ox * math.sin(TILT) + oz * math.cos(TILT)
new = np.stack([side * nx, ny, nz], -1)
W_[sel] = W_[sel] + (new[sel] - W_[sel]) * k[sel, None]
o.data.vertices.foreach_set("co", W_.ravel()); o.data.update()
print("wing vertices swept back", int((sel & (k > 0)).sum()), flush=True)
H = np.array([v.co[:] for v in hm.data.vertices])
shaft = H[H[:, 2] < 3.1]
# its axis from the middle of its foot to the middle of its top (a fit over its vertices leant to its rings' dense ends)
foot, neck = shaft[shaft[:, 2] < 0.6].mean(0), shaft[shaft[:, 2] > 2.6].mean(0)
axis = (neck - foot) / np.linalg.norm(neck - foot)
head = H[H[:, 2] > 3.15]
print("shaft axis (game frame)", np.round([axis[0], axis[2], -axis[1]], 3).tolist(), "head along it", round(float((head @ axis).max() - (head @ axis).min()), 3), flush=True)

# The painted matte finish, the runes' emissive map.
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
    """The texels under the UV triangles of `ob`'s faces where keep(face centre) holds, a texel wider all round; `at`
    (h, w, 3), if given, takes each texel's place on the mesh, `nrm` its smooth normal there."""
    m = np.zeros((h, w), dtype=bool)
    co = ob.data.vertices
    uvl = ob.data.uv_layers.active.data
    for f in ob.data.polygons:
        if not keep(f.center): continue
        t = np.array([uvl[i].uv[:] for i in f.loop_indices]) * [w, h]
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
            e = 1.5 / max(1.0, np.ptp(t[:, 0]), np.ptp(t[:, 1]))  # a texel and a half past each edge
            inside = (l1 > -e) & (l2 > -e) & (1 - l1 - l2 > -e)
            m[y0:y1 + 1, x0:x1 + 1] |= inside
            if at is not None or nrm is not None:
                vi = [ob.data.loops[i].vertex_index for i in f.loop_indices]
                tri = (0, k, k + 1)
            if at is not None:
                pa, pb, pc = (np.array(co[vi[j]].co[:]) for j in tri)
                pos = l1[..., None] * pa + l2[..., None] * pb + (1 - l1 - l2)[..., None] * pc
                at[y0:y1 + 1, x0:x1 + 1][inside] = pos[inside]
            if nrm is not None:
                na, nb, nc = (np.array(co[vi[j]].normal[:]) for j in tri)
                nn = l1[..., None] * na + l2[..., None] * nb + (1 - l1 - l2)[..., None] * nc
                nrm[y0:y1 + 1, x0:x1 + 1][inside] = nn[inside]
    return m
def box(m, rad):  # share of the square of side 2 rad + 1 round each texel where m holds
    c = np.pad(m.astype(np.float32), rad + 1).cumsum(0).cumsum(1)
    n = 2 * rad + 1
    return (c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n])[:h, :w] / n / n

# The board's colours, kind by kind.
import json, colorsys
lut = json.load(open(lutf))
rgb = px[..., :3]
hsv = np.array(np.vectorize(colorsys.rgb_to_hsv, otypes=[float, float, float])(rgb[..., 0], rgb[..., 1], rgb[..., 2])).transpose(1, 2, 0)
hue, sat, val = hsv[..., 0] * 360, hsv[..., 1], hsv[..., 2]
used = raster(o, lambda c: True) | raster(hm, lambda c: True)
kinds = {
    "neutral": used & ((sat < 0.3) | ((hue >= 180) & (hue < 280))),  # the skirt's cloth came out navy
    "gold": used & (sat >= 0.3) & (hue >= 28) & (hue < 60),
    "warm": used & (sat >= 0.3) & ((hue < 28) | (hue >= 340)),
}
for k, m in kinds.items():
    L = lut[k]
    v = val[m]
    # rank within the kind -> the board's brightness at that rank -> the board's colour at that brightness
    r = np.argsort(np.argsort(v)) / max(1, len(v) - 1)
    nv = np.interp(r, np.linspace(0, 1, 101), L["q"])
    bins = np.array([c if c else [np.nan] * 3 for c in L["lut"]], dtype=np.float64)
    ok = ~np.isnan(bins[:, 0]); centre = (np.arange(32) + 0.5) / 32
    col = np.stack([np.interp(nv, centre[ok], bins[ok, j]) for j in range(3)], -1)
    # the board's mean colour at that brightness, scaled to the brightness itself
    col *= (nv / np.maximum(col.max(-1), 1e-3))[:, None]
    rgb[m] = np.clip(col, 0, 1)
    print(k, int(m.sum()), "texels", "mean before", np.round(px[..., :3][m].mean(0), 3).tolist() if False else "", "after", np.round(rgb[m].mean(0), 3).tolist(), "board v median", round(L["q"][50], 2), flush=True)
# Under the game's sun the board's gold read lemon and its steel a pale lavender (film, 10/12): the gold taken toward
# amber, the greys darker and warmer.
# Then (the vigie, 10/12: « l'or se lit jaune vif, la planche montre un or bronze plus sombre ») the gold taken
# further to bronze and its shadows deepened by rank, as the board's dark edges.
TINT = {"gold": [0.88, 0.76, 0.58], "neutral": [0.64, 0.64, 0.6], "warm": [0.95, 0.88, 0.8]}
for k, m in kinds.items():
    rgb[m] = np.clip(rgb[m] * TINT[k], 0, 1)
    if k == "gold":
        v = rgb[m].max(-1); r = np.argsort(np.argsort(v)) / max(1, len(v) - 1)
        rgb[m] = rgb[m] * (0.45 + 0.55 * r ** 0.8)[:, None]
# The board's shine painted in (the user, 10/12: « est-ce possible de "peindre" la brillance que l'on a sur le
# modèle ? »): the matte texture lit as the board is, from above, front and his right, a bright streak where a
# curve faces the light and its gold darkening to brown where it turns away; the game's light then falls on that.
P_ = np.full((h, w, 3), np.nan, dtype=np.float32); N_ = np.zeros((h, w, 3), dtype=np.float32)
raster(o, lambda c: True, P_, N_); raster(hm, lambda c: True, P_, N_)
N_ /= np.maximum(np.linalg.norm(N_, axis=-1, keepdims=True), 1e-6)
Ld = np.array([-0.45, -0.55, 0.7]); Ld /= np.linalg.norm(Ld)  # Blender frame: front -y, up z, his right -x
Vd = np.array([0.0, -0.75, 0.66]); Vd /= np.linalg.norm(Vd)  # the game's camera, from the front and above
Hd = (Ld + Vd) / np.linalg.norm(Ld + Vd)
lam = np.clip(N_ @ Ld, 0, 1); spec = np.clip(N_ @ Hd, 0, 1)
g = kinds["gold"] & (np.abs(N_).sum(-1) > 0.5)
shade = 0.62 + 0.55 * lam[g]
rgb[g] = rgb[g] * shade[:, None]
rgb[g] = rgb[g] + (spec[g] ** 18 * 0.55)[:, None] * np.array([1.0, 0.86, 0.55])  # the streak, pale gold
rgb[g] = rgb[g] + (spec[g] ** 60 * 0.35)[:, None]  # its white heart
rgb[g] = np.clip(rgb[g], 0, 1)
print("gold texels shone", int(g.sum()), "mean", np.round(rgb[g].mean(0), 3).tolist(), flush=True)
# The hammer's head: the board's light grey steel, its lavender cast taken out and its bevels darkened (the vigie,
# 10/12: pale and lilac under the aura, it still read as ice), lit the same way, a cold streak on its faces.
hh = raster(hm, lambda c: c.z > 3.12) & used
v = rgb[hh].mean(-1)
r = np.argsort(np.argsort(v)) / max(1, len(v) - 1)
grey = 0.15 + 0.3 * r ** 1.3  # (0.28 to 0.7: white as chalk under the game's sun)
nh = N_[hh]; lh = np.clip(nh @ Ld, 0, 1); sh = np.clip(nh @ Hd, 0, 1)
grey = grey * (0.65 + 0.4 * lh) + sh ** 24 * 0.15
rgb[hh] = np.clip(grey[:, None] * np.array([0.98, 0.99, 1.0]), 0, 1)
print("hammer head texels", int(hh.sum()), "mean", np.round(rgb[hh].mean(0), 3).tolist(), flush=True)
px[..., :3] = rgb
img.pixels.foreach_set(px.ravel()); img.pack()
em = np.zeros_like(px); em[..., 3] = 1
at2 = np.full((h, w, 3), np.nan, dtype=np.float32)
hf = raster(o, lambda c: c.y < 0.04 and c.z > 3.2 and abs(c.x) < 0.3, at2)
# (the slit's opening: whatever is not the helmet's gold there, the face's shadowed skin inside it included)
pr, pg, pb = px[..., 0], px[..., 1], px[..., 2]
helmgold = (pr > 0.5) & (pg > 0.3) & (pr - pb > 0.3) & (pg - pb > 0.12)
slit = hf & ~helmgold & (at2[..., 2] > 3.3) & (at2[..., 2] < 3.66) & (np.abs(at2[..., 0] - 0.07) < 0.17)
sz = at2[slit][:, 2]
print("eye slit texels", int(slit.sum()), "height", np.round(np.percentile(sz, [2, 50, 98]), 2).tolist() if len(sz) else None, flush=True)
if len(sz):
    top = np.percentile(sz, 98)
    bar = slit & (at2[..., 2] > top - 0.1)
    cyan = np.array([0.25, 0.9, 1.0])
    em[slit, :3] = cyan * 0.35  # its stem dim, as on the board: the bar across the eyes lit
    em[bar, :3] = cyan
    ring = (box(bar, 7) > 0) & ~slit & hf
    em[ring, :3] = np.maximum(em[ring, :3], cyan * 0.35)
    em[bar, :3] = cyan * 1.3
    px[slit, :3] = [0.05, 0.2, 0.26]
    px[bar, :3] = [0.3, 0.85, 0.95]
    img.pixels.foreach_set(px.ravel()); img.pack()
ei = bpy.data.images.new("thor_eyes", w, h); ei.pixels.foreach_set(em.ravel()); ei.pack()
tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = ei
tn.interpolation = "Linear"
uvn = bsdf.inputs["Base Color"].links[0].from_node.inputs["Vector"].links
if uvn: nt.links.new(uvn[0].from_socket, tn.inputs["Vector"])
nt.links.new(tn.outputs["Color"], bsdf.inputs["Emission Color"])
bsdf.inputs["Emission Strength"].default_value = 1.0


# The body's marks (godrig.ts procRig): the arms' skin whole on them, the gauntlets whole on the forearms, the skirt
# and the torso's plates kept off the arms (the pauldrons left to the arms, as the cut |x| > 0.45 gives them).
me = o.data
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)
uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
lv = np.empty(len(me.loops), dtype=np.int64); me.loops.foreach_get("vertex_index", lv)
li = (np.clip((uv[:, 1] * h).astype(int), 0, h - 1), np.clip((uv[:, 0] * w).astype(int), 0, w - 1))
def per_vertex(mask):
    out = np.zeros(len(V), dtype=bool); out[lv[mask]] = True; return out
skin = per_vertex(kinds["warm"][li])
# (orange-leaning gold on the skirt and belt reads as warm too: within the skirt's width below the armpits it is
# trim, not skin, and stays on the skirt; left to the arm, it stretched up to the fist in a gold flap, the vigie 10/12)
skin &= (np.abs(V[:, 0]) > 0.6) | (V[:, 2] > 2.3)
# the gauntlets beyond |x| HAND: the skirt reaches |x| 0.5 below the belt
LIMB, HAND, ELBOW = 0.45, 0.6, 2.6
limb = (np.abs(V[:, 0]) > LIMB) & (V[:, 2] > 1.6) & (V[:, 2] < 3.1)
# Marked part by part (Meshy's smart topology comes in loose parts): a gauntlet's inner side, within |x| HAND, marked
# with the skirt stayed with the torso as the arm rose and stretched in a dark band and a gold blade (the vigie, 10/12).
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
gaunt = (np.abs(pc[:, 0]) > HAND) & (pc[:, 2] > 1.5) & (pc[:, 2] < ELBOW + 0.1)
onarm = (np.abs(pc[:, 0]) > LIMB) & (pc[:, 2] >= ELBOW + 0.1) & (pc[:, 2] < 3.3)  # the pauldrons and upper arms
# the arms' skin whole on them, their inner side too: the torso is all armour, so bare skin out past |x| 0.36 at the
# arms' height is the arm's (left on the torso, it hung from the raised arm to the belt in dark strands, the vigie 10/12)
arm = (skin & (np.abs(V[:, 0]) > 0.36) & (V[:, 2] > 1.6) & (V[:, 2] < 3.1)).astype(np.float32)
fore = (gaunt & ~skin).astype(np.float32)
# (the skirt and torso's plates by their part's centre as well as their place: the gauntlets' and pauldrons' parts kept whole)
robe = (~skin & ~gaunt & ~onarm & (pc[:, 2] > 0.4) & (pc[:, 2] < 3.05) & ((np.abs(pc[:, 0]) < HAND) | (pc[:, 2] < 1.6))
        & (V[:, 2] > 0.4) & (V[:, 2] < 3.05) & ((np.abs(V[:, 0]) < HAND) | (V[:, 2] < 1.6))).astype(np.float32)
print("parts", n, "gauntlet parts", len(np.unique(lab[gaunt])), "arm parts", len(np.unique(lab[onarm])), flush=True)
me.attributes.new("_robe", "FLOAT", "POINT").data.foreach_set("value", robe)
me.attributes.new("_arm", "FLOAT", "POINT").data.foreach_set("value", arm)
me.attributes.new("_fore", "FLOAT", "POINT").data.foreach_set("value", fore)
print("robe", int(robe.sum()), "arm skin", int(arm.sum()), "gauntlets", int(fore.sum()), "of", len(V), flush=True)
for z0 in np.arange(0.2, 3.3, 0.2):
    b = V[(V[:, 2] >= z0) & (V[:, 2] < z0 + 0.2)]
    print("band", round(float(z0), 1), "x", np.round(np.percentile(b[:, 0], [0, 100]), 2).tolist() if len(b) else None, flush=True)
def at(sel): P = V[sel]; return np.round([P[:, 0].mean(), P[:, 2].mean(), -P[:, 1].mean()], 2).tolist() if sel.any() else None
print("right fist", at(limb & (V[:, 0] < 0) & (V[:, 2] < 2.5) & (V[:, 1] < -0.2)), "left hand", at(limb & (V[:, 0] > 0) & (V[:, 2] < 2.0)),
      "right elbow", at(limb & (V[:, 0] < 0) & (np.abs(V[:, 2] - ELBOW) < 0.06)), "left elbow", at(limb & (V[:, 0] > 0) & (np.abs(V[:, 2] - ELBOW) < 0.06)), flush=True)
print("body faces", len(me.polygons), "hammer faces", len(hm.data.polygons), flush=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=88,
                          export_apply=True, export_attributes=True)
print("->", dst)
