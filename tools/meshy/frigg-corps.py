"""Frigg A3 (validée le 14/12) : le corps Meshy prêt pour le jeu, méthode Thor (thorarmure.py), sans les accessoires.
Source : Meshy t2.5 smart topology 20 000 faces, texture meshy-n1 2K, depuis la vue de face sans cape, bâton, clés ni ailes
(xcraft-revues/dieux/frigg/3d-1512/face.png). Les accessoires sont refaits à part (frigg-accessoires.py, cape de
thornouveau-cape.py) et réassociés par frigg-assemble.py.
- le socle doré que Meshy a ajouté sous la robe retiré ; soudé ; hauteur TOP, bas de la robe au sol, torse en x = y = 0 ;
- mat, peint : aucun métal, rugosité 1, aucune carte de normales ;
- couleurs remises à celles de la planche : par famille de texels (violet, or, chaud : peau et cheveux, neutre), la
  luminosité prend celle de la vue de face au même rang, la teinte de Meshy gardée (l'ombrage reste) ;
- seules lueurs : les yeux cyan, l'emblème du buste et les trois runes du tabard, lavande ;
- marques pour godrig.ts procRig : `_arm` (manches et mains), `_fore` (avant-bras), `_robe` (jupe et tabard).
Usage : Blender -b --factory-startup -P frigg-corps.py -- essai1.glb corps.glb face.png [--or-sat=1.6]"""
import sys, bpy, bmesh, colorsys, numpy as np

src, dst, facef = sys.argv[sys.argv.index("--") + 1:][:3]
TOP = 4.0  # provisoire : Thor 4.18 ; les ailes du diadème montent au-dessus
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
o = bpy.context.view_layer.objects.active
o.parent = None
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for x in list(bpy.context.scene.objects):
    if x is not o: bpy.data.objects.remove(x, do_unlink=True)
o.name = "corps"

# --- soudure, pièces, socle retiré
bm = bmesh.new(); bm.from_mesh(o.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bm.verts.ensure_lookup_table()
co = np.array([v.co[:] for v in bm.verts])
lab = -np.ones(len(co), int); n = 0
for v in bm.verts:
    if lab[v.index] >= 0: continue
    st = [v]; lab[v.index] = n
    while st:
        x = st.pop()
        for e in x.link_edges:
            y = e.other_vert(x)
            if lab[y.index] < 0: lab[y.index] = n; st.append(y)
    n += 1
H0 = co[:, 2].max() - co[:, 2].min()
socle = [p for p in range(n) if co[lab == p, 2].max() < co[:, 2].min() + 0.08 * H0 and np.ptp(co[lab == p, 0]) > 0.3 * H0]
print("pièces", n, "socle", socle, flush=True)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if lab[v.index] in socle], context="VERTS")
bm.to_mesh(o.data); bm.free()
me = o.data
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
lo, hi = co.min(0), co.max(0)
co = (co - [0, 0, lo[2]]) * (TOP / (hi[2] - lo[2]))
chest = co[(co[:, 2] > 0.62 * TOP) & (co[:, 2] < 0.72 * TOP) & (np.abs(co[:, 0]) < 0.25 * np.ptp(co[:, 0]))]
co -= [chest[:, 0].mean(), chest[:, 1].mean(), 0]
me.vertices.foreach_set("co", co.ravel()); me.update()

# --- matériau mat
mat = o.data.materials[0]; mat.name = "meshy"
nt = mat.node_tree
bsdf = next(nd for nd in nt.nodes if nd.type == "BSDF_PRINCIPLED")
for name in ("Normal", "Metallic", "Roughness"):
    for l in list(bsdf.inputs[name].links): nt.links.remove(l)
bsdf.inputs["Metallic"].default_value = 0.0; bsdf.inputs["Roughness"].default_value = 1.0
img = bsdf.inputs["Base Color"].links[0].from_node.image
w, h = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)


def raster(keep, at=None):
    """Texels sous les triangles UV des faces où keep(centre) ; `at` reçoit la position de chaque texel sur le maillage."""
    m = np.zeros((h, w), bool)
    uvl = me.uv_layers.active.data
    for f in me.polygons:
        if not keep(f.center): continue
        t = np.array([uvl[i].uv[:] for i in f.loop_indices]) * [w, h]
        vi = [me.loops[i].vertex_index for i in f.loop_indices]
        for k in range(1, len(t) - 1):
            a, b, c = t[0], t[k], t[k + 1]
            x0, x1 = int(max(0, min(a[0], b[0], c[0]) - 1)), int(min(w - 1, max(a[0], b[0], c[0]) + 1))
            y0, y1 = int(max(0, min(a[1], b[1], c[1]) - 1)), int(min(h - 1, max(a[1], b[1], c[1]) + 1))
            d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if x1 < x0 or y1 < y0 or abs(d) < 1e-9: continue
            yy, xx = np.mgrid[y0:y1 + 1, x0:x1 + 1] + 0.5
            l1 = ((b[1] - c[1]) * (xx - c[0]) + (c[0] - b[0]) * (yy - c[1])) / d
            l2 = ((c[1] - a[1]) * (xx - c[0]) + (a[0] - c[0]) * (yy - c[1])) / d
            ins = (l1 > -0.05) & (l2 > -0.05) & (1 - l1 - l2 > -0.05)
            m[y0:y1 + 1, x0:x1 + 1] |= ins
            if at is not None:
                pa, pb, pc = (np.array(me.vertices[vi[j]].co[:]) for j in (0, k, k + 1))
                pos = l1[..., None] * pa + l2[..., None] * pb + (1 - l1 - l2)[..., None] * pc
                at[y0:y1 + 1, x0:x1 + 1][ins] = pos[ins]
    return m


def hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx, mn = rgb.max(-1), rgb.min(-1); c = mx - mn
    hue = np.zeros_like(mx); nz = c > 1e-6
    rr = nz & (mx == r); gg = nz & (mx == g) & ~rr; bb = nz & ~rr & ~gg
    hue[rr] = ((g - b)[rr] / c[rr]) % 6; hue[gg] = (b - r)[gg] / c[gg] + 2; hue[bb] = (r - g)[bb] / c[bb] + 4
    return hue * 60, np.where(mx > 0, c / np.maximum(mx, 1e-6), 0), mx


def kinds(rgb, used):
    hue, sat, val = hsv(rgb)
    lav = used & (hue >= 250) & (hue < 300) & (sat > 0.3) & (val > 0.62)  # runes et emblème qui brillent
    cyan = used & (hue >= 165) & (hue < 205) & (sat > 0.25) & (val > 0.6)
    return {
        "violet": used & (sat >= 0.2) & (hue >= 255) & (hue < 335) & ~lav,
        "bleu": used & (sat >= 0.2) & (hue >= 205) & (hue < 255) & ~lav & ~cyan,  # la cape (v9 : elle tombe avec le corps)
        # v9 : l'or de Meshy 7.1 est à 23-35° (peau 16-21°, cheveux 20-22°) : il commence à 24°
        "or": used & (sat >= 0.35) & (hue >= 24) & (hue < 62) & (val > 0.45),
        "chaud": used & (sat >= 0.2) & ((hue < 24) | (hue >= 335) | ((hue < 62) & (val <= 0.45))),
        "neutre": used & ((sat < 0.2) | ((hue >= 62) & (hue < 205))) & ~cyan,
    }, lav, cyan


# --- la vue de face : ses familles et leur luminosité par rang
fi = bpy.data.images.load(facef); fw, fh = fi.size
F = np.array(fi.pixels[:], dtype=np.float32).reshape(fh, fw, 4)[..., :3]
bg = np.median(np.concatenate([F[:4].reshape(-1, 3), F[-4:].reshape(-1, 3)]), 0)
fg = np.abs(F - bg).sum(-1) > 45 / 255
FK, _, _ = kinds(F, fg)
used = raster(lambda c: True)
rgb = px[..., :3]
TK, LAV, CYAN = kinds(rgb, used)
for k, m in TK.items():
    if not m.any() or not FK[k].any(): continue
    v = rgb[m].max(-1)
    r = np.argsort(np.argsort(v)) / max(1, len(v) - 1)
    q = np.percentile(F[FK[k]].max(-1), np.linspace(0, 100, 101))
    nv = np.interp(r, np.linspace(0, 1, 101), q)
    before = rgb[m].mean(0)
    # la couleur de la planche à cette luminosité (moyenne de ses pixels de la famille, par tranche), mise à nv
    fv = F[FK[k]].max(-1); bins = np.clip((fv * 32).astype(int), 0, 31)
    cnt = np.bincount(bins, minlength=32)
    lut = np.stack([np.bincount(bins, F[FK[k]][:, j], 32) for j in range(3)], -1) / np.maximum(cnt, 1)[:, None]
    ok = cnt > 20; centre = (np.arange(32) + 0.5) / 32
    col = np.stack([np.interp(nv, centre[ok], lut[ok, j]) for j in range(3)], -1)
    col *= (nv / np.maximum(col.max(-1), 1e-3))[:, None]
    # un peu de la teinte de Meshy gardée : ses variations peintes (plis, mèches) restent lisibles
    mine = rgb[m] * (nv / np.maximum(v, 1e-3))[:, None]
    rgb[m] = np.clip(0.75 * col + 0.25 * mine, 0, 1)
    print(k, int(m.sum()), "texels", np.round(before, 3).tolist(), "->", np.round(rgb[m].mean(0), 3).tolist(),
          "planche", np.round(F[FK[k]].mean(0), 3).tolist(), flush=True)

# --- l'or peint plus vif (v9, règle du 15/12 : « on se repose davantage sur la peinture que sur le rendu des matériaux ») :
# sa saturation poussée de OR_SAT, sa luminosité gardée ; rendu mat, il sortait beige à côté de l'or orangé de la planche
OR_SAT = float(next((x.split("=")[1] for x in sys.argv if x.startswith("--or-sat=")), 1.0))
if OR_SAT != 1.0:
    m = TK["or"]; c = rgb[m]; mx = c.max(-1, keepdims=True)
    rgb[m] = np.clip(mx - (mx - c) * OR_SAT, 0, 1)
    print("or saturé ×", OR_SAT, np.round(rgb[m].mean(0), 3).tolist(), flush=True)

# --- lueurs : runes et emblème lavande ; yeux cyan (seulement sur le visage, à sa hauteur, devant)
at = np.full((h, w, 3), np.nan, np.float32)
raster(lambda c: True, at)
em = np.zeros_like(px); em[..., 3] = 1
lav = LAV.copy()
em[lav, :3] = np.clip(rgb[lav] * 1.15, 0, 1)
face = (at[..., 2] > 0.86 * TOP) & (at[..., 2] < 0.93 * TOP) & (at[..., 1] < -0.05) & (np.abs(at[..., 0]) < 0.12)
eyes = face & CYAN
print("lueurs : lavande", int(lav.sum()), "yeux", int(eyes.sum()), "cyan hors visage", int((CYAN & ~face).sum()), flush=True)
rgb[eyes] = [0.45, 0.95, 1.0]
em[eyes, :3] = [0.35, 0.95, 1.0]
px[..., :3] = rgb
img.pixels.foreach_set(px.ravel()); img.pack()
ei = bpy.data.images.new("frigg_lueurs", w, h); ei.pixels.foreach_set(em.ravel()); ei.pack()
tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = ei
uvn = bsdf.inputs["Base Color"].links[0].from_node.inputs["Vector"].links
if uvn: nt.links.new(uvn[0].from_socket, tn.inputs["Vector"])
nt.links.new(tn.outputs["Color"], bsdf.inputs["Emission Color"])
bsdf.inputs["Emission Strength"].default_value = 1.0

# --- marques du rig. Pose A : les bras se détachent du torse ; un sommet est du bras s'il est plus loin de l'axe que
# le buste à sa hauteur (mesuré au-dessus de la taille), entre le poignet et l'épaule.
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)
SH, WA = 0.80 * TOP, 0.60 * TOP  # épaule, taille (planche : épaules à 0.80, ceinture à 0.62)
torso = V[(V[:, 2] > WA) & (V[:, 2] < SH) & (np.abs(V[:, 0]) < 0.12 * TOP)]
half = np.percentile(np.abs(torso[:, 0]), 98)
arm = (np.abs(V[:, 0]) > half + 0.02) & (V[:, 2] > 0.40 * TOP) & (V[:, 2] < SH + 0.02 * TOP)
ELB = 0.66 * TOP
fore = arm & (V[:, 2] < ELB)
robe = ~arm & (V[:, 2] < WA + 0.03 * TOP)
print("bras : demi-largeur du buste", round(float(half), 3), "bras", int(arm.sum()), "avant-bras", int(fore.sum()),
      "robe", int(robe.sum()), "sur", len(V), flush=True)
for nm, a in (("_arm", arm), ("_fore", fore), ("_robe", robe)):
    me.attributes.new(nm, "FLOAT", "POINT").data.foreach_set("value", a.astype(np.float32))
for p in me.polygons: p.use_smooth = True

bpy.ops.object.select_all(action="DESELECT"); o.select_set(True)
bpy.ops.export_scene.gltf(filepath=dst, use_selection=True, export_format="GLB", export_attributes=True)
print("sortie", dst, len(me.polygons), "faces", flush=True)
