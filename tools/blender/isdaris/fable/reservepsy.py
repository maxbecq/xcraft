# blender -b -P reservepsy.py  →  reservepsy.glb + rendus/reservepsy-face.png, reservepsy-dos.png
# Réserve psy Isdaris d'après 3d/src/reservepsy.png : vue de face (azimut 0), 28° d'élévation, 100 px par unité. Façade vers -y.
import os, sys, math
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
from kit import *

reset()
M = marble_img("marbre-v2.jpg")
BL = flat("reserve_bleu", (0.04, 0.12, 0.36), 0.4)
CYM = glow("reserve_lueur", (0.25, 0.85, 1.0), 1.6)
base, cy = [], []
cyl = lambda name, r, z0, z1, mat, n=32: prism(name, ngon(0, 0, r, n), z0, z1, mat, 0)

# ---- Socle rond à trois gradins ; à l'avant, un avant-corps cintré à deux bandes (bleue en bas, lumineuse en haut) entre deux escaliers.
ZS = 1.4
base += [cyl("gradin1", 3.1, 0, 0.45, M), cyl("gradin2", 2.92, 0.45, 0.9, M), cyl("gradin3", 2.64, 0.9, ZS, M),
         secteur("avant_corps", 2.5, 3.42, -27, 27, 0, ZS, M), secteur("bande_bleue", 3.4, 3.44, -27, 27, 0.25, 0.4, BL)]
cy.append(secteur("bande_lueur", 3.4, 3.44, -27, 27, 0.88, 0.95, CYM))
for sg in (-1, 1):  # escaliers rayonnants à 39° de la façade, entre deux joues qui finissent au niveau de la plate-forme, sans la dépasser
    R = rotz(sg * 39); parts = [stairs("escalier", -0.4, 0.4, -4.4, -2.75, 0, ZS, 8, M, 0)]
    for ex in (-1, 1):
        x0, x1 = sorted((ex * 0.4, ex * 0.56)); p = [(x0, -4.52), (x1, -4.52), (x1, -2.7), (x0, -2.7)]
        parts.append(loft("joue", p, 0, p, [0.18, 0.18, ZS, ZS], M, 0))
    parts += [box("palier", 0, -2.55, 0, 1.12, 0.3, ZS, M, 0), box("palier_marche", 0, -2.75, 0, 0.8, 0.1, ZS, M, 0)]  # les rampes et l'escalier rejoignent le dessus de la plate-forme sans rupture
    for q in parts: base.append(place(q, R))
# Sur le dessus : arcs lumineux, anneau bleu, plinthe de la colonne.
for a in (-112, 68): cy.append(secteur("arc_lueur", 2.2, 2.24, a, a + 44, ZS, ZS + 0.012, CYM))
cy.append(secteur("anneau_lueur", 1.72, 1.76, 0, 360, ZS, ZS + 0.012, CYM, 32))
base += [secteur("anneau_bleu", 1.4, 1.54, 0, 360, ZS, ZS + 0.02, BL, 32), secteur("plinthe", 1.05, 1.34, 0, 360, ZS, ZS + 0.14, M, 32)]

# ---- Colonne creuse : paroi de marbre à l'arrière et sur les côtés, grande baie vitrée à l'avant (±50°), seuil et linteau, chapeau à bassin.
ZF = 1.62  # sol intérieur, plus bas que le seuil bleu de la baie
AB, LB = 80, 0.12  # demi-angle de la baie vitrée (v2 : 50), épaisseur du linteau bleu
ZA, ZV0, ZV1, ZL = ZS + 0.14, 1.82, 4.85, 5.05  # dessus de la plinthe, bas et haut de la vitre, dessus du linteau
base += [secteur("paroi", 1.05, 1.25, AB, 360 - AB, ZA, ZL, M, 20), secteur("seuil", 1.05, 1.25, -AB, AB, ZA, ZV0 - 0.2, M),
         secteur("linteau", 1.05, 1.25, -AB, AB, ZV1 + LB, ZL, M), secteur("seuil_bleu", 1.05, 1.24, -AB, AB, ZV0 - 0.2, ZV0, BL),
         secteur("linteau_bleu", 1.05, 1.24, -AB, AB, ZV1, ZV1 + LB, BL), cyl("sol", 1.05, ZA, ZF, BL, 24)]
for sg in (-1, 1):
    a0, a1 = sorted((sg * (AB - 4), sg * AB)); base.append(secteur("montant_bleu", 1.08, 1.24, a0, a1, ZV0, ZV1, BL, 2))
HC = 0.42  # hauteur de la couronne de pierre au-dessus de la vitre (v3 : 0,6)
base += [cyl("chapeau", 1.34, ZL, ZL + HC, M), secteur("margelle", 0.9, 1.12, 0, 360, ZL + HC, ZL + HC + 0.2, M, 32), secteur("bassin_bord", 0.84, 0.9, 0, 360, ZL + HC, ZL + HC + 0.18, BL, 32)]
group("base", base); group("fx_cyan_lignes", cy)

# ---- Dans la colonne : fond lumineux, vitre, halo au sol, cristal en lévitation, bassin lumineux du sommet. Tous séparés, avec UV sur 0 à 1.
DOUX = glow("reserve_lueur_douce", (0.08, 0.5, 1.0), 1.0)
nappe("fx_cuve", 1.04, AB + 2, 358 - AB, ZF, ZL, DOUX, 24)  # intérieur de la cuve : à animer (bouillonnement), u le long de l'arc, v en hauteur
VIT = glow("reserve_verre", (0.45, 0.85, 1.0), 0.5); VIT.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.15; VIT.blend_method = "BLEND"
nappe("fx_verre", 1.17, -(AB - 3), AB - 3, ZV0, ZV1, VIT, 14)
HAL = glow("reserve_halo", (0.4, 0.9, 1.0), 1.5); disque("fx_halo", 0.7, ZF + 0.02, HAL)  # posé sur le sol de la colonne, 0,02 au-dessus
disque("fx_cyan_bassin", 0.84, ZL + HC + 0.12, CYM)
CR = glow("reserve_cristal", (0.1, 0.45, 1.0), 1.0); h6 = lambda r: ngon(0, 0, r, 6)
group("float_cristal", [loft("c_bas", h6(0.02), 1.85, h6(0.19), 2.15, CR, 0), prism("c_corps", h6(0.19), 2.15, 2.65, CR, 0), loft("c_haut", h6(0.19), 2.65, h6(0.02), 2.95, CR, 0)])

for nm in ("float_cristal",): bbox_uv(bpy.data.objects[nm])
fin("reservepsy", here, ["base"], ["fx_cyan_lignes"], ["base", "fx_cyan_lignes", "fx_cuve", "fx_verre", "fx_halo", "fx_cyan_bassin", "float_cristal"],
    (0, 28, (0, 0, 2.36), 10.24))
