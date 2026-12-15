# blender -b -P emetteur.py  →  emetteur.glb + rendus/emetteur-face.png, emetteur-dos.png
# Émetteur Isdaris d'après 3d/src/emetteur.png, vu comme la 2D : 45° d'azimut, 30° d'élévation, 146 px par unité (calé avec superpose.py). La caméra regarde
# le coin (+x, -y) : la plaque bleue au logo est sur ce pan en diagonale, les grandes faces de marbre sont face aux axes.
# Corps commun à trois bâtiments :
#   VARIANTE=deflecteur      même socle ; fût à pans courts devant de hautes coques cintrées, quatre voiles translucides fx_voile_* autour ;
#   VARIANTE=pylonesanglant  même socle ; fût plus large, matières emetteur_bleu et emetteur_lueur passées au rouge, plus le rayon fx_rayon.
import os, sys, math
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
from kit import *

VAR = os.environ.get("VARIANTE", "emetteur")
ROUGE = VAR == "pylonesanglant"; DEF = VAR == "deflecteur"
reset()
M = marble_img(os.environ.get("MARBRE", "marbre-v2.jpg"))  # essai du marbre v2, sur l'Émetteur seulement
BL = flat("emetteur_bleu", (0.3, 0.02, 0.03) if ROUGE else (0.04, 0.12, 0.34), 0.4)   # panneaux sombres : bleu, ou rouge sombre
CYM = glow("emetteur_lueur", (1.0, 0.04, 0.03) if ROUGE else (0.25, 0.85, 1.0), 1.6)   # lueur : cyan, ou rouge
NB = 0
base, flo = [], []
CY = {k: [] for k in ("coeur", "runes")}  # tout ce qui luit, en objets séparés fx_cyan_*
quad = lambda name, pts, mat: mesh(name, pts, [list(range(len(pts)))], mat, 0)
octo = lambda ap: ngon(0, 0, ap / math.cos(math.pi / 8), 8)  # octogone : pans face aux axes et aux diagonales
coin = lambda k: rotz(45 + 90 * k)  # pans en diagonale : 0 avant (vers la caméra), 1 droit, 2 arrière, 3 gauche

# ---- Socle octogonal à gradins : dalle, plinthe, corps en tronc de pyramide (ses pans face aux axes sont les grandes faces de marbre),
# chapeau, anneau bleu et margelle. Devant et derrière (pans en diagonale) : une longue rampe, plaque bleue au signe lumineux entre deux
# pilastres, chacun sur son pied. À gauche et à droite : un bloc de marbre aligné sur le socle, plus haut que lui, sur un pied carré.
Z0, Z1, Z2 = 0.14, 0.6, 0.7
base += [prism("dalle", octo(1.9), 0, Z0, M, NB), prism("plinthe", octo(1.8), Z0, 0.26, M, NB), loft("corps", octo(1.7), 0.26, octo(1.15), Z1, M, NB),
         loft("chapeau", octo(1.15), Z1, octo(1.0), Z2, M, NB), prism("plaque_bleue", octo(0.95), Z2, Z2 + 0.03, BL, NB), prism("margelle", octo(0.64), Z2, Z2 + 0.1, M, NB)]
YA, YH, ZH, YT_ = -2.45, -1.45, 0.7, -0.9  # plaque : devant au sol, haut de la rampe, hauteur de la rampe, fond du replat
yp = lambda z: YA + (YH - YA) * z / ZH
for k in (0, 2):
    R = coin(k)
    parts = [loft("plaque", [(-0.28, YA), (0.28, YA), (0.28, -1.2), (-0.28, -1.2)], 0, [(-0.28, YH), (0.28, YH), (0.28, YT_), (-0.28, YT_)], [ZH, ZH, Z2 + 0.04, Z2 + 0.04], BL, NB)]
    for sx in (-1, 1):  # pilastres de biais : leur flanc extérieur part à 45°, parallèle à la grande face voisine du socle, et s'achève en chanfrein
        P = lambda yf, a, b, yb: [(sx * 0.28, yf), (sx * (0.28 + a), yf), (sx * (0.28 + a + b), yf + b), (sx * (0.28 + a + b), yb), (sx * 0.28, yb)]
        parts.append(prism("pied", P(-2.47, 0.28, 0.26, -1.9), 0, 0.16, M, NB))
        parts.append(loft("pilastre", P(-2.32, 0.2, 0.24, -1.2), 0.16, P(YH - 0.03, 0.15, 0.18, -1.0), [0.74, 0.74, 0.77, 0.79, 0.79], M, NB))
    for q in parts: base.append(place(q, R))
    za, zb, e = 0.12, 0.58, 0.01; zj = za + 0.4 * (zb - za)  # signe : trait vertical, deux courtes branches qui montent d'un point bas
    seg = [((-0.022, za), (0.022, za), (0.022, zb), (-0.022, zb))] + [((0, zj - 0.02), (0, zj + 0.02), (sg * 0.1, zj + 0.06), (sg * 0.1, zj + 0.035)) for sg in (-1, 1)]
    for q in seg: CY["runes"].append(place(quad("signe", [(x, yp(z) - e * 0.5, z + e) for x, z in q], CYM), R))
for sg in (-1, 1):  # coins gauche (-x, -y) et droit (+x, +y) : pied carré, bloc en tronc de pyramide, petite languette bleue au coin extérieur
    DC = 1.86 * math.sqrt(2)  # le coin extérieur du pied est coupé en biais : c'est la languette bleue, plaquée dessus, qui marque l'angle
    pied = [(0.41, 0.41), (1.55, 0.41), (1.55, DC - 1.55), (DC - 1.55, 1.55), (0.41, 1.55)]
    base += [prism("pied_lateral", [(sg * x, sg * y) for x, y in pied], 0, 0.16, M, NB),
             loft("bloc_lateral", rect(sg * 1.0, sg * 1.0, 0.94, 0.94), 0.16, rect(sg * 0.95, sg * 0.95, 0.62, 0.62), 0.86, M, NB),
             place(loft("languette", rect(0, -1.98, 0.66, 0.26), 0.0, rect(0, -1.86, 0.5, 0.12), 0.4, BL, NB), coin(3 if sg < 0 else 1))]

# ---- Fût en lévitation, au-dessus du socle : un noyau bleu carré, et sur chacune de ses quatre faces un pan de marbre épais, à section
# rectangulaire, face extérieure chanfreinée, plus étroit au sommet. Aux coins, le noyau reste visible en retrait.
ZB, ZC, ZT, TH, CP = 1.1, 0.45, 4.85 if ROUGE else 4.75, 0.24, 0.1  # bas des pans (vide de 0,3 au-dessus de la margelle), chanfrein du pied, haut, épaisseur, chanfrein
lin = lambda a, b: (lambda z: a + (b - a) * (z - ZB - ZC) / (ZT - ZB - ZC))
ho, wd = lin(1.05, 0.62), lin(0.6, 0.26)
if ROUGE: ho, wd = lin(1.07, 0.82), lin(0.7, 0.41)  # Pylône sanglant : fût plus large, surtout au sommet
if DEF: wd = lin(0.4, 0.2)  # Déflecteur : pans étroits et courts, devant les coques
ZTP = 4.0 if DEF else ZT  # haut des pans
# face extérieure des pans (distance à l'axe), demi-largeur des pans
# Les pans sont assez minces et étroits pour ne jamais se toucher : entre deux voisins, une fente en diagonale laisse voir le noyau.
pan = lambda h, w: [(-w + CP, -h), (w - CP, -h), (w, -h + CP), (w, -h + TH), (-w, -h + TH), (-w, -h + CP)]
cote = lambda k: 1 if k % 2 == 0 else -1  # côté de la face tourné vers la fente éclairée (coin avant ou arrière)
for k in range(4):
    dx = cote(k) * 0.08 if DEF else 0  # Déflecteur : le pan est décalé vers la fente éclairée, il cache ce bord de la coque
    px = lambda h, w, d=dx: [(x + d, y) for x, y in pan(h, w)]
    flo.append(place(loft("pan_pied", px(0.72, 0.3 if DEF else 0.4), ZB, px(ho(ZB + ZC), wd(ZB + ZC)), ZB + ZC, M, NB), rotz(90 * k)))
    flo.append(place(loft("pan", px(ho(ZB + ZC), wd(ZB + ZC)), ZB + ZC, px(ho(ZTP), wd(ZTP), dx * 0.6), ZTP, M, NB), rotz(90 * k)))
    if DEF: flo.append(place(loft("pan_pointe", px(ho(ZTP), wd(ZTP), dx * 0.6), ZTP, px(ho(ZTP) - 0.1, wd(ZTP) - 0.08, dx * 0.6), ZTP + 0.16, M, NB), rotz(90 * k)))
hc = lambda z: ho(z) - (0.32 if DEF else 0.2); za, zb = ZB + 0.2, ZT - (0.45 if ROUGE else 0.22); CHN = 0.1  # noyau : demi-côté, bas, haut, chanfrein de ses arêtes
flo.append(loft("noyau", rect(0, 0, 2 * hc(za), 2 * hc(za), CHN), za, rect(0, 0, 2 * hc(zb), 2 * hc(zb), CHN), zb, BL, NB))
# Chaque pan est fait de deux couches : la pierre devant, et derrière elle une couche bleue un peu en retrait, qui dépasse de chaque côté.
# Aux deux tiers de la hauteur, la couche bleue fait un décroché vers l'intérieur : large en bas, mince en haut. Ce n'est pas une pièce ajoutée.
E0, E1 = (0.07, 0.03) if ROUGE else (0.17, 0.05)  # débord de la couche de chaque côté : en bas, en haut. Pylône : mince, la fente reste ouverte
ZN, ZTB = ZB + 0.64 * (ZT - ZB), ZT - 0.3; RET, EPB = 0.09, 0.13  # hauteur du décroché, haut de la couche bleue, retrait derrière la pierre, épaisseur
bleu = lambda z, e: [(-wd(z) - e, -ho(z) + RET), (wd(z) + e, -ho(z) + RET), (wd(z) + e, -ho(z) + RET + EPB), (-wd(z) - e, -ho(z) + RET + EPB)]
for k in range(0 if DEF else 4):
    for (z0, e0, z1, e1) in ((ZB + ZC + 0.12, E0, ZN, E0), (ZN, E0, ZN + 0.13, E1), (ZN + 0.13, E1, ZTB, E1)):
        flo.append(place(loft("couche_bleue", bleu(z0, e0), z0, bleu(z1, e1), z1, BL, NB), rotz(90 * k)))


def dalle(name, contour, yf, t, mat):
    """Dalle dressée : contour (x, z) vu de face, dans le sens inverse des aiguilles ; face avant en y = yf(z), épaisseur t vers l'axe."""
    n = len(contour); v = [(x, yf(z), z) for x, z in contour] + [(x, yf(z) + t, z) for x, z in contour]
    return mesh(name, v, [list(range(n)), list(range(2 * n - 1, n - 1, -1))] + [[i, n + i, n + (i + 1) % n, (i + 1) % n] for i in range(n)], mat, 0)


if DEF:  # derrière chaque pan, une coque de marbre plus large et plus haute, au sommet cintré ; sa moitié basse est bordée de bleu, avec un décroché.
    ws = lambda z: ho(z) - 0.33; ZS0, ZN, ZTS = ZB + 0.15, 2.9, 4.7; zc = ZTS - 0.45
    def demi(e):  # demi-contour droit de la coque, rétréci de e dans la moitié basse (là où le bord bleu se montre)
        d = [(ws(ZS0 + 0.3) - e - 0.2, ZS0), (ws(ZS0 + 0.3) - e, ZS0 + 0.3), (ws(ZN) - e, ZN), (ws(ZN + 0.13), ZN + 0.13)]
        return d + [(ws(zc) * math.cos(math.radians(t)), zc + 0.45 * math.sin(math.radians(t))) for t in range(0, 90, 15)] + [(0, ZTS)]
    miroir = lambda d: [(-x, z) for x, z in reversed(d[:-1])]
    bord = [(ws(ZS0 + 0.3) - 0.21, ZS0 + 0.02), (ws(ZS0 + 0.3) - 0.01, ZS0 + 0.3), (ws(ZN + 0.1) - 0.01, ZN + 0.1)]; bord += [(-x, z) for x, z in reversed(bord)]
    for k in range(4):  # le bord bleu ne se montre que du côté opposé à la fente éclairée
        ed, eg = (0, 0.14) if cote(k) > 0 else (0.14, 0)
        flo.append(place(dalle("coque", demi(ed) + miroir(demi(eg)), lambda z: -(ho(z) - 0.1), 0.16, M), rotz(90 * k)))
        flo.append(place(dalle("coque_bord", bord, lambda z: -(ho(z) - 0.12), 0.13, BL), rotz(90 * k)))
# ---- Cœur lumineux (fx_cyan_coeur) : colonne visible dans le vide entre le socle et le fût, ligne sur l'arête avant et arrière du noyau, œil au sommet.
rc = lambda z: (wd(z) + E0 + ho(z) - RET) / math.sqrt(2) - 0.03
if DEF: rc = lambda z: hc(z) * math.sqrt(2) - CHN / math.sqrt(2) + 0.012  # Déflecteur : sur l'arête coupée du noyau, dans la fente entre deux coques
# la ligne passe juste derrière les bords des couches bleues, dans le canal
CY["coeur"] += [prism("colonne", octo(0.3), Z2 + 0.1, za + 0.02, CYM, 0), prism("oeil", ngon(0, 0, 0.22, 8), zb, zb + 0.01, CYM, 0)]
for k in (0, 2):
    z0, z1 = ZB + ZC, zb - 0.05
    lw = 0.045 if DEF else 0.065
    CY["coeur"].append(place(quad("ligne", [(-lw, -rc(z0), z0), (lw, -rc(z0), z0), (lw, -rc(z1), z1), (-lw, -rc(z1), z1)], CYM), coin(k)))
group("base", base); group("float_fut", flo)
for k, v in CY.items(): group(f"fx_cyan_{k}", v)
# ---- Halo sous le fût : anneau posé sur la margelle du socle, 0,015 au-dessus d'elle pour rester visible. UV sur 0 à 1.
HM = glow("emetteur_halo", (1.0, 0.2, 0.15) if ROUGE else (0.35, 0.9, 1.0), 1.3); RH = 0.6; hv = [(x, y, Z2 + 0.115) for x, y in octo(RH)] + [(0, 0, Z2 + 0.115)]
me = bpy.data.meshes.new("fx_halo"); me.from_pydata(hv, [], [[i, (i + 1) % 8, 8] for i in range(8)]); uvl = me.uv_layers.new(name="UVMap")
for l in me.loops:
    c = me.vertices[l.vertex_index].co; uvl.data[l.index].uv = (0.5 + c.x / (2.2 * RH), 0.5 + c.y / (2.2 * RH))
me.materials.append(HM); bpy.context.scene.collection.objects.link(bpy.data.objects.new("fx_halo", me))
extra = ["fx_halo"]


def uv01(me, f):
    uv = me.uv_layers.new(name="UVMap")
    for l in me.loops: uv.data[l.index].uv = f(me.vertices[l.vertex_index].co)


if DEF:  # quatre voiles à peine cintrés autour du fût, un devant chaque face, plus hauts que lui, coins du haut arrondis.
    # UV : u le long du voile, v en hauteur. Matière translucide à remplacer en jeu (glyphes défilants).
    VM = glow("deflecteur_voile", (0.6, 0.9, 1.0), 0.25); VM.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.22
    VM.blend_method = "BLEND"; VM.use_backface_culling = False
    RV, ZV0, ZV1, N, A, CO = 1.55, 1.3, 5.0, 12, math.radians(62), 0.3; HV = ZV1 - ZV0
    haut = lambda i: ZV1 - 0.6 * (1 - math.sqrt(max(0, 1 - max(0, (abs(2 * i / N - 1) - (1 - CO)) / CO) ** 2)))
    for k in range(4):
        a0 = -math.pi / 2 + k * math.pi / 2 - A / 2; me = bpy.data.meshes.new(f"fx_voile_{k}")
        me.from_pydata([(RV * math.cos(a0 + A * i / N), RV * math.sin(a0 + A * i / N), z(i)) for z in (lambda i: ZV0, haut) for i in range(N + 1)], [],
                       [[i, i + 1, N + 2 + i, N + 1 + i] for i in range(N)])
        uv01(me, lambda c, a0=a0: (((math.atan2(c.y, c.x) - a0) % (2 * math.pi)) / A, (c.z - ZV0) / HV))
        me.materials.append(VM); bpy.context.scene.collection.objects.link(bpy.data.objects.new(f"fx_voile_{k}", me)); extra.append(f"fx_voile_{k}")
if ROUGE:  # rayon vertical au-dessus du fût
    r = prism("fx_rayon", ngon(0, 0, 0.05, 8), ZT - 0.2, ZT + 3.0, CYM, 0); bbox_uv(r); extra.append("fx_rayon")

for nm in ("base", "float_fut"): box_uv(bpy.data.objects[nm])
for k in CY: bbox_uv(bpy.data.objects[f"fx_cyan_{k}"])
RES = int(os.environ.get("RES", 1536)); T = (0, 0, 1.82); EL = float(os.environ.get("EL", 30))
shot(os.path.join(here, "rendus", f"{VAR}-face.png"), 45, T, 7.0, RES, EL, sun=1.9, amb=0.36)
shot(os.path.join(here, "rendus", f"{VAR}-dos.png"), 225, T, 7.0, RES, EL)
export(os.path.join(here, f"{VAR}.glb"))
tris = sum(len(q.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for q in o.data.polygons)
names = sorted(o.name for o in bpy.data.objects if o.type == "MESH")
print("TRIS", tris, "OBJETS", names)
assert names == sorted(["base", "float_fut"] + [f"fx_cyan_{k}" for k in CY] + extra), names
