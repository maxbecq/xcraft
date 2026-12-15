# blender -b -P recepteur.py  →  recepteur.glb + rendus/recepteur-face.png, recepteur-dos.png
# Récepteur Isdaris d'après 3d/src/recepteur.png : 45° d'azimut, 35° d'élévation (calé sur la parabole), 83 px par unité. La caméra regarde
# le coin (+x, -y), où se trouvent l'escalier et la porte. VARIANTE=recepteurarme : même corps, une flèche dans la parabole à la place du mât.
import os, sys, math
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
from kit import *

VAR = os.environ.get("VARIANTE", "recepteur"); ARME = VAR == "recepteurarme"
reset()
M = marble_img("marbre-v2.jpg")
BL = flat("recepteur_bleu", (0.04, 0.12, 0.36), 0.4)
CYM = glow("recepteur_lueur", (0.25, 0.9, 1.0), 1.6)
NOIR = flat("recepteur_porte", (0.02, 0.05, 0.14), 0.6)
base, flo, cy = [], [], {"socle": [], "col": []}
quad = lambda name, pts, mat: mesh(name, pts, [list(range(len(pts)))], mat, 0)
coin = lambda k: rotz(45 + 90 * k)  # coins : 0 avant (vers la caméra), 1 droit, 2 arrière, 3 gauche


def tour(name, profil, mat, n=32, lisse=True):
    """Surface de révolution autour de l'axe z, d'après un profil (rayon, z)."""
    v = [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), z) for r, z in profil for i in range(n)]; m = len(profil)
    o = mesh(name, v, [[j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i] for j in range(m - 1) for i in range(n)], mat, 0)
    for p in o.data.polygons: p.use_smooth = lisse
    return o


# ---- Socle : dalle carrée à blocs bleus aux coins et filets lumineux au pied, trois gradins.
S = 6.0
base += [box("dalle", 0, 0, 0, S, S, 0.25, M, 0), box("gradin1", 0, 0, 0.25, 5.2, 5.2, 0.25, M, 0), box("gradin2", 0, 0, 0.5, 4.7, 4.7, 0.25, M, 0), box("gradin3", 0, 0, 0.75, 4.2, 4.2, 0.25, M, 0)]
for sx in (-1, 1):
    for sy in (-1, 1): base.append(box("bloc_bleu", sx * 2.78, sy * 2.78, 0, 0.5, 0.5, 0.33, BL, 0))
for k in range(4): cy["socle"].append(place(box("filet", 0, -3.01, 0, 4.9, 0.03, 0.06, CYM, 0), rotz(90 * k)))

# ---- Corps : massif à pans coupés, presque droit. Sur les quatre faces, un haut panneau bleu et une grande dalle dressée
# qui monte jusque sous le rebord de la parabole (deux dalles se rejoignent aux coins gauche et droit) ; aux coins avant et arrière, un escalier entre deux joues, une porte sombre
# encadrée par les piliers des deux faces voisines, et une clé de marbre au-dessus.
ZB, ZT = 1.0, 3.6; S0, C0, S1, C1 = 3.7, 1.1, 2.7, 0.9  # noyau en retrait : contreforts et pilastres ressortent
base.append(loft("corps", rect(0, 0, S0, S0, C0), ZB, rect(0, 0, S1, S1, C1), ZT, M, 0))
f = lambda z: (z - ZB) / (ZT - ZB); ya = lambda z: -(S0 + (S1 - S0) * f(z)) / 2  # face d'axe
yd = lambda z: -((S0 - C0) + (S1 - C1 - S0 + C0) * f(z)) / math.sqrt(2)  # pan coupé
for k in range(4):  # sur chaque face, à plat contre la paroi et penchés comme elle : un contrefort du côté du coin gauche ou droit, un pilier du côté de la porte,
    # le panneau bleu entre les deux. Aucun ne dépasse le sommet du corps.
    sx = -1 if k % 2 == 0 else 1; za, zb = ZB + 0.45, ZT - 0.25; zh = [ZT - 0.25, ZT - 0.25, ZT, ZT]; R = rotz(90 * k)
    base.append(place(loft("contrefort", rect(sx * 1.35, ya(ZB) - 0.4, 1.0, 0.9), 0.25, rect(sx * 0.95, ya(ZT) - 0.1, 0.65, 0.5), zh, M, 0), R))
    base.append(place(loft("pilier", rect(-sx * 0.95, ya(ZB) - 0.4, 0.8, 0.9), 0.25, rect(-sx * 0.68, ya(ZT) - 0.1, 0.55, 0.5), zh, M, 0), R))
    xa, xb = sx * 0.15, sx * 0.1
    base.append(place(quad("panneau", [(xa - 0.5, ya(za) - 0.012, za), (xa + 0.5, ya(za) - 0.012, za), (xb + 0.33, ya(zb) - 0.012, zb), (xb - 0.33, ya(zb) - 0.012, zb)], BL), R))
for k in (0, 2):
    R = coin(k); parts = [stairs_evase("escalier", 0.9, 0.62, -3.75, -2.6, 0.25, 1.45, 8, M, 0), box("perron", 0, -3.9, 0, 2.2, 0.8, 0.42, M, 0),
                          quad("porte", [(-0.32, yd(1.45) - 0.3, 1.45), (0.32, yd(1.45) - 0.3, 1.45), (0.32, yd(2.7) - 0.3, 2.7), (-0.32, yd(2.7) - 0.3, 2.7)], NOIR), box("seuil", 0, yd(1.45) - 0.55, 1.0, 0.64, 1.0, 0.45, M, 0),
                          loft("cle", rect(0, yd(2.7) - 0.45, 0.64, 1.0), 2.7, rect(0, yd(3.5) - 0.3, 0.64, 0.8), 3.5, M, 0)]
    for sx in (-1, 1):
        (xa, xb), (xc, xd) = sorted((sx * 0.92, sx * 1.25)), sorted((sx * 0.62, sx * 0.95))  # rampes de biais : l'escalier est plus large en bas qu'en haut
        p = [(xa, -3.85), (xb, -3.85), (xd, -2.7), (xc, -2.7)]
        parts.append(loft("joue", p, 0.25, p, [0.9, 0.9, 1.9, 1.9], M, 0))
    for q in parts: base.append(place(q, R))

# ---- Col lumineux, visible entre les contreforts, puis parabole en lévitation : coupe de marbre à rebord bleu, émetteur lumineux au centre.
ZP, ZR = 4.1, 5.15  # haut du col, dessous de la parabole, rebord
base += [prism("col_bas", ngon(0, 0, 0.95, 16), ZT, ZT + 0.15, BL, 0)]
cy["col"] += [prism("col", ngon(0, 0, 0.7, 16), ZT + 0.15, ZP + 0.1, CYM, 0)]
flo += [tour("coupe_dessous", [(0.85, ZP), (2.1, ZR - 0.12), (2.1, ZR)], M), tour("rebord", [(2.1, ZR), (1.88, ZR)], BL),
        tour("coupe_dessus", [(1.88, ZR), (0.65, ZP + 0.3), (0.0, ZP + 0.3)], M), prism("culot", ngon(0, 0, 0.85, 16), ZP - 0.12, ZP, BL, 0)]
ZE = ZP + 0.3
extra = []
if ARME:  # flèche à gradins plantée dans la parabole : cœur bleu à gradins, deux ailes de marbre en croix le long des axes (le cœur se voit dans l'angle,
    # face à la caméra), pieds bleus, ligne lumineuse sur l'arête avant du cœur, petit halo à la base en objet séparé.
    sil = [(0, 0), (0.5, 0), (0.5, 0.3), (0.3, 0.7), (0.3, 1.7), (0.2, 2.0), (0.2, 3.0), (0.1, 3.3), (0.1, 4.0), (0, 4.2)]
    full = [(-r, ZE + z) for r, z in reversed(sil[1:])] + [(r, ZE + z) for r, z in sil[:-1] if r > 0] + [(0, ZE + 4.2)]
    for a in (0, 90): flo.append(place(xz_prism("aile", full, -0.07, 0.07, M, 0), rotz(a)))
    for w, z0, z1 in ((0.42, 0, 1.75), (0.3, 1.75, 3.05), (0.18, 3.05, 4.5)): flo.append(box("coeur", 0, 0, ZE + z0, w, w, z1 - z0, BL, 0))
    for a in range(4): flo.append(place(box("pied", 0, -0.5, ZE, 0.2, 0.16, 0.34, BL, 0), rotz(90 * a)))
    cy["col"].append(place(quad("ligne", [(-0.04, -0.3, ZE + 0.25), (0.04, -0.3, ZE + 0.25), (0.04, -0.3, ZE + 1.7), (-0.04, -0.3, ZE + 1.7)], CYM), coin(0)))
    disque("fx_halo_arme", 0.62, ZE + 0.015, glow("recepteur_halo_arme", (0.3, 0.95, 1.0), 1.5)); extra.append("fx_halo_arme")
else:  # mât bleu, et rayon lumineux en objet séparé
    flo.append(prism("mat", ngon(0, 0, 0.035, 6), ZE, ZE + 4.3, BL, 0))
    r = prism("fx_rayon", ngon(0, 0, 0.075, 8), ZE + 0.01, ZE + 1.9, CYM, 0); bbox_uv(r); extra.append("fx_rayon")
cy["col"].append(prism("emetteur", ngon(0, 0, 0.3, 12), ZE, ZE + 0.012, CYM, 0))
group("base", base); group("float_parabole", flo)
for k, v in cy.items(): group(f"fx_cyan_{k}", v)
# Halo sous la parabole : anneau posé sur le dessus du corps, 0,02 au-dessus, autour du col.
HAL = glow("recepteur_halo", (0.4, 0.95, 1.0), 1.3); disque("fx_halo", 1.25, ZT + 0.02, HAL)
fin(VAR, here, ["base", "float_parabole"], [f"fx_cyan_{k}" for k in cy], ["base", "float_parabole", "fx_halo"] + [f"fx_cyan_{k}" for k in cy] + extra,
    (45, 35, (0, 0, 4.2 if ARME else 3.25), 12.33))
