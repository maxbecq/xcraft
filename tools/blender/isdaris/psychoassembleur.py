# FABLE=<dossier blender-fable> blender -b -P psychoassembleur.py  →  $FABLE/psychoassembleur.glb + $FABLE/rendus/psychoassembleur-{jeu,70,dos,gris,gris70}.png
# Psycho-assembleur Isdaris, refait d'après 3d/src/nanoassembleur.png (45° d'azimut, 37° d'élévation, 83 px par unité).
# Porche au coin (+x, -y), face à la caméra. Aux trois autres coins, une arche en lame : pylône, bras qui monte vers la coiffe,
# jambe fine le long du tube. Parapets hauts entre le porche et les pylônes. Mesures prises sur la planche 2D.
# Le kit (kit.py) et le marbre partagé (textures/marbre-v2.jpg) restent dans le dossier blender-fable, hors du dépôt.
import os, sys, math
here = os.environ.get("FABLE", "/Users/keub/Documents/INFORMATIQUE/Xcraft/recherches-visuelles/isdaris-batiments/3d/blender-fable"); sys.path.insert(0, here)
from kit import *

reset()
M = marble_img("marbre-v2.jpg")
BL = flat("assembleur_bleu", (0.04, 0.12, 0.36), 0.4)
CYM = glow("assembleur_lueur", (0.25, 0.9, 1.0), 1.6)
FOND = flat("assembleur_bleu_fond", (0.015, 0.05, 0.17), 0.5)
base, cy, GAB = [], [], []
quad = lambda name, pts, mat: mesh(name, pts, [list(range(len(pts)))], mat, 0)
coin = lambda k: rotz(45 + 90 * k)  # coins : 0 avant (porche), 1 droit, 2 arrière, 3 gauche
octo = lambda ap: ngon(0, 0, ap / math.cos(math.pi / 8), 8)
# Repère d'un coin : d = distance à l'axe vers le coin, t = écart de côté. bloc : boîte entre d0 et d1, de demi-largeur t.
rd = lambda d0, d1, t: rect(0, -(d0 + d1) / 2, 2 * t, d1 - d0)
bloc = lambda name, d0, d1, t, z0, z1, mat: prism(name, rd(d0, d1, t), z0, z1, mat, 0)
profil = lambda name, pts, t, mat: xz_prism(name, [(-d, z) for d, z in pts], -t, t, mat, 0)  # à placer avec rotz(135 + 90 k)

# ---- Socle : dalle carrée au coin avant raboté, cour surélevée, piédestal bleu du tube.
ZC, ZS = 1.1, 1.9
CD = 1.17
base += [prism("dalle", [(-3.2, -3.2), (3.2 - CD, -3.2), (3.2, -3.2 + CD), (3.2, 3.2), (-3.2, 3.2)], 0, 0.5, M, 0), prism("cour", rect(0, 0, 4.8, 4.8), 0.5, ZC, M, 0),
         prism("marche", octo(1.6), ZC, ZC + 0.3, M, 0), prism("piedestal", ngon(0, 0, 1.0, 16), ZC + 0.3, ZS, FOND, 0), prism("margelle", octo(0.95), ZS, ZS + 0.12, M, 0)]
for i in range(16):
    base.append(secteur("bloc", 0.99, 1.08, 22.5 * i + 3, 22.5 * i + 19.5, ZC + 0.3, ZS, BL, 2))
# Parapets : mur haut à sommet chanfreiné. Devant, il ne va que du porche au pied du pylône, pour laisser voir le flanc du pylône jusqu'à la dalle ;
# derrière, il court d'un pied à l'autre.
mur = [(2.3, 0.5), (2.75, 0.5), (2.7, 2.0), (2.52, 2.3), (2.3, 2.3)]
for a, y0, y1 in ((0, -1.9, -0.2), (-90, 0.2, 1.9), (90, -1.9, 1.9), (180, -1.9, 1.9)):
    base.append(place(xz_prism("parapet", mur, y0, y1, M, 0), rotz(a)))

# ---- Arches aux coins droit, arrière et gauche.
ZK = 7.8  # dessus du collier bleu : le dessous des bras y arrive
# Profils convexes seulement : une face concave se remplit mal.
# Pylône en coin : large de 1,2 au pied, de 0,6 en haut, où le bras le prolonge sans ressaut. Son flanc est un panneau en retrait de 0,2 dans un cadre saillant : dos, linteau sous le bras, pilastre intérieur.
dos = [(2.98, 0.5), (2.98, 6.5), (2.95, 6.9), (2.83, 7.25), (2.6, 7.45), (2.6, 0.5)]
panneau = [(2.6, 0.5), (2.6, 7.0), (1.95, 7.4), (1.95, 0.5)]
linteau = [(2.6, 6.9), (2.6, 7.45), (1.95, 7.86), (1.95, 7.3)]
pilastre = [(1.95, 0.5), (1.95, 7.86), (1.69, 8.03), (1.69, 0.5)]
bras = [(1.69, 8.03), (0.8, 8.6), (0.8, ZK), (1.69, 6.95)]
corne = [(2.9, 7.2), (2.72, 7.78), (2.3, 8.15), (2.55, 7.45)]  # ergot qui dépasse du coude de l'arche
tw = lambda z: 0.6 - 0.3 * (z - 0.5) / 6.45  # demi-épaisseur du pylône à la hauteur z : linéaire, pour que ses flancs restent plans
def lame(name, pts, dt=0.0, mat=None):
    """Profil (d, z) extrudé de part et d'autre de la diagonale, sur la demi-épaisseur tw(z) + dt. À placer avec rotz(135 + 90 k)."""
    n = len(pts); v = [(-d, s * (tw(z) + dt), z) for s in (-1, 1) for d, z in pts]
    return mesh(name, v, [list(range(n)), list(range(n, 2 * n))[::-1]] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)], mat or M, 0)


bande = lambda d0, d1, z0, z1: lame("bande", [(d0, z0), (d1, z0), (d1, z1), (d0, z1)], -0.188, BL)  # affleure le panneau des deux côtés
for k in (1, 2, 3):
    R, Rb = coin(k), rotz(135 + 90 * k)
    base += [place(q, Rb) for q in (lame("dos", dos), lame("panneau", panneau, -0.2), lame("linteau", linteau), lame("pilastre", pilastre), profil("bras", bras, 0.3, M), profil("corne", corne, 0.11, M),
                                    bande(2.33, 2.41, 2.6, 6.3), bande(2.1, 2.18, 2.6, 5.8))]
    p = [loft("contrefort_haut", rd(2.98, 3.4, 0.42), 0.5, rd(2.98, 3.32, 0.42), 6.15, M, 0),  # dalle haute collée au dos du pylône
         loft("contrefort_bas", rd(3.0, 3.75, 0.75), 0.5, rd(3.0, 3.65, 0.62), 2.2, M, 0),
         loft("pied", rd(1.55, 3.0, 0.85), 0.5, rd(1.69, 2.98, 0.7), 2.45, M, 0),
         bloc("jambe", 1.02, 1.38, 0.22, ZC, 7.9, M),  # jambe fine sous le bras, contre le tube
         bloc("jambe_pied", 0.98, 1.5, 0.3, ZC + 0.3, 2.3, BL), bloc("jambe_pied_haut", 0.96, 1.52, 0.32, 2.3, 2.42, M),
         bloc("plaque", 0.8, 1.1, 0.24, ZK, 9.15, BL),  # plaque bleue sur le tambour, derrière le bras
         # Bandes bleues : elles traversent le bloc, donc se voient sur ses deux flancs.
         bloc("bande", 3.0, 3.08, 0.426, 2.2, 5.8, BL),         bloc("bande", 1.16, 1.24, 0.226, 2.6, 7.2, BL)]
    base += [place(q, R) for q in p]

# ---- Porche au coin avant : massif large et trapu, épaules chanfreinées, porte en retrait, escalier entre deux joues.
R = coin(0); YF, YN, YB = -3.75, -3.3, -2.3  # devant au sol, fond du renfoncement, arrière
def barre(name, sa, ya, sb, yb, mat):
    """Barre de section (x, z) quelconque, de la section sa en y = ya à la section sb en y = yb."""
    n = len(sa); v = [(x, ya, z) for x, z in sa] + [(x, yb, z) for x, z in sb]
    return mesh(name, v, [list(range(n)), list(range(2 * n - 1, n - 1, -1))] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)], mat, 0)


corps = loft("porche", [(-1.45, YF), (1.45, YF), (1.45, YB), (-1.45, YB)], 0.5, [(-1.0, -3.45), (1.0, -3.45), (1.0, YB), (-1.0, YB)], 2.95, M, 0)
g = box("gabarit", 0, (YN - 4.2) / 2, 0.9, 0.64, YN + 4.2, 1.85, M, 0); GAB.append(g)
m = corps.modifiers.new("porte", "BOOLEAN"); m.operation = "DIFFERENCE"; m.solver = "EXACT"; m.object = g
parts = [corps, xz_prism("porche_haut", [(-1.0, 2.95), (1.0, 2.95), (0.97, 3.12), (0.8, 3.3), (-0.8, 3.3), (-0.97, 3.12)], -3.45, YB, M, 0),
         stairs_evase("escalier", 0.65, 0.4, -4.5, -3.72, 0, 0.9, 6, M, 0),
         quad("porte", [(-0.15, YN - 0.01, 0.9), (0.15, YN - 0.01, 0.9), (0.15, YN - 0.01, 2.75), (-0.15, YN - 0.01, 2.75)], BL)]
for sx in (-1, 1):  # joues de l'escalier : blocs larges, chanfrein vers l'extérieur, bande bleue côté marches
    sec = lambda xi, zt, T: [(sx * xi, 0), (sx * (xi + T), 0), (sx * (xi + T), zt - 0.28), (sx * (xi + 0.14), zt), (sx * xi, zt)]
    parts.append(barre("joue", sec(0.65, 0.5, 0.7), -4.55, sec(0.4, 1.35, 0.85), -3.7, M))
    xe = lambda xi: sx * (xi - 0.006); c = [(xe(0.65), -4.5, 0.15), (xe(0.4), -3.75, 0.95), (xe(0.4), -3.75, 1.25), (xe(0.65), -4.5, 0.42)]
    parts.append(quad("bande_joue", c if sx > 0 else c[::-1], BL))
place(g, R)
for q in parts: base.append(place(q, R))
cy.append(place(quad("seuil", [(-0.15, YN - 0.02, 0.92), (0.15, YN - 0.02, 0.92), (0.15, YN - 0.02, 1.55), (-0.15, YN - 0.02, 1.55)], CYM), R))
# Halo qui se dégage du carré lumineux de la porte : objet séparé, à faire varier en jeu. UV sur 0 à 1.
HP = glow("assembleur_halo_porte", (0.4, 0.95, 1.0), 1.2); HP.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.3; HP.blend_method = "BLEND"
hp = place(quad("fx_halo_porte", [(-0.3, YN - 0.06, 0.9), (0.3, YN - 0.06, 0.9), (0.3, YN - 0.06, 1.95), (-0.3, YN - 0.06, 1.95)], HP), R); bbox_uv(hp)

# ---- Coiffe : collier bleu, tambour de marbre à huit pans, dôme tronqué.
base += [loft("collier_bas", octo(0.82), ZK - 0.45, octo(0.97), ZK - 0.3, BL, 0), prism("collier", octo(0.97), ZK - 0.3, ZK, BL, 0), prism("tambour", octo(0.86), ZK, 9.75, M, 0),
         loft("dome", octo(0.86), 9.75, octo(0.7), 10.15, M, 0), loft("dome_haut", octo(0.7), 10.15, octo(0.37), 10.4, M, 0)]
group("base", base)
for g in GAB: bpy.data.objects.remove(g)

# ---- Dans le tube : halo sur le piédestal, verre, rayon, anneaux en lévitation, robot en cours d'assemblage.
ZV = ZK - 0.45  # haut du verre
HAL = glow("assembleur_halo", (0.25, 0.85, 1.0), 0.9); disque("fx_halo", 0.8, ZS + 0.14, HAL)
VIT = glow("assembleur_verre", (0.5, 0.9, 1.0), 0.4); VIT.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.1; VIT.blend_method = "BLEND"
nappe("fx_verre", 0.93, 0, 360, ZS + 0.12, ZV, VIT, 24)
ry = prism("fx_rayon", ngon(0, 0, 0.05, 8), ZS + 0.14, ZV, CYM, 0); bbox_uv(ry)  # rayon plasma : son intensité varie pendant la production
an = []  # anneaux à plat : celui du haut fermé, les deux du milieu ouverts devant et derrière, comme sur la planche
for z, arcs in ((5.75, ((0, 360),)), (4.65, ((35, 145), (215, 325))), (3.6, ((35, 145), (215, 325)))):
    for a0, a1 in arcs:
        n = 24 if a1 - a0 == 360 else 8; e = 0 if a1 - a0 == 360 else 1
        an += [secteur("anneau", 0.7, 0.8, a0, a1, z, z + 0.16, M, n), secteur("anneau_bleu", 0.8, 0.83, a0 + 6 * e, a1 - 6 * e, z + 0.02, z + 0.11, BL, n),
               secteur("anneau_lueur", 0.72, 0.78, a0 + 2 * e, a1 - 2 * e, z + 0.16, z + 0.175, CYM, n)]
group("float_anneaux", an)
cy += [secteur("lueur_haut", 0.6, 0.82, 0, 360, ZV - 0.02, ZV, CYM, 24), secteur("anneau_bas", 0.86, 0.94, 0, 360, ZS + 0.12, ZS + 0.2, CYM, 24)]
group("fx_cyan_lignes", cy)
# Robot : formes à pans seulement, tourné vers la caméra. Les jambes, pas encore montées, flottent un peu plus bas.
rb = [box("tete", 0, 0, 4.45, 0.44, 0.42, 0.42, M, 0), box("visiere", 0, -0.215, 4.58, 0.3, 0.02, 0.14, BL, 0), box("torse", 0, 0, 3.85, 0.5, 0.36, 0.52, M, 0),
      box("plastron", 0, -0.185, 3.98, 0.24, 0.02, 0.26, BL, 0), box("bassin", 0, 0, 3.66, 0.36, 0.28, 0.17, BL, 0)]
for sx in (-1, 1):
    rb += [box("epaule", sx * 0.37, 0, 4.1, 0.22, 0.26, 0.26, M, 0), box("bras", sx * 0.39, 0, 3.62, 0.15, 0.17, 0.42, M, 0), box("main", sx * 0.39, 0, 3.46, 0.15, 0.17, 0.13, M, 0),
           box("cuisse", sx * 0.14, 0, 3.02, 0.17, 0.2, 0.5, M, 0), box("pied", sx * 0.14, -0.04, 2.8, 0.18, 0.28, 0.17, BL, 0)]
place(group("float_robot", rb), coin(0))
# Pièces détachées en lévitation : trois groupes centrés sur l'axe, que le jeu fait tourner autour de z en sens alternés (render/life.ts).
# Chaque pièce : angle, distance à l'axe, hauteur, largeur, profondeur, hauteur de la pièce, matière.
# Peu de pièces, loin du robot : autour de lui, elles le brouillaient.
PIECES = {1: [(60, 0.52, 2.35, 0.16, 0.12, 0.3, BL), (240, 0.5, 2.4, 0.2, 0.2, 0.12, M)],
          2: [(20, 0.5, 5.25, 0.2, 0.2, 0.14, M), (200, 0.5, 5.3, 0.12, 0.12, 0.3, BL)],
          3: [(100, 0.5, 6.4, 0.22, 0.1, 0.22, M), (280, 0.5, 6.6, 0.16, 0.16, 0.16, BL)]}
for n, lst in PIECES.items():
    group(f"spin_pieces_{n}", [place(box("piece", 0, -r, z, w, d, h, mat, 0), rotz(a)) for a, r, z, w, d, h, mat in lst])
FL = ["float_robot", "float_anneaux"] + [f"spin_pieces_{n}" for n in PIECES]

# ---- UV, export, rendus (angle du jeu = angle de la planche 2D, tourné de 70°, dos), puis les mêmes formes en gris mat.
for nm in ["base"] + FL: box_uv(bpy.data.objects[nm])
bbox_uv(bpy.data.objects["fx_cyan_lignes"])
export(os.path.join(here, "psychoassembleur.glb"))
# Occlusion ambiante pour les rendus de la planche seulement : les creux se lisent, comme sur la planche 2D.
ee = bpy.context.scene.eevee; ee.use_raytracing = True; ee.use_fast_gi = True; ee.fast_gi_method = "AMBIENT_OCCLUSION_ONLY"; ee.fast_gi_distance = 1.5
res = int(os.environ.get("RES", 1536)); cible, larg, el = (0, 0, 3.58), 12.34, 37
out = lambda n: os.path.join(here, "rendus", f"psychoassembleur-{n}.png")
for n, az in (("jeu", 45), ("70", 115), ("dos", 225)): shot(out(n), az, cible, larg, res, el, sun=2.6, amb=0.3)
GRIS = flat("gris_mat", (0.5, 0.5, 0.5), 0.9)
for o in bpy.data.objects:
    if o.type != "MESH": continue
    if o.name in ("fx_verre", "fx_halo_porte", "fx_halo"): o.hide_render = True
    for s in o.material_slots: s.material = GRIS
for n, az in (("gris", 45), ("gris70", 115)): shot(out(n), az, cible, larg, res, el, sun=2.6, amb=0.3)
tris = sum(len(q.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for q in o.data.polygons)
names = sorted(o.name for o in bpy.data.objects if o.type == "MESH")
print("TRIS", tris, "OBJETS", names)
assert names == sorted(["base", "fx_cyan_lignes", "fx_halo", "fx_verre", "fx_rayon", "fx_halo_porte"] + FL), names
