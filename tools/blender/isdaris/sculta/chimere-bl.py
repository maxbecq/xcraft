# Chimère (unité volante Isdaris), refaite le 14/12 d après les vues orthogonales générées : dessus et face
# (xcraft-revues/isdaris/sculta-1412/chimere-vues/), planche de 3/4 : xcraft-revues/isdaris/nuit-1312/v3/chimere-retenue.png.
# blender -b --factory-startup -P chimere-bl.py  ->  modeles/chimere-sculta.glb, puis peint.py (voir construit-bl.sh).
# Anneau à plat (plan horizontal) : relief tiré du calque calques/chimere-dessus.png (voir calques/chimere-calque.py), rendu symétrique
# (moitié droite reportée à gauche, retour du 14/12) ;
# coussin arrondi d après la distance au bord, gorges bleues en creux, liseré cyan sur le bord extérieur.
# Moyeu à l intérieur, mesuré sur la vue de dessus : deux nacelles (axe x) à coque bleue et face de marbre, œil cyan tourné
# vers la capsule ; rayons cyan jusqu aux flancs de la capsule ; capsule de marbre (axe y), orbe cyan à l avant (-y), plaque bleue dessus.
import bpy, bmesh, math, os
import numpy as np

H = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(H, "modeles", "chimere-sculta.glb")
PX = 3 * 1.25 / 518          # mètre par pixel du calque (rayon extérieur de 518 px sur la vue de 1254 px, réduite au tiers)
CX, CY = 621 / 3, 625 / 3    # centre de l anneau dans le calque
T, DR, CREUX = 0.13, 10, 0.035   # demi-épaisseur, largeur de l arrondi (px), profondeur des gorges
for o in list(bpy.data.objects): bpy.data.objects.remove(o)


def mat(nom, rgb, em=None):
    m = bpy.data.materials.get(nom) or bpy.data.materials.new(nom)
    m.use_nodes = True; p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*rgb, 1)
    if em: p.inputs["Emission Color"].default_value = (*em, 1); p.inputs["Emission Strength"].default_value = 2
    return m


MAR, BLEU = mat("marbre", (0.86, 0.86, 0.85)), mat("bleu", (0.05, 0.15, 0.45))
CYM = lambda n: mat(n, (0.4, 0.88, 1), (0.3, 0.85, 1))


def appliquer(o):
    bpy.context.view_layer.objects.active = o
    for md in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=md.name)


def arrondir(o, l, seg=5):
    b = o.modifiers.new("b", "BEVEL"); b.width = l; b.segments = seg; b.limit_method = "ANGLE"; b.angle_limit = math.radians(40)
    appliquer(o)


# --- anneau : champ de hauteur sur le calque
im = bpy.data.images.load(os.path.join(H, "calques", "chimere-dessus.png"))
w, h = im.size
px = np.array(im.pixels[:]).reshape(h, w, 4)[::-1, :, :3]          # ligne 0 = haut de l image = arrière (+y)
_c = int(round(CX)); px[:, :_c] = px[:, 2 * _c:_c:-1]               # design parfaitement symétrique (retour du 14/12) : moitié droite reportée à gauche
_ii, _jj = np.mgrid[:h, :w]; px[(_ii > CY + 120) & (np.abs(_jj - CX) < 8 + 0.35 * (_ii - CY - 120))] = 0   # fente en V au bas : deux griffes face à face, pas d écu fermé
dans = px.sum(-1) > 0.5
bleu = (px[..., 2] > 0.5) & (px[..., 0] < 0.5) & (px[..., 1] < 0.5)
cyan = (px[..., 1] > 0.5) & (px[..., 0] < 0.5)


def eroder(m):
    return m & np.roll(m, 1, 0) & np.roll(m, -1, 0) & np.roll(m, 1, 1) & np.roll(m, -1, 1)


d = np.zeros((h, w)); m = dans.copy()
for _ in range(DR + 2): d += m; m = eroder(m)
flou = bleu.astype(float)
for _ in range(2): flou = (flou + np.roll(flou, 1, 0) + np.roll(flou, -1, 0) + np.roll(flou, 1, 1) + np.roll(flou, -1, 1)) / 5
k = np.clip((d - 1) / DR, 0, 1)
f = T * np.sqrt(1 - (1 - k) ** 2)                                  # coussin : bord arrondi, plat au milieu, pointes minces
f = np.maximum(f, 0.15 * T)                                           # tranche mince au bord, fermée par une bande de côté
for _ in range(2): flou = (flou + np.roll(flou, 1, 0) + np.roll(flou, -1, 0) + np.roll(flou, 1, 1) + np.roll(flou, -1, 1)) / 5
haut = f - CREUX * flou * k
fcy = cyan.astype(float)
for _ in range(2): fcy = (fcy + np.roll(fcy, 1, 0) + np.roll(fcy, -1, 0) + np.roll(fcy, 1, 1) + np.roll(fcy, -1, 1)) / 5
vid, vs = {}, []
for (i, j) in zip(*np.nonzero(dans)):
    vid[i, j] = len(vs); vs.append(((j - CX) * PX, -(i - CY) * PX, haut[i, j]))
fs, mi = [], []
for (i, j) in zip(*np.nonzero(dans[:-1, :-1] & dans[1:, :-1] & dans[:-1, 1:] & dans[1:, 1:])):
    c = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
    fs.append(tuple(vid[q] for q in c))
    mi.append(2 if sum(fcy[q] for q in c) > 1.6 else 1 if sum(flou[q] for q in c) > 0.6 else 0)   # labels pris sur les champs flous : contour sans escalier
me = bpy.data.meshes.new("anneau"); me.from_pydata(vs, [], fs); me.update()
bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")     # pixels isolés
haut_v = list(bm.verts); bords = [e for e in bm.edges if e.is_boundary]
dup = bmesh.ops.duplicate(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces))
vmap = dup["vert_map"]
for v in haut_v: vmap[v].co.z = -0.85 * v.co.z
bmesh.ops.reverse_faces(bm, faces=[f_ for f_ in dup["geom"] if isinstance(f_, bmesh.types.BMFace)])
for e in bords:
    a_, b_ = e.verts; bm.faces.new((a_, b_, vmap[b_], vmap[a_]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(me); bm.free()
mi += [-1] * (len(me.polygons) - len(mi))
me.materials.append(MAR)
for p in me.polygons: p.use_smooth = True
an = bpy.data.objects.new("anneau_lisse", me); bpy.context.scene.collection.objects.link(an)
vg = an.vertex_groups.new(name="bord")                              # bord en escalier du calque : lissé seul, longuement
vg.add([v.index for v in me.vertices if abs(v.co.z) < 0.97 * T], 1.0, "REPLACE")
sm = an.modifiers.new("b", "SMOOTH"); sm.factor = 0.5; sm.iterations = 40; sm.vertex_group = "bord"
sm = an.modifiers.new("s", "SMOOTH"); sm.factor = 0.5; sm.iterations = 4
appliquer(an)


def calque(nom, lab, m):
    """Gorge bleue ou liseré cyan : copie des faces du label, posée 3 mm au-dessus du marbre, contour lissé (sans escalier)."""
    me2 = an.data.copy(); me2.materials.clear(); me2.materials.append(m)
    bm = bmesh.new(); bm.from_mesh(me2); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f_ for f_, l in zip(bm.faces, mi) if l != lab], context="FACES")
    vois = {v: [e.other_vert(v) for e in v.link_edges if e.is_boundary] for v in bm.verts if v.is_boundary}
    for _ in range(25):                            # contour en escalier : moyenne glissante le long du bord, en plan seulement
        neuf = {v: sum((u.co.xy for u in n), v.co.xy.copy() * 0) / len(n) for v, n in vois.items() if len(n) == 2}
        for v, xy in neuf.items(): v.co.xy = v.co.xy * 0.5 + xy * 0.5
    bm.to_mesh(me2); bm.free()
    o = bpy.data.objects.new(nom, me2); bpy.context.scene.collection.objects.link(o)
    sw = o.modifiers.new("w", "SHRINKWRAP"); sw.target = an; sw.wrap_method = "NEAREST_SURFACEPOINT"; sw.wrap_mode = "ABOVE_SURFACE"; sw.offset = 0.004   # recollé au marbre après le lissage
    appliquer(o)
    return o


calque("bleu_gorge_lisse", 1, BLEU)
# liseré cyan : filet fin le long du bord extérieur, là où la vue de dessus en montre un
ii, jj = np.nonzero(dans)
ang = ((np.degrees(np.arctan2(-(ii - CY), jj - CX)) + 360) * 2).astype(int) % 720
rad = np.hypot(jj - CX, ii - CY)
ro = np.zeros(720); np.maximum.at(ro, ang, rad)
cb = np.zeros(720, bool)
ci, cj = np.nonzero(cyan); ca = ((np.degrees(np.arctan2(-(ci - CY), cj - CX)) + 360) * 2).astype(int) % 720
cb[ca[np.hypot(cj - CX, ci - CY) > ro[ca] - 6]] = True               # cyan proche du bord extérieur seulement
cb = np.convolve(np.r_[cb[-3:], cb, cb[:3]].astype(float), np.ones(7) / 7, "valid") > 0.3
runs, cur = [], []
for n in range(720):
    if cb[n]: cur.append(n)
    elif cur: runs.append(cur); cur = []
if cur: runs.append(cur)
if len(runs) > 1 and runs[0][0] == 0 and runs[-1][-1] == 719: runs[0] = runs.pop() + runs[0]
for r_i, run in enumerate(r for r in runs if len(r) >= 8):
    cu = bpy.data.curves.new("filet", "CURVE"); cu.dimensions = "3D"; cu.bevel_depth = 0.008; cu.bevel_resolution = 2
    sp = cu.splines.new("POLY"); pts = []
    for n in run:
        r_ = np.median(np.take(ro, range(n - 4, n + 5), mode="wrap")) * PX; t = math.radians(n / 2)
        ok, loc, nor, _ = an.closest_point_on_mesh((r_ * math.cos(t), r_ * math.sin(t), 0.0))
        pts.append(loc + nor * 0.004)
    sp.points.add(len(pts) - 1)
    for q, v in zip(sp.points, pts): q.co = (*v, 1)
    o = bpy.data.objects.new("lueur_bord_%d" % r_i, cu); bpy.context.scene.collection.objects.link(o); cu.materials.append(CYM("lueur_bord"))
    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target="MESH")


def cyl(nom, r, h, m, c, axe, seg=40, lisse=True):
    bpy.ops.mesh.primitive_cylinder_add(vertices=seg, radius=r, depth=h, location=c)
    o = bpy.context.object; o.name = nom; o.data.materials.append(m)
    if axe == "x": o.rotation_euler = (0, math.radians(90), 0)
    if axe == "y": o.rotation_euler = (math.radians(90), 0, 0)
    bpy.ops.object.transform_apply(rotation=True)
    for p in o.data.polygons: p.use_smooth = lisse
    return o


def tore(nom, R0, r0, m, c, axe="x"):
    bpy.ops.mesh.primitive_torus_add(major_radius=R0, minor_radius=r0, location=c, major_segments=40, minor_segments=10)
    o = bpy.context.object; o.name = nom; o.data.materials.append(m)
    if axe == "x": o.rotation_euler = (0, math.radians(90), 0)
    if axe == "y": o.rotation_euler = (math.radians(90), 0, 0)
    bpy.ops.object.transform_apply(rotation=True)
    for p in o.data.polygons: p.use_smooth = True
    return o


def boite(nom, sx, sy, sz, c, m, b=0.0, seg=4):
    bpy.ops.mesh.primitive_cube_add(size=1, location=c); o = bpy.context.object; o.name = nom; o.scale = (sx, sy, sz)
    bpy.ops.object.transform_apply(scale=True); o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth = True
    if b: arrondir(o, b, seg)
    return o


# --- nacelles : coque bleue côté anneau, face de marbre côté capsule, œil cyan
NX, NY, NR = 0.64, 0.08, 0.215
for s, c in ((-1, "g"), (1, "d")):
    arrondir(cyl("nacelle_" + c + "_lisse", NR, 0.15, BLEU, (s * (NX + 0.06), NY, 0), "x"), 0.04, 4)
    arrondir(cyl("face_" + c + "_lisse", NR - 0.02, 0.11, MAR, (s * (NX - 0.07), NY, 0), "x"), 0.03, 4)
    tore("fx_moyeu_anneau_" + c, 0.08, 0.013, CYM("fx_moyeu"), (s * (NX - 0.125), NY, 0))
    cyl("fx_moyeu_point_" + c, 0.035, 0.02, CYM("fx_moyeu"), (s * (NX - 0.128), NY, 0), "x")
    tore("fx_bague_nacelle_" + c, 0.035, 0.01, CYM("fx_moyeu"), (s * (NX - 0.17), NY, 0))
    tore("fx_bague_capsule_" + c, 0.04, 0.011, CYM("fx_moyeu"), (s * 0.205, NY, 0))
    cyl("fx_rayon_" + c, 0.012, NX - 0.13 - 0.19, CYM("fx_rayon"), (s * (NX - 0.13 + 0.19) / 2, NY, 0), "x", 10, False)
    boite("fx_fenetre_" + c, 0.01, 0.2, 0.05, (s * 0.196, -0.14, -0.02), CYM("fx_fenetre"))
    boite("cadre_fente_" + c, 0.01, 0.25, 0.09, (s * 0.192, -0.14, -0.02), BLEU)

# --- capsule : axe y, avant (-y) vers l orbe
CL, CW, CH, CYC = 0.86, 0.385, 0.33, 0.034
boite("capsule_lisse", CW, CL, CH, (0, CYC, 0), MAR, 0.15, 8)
boite("plaque_lisse", 0.13, 0.26, 0.03, (0, 0.17, CH / 2 + 0.005), BLEU, 0.01, 2)
tore("bague_orbe_lisse", 0.11, 0.03, BLEU, (0, CYC - CL / 2 + 0.01, -0.01), "y")
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.095, location=(0, CYC - CL / 2 - 0.005, -0.01), segments=32, ring_count=16)
ob = bpy.context.object; ob.name = "fx_orbe"; ob.data.materials.append(CYM("fx_orbe"))
for p in ob.data.polygons: p.use_smooth = True
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=1, depth=0.01, location=(0, 0, -0.3)); dd = bpy.context.object
dd.name = "fx_dessous"; dd.scale = (0.14, 0.14, 1); bpy.ops.object.transform_apply(scale=True); dd.data.materials.append(CYM("fx_dessous"))

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_apply=True, export_yup=True)
print("ok", OUT)
