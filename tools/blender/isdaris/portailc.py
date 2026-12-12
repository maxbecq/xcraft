# blender -b -P portailc.py  →  portailc.glb + rendus/portailc-face.png, portailc-34.png, portailc-34-nu.png, portailc-planche.png, portailc-dos.png
# Portail Isdaris, piste C « Monolithe fendu », d'après xcraft-revues/isdaris/remakes-1012/affine/portail-C2.png et portail-C2-extension.png.
# Façade vers -y. La vue de profil de la planche est fausse : le modèle suit la face et le 3/4.
# Le jeu montre ext_miniportail et fx_faisceau seulement quand l'extension est construite, et fait tourner ext_miniportail autour de la verticale
# (son origine est sur son axe, à sa pointe basse).
# Tout est dans ce dossier (kit.py, textures/marbre-v2.jpg). Modèle du jeu : node tools/meshy/fable.mjs tools/blender/isdaris public/models portail,
# puis bash tools/meshy/compress.sh public/models/portail-meshy.glb : le même fichier, à l'octet près (vérifié le 12/12).
import os, sys, math
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
from kit import *

reset()
M = marble_img("marbre-v2.jpg")
BL = glow("team_glow", (0.1, 0.55, 1.0), 2.0)       # bande de base : couleur d'équipe lumineuse (team_glow en jeu), cyan sur la planche
CYM = glow("portailc_lueur", (0.04, 0.42, 1.0), 3.0)  # bleu vif de la planche (v1 : blanc pâle en jeu)      # fente, cercles, anneau du plot
HAL = glow("portailc_faisceau", (0.1, 0.6, 1.0), 2.0); HAL.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.55
HAL.blend_method = "BLEND"; HAL.use_backface_culling = False


def gradin(name, cx, cy, w, d, z0, z1, ch, ct=0.06, mat=None):
    """Dalle à coins coupés (ch), arête du haut chanfreinée (ct)."""
    return [prism(name, rect(cx, cy, w, d, ch), z0, z1 - ct, mat or M, 0),
            loft(name + "_ch", rect(cx, cy, w, d, ch), z1 - ct, rect(cx, cy, w - 2 * ct, d - 2 * ct, ch), z1, mat or M, 0)]


def anneau(name, pt, r0, r1, normale, mat, n=24):
    """Couronne plate sans épaisseur : pt(r, a) donne le point 3D ; la face regarde vers normale."""
    v = [pt(r, 2 * math.pi * i / n) for i in range(n) for r in (r0, r1)]
    o = mesh(name, v, [[2 * i, 2 * i + 1, 2 * ((i + 1) % n) + 1, 2 * ((i + 1) % n)] for i in range(n)], mat, 0)
    if o.data.polygons[0].normal.dot(Vector(normale)) < 0: o.data.flip_normals()
    return o


def monolithe(W, D, H, z0, g, bv, cx, cz, nom):
    """Deux moitiés hautes, écartées de 2 g : toutes les arêtes biseautées (bv), coin extérieur du sommet coupé (cx sur cz)."""
    return [xz_prism(nom, [(s * g, z0), (s * W / 2, z0), (s * W / 2, z0 + H - cz), (s * (W / 2 - cx), z0 + H), (s * g, z0 + H)], -D / 2, D / 2, M, bv) for s in (-1, 1)]


# ---- Socle : trois gradins. Entre le premier et le deuxième, la bande bleue en retrait. À droite, le plot de l'extension, plus bas que le socle.
Z1, ZB, Z2, Z3 = 0.24, 0.32, 0.64, 1.0   # haut du gradin 1, de la bande, du gradin 2, du gradin 3
PX, PY, PC, ZP = 2.8, -0.6, 1.75, 0.82   # plot : centre, côté, hauteur du dessus
base = gradin("g1", 0, 0, 4.6, 3.0, 0, Z1, 0.2) + gradin("g1_plot", PX, PY, PC + 0.3, PC + 0.3, 0, Z1, 0.2)
base += gradin("g2", 0, 0, 4.2, 2.6, ZB, Z2, 0.16) + gradin("g3", 0, 0, 3.66, 2.06, Z2, Z3, 0.1)
base += gradin("plot", PX, PY, PC, PC, ZB, ZP, 0.14, 0.08)
base += [prism("bande", rect(0, 0, 4.48, 2.88, 0.18), Z1, ZB, BL, 0), prism("bande_plot", rect(PX, PY, PC + 0.18, PC + 0.18, 0.18), Z1, ZB, BL, 0)]
# ---- Rampe devant, du sol au dessus du gradin 3, un peu plus large en bas.
YR0, YR1, WR0, WR1 = -2.95, -1.03, 0.7, 0.54
base.append(loft("rampe", [(-WR0, YR0), (WR0, YR0), (WR1, YR1), (-WR1, YR1)], 0, [(-WR0, YR0), (WR0, YR0), (WR1, YR1), (-WR1, YR1)], [0.05, 0.05, Z3, Z3], M, 0))
# ---- Monolithe fendu.
W, D, H, G = 3.0, 1.4, 4.3, 0.135
base += monolithe(W, D, H, Z3, G, 0.06, 0.3, 0.38, "moitie")
# ---- Couleur du joueur (point 281) : un panneau mat par moitié, en façade et au dos, comme les panneaux `bleu` des autres bâtiments Isdaris.
TM = blue()
base += [box("panneau", sx * (W / 2 - 0.62), sy * (D / 2 + 0.01), Z3 + 0.4, 0.62, 0.04, H - 1.25, TM, 0.01) for sx in (-1, 1) for sy in (-1, 1)]
b = group("base", base); box_uv(b)

f = box("fx_fente", 0, 0, Z3, 2 * G + 0.02, D - 0.2, H - 0.12, CYM, 0); bbox_uv(f)
ZC, RC = Z3 + 0.5 * H, 0.48
c = group("fx_cyan_cercle", [anneau("cercle", lambda r, a, s=s: (r * math.cos(a), s * (D / 2 + 0.015), ZC + r * math.sin(a)), RC - 0.11, RC, (0, s, 0), CYM) for s in (-1, 1)]); bbox_uv(c)
p = anneau("fx_cyan_plot", lambda r, a: (PX + r * math.cos(a), PY + r * math.sin(a), ZP + 0.015), 0.55, 0.68, (0, 0, 1), CYM); bbox_uv(p)

# ---- Extension : petit monolithe fendu, bas en pointe, construit autour de l'origine (pointe en z = 0) puis posé au-dessus du plot.
w, d, h, g, zb = 1.0, 0.5, 1.65, 0.05, 0.34  # largeur, profondeur, hauteur, demi-fente, hauteur de la pointe
ext = monolithe(w, d, h - zb, zb, g, 0.025, 0.1, 0.13, "mini")
for s in (-1, 1):
    ext.append(loft("mini_pointe", rect(s * 0.05, 0, 0.05, 0.05, 0.01), 0, rect(s * (g + (w / 2 - g) / 2), 0, w / 2 - g, d, 0.03), zb, M, 0))
ext += [box("mini_fente", 0, 0, zb, 2 * g + 0.01, d - 0.08, h - zb - 0.05, CYM, 0), loft("mini_fente_pointe", rect(0, 0, 0.05, 0.04), 0.02, rect(0, 0, 2 * g + 0.01, d - 0.08), zb, CYM, 0)]
zc = zb + 0.5 * (h - zb)
ext += [anneau("mini_cercle", lambda r, a, s=s: (r * math.cos(a), s * (d / 2 + 0.01), zc + r * math.sin(a)), 0.11, 0.17, (0, s, 0), CYM, 16) for s in (-1, 1)]
e = group("ext_miniportail", ext); box_uv(e, 1.5)
VIDE = 0.3; e.location = (PX, PY, ZP + VIDE)
fa = loft("fx_faisceau", ngon(PX, PY, 0.3, 12), ZP + 0.02, ngon(PX, PY, 0.05, 12), ZP + VIDE + 0.03, HAL, 0, cap_top=False); bbox_uv(fa)

# ---- Extension Cuve génétique (piste B, xcraft-revues/isdaris/portail-extensions/piste-B-greffees.png) : une niche de marbre accolée au flanc
# gauche du monolithe (elle le touche en x = -W/2, sans y entrer), épaule arrondie montant vers lui, grande ouverte en façade sur deux capsules de
# verre jumelles bien séparées. Elle déborde du socle à gauche, sur son propre pied : débord visuel, l'emprise du jeu ne change pas (fable.mjs).
OEU = glow("portailc_oeuf_lueur", (0.8, 0.95, 1.0), 1.2)    # les deux formes en gestation, pâles
VER = flat("portailc_cuve_verre", (0.3, 0.72, 1.0), 0.12, (0.15, 0.55, 1.0), 0.35)   # verre et liquide bleu clair, éclairé par la scène : le cylindre se lit
VER.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.6; VER.blend_method = "BLEND"
NX0, NX1, NY0, NY1, NYF = -2.75, -W / 2, -0.66, 0.4, -0.1   # niche : x, y ; NYF = fond de l'alcôve
NZ0, NZS, NZL, NZH = Z2, Z2 + 0.16, 2.75, 2.95              # pied, dessus du seuil, dessous et dessus du linteau
JOUE = 0.08
epaule = [(NX0, NZH), (NX1, NZH), (NX1, 4.0), (NX0 + 0.6, 3.85), (NX0 + 0.15, 3.4)]
cuve = gradin("niche_pied", (NX0 + -2.1) / 2 - 0.05, (NY0 + NY1) / 2, -2.1 - NX0 + 0.1, NY1 - NY0 + 0.24, 0, Z2, 0.12)
cuve += [xz_prism("niche_fond", [(NX0, NZ0), (NX1, NZ0), (NX1, NZH), (NX0, NZH)], NYF, NY1, M, 0.03),
         xz_prism("niche_epaule", epaule, NY0, NY1, M, 0.03),
         box("niche_seuil", (NX0 + NX1) / 2, (NY0 + NYF) / 2, NZ0, NX1 - NX0, NYF - NY0, NZS - NZ0, M, 0.02),
         box("niche_linteau", (NX0 + NX1) / 2, (NY0 + NYF) / 2, NZL, NX1 - NX0, NYF - NY0, NZH - NZL, M, 0.02)]
cuve += [box("niche_joue", x, (NY0 + NYF) / 2, NZS, JOUE, NYF - NY0, NZL - NZS, M, 0.02) for x in (NX0 + JOUE / 2, NX1 - JOUE / 2)]
RCAP, YCAP, NG = 0.21, NY0 + 0.25, 12
for x in (NX0 + JOUE + 0.05 + RCAP, NX1 - JOUE - 0.05 - RCAP):
    g = lambda r: ngon(x, YCAP, r, NG)
    z0, z1 = NZS + 0.1, NZL - 0.42     # le fût de verre ; arrondi en bas et en haut
    cuve += [prism("capsule_pied", g(RCAP * 0.8), NZS, z0, M, 0),
             loft("capsule_bas", g(RCAP * 0.72), z0, g(RCAP), z0 + 0.12, VER, 0),
             prism("capsule_verre", g(RCAP), z0 + 0.12, z1, VER, 0),
             loft("capsule_haut", g(RCAP), z1, g(RCAP * 0.78), z1 + 0.14, VER, 0),
             loft("capsule_dome", g(RCAP * 0.78), z1 + 0.14, g(RCAP * 0.35), z1 + 0.24, VER, 0),
             prism("capsule_tete", g(RCAP * 0.36), z1 + 0.24, z1 + 0.3, M, 0)]
    zo, ro = (z0 + z1) / 2 - 0.05, 0.1   # la forme pâle : deux troncs de cône
    cuve += [loft("oeuf_bas", ngon(x, YCAP, ro * 0.35, 8), zo - 0.3, ngon(x, YCAP, ro, 8), zo, OEU, 0),
             loft("oeuf_haut", ngon(x, YCAP, ro, 8), zo, ngon(x, YCAP, ro * 0.3, 8), zo + 0.4, OEU, 0)]
cuve.append(box("niche_lisere", (NX0 + NX1) / 2, NY0 - 0.006, NZL + 0.07, NX1 - NX0 - 0.2, 0.012, 0.05, CYM, 0))
cv = group("ext_cuvegenetique", cuve); box_uv(cv, 1.5)

# ---- Extension Laboratoire (piste A, piste-A-socles.png) : une stèle fine, deux anneaux bleus flottant au-dessus. La planche la place à
# l'arrière gauche ; la niche de la Cuve l'y cachait : elle est à l'arrière droit, visible entre le monolithe et le Miniportail.
LX, LY = [float(v) for v in os.environ.get("LABO", "2.0,1.05").split(",")]
LW, LD, LH = 0.46, 0.4, 2.4
labo = [box("stele", LX, LY, Z2, LW, LD, LH - 0.1, M, 0.03),
        loft("stele_tete", rect(LX, LY, LW, LD), Z2 + LH - 0.1, rect(LX, LY, LW - 0.12, LD - 0.12), Z2 + LH, M, 0)]
lb = group("ext_laboratoire", labo); box_uv(lb, 1.5)
for k, dz in enumerate((0.2, 0.42)):   # chaque anneau est un enfant de la stèle : le jeu les fait flotter (anneau_0, anneau_1)
    a = group(f"anneau_{k}", [anneau("a", lambda r, t, z=Z2 + LH + dz + s * 0.012: (LX + r * math.cos(t), LY + r * math.sin(t), z), 0.27, 0.36, (0, 0, s), CYM, 20) for s in (-1, 1)])
    bbox_uv(a); a.parent = lb

tris = sum(len(q.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for q in o.data.polygons)
names = sorted(o.name for o in bpy.data.objects if o.type == "MESH")
print("TRIS", tris, "OBJETS", names)
assert names == ["anneau_0", "anneau_1", "base", "ext_cuvegenetique", "ext_laboratoire", "ext_miniportail", "fx_cyan_cercle", "fx_cyan_plot", "fx_faisceau", "fx_fente"], names
assert tris < 4500, tris
export(os.path.join(here, "portailc.glb"))

RES = int(os.environ.get("RES", 1536)); R = lambda n: os.path.join(here, "rendus", f"portailc-{n}.png")
VUES = dict(sun=2.4, amb=0.45)
for nom, az, cible, large, el in (("face", 0, (0.1, 0, 2.6), 8.6, 10), ("planche", 27, (0.1, 0, 2.3), 9.6, 30), ("jeu", -52, (0.1, 0, 2.0), 9.6, 45),
                                  ("jeu-droite", 52, (0.1, 0, 2.0), 9.6, 45), ("jeu-face", 0, (0.1, 0, 2.0), 9.6, 45), ("dos", 215, (0.0, 0, 2.3), 9.6, 30)):
    shot(R("ext-" + nom), az, cible, large, RES, el, **VUES)
