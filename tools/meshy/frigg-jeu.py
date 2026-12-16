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
