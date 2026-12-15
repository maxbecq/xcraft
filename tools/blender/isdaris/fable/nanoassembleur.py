# blender -b -P nanoassembleur.py  →  nanoassembleur.glb + rendus/nanoassembleur-face.png, nanoassembleur-dos.png
# Psycho-assembleur Isdaris d'après 3d/src/nanoassembleur.png : 45° d'azimut, 37° d'élévation, 83 px par unité. La caméra regarde le coin
# (+x, -y), où se trouve le porche. Tours aux trois autres coins, reliées par des bras à la coiffe qui surmonte le tube de verre.
import os, sys, math
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
from kit import *

reset()
M = marble_img("marbre-v2.jpg")
BL = flat("assembleur_bleu", (0.04, 0.12, 0.36), 0.4)
CYM = glow("assembleur_lueur", (0.25, 0.9, 1.0), 1.6)
FOND = flat("assembleur_bleu_fond", (0.015, 0.05, 0.17), 0.5)  # fond des rainures du socle du tube
base, cy = [], []
quad = lambda name, pts, mat: mesh(name, pts, [list(range(len(pts)))], mat, 0)
coin = lambda k: rotz(45 + 90 * k)  # coins : 0 avant (vers la caméra), 1 droit, 2 arrière, 3 gauche
octo = lambda ap: ngon(0, 0, ap / math.cos(math.pi / 8), 8)

# ---- Socle : dalle carrée, cour surélevée à pans coupés, piédestal bleu du tube.
ZC, ZS = 1.1, 1.9  # cour, dessus du piédestal
CD = 1.17  # le coin avant de la dalle est raboté : il ne dépasse plus dans l'escalier
base += [prism("dalle", [(-3.2, -3.2), (3.2 - CD, -3.2), (3.2, -3.2 + CD), (3.2, 3.2), (-3.2, 3.2)], 0, 0.5, M, 0), prism("cour", rect(0, 0, 5.4, 5.4, 0.9), 0.5, ZC, M, 0), prism("marche", octo(1.6), ZC, ZC + 0.3, M, 0),
         prism("piedestal", ngon(0, 0, 1.0, 16), ZC + 0.3, ZS, FOND, 0), prism("margelle", octo(0.95), ZS, ZS + 0.12, M, 0)]

for i in range(16):  # socle bleu du tube : seize blocs séparés par des rainures verticales
    base.append(secteur("bloc", 0.99, 1.08, 22.5 * i + 3, 22.5 * i + 19.5, ZC + 0.3, ZS, BL, 2))

# ---- Tours aux coins droit, arrière et gauche : dalle haute à bandes bleues, épaulement au pied, et un bras qui monte vers la coiffe.
ZT, ZK = 6.9, 8.0  # haut du fût des tours (leur sommet courbe est au-dessus), dessous de la coiffe
GAB = []  # gabarits des rainures, soustraits des tours puis supprimés
PR = 0.05  # profondeur des rainures : toutes les bandes bleues sont au fond d'un creux
for k in (1, 2, 3):
    R = coin(k); f = lambda z: (z - 0.5) / (ZT - 0.5)
    tour = place(loft("tour", rect(0, -3.0, 1.5, 1.3), 0.5, rect(0, -2.95, 1.3, 1.0), ZT, M, 0), R)
    parts = [loft("epaulement", rect(0, -3.5, 1.7, 0.9), 0, rect(0, -3.3, 1.5, 0.5), 2.6, M, 0)]  # part du sol : ses coins débordent de la dalle
    yo, yi, xs = (lambda z: -3.65 + 0.2 * f(z)), (lambda z: -2.35 - 0.1 * f(z)), (lambda z: 0.75 - 0.1 * f(z))  # faces : dehors, dedans, flanc
    za, zb, hw = 2.8, 6.6, 0.07
    def creux(p0, p1, fond):  # p0, p1 : section du gabarit en bas et en haut ; fond : les quatre coins de la bande bleue
        g = place(loft("gabarit", p0, za, p1, zb, M, 0), R); GAB.append(g)
        m = tour.modifiers.new("creux", "BOOLEAN"); m.operation = "DIFFERENCE"; m.solver = "EXACT"; m.object = g
        parts.append(quad("bande", fond, BL))
    for sx in (-1, 1):
        x0, x1 = sx * 0.3 - hw, sx * 0.3 + hw
        creux([(x0, yo(za) - 0.1), (x1, yo(za) - 0.1), (x1, yo(za) + PR), (x0, yo(za) + PR)], [(x0, yo(zb) - 0.1), (x1, yo(zb) - 0.1), (x1, yo(zb) + PR), (x0, yo(zb) + PR)],
              [(x0, yo(za) + PR - 0.004, za), (x1, yo(za) + PR - 0.004, za), (x1, yo(zb) + PR - 0.004, zb), (x0, yo(zb) + PR - 0.004, zb)])
        creux([(x0, yi(za) - PR), (x1, yi(za) - PR), (x1, yi(za) + 0.1), (x0, yi(za) + 0.1)], [(x0, yi(zb) - PR), (x1, yi(zb) - PR), (x1, yi(zb) + 0.1), (x0, yi(zb) + 0.1)],
              [(x1, yi(za) - PR + 0.004, za), (x0, yi(za) - PR + 0.004, za), (x0, yi(zb) - PR + 0.004, zb), (x1, yi(zb) - PR + 0.004, zb)])
        for yc in (-3.22, -2.78):  # deux rayures sur chaque flanc
            X = lambda z, e: sorted((sx * (xs(z) - PR), sx * (xs(z) + e)))
            (a0, a1), (b0, b1) = X(za, 0.1), X(zb, 0.1); xa, xb = sx * (xs(za) - PR + 0.004), sx * (xs(zb) - PR + 0.004)
            c = [(xa, yc - hw, za), (xa, yc + hw, za), (xb, yc + hw, zb), (xb, yc - hw, zb)]
            creux([(a0, yc - hw), (a1, yc - hw), (a1, yc + hw), (a0, yc + hw)], [(b0, yc - hw), (b1, yc - hw), (b1, yc + hw), (b0, yc + hw)], c if sx > 0 else c[::-1])
    base.append(tour)
    for q in parts: base.append(place(q, R))
    # Sommet de la tour (profil : distance à l'axe, z), de toute sa largeur : il se courbe vers le centre et lance l'arc-boutant.
    Rb = rotz(45 + 90 * k + 90)
    cap = [(-3.45, ZT), (-3.45, 7.3), (-3.32, 7.65), (-3.05, 7.93), (-2.6, 8.15), (-2.45, 8.2), (-2.45, ZT)]
    base.append(place(xz_prism("tour_haut", cap, -0.65, 0.65, M, 0), Rb))
    # Arc-boutant : fin, il continue la courbe du sommet et monte d'une pente régulière jusque dans le tambour de la coiffe, où il se fond (pas de replat).
    bras = [(-3.0, 7.4), (-3.0, 7.95), (-2.6, 8.17), (-1.0, 9.05), (-0.9, 9.05), (-0.9, 8.15), (-2.45, 7.3)]
    base.append(place(xz_prism("bras", bras, -0.22, 0.22, M, 0), Rb))
    sous = [(-2.45, 6.5), (-2.45, 7.3), (-1.05, 8.07), (-1.05, 7.72), (-1.9, 7.08)]  # sous-arc, plus fin, collé sous l'arc-boutant comme un renfort
    base.append(place(xz_prism("sous_bras", sous, -0.1, 0.1, M, 0), Rb))

# ---- Portail au coin avant : massif étroit, deux piédroits penchés et un linteau devant un fond en retrait de 0,35 ; la porte sombre au seuil
# lumineux est au fond de ce renfoncement. Escalier entre deux joues bleues.
R = coin(0); YF, YN, YB = -3.75, -3.4, -2.3  # devant des piédroits au sol, fond du renfoncement, arrière
def barre(name, sa, ya, sb, yb, mat):
    """Barre de section (x, z) quelconque, de la section sa en y = ya à la section sb en y = yb."""
    n = len(sa); v = [(x, ya, z) for x, z in sa] + [(x, yb, z) for x, z in sb]
    return mesh(name, v, [list(range(n)), list(range(2 * n - 1, n - 1, -1))] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)], mat, 0)


# Dessus du portail, vu de face : épaules arrondies et sommet presque plat (pas un arc de cercle).
demi = [(0.6, 3.0), (0.585, 3.13), (0.53, 3.24), (0.44, 3.31), (0.3, 3.35), (0.0, 3.37)]; arc = demi + [(-x, z) for x, z in reversed(demi[:-1])]
def haut(x):  # hauteur du dessus à l'abscisse x
    x = abs(x)
    for (xa, za), (xb, zb) in zip(demi, demi[1:]):
        if xb <= x <= xa: return zb + (za - zb) * (x - xb) / (xa - xb)
RW, RD = 0.015, 0.03  # rainures du linteau : demi-largeur, profondeur. Discrètes, alignées sur les bords de la porte, elles montent jusqu'au sommet.
parts = [loft("portail_fond", rect(0, (YN + YB) / 2, 1.7, YB - YN), 0.5, rect(0, (YN + YB) / 2, 1.2, YB - YN), 3.0, M, 0),
         loft("linteau_fond", [(-0.28, -3.54 + RD), (0.28, -3.54 + RD), (0.28, YN + 0.1), (-0.28, YN + 0.1)], 2.6, [(-0.28, -3.5 + RD), (0.28, -3.5 + RD), (0.28, YN + 0.1), (-0.28, YN + 0.1)], 3.0, M, 0),
         xz_prism("portail_haut", arc, -3.5 + RD, YB, M, 0), box("seuil_sol", 0, (YF + YN) / 2, 0.5, 0.56, YN - YF, 0.4, M, 0),
         stairs_evase("escalier", 0.5, 0.28, -4.5, -3.75, 0, 0.9, 6, M, 0), quad("porte", [(-0.2, YN - 0.01, 0.9), (0.2, YN - 0.01, 0.9), (0.2, YN - 0.01, 2.5), (-0.2, YN - 0.01, 2.5)], BL)]
for x0, x1, lim in ((-0.6, -0.2 - RW, -0.28), (-0.2 + RW, 0.2 - RW, None), (0.2 + RW, 0.6, 0.28)):
    l0, l1 = (max(x0, -0.28), min(x1, 0.28))  # le linteau ne va que d'un piédroit à l'autre ; le dessus couvre toute la largeur
    parts.append(loft("linteau", [(l0, -3.54), (l1, -3.54), (l1, -3.5), (l0, -3.5)], 2.6, [(l0, -3.5), (l1, -3.5), (l1, -3.46), (l0, -3.46)], 3.0, M, 0))
    xs_ = sorted({x0, x1} | {x for x, _ in arc if x0 < x < x1})
    parts.append(xz_prism("portail_haut_face", [(x0, 3.0), (x1, 3.0)] + [(x, haut(x)) for x in reversed(xs_)], -3.5, -3.5 + RD, M, 0))
for sx in (-1, 1):
    (x0, x1), (x2, x3) = sorted((sx * 0.28, sx * 0.85)), sorted((sx * 0.28, sx * 0.6))
    parts.append(loft("piedroit", [(x0, YF), (x1, YF), (x1, YN + 0.1), (x0, YN + 0.1)], 0.5, [(x2, -3.5), (x3, -3.5), (x3, YN + 0.1), (x2, YN + 0.1)], 3.0, M, 0))
    # Un seul parapet de marbre par côté, large, de biais (0,5 de l'axe au pied, 0,28 au sommet : aligné sur l'ouverture de la porte),
    # grand chanfrein vers l'extérieur, bande bleue sur la face interne, côté escalier.
    sec = lambda xi, zt, T: [(sx * xi, 0), (sx * (xi + T), 0), (sx * (xi + T), zt - 0.28), (sx * (xi + 0.14), zt), (sx * xi, zt)]
    parts.append(barre("parapet", sec(0.5, 0.45, 0.5), -4.55, sec(0.28, 1.3, 0.57), -3.75, M))
    xe = lambda xi: sx * (xi - 0.006); c = [(xe(0.5), -4.5, 0.2), (xe(0.28), -3.8, 1.05), (xe(0.28), -3.8, 1.2), (xe(0.5), -4.5, 0.35)]
    parts.append(quad("bande_parapet", c if sx > 0 else c[::-1], BL))
for q in parts: base.append(place(q, R))
cy.append(place(quad("seuil", [(-0.14, YN - 0.02, 0.92), (0.14, YN - 0.02, 0.92), (0.14, YN - 0.02, 1.35), (-0.14, YN - 0.02, 1.35)], CYM), R))
# Halo qui se dégage du carré lumineux de la porte : objet séparé, à faire varier en jeu. UV sur 0 à 1.
HP = glow("assembleur_halo_porte", (0.4, 0.95, 1.0), 1.2); HP.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.3; HP.blend_method = "BLEND"
hp = place(quad("fx_halo_porte", [(-0.27, YN - 0.06, 0.9), (0.27, YN - 0.06, 0.9), (0.27, YN - 0.06, 1.75), (-0.27, YN - 0.06, 1.75)], HP), R); bbox_uv(hp)

# ---- Coiffe : collier bleu, tambour de marbre à huit pans, dôme tronqué.
base += [prism("collier", octo(1.12), ZK - 0.35, ZK, BL, 0), prism("tambour", octo(1.05), ZK, 9.4, M, 0), loft("dome", octo(1.05), 9.4, octo(0.85), 10.0, M, 0), loft("dome_haut", octo(0.85), 10.0, octo(0.4), 10.35, M, 0)]
group("base", base)
for g in GAB: bpy.data.objects.remove(g)

# ---- Dans le tube : halo posé sur le piédestal (0,02 au-dessus, visible), verre, anneaux en lévitation, robot en cours d'assemblage.
HAL = glow("assembleur_halo", (0.4, 0.95, 1.0), 1.4); disque("fx_halo", 0.8, ZS + 0.14, HAL)
VIT = glow("assembleur_verre", (0.5, 0.9, 1.0), 0.4); VIT.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.14; VIT.blend_method = "BLEND"
nappe("fx_verre", 0.95, 0, 360, ZS + 0.12, ZK - 0.35, VIT, 24)
# Rayon plasma dans l'axe du tube, en objet séparé : son intensité variera pendant la production. UV sur 0 à 1 (v en hauteur).
ry = prism("fx_rayon", ngon(0, 0, 0.06, 8), ZS + 0.14, ZK - 0.35, CYM, 0); bbox_uv(ry)
an = []
for z, a0 in ((2.9, 20), (4.1, 200), (5.3, 110), (6.3, 290)):  # anneaux ouverts de marbre, à cabochons bleus
    an += [secteur("anneau", 0.98, 1.1, a0, a0 + 290, z, z + 0.16, M, 20), secteur("cabochon", 1.1, 1.14, a0 + 120, a0 + 170, z + 0.02, z + 0.14, BL, 4)]
group("float_anneaux", an)
cy.append(secteur("anneau_lueur", 0.98, 1.1, 0, 360, 6.9, 6.98, CYM, 24)); cy.append(secteur("anneau_bas", 0.9, 0.98, 0, 360, ZS + 0.12, ZS + 0.2, CYM, 24))
group("fx_cyan_lignes", cy)
# Robot en cours d'assemblage : tête, torse et bassin déjà réunis au milieu du tube, tournés vers la caméra. Formes à pans seulement.
rb = [box("tete", 0, 0, 5.0, 0.36, 0.34, 0.34, M, 0), box("visiere", 0, -0.175, 5.1, 0.24, 0.02, 0.12, BL, 0), box("torse", 0, 0, 4.5, 0.42, 0.3, 0.44, M, 0), box("bassin", 0, 0, 4.32, 0.3, 0.24, 0.16, BL, 0)]
place(group("float_robot", rb), coin(0))
# Pièces détachées en lévitation, sur toute la hauteur du tube : trois groupes séparés, chacun centré sur l'axe, à faire tourner lentement autour de z
# (en sens alternés, par exemple). Chaque pièce : angle, distance à l'axe, hauteur, largeur, profondeur, hauteur de la pièce, matière.
PIECES = {1: [(0, 0.5, 2.35, 0.3, 0.2, 0.1, M), (95, 0.55, 2.6, 0.15, 0.17, 0.44, M), (200, 0.5, 2.75, 0.15, 0.17, 0.44, M), (290, 0.6, 3.25, 0.24, 0.1, 0.24, BL),
              (140, 0.6, 3.45, 0.2, 0.2, 0.12, M), (30, 0.6, 3.6, 0.12, 0.12, 0.3, BL)],
          2: [(70, 0.55, 4.35, 0.16, 0.18, 0.46, M), (250, 0.55, 4.5, 0.16, 0.18, 0.46, M), (160, 0.62, 4.0, 0.2, 0.22, 0.14, BL), (340, 0.62, 5.0, 0.2, 0.22, 0.14, BL),
              (115, 0.65, 5.25, 0.3, 0.06, 0.3, M), (300, 0.65, 3.95, 0.3, 0.06, 0.3, M)],
          3: [(20, 0.5, 5.75, 0.26, 0.22, 0.2, M), (140, 0.58, 5.95, 0.12, 0.12, 0.34, BL), (255, 0.55, 6.2, 0.32, 0.08, 0.26, M), (80, 0.6, 6.55, 0.22, 0.2, 0.12, BL),
              (200, 0.5, 6.85, 0.2, 0.2, 0.2, M), (320, 0.6, 7.1, 0.14, 0.14, 0.26, M)]}
for g, lst in PIECES.items():
    group(f"spin_pieces_{g}", [place(box("piece", 0, -r, z, w, d, h, mat, 0), rotz(a)) for a, r, z, w, d, h, mat in lst])
FL = ["float_robot", "float_anneaux"] + [f"spin_pieces_{g}" for g in PIECES]
for nm in FL: box_uv(bpy.data.objects[nm])
# ---- Extensions (point 167, planche xcraft-revues/isdaris/psycho-assembleur-extensions/piste-C-v3-alignee.png) : chacune sur sa propre dalle,
# accolée à un bord de la dalle du bâtiment, sur ses axes, comme les modules d'une Caserne. Le jeu les montre quand l'extension est construite
# et les matérialise pendant la recherche (ext_<type>, render/units.ts). Une case du jeu = 1 / 0,451 = 2,22 unités (tools/meshy/fable.mjs).
from mathutils import Matrix
T = 2.24   # modèle en ligne (v6) : échelle 0,4476
CYE = glow("assembleur_ext_lueur", (0.08, 0.55, 1.0), 0.5)   # liserés des extensions : larges, donc moins vifs que ceux du bâtiment (ils blanchissaient en jeu)
BAIE = glow("assembleur_baie_lueur", (0.03, 0.22, 0.5), 0.6)   # l'intérieur éclairé de la baie
dalle_ext = lambda nom, x0, x1, y0, y1: gradin_ext(nom, x0, x1, y0, y1)
def gradin_ext(nom, x0, x1, y0, y1):
    cx, cy_, w, d = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0
    return [prism(nom, rect(cx, cy_, w, d, 0.12), 0, 0.44, M, 0), loft(nom + "_ch", rect(cx, cy_, w, d, 0.12), 0.44, rect(cx, cy_, w - 0.12, d - 0.12, 0.1), 0.5, M, 0)]

# v2 (annotation du 12/12) : la disposition de la planche v3, les pièces fondues dans le bâtiment. Chaque dalle couvre des cases entières de la
# grille du jeu (le modèle en ligne est centré sur (0,486 ; -0,486) : l'emprise de 3 cases va de -2,865 à 3,837 en x, de -3,837 à 2,865 en y).
G0, G1 = -2.865, 3.837   # bords de l'emprise en x ; en y : -G1 et -G0
# Assembleur inférieur : une baie de garage voûtée, 1 x 2 cases, contre le bord avant gauche ; son fond se fond dans le pied de la tour gauche.
AX, AY0, AY1 = G0 + T / 2, -G1 - 2 * T, -3.15
asm = gradin_ext("dalle_assembleur", AX - T / 2 + 0.04, AX + T / 2 - 0.04, AY0 + 0.08, AY1)
def vo(k, z0=0.5): return [(AX - 1.03 * k, z0), (AX + 1.03 * k, z0), (AX + 1.03 * k, z0 + 1.1 * k), (AX + 0.62 * k, z0 + 1.78 * k), (AX - 0.62 * k, z0 + 1.78 * k), (AX - 1.03 * k, z0 + 1.1 * k)]
YB0 = AY0 + 0.45
asm += [xz_prism("baie", vo(1), YB0, -2.3, M, 0.04), xz_prism("baie_cadre", vo(0.84), YB0 - 0.04, YB0 + 0.1, CYE, 0), xz_prism("baie_fond", vo(0.7), YB0 - 0.07, YB0 + 0.1, BAIE, 0)]
asm += [xz_prism("baie_joint", vo(1.004), y, y + 0.035, FOND, 0) for y in (YB0 + 1.5, YB0 + 3.0)]
asm += [box("baie_rail", AX + sx * 0.3, YB0 - 0.2, 0.5, 0.07, 0.34, 0.012, CYE, 0) for sx in (-1, 1)]
a = group("ext_assembleur", asm); box_uv(a, 1.5)

# Balise : sur une dalle d'une case au bord avant droit, deux marches carrées, une grande coupe cerclée de cyan qui déborde de son pied, un cristal.
BX, BY = G1 + T / 2, -G0 - T / 2
bal = gradin_ext("dalle_balise", 3.15, G1 + T - 0.04, -G0 - T + 0.04, -G0 - 0.04)
o8 = lambda r: ngon(BX, BY, r, 8); o16 = lambda r: ngon(BX, BY, r, 16)
bal += [box("balise_marche", BX, BY, 0.5, 1.8, 1.8, 0.3, M, 0.03), box("balise_marche_2", BX, BY, 0.8, 1.3, 1.3, 0.25, M, 0.03), loft("balise_fut", o8(0.55), 1.05, o8(0.45), 1.5, M, 0),
        loft("balise_coupe", o16(0.5), 1.5, o16(1.43), 1.95, M, 0), prism("balise_bord", o16(1.43), 1.95, 2.08, M, 0), prism("balise_socle_cristal", o8(0.42), 2.08, 2.2, M, 0),
        place(secteur("balise_cercle", 1.08, 1.32, 0, 360, 2.08, 2.095, CYE, 16), Matrix.Translation((BX, BY, 0))),
        place(secteur("balise_bandeau", 1.43, 1.455, 0, 360, 1.98, 2.05, CYE, 16), Matrix.Translation((BX, BY, 0))),
        prism("balise_cristal", ngon(BX, BY, 0.22, 6), 2.2, 3.0, CYE, 0), loft("balise_pointe", ngon(BX, BY, 0.22, 6), 3.0, ngon(BX, BY, 0.03, 6), 3.35, CYE, 0)]
b = group("ext_balise", bal); box_uv(b, 1.5)

# Totem : sur une dalle d'une case au bord arrière droit, près du coin droit, un bloc épais à trois bandes cyan, bien plus bas que les tours.
TX, TY = G1 - T / 2, -G0 + T / 2
tot = gradin_ext("dalle_totem", G1 - T + 0.04, G1 - 0.04, 3.15, -G0 + T - 0.04)
tot += [box("totem_pied", TX, TY + 0.1, 0.5, 1.6, 1.6, 0.2, M, 0.03), box("totem_bloc", TX, TY + 0.1, 0.7, 1.25, 1.25, 2.05, M, 0.04), loft("totem_tete", rect(TX, TY + 0.1, 1.25, 1.25), 2.75, rect(TX, TY + 0.1, 1.05, 1.05), 2.9, M, 0)]
tot += [box("totem_bande", TX, TY + 0.1, z, 1.29, 1.29, 0.17, CYE, 0) for z in (1.2, 1.72, 2.24)]
t = group("ext_totem", tot); box_uv(t, 1.5)
EXT = ["ext_assembleur", "ext_balise", "ext_totem"]

fin("nanoassembleur", here, ["base"], ["fx_cyan_lignes"], ["base", "fx_cyan_lignes", "fx_halo", "fx_verre", "fx_rayon", "fx_halo_porte"] + FL + EXT, (45, 37, (0, 0, 3.58), 12.34))

RES = int(os.environ.get("RES", 1024)); R_ = lambda n: os.path.join(here, "rendus", f"nanoassembleur-ext-{n}.png")
for nom, az, el in (("jeu", 45, 37), ("profil-gauche", -45, 8), ("profil-droit", 135, 8), ("trois-quarts", 15, 25), ("dos", 200, 37), ("dessus", 45, 89)):
    shot(R_(nom), az, (0.5, -0.5, 3.4), 21, RES, el)
