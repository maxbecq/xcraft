# blender -b -P obelisque.py  →  obelisque.glb + rendus/obelisque-face.png, obelisque-dos.png
# Obélisque Isdaris d'après 3d/src/obelisque.png (vue à 45° d'azimut et 45° d'élévation, 88 px par unité). Socle carré aligné sur les axes ;
# la caméra regarde le coin (+x, -y) : coin gauche (-x, -y), coin droit (+x, +y), faces visibles de normale +x et -y.
import os, sys, math
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
from kit import *

reset()
M = marble_img()
BL = flat("obelisque_bleu", (0.04, 0.13, 0.38), 0.4, (0.05, 0.2, 0.7), 0.25)
CYM = glow("obelisque_lueur", (0.25, 0.8, 1.0), 1.6)
NB = 0
base, flo = [], []
# Toutes les lignes bleues et cyan vont dans des objets séparés fx_cyan_*, pour que le jeu y fasse pulser la lueur.
CY = {k: [] for k in ("fut", "angles", "socles")}
CUT = []  # (pièce de marbre, gabarits à creuser dedans)


def quad(name, pts, mat):
    """Face seule, tournée dans l'ordre de ses points : mesh() recalcule les normales, au hasard pour une face isolée,
    et le jeu ne dessine pas l'envers (Blender, si)."""
    o = mesh(name, pts, [list(range(len(pts)))], mat, 0); a, b, c = (Vector(q) for q in pts[:3])
    if o.data.polygons[0].normal.dot((b - a).cross(c - a)) < 0: o.data.flip_normals()
    return o


def rainure(cible, cle, yf, x0, w0, z0, x1, w1, z1, d, T, lueur=None, bleu=True):
    """Rainure creusée de d dans une face de normale -y, d'équation y = yf(z) : centre et largeur en bas puis en haut.
    Renvoie le gabarit à soustraire de la pièce ; pose le fond bleu (si bleu), et une bande cyan (largeur relative, z bas, z haut) si lueur."""
    p = [(x0 - w0 / 2, z0), (x0 + w0 / 2, z0), (x1 + w1 / 2, z1), (x1 - w1 / 2, z1)]
    v = [(x, yf(z) - 0.06, z) for x, z in p] + [(x, yf(z) + d, z) for x, z in p]
    g = place(mesh("gabarit", v, [[0, 1, 2, 3], [7, 6, 5, 4]] + [[i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i] for i in range(4)], M, 0), T)
    if bleu: CY[cle].append(place(quad("rainure", [(x, yf(z) + d - 0.003, z) for x, z in p], BL), T))
    if lueur:
        k, za, zb = lueur; xa = lambda z: x0 + (x1 - x0) * (z - z0) / (z1 - z0); wa = lambda z: k * (w0 + (w1 - w0) * (z - z0) / (z1 - z0))
        CY[cle].append(place(quad("lueur", [(xa(za) - wa(za) / 2, yf(za) + d - 0.008, za), (xa(za) + wa(za) / 2, yf(za) + d - 0.008, za),
                                            (xa(zb) + wa(zb) / 2, yf(zb) + d - 0.008, zb), (xa(zb) - wa(zb) / 2, yf(zb) + d - 0.008, zb)], CYM), T))
    return g


def creux_plat(cle, x0, x1, y0, y1, zf, d, T, vertical=False, bleu=True):
    """Suite d'une rainure sur un dessus (fond à zf - d) ou sur une paroi verticale de normale -y (y0 : paroi, fond à y0 + d)."""
    if vertical:
        g = box("gabarit", (x0 + x1) / 2, y0 + d / 2 - 0.03, zf, x1 - x0, d + 0.06, y1 - zf, M, 0)  # ici zf et y1 sont le bas et le haut
        s = quad("rainure", [(x0, y0 + d - 0.003, zf), (x1, y0 + d - 0.003, zf), (x1, y0 + d - 0.003, y1), (x0, y0 + d - 0.003, y1)], BL)
    else:
        g = box("gabarit", (x0 + x1) / 2, (y0 + y1) / 2, zf - d, x1 - x0, y1 - y0, d + 0.06, M, 0)
        s = bleu and quad("rainure", [(x0, y0, zf - d + 0.003), (x1, y0, zf - d + 0.003), (x1, y1, zf - d + 0.003), (x0, y1, zf - d + 0.003)], BL)
    if s: CY[cle].append(place(s, T))
    return place(g, T)


# ---- Socle : dalle à rebord ; terrasse basse qui occupe l'arrière, alignée sur le rebord (un seul mur au dos) ;
# un escalier large et profond sur chacun des deux côtés avant, qui descend jusqu'au bord du socle.
# Le 27/12, socle seul réduit (605, planche revues/emprises-0302/socles-0305/02, option 1) : 3,9 cases au lieu de 4,7, l'aiguille à la même taille.
HB = 3.9 / 4.7 * 3.3  # demi-côté de la dalle
SL, PZ, PE, RB = 0.16, 0.76, 1.16, HB - 0.15  # dessus de la dalle, dessus de la terrasse, bord avant de la terrasse, demi-côté du rebord
OC = (-0.38, 0.38)  # aplomb de l'obélisque : décalé vers le coin arrière, comme dans la 2D, sans toucher le petit obélisque de ce coin
P0, P1, PT, TB = 1.84, 1.29, 0.85, 1.1  # côté du socle en bas et en haut, dessus du socle, côté de la tablette
PC_ = HB - 0.05 - P0 / 2  # centre des coins
# Le 28/12 (672, « donne l'impression que les parties latérales du socle flottent au dessus du sol ») : la dalle, mince plaque de 0,16,
# devient un soubassement deux fois plus haut (sol du jeu à z = -HS), prolongé sous le sol de FO : aux niveaux des bases, le sol le
# plus creusé du jeu (dunes de la lune) descend de 0,40 case sous le bord. Le reste du modèle ne change pas, porté HS plus haut.
HS, FO = 0.16, 0.42 / 0.712  # la fondation de FO (0,42 case) est enterrée par tools/meshy/fable.mjs (sunk)
base += [box("dalle", 0, 0, -HS - FO, 2 * HB, 2 * HB, SL + HS + FO, M, NB), box("rebord", 0, 0, SL, 2 * RB, 2 * RB, 0.06, M, NB),
         prism("terrasse", [(-RB, -PE), (PE, -PE), (PE, RB), (-RB, RB)], SL, PZ, M, NB)]
for a in (0, 90):
    base.append(place(stairs(f"escalier{a}", -(PC_ - P0 / 2), PC_ - P0 / 2, -RB, -PE, SL, PZ, 10, M, NB), rotz(a)))

# ---- Coins : socle tronconique, tablette, petit obélisque. Sur chaque face : une rainure bleue creusée au centre du socle,
# qui se poursuit sur son dessus, monte sur la tablette et la traverse ; une fente creusée sur le petit obélisque.
# Sans fond bleu (bleu=False) : ceux que le jeu n'a jamais montrés, à l'envers jusqu'au 27/12, absents aussi de la planche.
MZ, MH, MS0, MS1 = PT + 0.12, 2.2, 0.76, 0.26
ps = lambda z: -(P0 + (P1 - P0) * (z - SL) / (PT - SL)) / 2
ms = lambda z: -(MS0 + (MS1 - MS0) * (z - MZ) / MH) / 2
for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
    T = Matrix.Translation((sx * PC_, sy * PC_, 0))
    socle = place(loft("socle", rect(0, 0, P0, P0), SL, rect(0, 0, P1, P1), PT, M, NB), T)
    tab = place(box("tablette", 0, 0, PT, TB, TB, 0.12, M, NB), T)
    mini = place(loft("mini", rect(0, 0, MS0, MS0), MZ, rect(0, 0, MS1, MS1), MZ + MH, M, NB), T)
    base += [socle, tab, mini, place(loft("mini_pointe", rect(0, 0, MS1, MS1), MZ + MH, rect(0, 0, 0.02, 0.02), MZ + MH + 0.35, M, NB), T)]
    gs, gt, gm = [], [], []
    for j in range(4):
        R = T @ rotz(90 * j); w = 0.2
        gs.append(rainure(socle, "socles", ps, 0, w, SL + 0.1, 0, w, PT + 0.02, 0.045, R))
        gs.append(creux_plat("socles", -w / 2, w / 2, -P1 / 2 - 0.02, -TB / 2 + 0.02, PT, 0.045, R, bleu=False))
        gt.append(creux_plat("socles", -w / 2, w / 2, -TB / 2, PT + 0.14, PT - 0.02, 0.045, R, vertical=True))
        gt.append(creux_plat("socles", -w / 2, w / 2, -TB / 2 - 0.02, -MS0 / 2 + 0.02, PT + 0.12, 0.045, R))
        gm.append(rainure(mini, "angles", ms, 0, 0.19, MZ + 0.3, 0, 0.08, MZ + MH - 0.45, 0.04, R, (0.5, MZ + 0.38, MZ + 1.1), bleu=False))
    CUT += [(socle, gs), (tab, gt), (mini, gm)]

# ---- Obélisque en lévitation : fût large au pied et fin au sommet, pointe, une rainure creusée au centre de chaque face
# (fond bleu, éclairé en bas). Aux coins gauche et droit, un décrochement : le coin du fût s'épaissit et suit la pente des parois.
ZB, ZT_, S0, S1, ZP = 1.4, 8.95, 1.85, 0.58, 9.7
side = lambda z: S0 + (S1 - S0) * (z - ZB) / (ZT_ - ZB)
fut = loft("fut", rect(0, 0, S0, S0), ZB, rect(0, 0, S1, S1), ZT_, M, NB)
flo += [fut, loft("pointe", rect(0, 0, S1, S1), ZT_, rect(0, 0, 0.02, 0.02), ZP, M, NB)]
fy = lambda z: -side(z) / 2
CUT.append((fut, [rainure(fut, "fut", fy, 0, 0.32, ZB + 0.1, 0, 0.08, ZT_ - 0.35, 0.06, rotz(90 * j), (0.45, ZB + 0.18, ZB + 1.75)) for j in range(4)]))
ZS, W0, W1, OUT = 4.15, 0.62, 0.5, 0.15  # sommet du décrochement, côté en bas et en haut, saillie hors des parois
wz = lambda z: W0 + (W1 - W0) * (z - ZB) / (ZS - ZB)
for sg in (-1, 1):
    ctr = lambda z, w: side(z) / 2 + OUT - w / 2  # distance du centre du bloc aux axes : il dépasse de OUT de chaque paroi du coin
    c0, c1 = ctr(ZB, W0), ctr(ZS, W1)
    dec = loft(f"decrochement{sg}", rect(sg * c0, sg * c0, W0, W0), ZB, rect(sg * c1, sg * c1, W1, W1), ZS, M, NB)
    flo += [dec, loft(f"decrochement_tete{sg}", rect(sg * c1, sg * c1, W1, W1), ZS, rect(sg * (c1 - 0.1), sg * (c1 - 0.1), W1 - 0.22, W1 - 0.22), ZS + 0.22, M, NB)]
    gd = []
    for j in ((0, 3) if sg < 0 else (1, 2)):  # les deux parois extérieures du bloc : normales -y et -x à gauche, +x et +y à droite
        k = (1 if j in (0, 1) else -1) * sg  # signe de l'abscisse du centre du bloc dans le repère de la paroi
        za, zb = ZB + 0.25, ZS - 0.45
        gd.append(rainure(dec, "fut", lambda z: -side(z) / 2 - OUT, k * ctr(za, wz(za)), 0.17, za, k * ctr(zb, wz(zb)), 0.14, zb, 0.045, rotz(90 * j), (0.35, za + 0.1, zb - 0.25), bleu=False))
    CUT.append((dec, gd))
TO = Matrix.Translation((*OC, 0))
for q in flo + CY["fut"] + [g for c, gl in CUT if c in flo for g in gl]: place(q, TO)
# Creusement : chaque pièce de marbre perd le volume de ses gabarits.
gabarits = []
for cible, gl in CUT:
    for g in gl:  # un gabarit à la fois : réunis, ceux qui se chevauchent font disparaître la pièce
        gabarits.append(g); b = cible.modifiers.new("creux", "BOOLEAN"); b.operation = "DIFFERENCE"; b.solver = "EXACT"; b.object = g
group("base", base); group("float_obelisque", flo)
for g in gabarits: bpy.data.objects.remove(g)
for k, v in CY.items(): group(f"fx_cyan_{k}", v)

# ---- Halo sous l'obélisque : carré posé sur la terrasse, à l'aplomb du fût. Simple support pour l'effet du jeu, UV sur 0 à 1.
HM = glow("obelisque_halo", (0.35, 0.82, 1.0), 1.2)
me = bpy.data.meshes.new("fx_halo"); h = 0.95
me.from_pydata([(OC[0] + a * h, OC[1] + b * h, PZ + 0.01) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [], [[0, 1, 2, 3]])
uv = me.uv_layers.new(name="UVMap")
for l, t in zip(me.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): uv.data[l.index].uv = t
me.materials.append(HM); bpy.context.scene.collection.objects.link(bpy.data.objects.new("fx_halo", me))

for nm in ("base", "float_obelisque"):
    for p in bpy.data.objects[nm].data.polygons: p.use_smooth = False
    box_uv(bpy.data.objects[nm])
# Le chant du soubassement prend le marbre là où il est le plus calme, à un autre endroit pour chaque paire de côtés : ses taches s'y répondaient en miroir.
me = bpy.data.objects["base"].data
for p in me.polygons:
    if abs(p.normal.z) < 0.1 and min(me.vertices[i].co.z for i in p.vertices) < -HS:
        for li in p.loop_indices: me.uv_layers["UVMap"].data[li].uv.y += 0.76 if abs(p.normal.x) > 0.5 else 0.91
for k in CY: bbox_uv(bpy.data.objects[f"fx_cyan_{k}"])
RES = int(os.environ.get("RES", 1536)); T = (0, 0, 3.2)
shot(os.path.join(here, "rendus", "obelisque-face.png"), 45, T, 11.64, RES, 45, sun=2.4, amb=0.55)
shot(os.path.join(here, "rendus", "obelisque-dos.png"), 225, T, 11.64, RES, 45)
export(os.path.join(here, "obelisque.glb"))
tris = sum(len(q.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for q in o.data.polygons)
names = sorted(o.name for o in bpy.data.objects if o.type == "MESH")
print("TRIS", tris, "OBJETS", names)
assert names == ["base", "float_obelisque"] + sorted(f"fx_cyan_{k}" for k in CY) + ["fx_halo"], names
