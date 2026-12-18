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
RCAP, YCAP, NG = 0.21, NY0 + 0.25, 16
# Capsules à la manière de la cuve du Concentrateur (tools/blender/cuve.py, demande de l'utilisateur du 15/12 sur la planche Portail v6) :
# coque de verre presque invisible, fluide plus étroit peint (textures/cuve-genetique.png : dégradé profond en bas, clair en haut, volutes,
# bulles), ménisque clair, socle, bagues et chapeau de marbre, filets bleus d'équipe ; la forme pâle en gestation se devine dans le fluide.
# Le jeu ne lit pas les shaders de Blender : tout ce qui fait la cuve passe par la texture et les matières glTF. Encombrement inchangé.
import numpy as np
def fluide_mat():
    W, H = 256, 512
    u = np.arange(W) / W * 2 * np.pi; v = np.arange(H) / H; U, V = np.meshgrid(u, v)
    rng = np.random.default_rng(11); f = np.zeros_like(U)
    for k in range(1, 6):                          # volutes lentes, raccord en u (fréquences entières autour du fût)
        for _ in range(3):
            f += np.sin(rng.integers(-k, k + 1) * U + rng.uniform(2, 9) * k * V + rng.random() * 6.3) / k
    f = 0.85 + 0.25 * np.tanh(f / 1.5)
    bas, haut = np.array((0.0, 0.2, 0.78)), np.array((0.38, 0.92, 1.0))
    t = (V ** 0.8)[..., None]; col = (bas * (1 - t) + haut * t) * f[..., None]
    for _ in range(70):                            # bulles : petits grains nets, plus rares vers le ménisque
        x, y, r = rng.random() * W, rng.random() ** 1.4 * H * 0.9, rng.uniform(1.2, 2.6)
        dx = np.minimum(np.abs(np.arange(W) - x), W - np.abs(np.arange(W) - x)); dy = np.arange(H) - y
        m = np.clip(r + 0.5 - np.sqrt(dx[None, :] ** 2 + dy[:, None] ** 2), 0, 1)[..., None]
        col = col * (1 - m) + np.array((0.85, 0.98, 1.0)) * m
    i = bpy.data.images.new("cuve-genetique.png", W, H, alpha=False)
    i.pixels.foreach_set(np.dstack([np.clip(col, 0, 1), np.ones((H, W))]).astype(np.float32).ravel())
    i.filepath_raw = os.path.join(here, "textures", "cuve-genetique.png"); i.file_format = "PNG"; i.save()
    m = flat("portailc_cuve_fluide", (1, 1, 1), 0.2); nt = m.node_tree; pb = nt.nodes["Principled BSDF"]
    tx = nt.nodes.new("ShaderNodeTexImage"); tx.image = i
    nt.links.new(tx.outputs["Color"], pb.inputs["Base Color"]); nt.links.new(tx.outputs["Color"], pb.inputs["Emission Color"])
    pb.inputs["Emission Strength"].default_value = 1.6; pb.inputs["Alpha"].default_value = 0.8; m.blend_method = "BLEND"
    return m
FLU = fluide_mat()
MEN = glow("portailc_cuve_menisque", (0.75, 0.96, 1.0), 2.5)
VER.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.18   # coque : verre presque invisible, le fluide se lit dessous
OEU.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 0.6
fluides = []
def ovoide(nom, x, y, z, rx, ry, rz, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=5, radius=1, location=(x, y, z)); o = bpy.context.object
    o.name = nom; o.scale = (rx, ry, rz); bpy.ops.object.transform_apply(scale=True); o.data.materials.append(mat); return o
for x in (NX0 + JOUE + 0.05 + RCAP, NX1 - JOUE - 0.05 - RCAP):
    sur = lambda o: place(o, Matrix.Translation((x, YCAP, 0)))
    z0, z1 = NZS + 0.1, NZL - 0.42     # le fût ; au-dessus, le chapeau et sa tête jusqu'à z1 + 0.3 comme avant
    zv1 = z1 + 0.14                     # haut de la coque de verre
    cuve += [prism("capsule_pied", ngon(x, YCAP, RCAP * 1.12, NG), NZS, z0, M, 0.015),
             sur(secteur("capsule_filet_bas", RCAP * 0.99, RCAP * 1.05, 0, 360, z0, z0 + 0.03, BL, NG)),
             sur(nappe("capsule_verre", RCAP, 0, 360, z0, zv1, VER, NG))]
    cuve += [sur(secteur(f"capsule_bague_{k}", RCAP * 0.99, RCAP * 1.1, 0, 360, z0 + q * (zv1 - z0) - 0.02, z0 + q * (zv1 - z0) + 0.02, M, NG)) for k, q in enumerate((0.36, 0.68))]
    cuve += [sur(secteur("capsule_filet_haut", RCAP * 0.99, RCAP * 1.05, 0, 360, zv1 - 0.03, zv1, BL, NG)),
             prism("capsule_chapeau", ngon(x, YCAP, RCAP * 1.12, NG), zv1, zv1 + 0.06, M, 0.015),
             loft("capsule_dome", ngon(x, YCAP, RCAP * 0.95, NG), zv1 + 0.06, ngon(x, YCAP, RCAP * 0.4, NG), z1 + 0.26, M, 0),
             prism("capsule_tete", ngon(x, YCAP, RCAP * 0.4, NG), z1 + 0.26, z1 + 0.3, M, 0)]
    zf0, zf1 = z0 + 0.03, zv1 - 0.06
    fluides += [sur(nappe("capsule_fluide", RCAP * 0.84, 0, 360, zf0, zf1, FLU, NG)),
                disque("capsule_menisque", RCAP * 0.84, zf1, MEN, NG, (x, YCAP))]
    zo = (zf0 + zf1) / 2 - 0.04    # la forme pâle recroquevillée : un corps ovoïde, la tête penchée vers la façade
    cuve += [ovoide("oeuf_corps", x, YCAP + 0.01, zo, 0.075, 0.065, 0.13, OEU),
             ovoide("oeuf_tete", x, YCAP - 0.03, zo + 0.15, 0.055, 0.05, 0.055, OEU)]
cuve.append(box("niche_lisere", (NX0 + NX1) / 2, NY0 - 0.006, NZL + 0.07, NX1 - NX0 - 0.2, 0.012, 0.05, CYM, 0))
DX = 0.45   # la niche décalée vers +x : l'arc a la place de s'élancer vers le Portail
cv = group("cuve", cuve); echelle(cv, KC, (NX0 + NX1) / 2 - DX / KC, (NY0 + NY1) / 2)
fl = group("fluide", fluides); echelle(fl, KC, (NX0 + NX1) / 2 - DX / KC, (NY0 + NY1) / 2)
b = group("base", socle() + [cv]); box_uv(b, 2.0); b = group("base", [b, fl])   # le fluide garde ses UV de fût (nappe), pas la projection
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
