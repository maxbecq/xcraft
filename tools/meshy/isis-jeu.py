"""Isis cc0-v5 (validée le 18/12 : « Isis validée ») mise au format du jeu, sans rien changer à sa forme ni à sa peinture,
à sa taille (3.55 à la couronne ; l'ancienne Isis en jeu, 3.42) :
- les marques de godrig.ts (procRig) : `_arm` sur les bras du corps (près de leur ligne épaule, coude, main), sur la
  main CC0 et sur son fond de manchette (entiers sur le bras droit, -x) ; `_robe` sur la robe sous la ceinture (ses
  pans, RigSpec.skirt), hors des pieds, marqués `_foot` (+1 le gauche, -1 le droit, RigSpec.foot) ; `_cape` sur toute la cape (sa chaîne, RigSpec.flutter), ses creux peints relevés ;
- les ailes et l'ankh gardés en nœuds à part (`aile_d`, `aile_g`, `ankh` : RigSpec.props, chacun entier sur son bras) ;
- les mesures du rig imprimées dans le repère du jeu (x, y en haut, z devant).
Chaîne : isis-main-cc0.py poser (la main, sur le corps v27b) donne isis-cc0-v5.glb, puis ce script.
Usage : Blender -b --factory-startup -P isis-jeu.py -- isis-cc0-v5.glb isis-meshy.glb [--rayon=0.11] [--creux=0.35]"""
import sys, bpy, numpy as np

A = sys.argv[sys.argv.index("--") + 1:]
src, dst = A[:2]
opt = dict(a[2:].split("=", 1) for a in A[2:] if a.startswith("--"))
R = float(opt.get("rayon", 0.11))  # distance à la ligne du bras sous laquelle un sommet du corps est bras
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
O = {o.name: o for o in bpy.data.objects if o.type == "MESH"}


def jeu(o):
    """Les sommets de o dans le repère du jeu : (x, z, -y) de Blender."""
    M = np.array(o.matrix_world); V = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get("co", V)
    V = V.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
    return np.c_[V[:, 0], V[:, 2], -V[:, 1]]


def marque(o, nom, v):
    a = o.data.attributes.get(nom) or o.data.attributes.new(nom, "FLOAT", "POINT")
    a.data.foreach_set("value", np.asarray(v, np.float32))


def segment(P, a, b):
    a, b = np.array(a), np.array(b); d = b - a
    t = np.clip(((P - a) @ d) / (d @ d), 0, 1)
    return np.linalg.norm(P - (a + t[:, None] * d), axis=1)


# Les lignes des bras (repère du jeu), mesurées sur le corps : le bras gauche pendant (+x) ; le droit plié, l'avant-bras
# relevé jusqu'au bracelet sous la main qui tient l'ankh (-x).
GAUCHE = [(0.34, 2.56, -0.13), (0.46, 1.95, -0.11), (0.53, 1.45, -0.03)]
DROIT = [(-0.34, 2.56, -0.15), (-0.45, 2.17, -0.18), (-0.46, 2.5, -0.05)]
corps = O["corps"]; G = jeu(corps)
d = np.minimum.reduce([segment(G, a, b) for a, b in ((GAUCHE[0], GAUCHE[1]), (GAUCHE[1], GAUCHE[2]), (DROIT[0], DROIT[1]), (DROIT[1], DROIT[2]))])
bras = (d < R) & (np.abs(G[:, 0]) > 0.31)
marque(corps, "_arm", bras)
# la robe (`_robe`, RigSpec.skirt : ses pans suivent les jambes sans se fendre entre elles), du dessous de la ceinture
# à l'ourlet, hors bras et hors pieds (sous `--pieds`, qui restent sur leur jambe)
robe = ~bras & (G[:, 1] < float(opt.get("ceinture", 2.05))) & (G[:, 1] > float(opt.get("pieds", 0.12)))
# et hors des îlots des pieds entiers (Meshy en fait des morceaux à part : ceux qui touchent le sol et restent bas) :
# à moitié robe, la semelle s'étirait derrière le pied en lame à chaque pas
E = np.empty(len(corps.data.edges) * 2, np.int64); corps.data.edges.foreach_get("vertices", E); E = E.reshape(-1, 2)
ilot = np.arange(len(G))
while True:  # chaque sommet prend le plus petit numéro de ses voisins, jusqu'à ce que rien ne bouge
    m = np.minimum(ilot[E[:, 0]], ilot[E[:, 1]])
    nouv = ilot.copy(); np.minimum.at(nouv, E[:, 0], m); np.minimum.at(nouv, E[:, 1], m); nouv = nouv[nouv]
    if (nouv == ilot).all(): break
    ilot = nouv
bas = np.full(len(G), np.inf); np.minimum.at(bas, ilot, G[:, 1]); haut = np.full(len(G), -np.inf); np.maximum.at(haut, ilot, G[:, 1])
pied = ((bas < 0.08) & (haut < float(opt.get("cheville", 0.4))))[ilot]
robe &= ~pied
marque(corps, "_robe", robe)
# et le côté de chaque pied d'après le milieu de son îlot (`_foot`, +1 le gauche, +x ; -1 le droit, RigSpec.foot) :
# partagé entre les deux jambes (leur `blend` large), le pied se tordait à chaque pas (18/12, « les pieds se tordent »)
nb = np.bincount(ilot, minlength=len(G)); mx = (np.bincount(ilot, G[:, 0], minlength=len(G)) / np.maximum(nb, 1))[ilot]
marque(corps, "_foot", pied * np.where(mx > 0, 1, -1))
P = G[pied]
print("pieds (îlots)", int(pied.sum()), "sommets ; talon z", round(float(P[:, 2].min()), 3), "orteils z", round(float(P[:, 2].max()), 3),
      "; cheville y", round(float(np.percentile(P[:, 1], 95)), 3), flush=True)
for n in ("main_cc0", "fond_manchette"):
    marque(O[n], "_arm", np.ones(len(O[n].data.vertices)))
# Les creux peints de la cape et de sa doublure relevés vers leur teinte moyenne : sous la couleur joueur, ses plis
# sombres près de l'ourlet se voyaient en traces noires pendant la marche (18/12, « des traces noires sur la cape
# pendant la marche ») ; au-dessus de la médiane, rien ne change. --creux : la part de l'écart gardée (0.35).
CREUX = float(opt.get("creux", 0.35))
for s_ in O["cape"].material_slots:
    im = next(n.image for n in s_.material.node_tree.nodes if n.type == "TEX_IMAGE")
    W, H = im.size; px = np.empty(W * H * 4, np.float32); im.pixels.foreach_get(px); px = px.reshape(-1, 4)
    lum = px[:, :3] @ np.array([0.3, 0.59, 0.11], np.float32); med = float(np.median(lum))
    gain = np.where(lum < med, (med - (med - lum) * CREUX) / np.maximum(lum, 1e-3), 1.0)
    px[:, :3] = np.clip(px[:, :3] * gain[:, None], 0, 1)
    im.pixels.foreach_set(px.ravel()); im.pack()
    print("creux relevés", im.name, "médiane", round(med, 3), "; sous 0.06 :", int((lum < 0.06).sum()), "texels", flush=True)
marque(O["cape"], "_cape", np.ones(len(O["cape"].data.vertices)))
print("bras", int(bras.sum()), "sommets du corps ; robe", int(robe.sum()), "; cape", len(O["cape"].data.vertices), flush=True)

# Mesures pour RigSpec.isis
B = G[bras]
for s, nom in ((1, "gauche"), (-1, "droit")):
    q = B[s * B[:, 0] > 0]
    print(nom, "épaule y", round(float(q[:, 1].max()), 3), "|x| min", round(float(np.abs(q[:, 0]).min()), 3), flush=True)
print("main droite (milieu)", jeu(O["main_cc0"]).mean(0).round(3), "; ankh", jeu(O["ankh"]).mean(0).round(3),
      "; haut", round(float(G[:, 1].max()), 3), flush=True)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_attributes=True)
print("sortie", dst, flush=True)
