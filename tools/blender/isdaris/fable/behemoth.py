# blender -b -P behemoth.py  →  behemoth.glb + rendus/behemoth-{face,34,dessus,dos}.png
# Béhémoth Isdaris (unité volante), d'après xcraft-revues/isdaris/behemoth/planche-behemoth-C-elaboree-v2.jpg (piste C
# « lentille lourde » v2) : une lentille de marbre de révolution, deux calottes pleines séparées par une gorge creusée
# tout autour ; au fond de la gorge la bande d'équipe et un fil cyan. Sur le dessus l'œil cyan dans une cuvette.
# v2 (vigie 07/12) : gorge large et profonde en bleu nuit, fil cyan émissif ; dôme haut bombé sur une calotte basse plus
# étroite ; cuvette de l'œil en marches lumineuses ; halo au sol plus large.
# V2=1 (défaut) : variante « œil et rayon » : iris en anneaux, un rayon vertical, une onde sur le dessus.
# Dessous : un cœur cyan au pôle et un halo au sol (la lueur qui éclaire le sol).
# Objets : base (les deux calottes), behemoth_bleu dans base, fx_cyan_gorge, fx_cyan_oeil, fx_cyan_dessous, fx_halo,
# et avec V2 : fx_cyan_iris, fx_cyan_onde, fx_rayon.
import os, sys, math
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
from kit import *

V2 = os.environ.get("V2", "1") == "1"
N = 48  # segments de révolution

reset()
M = marble_img("marbre-v2.jpg")
# La bande d'équipe : matière « team » en jeu (fable.mjs), assombrie par la couleur de sommet en bleu nuit (rouge sombre
# pour l'équipe rouge), comme sur la planche.
BL = flat("behemoth_bleu", (0.02, 0.05, 0.22), 0.35)
FIL = glow("behemoth_fil", (0.0, 0.62, 1.0), 1.4)      # le fil cyan au fond de la gorge
OEIL = glow("behemoth_oeil", (0.0, 0.66, 1.0), 3.5)    # l'œil et les marches de l'iris
FOND = flat("behemoth_fond", (0.01, 0.06, 0.16), 0.4, (0.02, 0.3, 0.6), 0.6)  # les parois de la cuvette, bleu sombre éclairé

R = 1.0            # rayon de la calotte du haut, au bord
RL = 0.97          # rayon de la calotte du bas, plus étroite (la lentille posée sur un bol)
RG = 0.93          # rayon au fond de la gorge
Z0 = 0.1           # bas de la coque
HB, HT = 0.40, 0.58  # hauteur des calottes du bas et du haut (le haut bombé)
G = 0.11           # demi-hauteur de la gorge
ZC = Z0 + HB + G   # milieu de la gorge
P = 2.0            # profil elliptique


def lathe(name, prof, mat, smooth_angle=35):
    """Solide de révolution : prof = [(r, z)] de haut en bas ; r=0 aux extrémités donne un pôle."""
    v, f, rings = [], [], []
    for r, z in prof:
        if r < 1e-6:
            rings.append([len(v)]); v.append((0, 0, z))
        else:
            rings.append(list(range(len(v), len(v) + N)))
            v += [(r * math.cos(2 * math.pi * i / N), r * math.sin(2 * math.pi * i / N), z) for i in range(N)]
    for a, b in zip(rings, rings[1:]):
        if len(a) == 1:
            f += [[a[0], b[(i + 1) % N], b[i]] for i in range(N)]
        elif len(b) == 1:
            f += [[a[i], a[(i + 1) % N], b[0]] for i in range(N)]
        else:
            f += [[a[i], a[(i + 1) % N], b[(i + 1) % N], b[i]] for i in range(N)]
    o = mesh(name, v, f, mat, 0)
    for p in o.data.polygons: p.use_smooth = True
    es = o.modifiers.new("arêtes", "EDGE_SPLIT"); es.split_angle = math.radians(smooth_angle)
    return o


def ell(rr, h, z_base, up, steps=18, r_in=0.0):
    """Quart d'ellipse de rayon rr et de hauteur h : du pôle (ou du rayon r_in) au bord, de haut en bas."""
    pts = []
    for i in range(steps + 1):
        t = i / steps
        r, dz = rr * math.sin(t * math.pi / 2), h * math.cos(t * math.pi / 2)
        if r < r_in: continue
        pts.append((r, z_base + dz if up else z_base - dz))
    return pts if up else pts[::-1]


# Calotte du haut, avec la cuvette de l'œil : des marches qui descendent vers le centre (l'iris en anneaux).
zt = ZC + G
RO = 0.27                      # rayon de la cuvette
top = ell(R, HT, zt, True, 20, r_in=RO + 0.02)
zl = top[0][1]                 # hauteur de la lèvre de la cuvette
MARCHES = [(RO, 0.0), (RO * 0.74, 0.035), (RO * 0.5, 0.07), (RO * 0.28, 0.1)]  # (rayon, profondeur) de chaque marche
# profil de la cuvette, du centre vers la lèvre : le fond, puis chaque contremarche et son palier
prof = [(0, zl - MARCHES[-1][1])]
for i in range(len(MARCHES) - 1, -1, -1):
    r0, d0 = MARCHES[i]
    if i < len(MARCHES) - 1: prof.append((r0, zl - MARCHES[i + 1][1]))
    prof.append((r0, zl - d0))
haut = prof + top
# sous la lèvre du haut : le plafond de la gorge, rentrant jusqu'au fond
haut += [(R - 0.01, zt - 0.008), (RG, zt - 0.008)]
# la paroi du fond de la gorge (la bande) et le plancher jusqu'à la lèvre du bas
gorge = [(RG, zt - 0.008), (RG, ZC - G + 0.008)]
bas = [(RG, ZC - G + 0.008), (RL - 0.01, ZC - G + 0.008)] + ell(RL, HB, ZC - G, False, 18)
corps = join("base", [lathe("haut", haut, M), lathe("bande", gorge, BL, 80), lathe("bas", bas, M)])
box_uv(corps, 1.6)
# Couleur de sommet : blanc partout, sombre sur la bande (la matière « team » en jeu la multiplie).
me = corps.data
col = me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
ib = [i for i, m in enumerate(me.materials) if m.name == "behemoth_bleu"][0]
for p in me.polygons:
    c = (0.16, 0.16, 0.16, 1) if p.material_index == ib else (1, 1, 1, 1)
    for li in p.loop_indices: col.data[li].color = c
me.color_attributes.active_color = col

# Le fil cyan au fond de la gorge.
fil = lathe("fx_cyan_gorge", [(RG + 0.008, ZC + 0.006), (RG + 0.008, ZC - 0.006)], FIL, 80); bbox_uv(fil)

# L'œil au fond de la cuvette, et sur chaque palier un anneau lumineux (l'iris).
zf = zl - MARCHES[-1][1]
oeil = lathe("fx_cyan_oeil", [(0, zf + 0.03), (MARCHES[-1][0] * 0.5, zf + 0.022), (MARCHES[-1][0] * 0.92, zf + 0.004)], OEIL, 80); bbox_uv(oeil)
attendus = ["base", "fx_cyan_gorge", "fx_cyan_oeil", "fx_cyan_dessous", "fx_halo"]
if V2:
    anneaux = []
    for i in range(1, len(MARCHES)):
        r0, d0 = MARCHES[i]; r1 = MARCHES[i - 1][0]
        z = zl - d0 + 0.003
        anneaux.append(lathe(f"iris{i}", [(r0 + 0.012, z), (r1 - 0.012, z)], OEIL, 80))
    iris = join("fx_cyan_iris", anneaux); bbox_uv(iris)
    # L'onde : un anneau fin posé sur le dôme.
    ro = 0.56
    zo_onde = zt + HT * math.sqrt(max(0.0, 1 - (ro / R) ** 2))
    onde = lathe("fx_cyan_onde", [(ro - 0.014, zo_onde + 0.008), (ro + 0.014, zo_onde + 0.004)], FIL, 80); bbox_uv(onde)
    # Le rayon vertical, depuis l'œil.
    RAY = glow("behemoth_rayon", (0.0, 0.7, 1.0), 3.5)
    rayon = lathe("fx_rayon", [(0.04, zf + 1.15), (0.05, zf + 0.02)], RAY, 80)
    rayon.modifiers.clear(); bbox_uv(rayon)
    attendus += ["fx_cyan_iris", "fx_cyan_onde", "fx_rayon"]

# Dessous : un cœur cyan au pôle bas, et le halo au sol.
coeur = lathe("fx_cyan_dessous", [(0.18, Z0 + 0.006), (0.09, Z0 - 0.008), (0, Z0 - 0.012)], OEIL, 80); bbox_uv(coeur)
HAL = glow("behemoth_sol", (0.3, 0.8, 1.0), 0.9)
HAL.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.3; HAL.blend_method = "BLEND"
disque("fx_halo", 0.9, 0.01, HAL, 32)

RES = int(os.environ.get("RES", 1200)); T = (0, 0, 1.0); W = 3.0
r = os.path.join(here, "rendus")
shot(os.path.join(r, "behemoth-face.png"), 0, (0, 0, 1.0), W, RES, 0, sun=2.6, amb=0.35)
shot(os.path.join(r, "behemoth-34.png"), 45, T, W, RES, 30, sun=2.6, amb=0.35)
shot(os.path.join(r, "behemoth-dessus.png"), 0, (0, 0, 1.0), W, RES, 89.9, sun=2.6, amb=0.35)
shot(os.path.join(r, "behemoth-dessous.png"), 30, T, W, RES, -25, sun=2.6, amb=0.6)
M.name = "behemoth_marbre"  # le jeu en atténue les veines (models.ts)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=os.path.join(here, "behemoth.glb"), export_format="GLB", export_apply=True, export_yup=True, export_vertex_color="ACTIVE")
tris = sum(len(q.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for q in o.data.polygons)
names = sorted(o.name for o in bpy.data.objects if o.type == "MESH")
print("TRIS", tris, "OBJETS", names)
assert names == sorted(attendus), (names, sorted(attendus))
