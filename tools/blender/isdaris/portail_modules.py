# blender -b -P portail_modules.py  →  modminiportail.glb, modcuvegenetique.glb, modlaboratoire.glb + rendus/portail-modules-*.png
# Les extensions du Portail en modules (grille 3×3 de l'équilibreur, mail du 12/12 ; 14/12) : chacune un petit bâtiment sur son propre
# socle 2×2, au style des gradins du Portail (gradin, bande d'équipe, gradin). Leur forme est celle des extensions de 0.9.259
# (xcraft-revues/isdaris/portail-extensions/extensions-3d-blender-v2.jpg), agrandie pour tenir leur socle :
#   Miniportail (case 7) : le petit monolithe fendu flotte au-dessus de son plot, sous lui le faisceau ;
#   Cuve génétique (case 9) : la niche de marbre aux deux capsules de verre ;
#   Laboratoire (case 3) : la stèle sous ses deux anneaux.
# Même échelle que le Portail (portailc.py) : son corps de 4,6 fait 2,76 cases en jeu, le socle d'un module (2 cases) fait donc 3,07.
# Façade vers -y, centre du socle à l'origine. Ce qui flotte s'appelle float_* (le jeu le fait monter et descendre, render/life.ts).
# Rendus : les modules seuls, et le Portail (portailc.glb, à sortir avant) avec ses trois modules en grille.
# Modèles du jeu : node tools/meshy/fable.mjs tools/blender/isdaris public/models modminiportail modcuvegenetique modlaboratoire,
# puis SIZE=1024 bash tools/meshy/compress.sh public/models/mod{miniportail,cuvegenetique,laboratoire}-meshy.glb.
import os, sys, math
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
from portailc_kit import *

CASE = 4.6 / 2.76                    # une case du jeu, en unités Blender
SQ = 0.92 * 2 * CASE                  # côté du socle d'un module 2×2 (le Portail : 2,76 sur 3)
Z1, ZB, Z2 = 0.24, 0.32, 0.64         # comme le Portail : haut du gradin 1, de la bande, du gradin 2
OUT = lambda n: os.path.join(here, f"{n}.glb")


def socle():
    """Le socle commun : gradin bas, bande d'équipe en retrait, gradin haut (dessus en Z2)."""
    return gradin("m1", 0, 0, SQ, SQ, 0, Z1, 0.2, M) + [prism("bande", rect(0, 0, SQ - 0.12, SQ - 0.12, 0.18), Z1, ZB, BL, 0)] + gradin("m2", 0, 0, SQ - 0.4, SQ - 0.4, ZB, Z2, 0.16, M)


def echelle(o, k, cx=0.0, cy=0.0, z=Z2):
    """Agrandit o de k autour de (cx, cy, z) et l'amène au centre du socle (z reste en place)."""
    return place(o, Matrix.Translation((0, 0, z)) @ Matrix.Scale(k, 4) @ Matrix.Translation((-cx, -cy, -z)))


def fini(nom, attendus):
    names = sorted(o.name for o in bpy.data.objects if o.type == "MESH")
    tris = sum(len(q.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for q in o.data.polygons)
    print(nom, "TRIS", tris, "OBJETS", names)
    assert names == sorted(attendus), names
    assert tris < 3000, tris
    export(OUT(nom))


# ---- Miniportail : plot à anneau bleu sur le socle, petit monolithe fendu à pointe basse flottant au-dessus, faisceau entre eux.
KM = 1.3
reset(); M, BL, CYM, HAL = materiaux()
PC, ZP = 1.75 * KM, Z2 + 0.26
b = group("base", socle() + gradin("plot", 0, 0, PC, PC, Z2, ZP, 0.14 * KM, M, 0.08)); box_uv(b)
p = anneau("fx_cyan_plot", lambda r, a: (r * math.cos(a), r * math.sin(a), ZP + 0.015), 0.55 * KM, 0.68 * KM, (0, 0, 1), CYM); bbox_uv(p)
w, d, h, g, zb = 1.0, 0.5, 1.65, 0.05, 0.34  # largeur, profondeur, hauteur, demi-fente, hauteur de la pointe (avant KM)
ext = monolithe(w, d, h - zb, zb, g, 0.025, 0.1, 0.13, "mini", M)
for s in (-1, 1):
    ext.append(loft("mini_pointe", rect(s * 0.05, 0, 0.05, 0.05, 0.01), 0, rect(s * (g + (w / 2 - g) / 2), 0, w / 2 - g, d, 0.03), zb, M, 0))
ext += [box("mini_fente", 0, 0, zb, 2 * g + 0.01, d - 0.08, h - zb - 0.05, CYM, 0), loft("mini_fente_pointe", rect(0, 0, 0.05, 0.04), 0.02, rect(0, 0, 2 * g + 0.01, d - 0.08), zb, CYM, 0)]
zc = zb + 0.5 * (h - zb)
ext += [anneau("mini_cercle", lambda r, a, s=s: (r * math.cos(a), s * (d / 2 + 0.01), zc + r * math.sin(a)), 0.11, 0.17, (0, s, 0), CYM, 16) for s in (-1, 1)]
VIDE = 0.3 * KM
e = group("float_miniportail", ext); echelle(e, KM, z=0); place(e, Matrix.Translation((0, 0, ZP + VIDE))); box_uv(e, 2.0)
fa = loft("fx_faisceau", ngon(0, 0, 0.3 * KM, 12), ZP + 0.02, ngon(0, 0, 0.05 * KM, 12), ZP + VIDE + 0.03, HAL, 0, cap_top=False); bbox_uv(fa)
fini("modminiportail", ["base", "fx_cyan_plot", "float_miniportail", "fx_faisceau"])

# ---- Cuve génétique : la niche de marbre (fond, épaule arrondie, seuil, linteau, joues) grande ouverte en façade sur deux capsules de verre
# jumelles où se forment deux silhouettes pâles. Construite à sa place d'extension (flanc gauche du Portail), puis ramenée au centre du socle.
KC = 1.3
reset(); M, BL, CYM, HAL = materiaux()
OEU = glow("portailc_oeuf_lueur", (0.8, 0.95, 1.0), 1.2)    # les deux formes en gestation, pâles
VER = flat("portailc_cuve_verre", (0.3, 0.72, 1.0), 0.12, (0.15, 0.55, 1.0), 0.35)   # verre et liquide bleu clair, éclairé par la scène : le cylindre se lit
VER.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.6; VER.blend_method = "BLEND"
NX0, NX1, NY0, NY1, NYF = -2.75, -1.5, -0.66, 0.4, -0.1   # niche : x, y ; NYF = fond de l'alcôve
NZ0, NZS, NZL, NZH = Z2, Z2 + 0.16, 2.75, 2.95              # pied, dessus du seuil, dessous et dessus du linteau
JOUE = 0.08
# Le bloc du dessus en arc-boutant (annotation de l'utilisateur, 14/12) : une courbe part du toit de la niche et s'élance vers le Portail,
# côté gauche (-x) puisque la Cuve est en case 9, au sud-est de lui. Elle finit en butée verticale au bord du socle, haute, comme appuyée
# contre lui, sans sortir de l'emprise du module. Extrados et intrados : deux quarts d'ellipse centrés sous la butée.
XE, AH, AT, NA = -3.42, 1.0, 0.34, 12   # x de la butée (bord du socle une fois la niche décalée), hauteur, épaisseur de l'arc
arc = lambda rx, rz, a0, a1: [(XE + rx * math.cos(math.pi / 2 * t / NA), NZH + rz * math.sin(math.pi / 2 * t / NA)) for t in range(a0, a1)]
epaule = arc(NX1 - XE, AH, 0, NA + 1) + [p for p in reversed(arc(NX0 - XE, AH - AT, 0, NA + 1))]
cuve = [xz_prism("niche_fond", [(NX0, NZ0), (NX1, NZ0), (NX1, NZH), (NX0, NZH)], NYF, NY1, M, 0.03),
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
DX = 0.45   # la niche décalée vers +x : l'arc a la place de s'élancer vers le Portail
cv = group("cuve", cuve); echelle(cv, KC, (NX0 + NX1) / 2 - DX / KC, (NY0 + NY1) / 2)
b = group("base", socle() + [cv]); box_uv(b, 2.0)
fini("modcuvegenetique", ["base"])

# ---- Laboratoire : la stèle fine, ses deux anneaux bleus flottant au-dessus.
KL = 1.5
reset(); M, BL, CYM, HAL = materiaux()
LW, LD, LH = 0.46 * KL, 0.4 * KL, 2.4 * KL
b = group("base", socle() + [box("stele", 0, 0, Z2, LW, LD, LH - 0.1 * KL, M, 0.03),
                             loft("stele_tete", rect(0, 0, LW, LD), Z2 + LH - 0.1 * KL, rect(0, 0, LW - 0.12 * KL, LD - 0.12 * KL), Z2 + LH, M, 0)]); box_uv(b, 2.0)
for k, dz in enumerate((0.2, 0.42)):
    a = group(f"float_anneau_{k}", [anneau("a", lambda r, t, z=Z2 + LH + dz * KL + s * 0.012: (r * math.cos(t), r * math.sin(t), z), 0.27 * KL, 0.36 * KL, (0, 0, s), CYM, 20) for s in (-1, 1)])
    bbox_uv(a)
fini("modlaboratoire", ["base", "float_anneau_0", "float_anneau_1"])

# ---- Rendus : chaque module seul, puis le Portail avec ses trois modules en grille (cases 3, 7, 9 : modules 2×2 aux coins du Portail 3×3).
# Comme le jeu (fable.mjs), chaque modèle est centré sur sa boîte : le Portail, rampe comprise, recule de 0,725.
RES = int(os.environ.get("RES", 2048)); R = lambda n: os.path.join(here, "rendus", f"portail-modules-{n}.png")
VUES = dict(sun=2.4, amb=0.45)
reset()
def charge(nom, x, y):
    bpy.ops.import_scene.gltf(filepath=OUT(nom))
    for o in bpy.context.selected_objects:
        if o.parent is None: o.location.x += x; o.location.y += y
    return list(bpy.context.selected_objects)
D2 = 2.5 * CASE   # centre d'un module : 2,5 cases du centre du Portail en x et en y
charge("modcuvegenetique", 0, 0)
shot(R("cuve-34"), 35, (0, 0, 1.9), 6.8, RES, 32, **VUES)
shot(R("cuve-face"), 0, (0, 0, 2.2), 6.8, RES, 8, **VUES)
for o in [o for o in bpy.data.objects if o.type not in ("CAMERA", "LIGHT")]: bpy.data.objects.remove(o)
seuls = {"modminiportail": -3 * SQ / 2 - 0.4, "modcuvegenetique": 0, "modlaboratoire": 3 * SQ / 2 + 0.4}
objs = {n: charge(n, x, 0) for n, x in seuls.items()}
shot(R("seuls-34"), 35, (0, 0, 1.2), 3 * SQ + 5.0, RES, 32, **VUES)
shot(R("seuls-face"), 0, (0, 0, 1.4), 3 * SQ + 5.0, RES, 8, **VUES)
for o in [o for o in bpy.data.objects if o.type not in ("CAMERA", "LIGHT")]: bpy.data.objects.remove(o)
charge("portailc", 0, 0.725)
shot(R("portail-seul-34"), 35, (0, 0, 1.8), 9.0, RES, 32, **VUES)
shot(R("portail-seul-dessus"), 0, (0, 0, 0), 9.0, RES, 89.9, **VUES)
charge("modlaboratoire", D2, D2); charge("modminiportail", -D2, -D2); charge("modcuvegenetique", D2, -D2)
shot(R("grille-34"), -35, (0, 0, 1.2), 17.0, RES, 32, **VUES)
shot(R("grille-dessus"), 0, (0, 0, 0), 15.5, RES, 89.9, **VUES)
shot(R("grille-jeu"), 0, (0, 0, 1.0), 16.0, RES, 50, **VUES)   # la caméra du jeu regarde du sud
