# blender -b -P transporteur.py  →  transporteur.glb + rendus/transporteur-*.png
# Transporteur Isdaris (point 412, mail d'Adrien du 20/12 : « s'inspirer de l'unité Devilfish des Tau »), d'après l'option 4 choisie
# par l'utilisateur le 22/12 (xcraft-revues/isdaris/points-2212/412/option-4.png, « Ce modèle me semble plus Isdaris ») : coque ovoïde
# de plaques de marbre qui se chevauchent, ventre bleu d'équipe à traits cyan, deux paires d'ailerons en flèche, deux réacteurs à
# l'arrière (bague bleue, chambre cyan : fx_reacteur, où sortiront les flammes blanches du Boost), un canon fin sous le nez.
# Il lévite : le ventre à 0,19 du sol, un halo cyan dessous. Nez vers -y (la façade), origine au sol sous le centre.
# Modèle du jeu : node tools/meshy/fable.mjs tools/blender/isdaris public/models transporteur, puis compress.sh.
import os, sys, math
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
from kit import *

reset()
M = marble_img("marbre-v2.jpg")
BL = flat("transporteur_bleu", (0.02, 0.2, 0.9), 0.35)
CY = glow("transporteur_lueur", (0.25, 0.85, 1.0), 2.2)
RE = glow("fx_reacteur_lueur", (0.05, 0.7, 1.0), 1.6)
HAL = glow("transporteur_halo", (0.3, 0.85, 1.0), 1.2); HAL.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.22; HAL.blend_method = "BLEND"
ZC = 0.35   # le pont : haut du ventre, pied des plaques


def anneaux(nom, rings, mat, caps=(True, True), smooth=True):
    """Maillage entre des anneaux de même nombre de points (listes de (x, y, z)), fermé ou non aux deux bouts."""
    n = len(rings[0]); vs = [p for r in rings for p in r]; fs = []
    for i in range(len(rings) - 1):
        fs += [[i * n + q, i * n + (q + 1) % n, (i + 1) * n + (q + 1) % n, (i + 1) * n + q] for q in range(n)]
    if caps[0]: fs.append(list(range(n))[::-1])
    if caps[1]: fs.append([(len(rings) - 1) * n + q for q in range(n)])
    o = mesh(nom, vs, fs, mat, 0)
    for p in o.data.polygons: p.use_smooth = smooth
    return o


def demi(y, w, h, k=14, z=ZC):
    """Demi-ellipse au-dessus du pont (la plaque), de x = +w à -w."""
    return [(w * math.cos(math.pi * q / k), y, z + h * math.sin(math.pi * q / k)) for q in range(k + 1)]


def cyl_y(nom, x, z, r, y0, y1, mat, n=16, caps=(True, True), r1=None):
    r1 = r if r1 is None else r1
    ring = lambda y, rr: [(x + rr * math.cos(2 * math.pi * q / n), y, z + rr * math.sin(2 * math.pi * q / n)) for q in range(n)]
    return anneaux(nom, [ring(y0, r), ring(y1, r1)], mat, caps)


W, H = 0.44, 0.42
Y0, YA, YB, YC, YD = -1.1, 0.12, 0.2, 0.46, 0.86      # nez, fin de la plaque avant, bande du milieu, arrière
nez = lambda y: math.sqrt(max(0.0, 1 - ((y - YA) / (Y0 - YA)) ** 2))
avant = [demi(Y0 + (YA - Y0) * i / 14, max(0.004, W * nez(Y0 + (YA - Y0) * i / 14) ** 0.55), max(0.004, H * nez(Y0 + (YA - Y0) * i / 14) ** 0.75)) for i in range(15)]
corps = [anneaux("plaque_avant", avant, M)]
corps.append(anneaux("plaque_milieu", [demi(y, W * 1.05, H * 1.08) for y in (YA - 0.06, YC)], M))
corps.append(anneaux("plaque_arriere", [demi(YC - 0.04, W * 0.98, H * 0.98), demi(YD, W * 0.72, H * 0.55)], M))
# le ventre bleu : un trapèze qui suit le plan de la coque, plus étroit en bas
def ventre(y):
    w = W * 0.97 * (nez(y) ** 0.55 if y < YA else 1.0 - 0.25 * max(0, y - YC) / (YD - YC))
    return [(w, y, ZC + 0.002), (-w, y, ZC + 0.002), (-w * 0.8, y, ZC - 0.15), (w * 0.8, y, ZC - 0.15)]
corps.append(anneaux("ventre", [ventre(Y0 + 0.12 + (YD - Y0 - 0.12) * i / 12) for i in range(13)], BL, smooth=False))
# ailerons en flèche : avant (petits) et arrière (grands), plats, légèrement relevés
def aileron(nom, y0, y1, l, s):
    xs = W * 0.95
    p = [(s * xs, y0, ZC + 0.02), (s * (xs + l), y0 + 0.24, ZC + 0.12), (s * (xs + l), y1 + 0.14, ZC + 0.12), (s * xs, y1, ZC + 0.02)]
    top = [(x, y, z + (0.09 if abs(x) < W else 0.04)) for x, y, z in p]
    return mesh(nom, p + top, [[0, 1, 2, 3][::-1 if s > 0 else 1], [4, 5, 6, 7][::1 if s > 0 else -1], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], M, 0.006)
for s in (-1, 1):
    corps += [aileron("aileron_av", -0.16, 0.1, 0.2, s), aileron("aileron_ar", 0.4, 0.72, 0.3, s)]
# réacteurs : fût de marbre, bague bleue, chambre cyan, chapeau de marbre
fx = []
for s in (-1, 1):
    x, z = s * 0.21, ZC + 0.3
    corps += [cyl_y("reacteur_fut", x, z, 0.13, 0.3, 0.62, M), cyl_y("reacteur_bague", x, z, 0.142, 0.62, 0.72, BL),
              cyl_y("reacteur_chapeau", x, z, 0.142, 0.96, 1.06, M)]
    fx.append(cyl_y("fx_reacteur", x, z, 0.12, 0.72, 0.96, RE))
# canon fin sous le nez, à gauche
corps.append(cyl_y("canon", -0.14, ZC - 0.07, 0.032, -1.22, -0.8, M, 10))
fx.append(cyl_y("fx_canon", -0.14, ZC - 0.07, 0.024, -1.235, -1.22, CY, 10))
b = group("base", corps); box_uv(b, 0.9)
# traits cyan : la ligne du dos de la plaque avant, les joints des plaques, des tirets sur le ventre
def ligne(nom, pts, w=0.014, h=0.006):
    rs = []
    for i, (x, y, z) in enumerate(pts):
        rs.append([(x - w, y, z), (x + w, y, z), (x + w, y, z + h), (x - w, y, z + h)])
    return anneaux(nom, rs, CY, smooth=False)
dos = [(-W * nez(y) ** 0.55 * math.cos(0.6 * math.pi), y, ZC + H * nez(y) ** 0.75 * math.sin(0.6 * math.pi) + 0.004) for y in [Y0 + 0.12 + (YA - Y0 - 0.14) * i / 12 for i in range(13)]]
lumiere = [ligne("trait_dos", dos)]
for y, k in ((YA - 0.06, 1.05 * 1.012), (YC - 0.04, 0.98 * 1.012)):
    lumiere.append(anneaux("trait_joint", [demi(y - 0.01, W * k, H * k * 1.02 + 0.004), demi(y + 0.01, W * k, H * k * 1.02 + 0.004)], CY, (False, False)))
for s in (-1, 1):
    for y0 in (-0.55, 0.0, 0.5):
        lumiere.append(box("trait_ventre", s * (W * 0.885 + 0.004), y0, ZC - 0.07, 0.008, 0.22, 0.02, CY, 0))
    lumiere.append(box("trait_aileron", s * (W + 0.16), 0.62, ZC + 0.158, 0.02, 0.22, 0.006, CY, 0))
l = group("lueur_traits", lumiere); bbox_uv(l)
for o in fx: bbox_uv(o)
h = disque("fx_halo", 0.55, 0.01, HAL, 24); h.scale = (1, 1.9, 1); bpy.context.view_layer.objects.active = h; h.select_set(True); bpy.ops.object.transform_apply(scale=True)

RES = int(os.environ.get("RES", 1600)); R = lambda n: os.path.join(here, "rendus", f"transporteur-{n}.png")
T = (0, -0.05, 0.4)
shot(R("34"), -40, T, 2.9, RES, 30, sun=2.4, amb=0.45)
shot(R("34b"), 40, T, 2.9, RES, 30, sun=2.4, amb=0.45)
shot(R("profil"), 90, T, 2.9, RES, 5, sun=2.4, amb=0.45)
shot(R("dessus"), 0, T, 2.9, RES, 89.9, sun=2.4, amb=0.45)
export(os.path.join(here, "transporteur.glb"))
tris = sum(len(q.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for q in o.data.polygons)
print("TRIS", tris, "OBJETS", sorted(o.name for o in bpy.data.objects if o.type == "MESH"))
assert tris < 4000, tris
