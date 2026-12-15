"""Pièces communes au Portail (portailc.py) et à ses modules (portail_modules.py) : matières, gradins, couronnes, monolithe fendu."""
import math
from kit import *


def materiaux():
    """Après reset() : marbre, bande d'équipe, lueur bleue, faisceau translucide."""
    M = marble_img("marbre-v2.jpg")
    BL = glow("team_glow", (0.1, 0.55, 1.0), 2.0)       # bande de base : couleur d'équipe lumineuse (team_glow en jeu), cyan sur la planche
    CYM = glow("portailc_lueur", (0.04, 0.42, 1.0), 3.0)  # bleu vif de la planche : fente, cercles, anneau du plot
    HAL = glow("portailc_faisceau", (0.1, 0.6, 1.0), 2.0); HAL.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.55
    HAL.blend_method = "BLEND"; HAL.use_backface_culling = False
    return M, BL, CYM, HAL


def gradin(name, cx, cy, w, d, z0, z1, ch, mat, ct=0.06):
    """Dalle à coins coupés (ch), arête du haut chanfreinée (ct)."""
    return [prism(name, rect(cx, cy, w, d, ch), z0, z1 - ct, mat, 0),
            loft(name + "_ch", rect(cx, cy, w, d, ch), z1 - ct, rect(cx, cy, w - 2 * ct, d - 2 * ct, ch), z1, mat, 0)]


def anneau(name, pt, r0, r1, normale, mat, n=24):
    """Couronne plate sans épaisseur : pt(r, a) donne le point 3D ; la face regarde vers normale."""
    v = [pt(r, 2 * math.pi * i / n) for i in range(n) for r in (r0, r1)]
    o = mesh(name, v, [[2 * i, 2 * i + 1, 2 * ((i + 1) % n) + 1, 2 * ((i + 1) % n)] for i in range(n)], mat, 0)
    if o.data.polygons[0].normal.dot(Vector(normale)) < 0: o.data.flip_normals()
    return o


def monolithe(W, D, H, z0, g, bv, cx, cz, nom, mat):
    """Deux moitiés hautes, écartées de 2 g : toutes les arêtes biseautées (bv), coin extérieur du sommet coupé (cx sur cz)."""
    return [xz_prism(nom, [(s * g, z0), (s * W / 2, z0), (s * W / 2, z0 + H - cz), (s * (W / 2 - cx), z0 + H), (s * g, z0 + H)], -D / 2, D / 2, mat, bv) for s in (-1, 1)]

