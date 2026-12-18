"""Frigg v14 (validée le 16/12 : « OK pour Frigg ») mise au format du jeu, comme Odin (odincape.py), sans rien changer à
sa forme ni à sa peinture :
- sa cape (celle de Meshy, soudée au dos) marquée `_cape` d'après ses texels bleus derrière le corps, pour la chaîne de
  godrig.ts (RigSpec.flutter) ; retirée des marques `_arm`, `_fore` et `_robe` de frigg-corps.py (la découpe des bras
  par |x| en prenait les bords : la cape reste derrière les bras) ;
- à la taille de l'ancienne Frigg en jeu (`--echelle`, autour des pieds) ; le bâton nommé `baton` (RigSpec.props) ;
- les mesures du rig imprimées dans le repère du jeu (x, y en haut, z devant) : épaules, coudes, prise, main libre.
Usage : Blender -b --factory-startup -P frigg-jeu.py -- frigg-v14.glb frigg-meshy.glb poing.json [--echelle=0.9]"""
import sys, json, colorsys, bpy, numpy as np

A = sys.argv[sys.argv.index("--") + 1:]
src, dst, js = A[:3]
opt = dict(a[2:].split("=", 1) for a in A[3:] if a.startswith("--"))
K = float(opt.get("echelle", 0.9))
TOP = 4.0  # (frigg-corps.py)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]; me = body.data
bat = next(o for o in bpy.data.objects if o.type == "MESH" and o is not body); bat.name = "baton"; bat.data.name = "baton"
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)
Mw = np.array(body.matrix_world); V = V @ Mw[:3, :3].T + Mw[:3, 3]


def mark(nm):
    a = next((x for x in me.attributes if x.name.lower() == nm), None)
    v = np.zeros(len(V), np.float32)
    if a: a.data.foreach_get("value", v)
    return v, a


# --- la couleur de chaque sommet (matériau « meshy » : l'image de Base Color)
mat = next(m for m in me.materials if m.name == "meshy")
mi = list(me.materials).index(mat)
img = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].links[0].from_node.image
w, h = img.size; px = np.array(img.pixels[:], np.float32).reshape(h, w, 4)
uv = me.uv_layers.active.data
LI = np.empty(len(me.loops), np.int64); me.loops.foreach_get("vertex_index", LI)
UV = np.empty(len(me.loops) * 2); uv.foreach_get("uv", UV); UV = UV.reshape(-1, 2)
PM = np.empty(len(me.polygons), np.int64); me.polygons.foreach_get("material_index", PM)
PS = np.empty(len(me.polygons), np.int64); me.polygons.foreach_get("loop_start", PS)
PT = np.empty(len(me.polygons), np.int64); me.polygons.foreach_get("loop_total", PT)
lm = np.repeat(PM, PT) == mi  # (les coins de chaque face, dans l'ordre des faces)
col = np.full((len(V), 3), np.nan, np.float32)
u = np.clip((UV[lm, 0] % 1) * w, 0, w - 1).astype(int); v = np.clip((UV[lm, 1] % 1) * h, 0, h - 1).astype(int)
col[LI[lm]] = px[v, u, :3]
hsv = np.array([colorsys.rgb_to_hsv(*c) if not np.isnan(c[0]) else (np.nan, 0, 0) for c in col])
hue = hsv[:, 0] * 360
# la cape : le bleu (frigg-corps.py, famille « bleu » 205-255), derrière le devant du buste, sous les épaules
cape = (hue >= 205) & (hue < 255) & (hsv[:, 1] > 0.25) & (V[:, 1] > -0.12) & (V[:, 2] < 0.84 * TOP)
# ses trous comblés : deux passes de voisinage (un sommet entouré de cape en est)
E = np.empty(len(me.edges) * 2, np.int64); me.edges.foreach_get("vertices", E); E = E.reshape(-1, 2)
for _ in range(2):
    n = np.zeros(len(V)); c = np.zeros(len(V))
    np.add.at(n, E[:, 0], 1); np.add.at(n, E[:, 1], 1)
    np.add.at(c, E[:, 0], cape[E[:, 1]]); np.add.at(c, E[:, 1], cape[E[:, 0]])
    cape = cape | ((c / np.maximum(n, 1)) > 0.6)
arm, aa = mark("_arm"); fore, fa = mark("_fore"); robe, ra = mark("_robe")
for vv, a in ((arm, aa), (fore, fa), (robe, ra)):
    vv[cape] = 0
    a.data.foreach_set("value", vv)
me.attributes.new("_cape", "FLOAT", "POINT").data.foreach_set("value", cape.astype(np.float32))
print("cape", int(cape.sum()), "sommets ; bras", int((arm > 0.5).sum()), "avant-bras", int((fore > 0.5).sum()), "robe", int((robe > 0.5).sum()), flush=True)

# --- l'avant-bras gauche détaché de la hanche (16/12, « un bout de la manche … s'étire lorsque le bras va vers
# l'avant ») : les faces à cheval entre bras (1) et corps (0) sous la taille, coupées du bras et laissées à la robe.
# D'abord, à hauteur de main (sous la manchette d'or), le violet marqué bras : c'est la hanche, pas la main (peau et or)
ZM = float(opt.get("main", 2.1))
viol = (hue >= 255) & (hue < 330) & (hsv[:, 1] > 0.2)
hanche = (arm > 0.5) & (V[:, 0] > 0.22) & (V[:, 2] < ZM) & viol
print("violet de hanche marqué bras, rendu au corps :", int(hanche.sum()), "sommets", flush=True)
# (marqué robe : godrig.ts donne au bras tout ce qui en est proche, sauf la robe et la cape)
arm[hanche] = 0; fore[hanche] = 0; robe[hanche] = 1
for vv, a in ((arm, aa), (fore, fa), (robe, ra)): a.data.foreach_set("value", vv)
import bmesh
bm = bmesh.new(); bm.from_mesh(me)
fl = bm.verts.layers.float; la, lf, lr = (next(fl[k] for k in fl.keys() if k.lower() == n) for n in ("_arm", "_fore", "_robe"))
ZC = float(opt.get("coude", 2.2))  # sous la taille (2,0 en jeu) : plus haut, la coupe prenait la tresse
pont = [f for f in bm.faces if len({v[la] > 0.5 for v in f.verts}) == 2
        and all(v.co.x > 0.22 and v.co.z < ZC for v in f.verts)]
neuf = [g for g in bmesh.ops.split(bm, geom=pont, use_only_faces=True)["geom"] if isinstance(g, bmesh.types.BMFace)]
# à la robe, pas au bras : données au bras, elles s'en écartaient en éclat flottant près de la main (vigie, 16/12)
for f in neuf:
    for v in f.verts:
        v[la], v[lf], v[lr] = 0.0, 0.0, 1.0
print("pont bras gauche-hanche :", len(pont), "faces détachées", flush=True)
bm.to_mesh(me); bm.free()
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3); V = V @ Mw[:3, :3].T + Mw[:3, 3]
arm, _ = mark("_arm"); cape, _ = mark("_cape"); cape = cape > 0.5

# --- la cape sans plaques sombres (16/12, « des tâches sombres … qui ne correspondent pas à des ombres de drapé ») :
# Meshy y a peint de larges ombres (son éclairage, figé dans la texture) qui ne suivent plus les plis en jeu. Leur part
# large (moyenne sur la cape à `--plaque` texels) remontée vers le bleu médian de la cape (`--eclair`) ; le détail fin
# (les ombres des plis) gardé. Sur la cape d'avant le marquage du dos de la robe ci-dessous (qui reste violet, caché).
cv = cape.astype(np.float32)
msk = np.zeros((h, w), bool)
UVp = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", UVp); UVp = UVp.reshape(-1, 2) * [w, h]
for p in me.polygons:
    if p.material_index != mi: continue
    vs = list(p.vertices)
    if cv[vs].mean() < 0.5: continue
    T = UVp[list(p.loop_indices)]
    for k in range(1, len(T) - 1):
        a, b, c = T[0], T[k], T[k + 1]
        lo = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int), 0)
        hi = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int), [w - 1, h - 1])
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if hi[0] < lo[0] or hi[1] < lo[1] or abs(d) < 1e-12: continue
        X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1) + 0.5, np.arange(lo[1], hi[1] + 1) + 0.5)
        l1 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / d
        l2 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / d
        msk[lo[1]:hi[1] + 1, lo[0]:hi[0] + 1] |= (l1 >= -0.02) & (l2 >= -0.02) & (1 - l1 - l2 >= -0.02)
P = px[..., :3].copy(); lum = P @ np.array([0.3, 0.59, 0.11], np.float32)


def flou(x, m, rr):
    """La moyenne de x sur la cape (m) dans un carré de côté 2rr+1 (sommes cumulées, séparable)."""
    def box(a):
        for ax in (0, 1):
            c = np.cumsum(np.pad(a, [(rr + 1, rr) if i == ax else (0, 0) for i in range(2)]), ax)
            a = np.take(c, np.arange(2 * rr + 1, c.shape[ax]), ax) - np.take(c, np.arange(0, c.shape[ax] - 2 * rr - 1), ax)
        return a
    return box(x * m) / np.maximum(box(m.astype(np.float32)), 1)


RB = int(opt.get("plaque", 24)); KB = float(opt.get("eclair", 0.85))
fm = msk.astype(np.float32)
bas = flou(lum, fm, RB)  # l'ombre large, peinte par Meshy (les plaques) ; le détail fin (les plis) = lum - bas
med = float(np.median(lum[msk]))
cible = np.where(bas < med, bas + (med - bas) * KB, bas)
gain = np.where(msk, np.clip((lum - bas + cible) / np.maximum(lum, 1e-3), 1, 4), 1)
P = np.clip(P * gain[..., None], 0, 1)
px[..., :3] = P
img.pixels = px.ravel()
print("cape : texels", int(msk.sum()), "; plaques éclaircies", int((msk & (bas < med)).sum()), "; médiane", round(med, 3), flush=True)

# --- l'ourlet de la cape sans taches (16/12, « des tâches sombres … qui ne correspondent pas à des ombres de drapé ») :
# le bas du dos de la robe (derrière le milieu du corps), sous la cape, n'en suivait pas les plis (robe moyennée entre les jambes, cape sur les
# hanches) et la perçait près du sol ; derrière le corps et sous les genoux, il est marqué cape et la suit
ZH = float(opt.get("ourlet", 1.3)); YB = float(opt.get("dos", 0.0))
dos = ~cape & (V[:, 2] < ZH) & (V[:, 1] > YB)
fore, fa = mark("_fore"); robe, ra = mark("_robe"); arm, aa = mark("_arm"); ca = next(x for x in me.attributes if x.name.lower() == "_cape")
cape = cape | dos
for vv, a in ((arm, aa), (fore, fa), (robe, ra)):
    vv[dos] = 0
    a.data.foreach_set("value", vv)
ca.data.foreach_set("value", cape.astype(np.float32))
print("dos de la robe sous l'ourlet, marqué cape :", int(dos.sum()), "sommets", flush=True)

# --- les pieds hors de la robe (16/12, « Les pieds ne doivent pas se déformer lorsqu'elle marche ») : marqués `_robe`
# comme tout le bas du corps, godrig.ts les moyennait entre les deux jambes avec l'ourlet de la robe (HEM_*), et chaque
# pied s'étirait vers l'autre ; ses sommets (peints chair et sandale, chauds, sous `--pieds`) ne sont plus robe
YP = float(opt.get("pieds", 0.25)) / K
UVc = np.clip(UVp.astype(int), 0, [w - 1, h - 1])
lc = px[UVc[:, 1], UVc[:, 0], :3]
cs = np.zeros((len(V), 3)); nb = np.zeros(len(V))
lv = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", lv)
np.add.at(cs, lv, lc); np.add.at(nb, lv, 1)
cs /= np.maximum(nb, 1)[:, None]
# puis (« Les pieds de Frigg sont toujours tordus ») : le bas doré du pan de devant (chaud lui aussi) passait sur une
# jambe et s'étirait en planche orange à chaque pas, les orteils roses et les talons pris dans la cape restaient robe ou
# cape ; un pied est un îlot du maillage (Meshy en fait des morceaux séparés) qui touche le sol, bas (lanières jusqu'à
# deux fois `--pieds`), surtout chaud (rouge > bleu, la robe et la cape violettes et bleues), entre les jambes : tout
# lui, ni cape ni robe
E = np.empty(len(me.edges) * 2, np.int64); me.edges.foreach_get("vertices", E); E = E.reshape(-1, 2)
ilot = np.arange(len(V))
while True:  # chaque sommet prend le plus petit numéro de ses voisins, jusqu'à ce que rien ne bouge
    m = np.minimum(ilot[E[:, 0]], ilot[E[:, 1]])
    nouv = ilot.copy(); np.minimum.at(nouv, E[:, 0], m); np.minimum.at(nouv, E[:, 1], m); nouv = nouv[nouv]
    if (nouv == ilot).all(): break
    ilot = nouv
nb = np.bincount(ilot, minlength=len(V)); haut = np.zeros(len(V)); np.maximum.at(haut, ilot, V[:, 2])
bas = np.full(len(V), np.inf); np.minimum.at(bas, ilot, V[:, 2])
x = np.zeros(len(V)); np.maximum.at(x, ilot, np.abs(V[:, 0]))
ch = np.bincount(ilot, cs[:, 0] > cs[:, 2], minlength=len(V)) / np.maximum(nb, 1)  # chaud, sombre compris (lanières)
pied = ((bas < YP) & (haut < 2 * YP) & (x < 0.35 / K) & (ch > 0.5))[ilot]
robe[pied] = 0
cape[pied] = False
ra.data.foreach_set("value", robe)
ca.data.foreach_set("value", cape.astype(np.float32))
# et son côté, d'après le milieu de son îlot (`_foot`, +1 le pied gauche, +x ; -1 le droit) : partagés sommet par
# sommet en x = 0, les bords intérieurs des semelles s'étiraient d'un pied à l'autre en baguette
mx = (np.bincount(ilot, V[:, 0], minlength=len(V)) / np.maximum(nb, 1))[ilot]
fa = next((a for a in me.attributes if a.name.lower() == "_foot"), None) or me.attributes.new("_foot", "FLOAT", "POINT")
fa.data.foreach_set("value", (pied * np.where(mx > 0, 1, -1)).astype(np.float32))
print("pieds hors de la robe :", int(pied.sum()), "sommets", flush=True)

# --- mesures (avant l'échelle, puis passées au jeu : (x, z, -y) × K)
g = lambda p: [round(float(p[0]) * K, 3), round(float(p[2]) * K, 3), round(float(-p[1]) * K, 3)]
ab = arm > 0.5
SH = 0.80 * TOP
torso = V[(V[:, 2] > 0.60 * TOP) & (V[:, 2] < SH) & (np.abs(V[:, 0]) < 0.12 * TOP) & ~cape]
half = float(np.percentile(np.abs(torso[:, 0]), 98))
L = V[ab & (V[:, 0] > 0)]  # le bras gauche, libre (+x)
hand = L[L[:, 2] < np.percentile(L[:, 2], 3)].mean(0)
elb = L[np.abs(L[:, 2] - 0.66 * TOP) < 0.04].mean(0)
pr = json.load(open(js))
print("jeu : épaules |x| >", round(half * K + 0.02 * K, 3), "à", round(SH * K, 3), "; prise", g(pr["grip"]),
      "; coude droit", g([-0.43, 0.0, 2.38]), "; main gauche", g(hand), "coude gauche", g(elb), "; haut", round(V[:, 2].max() * K, 3), flush=True)

# --- à la taille du jeu, autour des pieds
for o in (body, bat):
    o.scale = (K, K, K); o.location = (o.location[0] * K, o.location[1] * K, o.location[2] * K)
    bpy.context.view_layer.objects.active = o; o.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_attributes=True)
print("sortie", dst, flush=True)
