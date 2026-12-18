"""Isis cc0-v5 (validée le 18/12 : « Isis validée ») mise au format du jeu, sans rien changer à sa forme ni à sa peinture,
à sa taille (3.55 à la couronne ; l'ancienne Isis en jeu, 3.42) :
- les marques de godrig.ts (procRig) : `_arm` sur les bras du corps (près de leur ligne épaule, coude, main), sur la
  main CC0 et sur son fond de manchette (entiers sur le bras droit, -x) ; `_cape` sur toute la cape (sa chaîne,
  RigSpec.flutter) ;
- les ailes et l'ankh gardés en nœuds à part (`aile_d`, `aile_g`, `ankh` : RigSpec.props, chacun entier sur son bras) ;
- les mesures du rig imprimées dans le repère du jeu (x, y en haut, z devant).
Chaîne : isis-main-cc0.py poser (la main, sur le corps v27b) donne isis-cc0-v5.glb, puis ce script.
Usage : Blender -b --factory-startup -P isis-jeu.py -- isis-cc0-v5.glb isis-meshy.glb [--rayon=0.11]"""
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
for n in ("main_cc0", "fond_manchette"):
    marque(O[n], "_arm", np.ones(len(O[n].data.vertices)))
marque(O["cape"], "_cape", np.ones(len(O["cape"].data.vertices)))
print("bras", int(bras.sum()), "sommets du corps ; cape", len(O["cape"].data.vertices), flush=True)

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
