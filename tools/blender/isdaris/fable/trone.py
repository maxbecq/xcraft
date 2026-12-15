# blender -b -P trone.py  →  trone.glb + rendus/trone-face.png, trone-dos.png
# Trône Isdaris d'après 3d/src/trone.png. Repère de construction : x largeur, y profondeur (façade vers -y), z haut ; le socle carré y est posé
# en losange, coin avant vers la caméra. Tout est tourné de 45° à la fin : socle aligné sur les axes dans le glb, comme la version de la DA.
import os, sys, math
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
from kit import *

reset()
M = marble_img()  # texture partagée textures/marbre.jpg, UV posés à la fin par box_uv
B = flat("bleu", (0.03, 0.09, 0.27), 0.4)
G = glow("trone_lueur", (0.15, 0.75, 1.0), 1.6)
NB = 0  # pas de biseau
D = rotz(45)
ZT = 0.55  # dessus du socle
C = (0.0, 1.18)  # centre du dais et de la couronne
AP, HA = 1.77, 0.85  # apothème et hauteur du grand gradin octogonal
octo = lambda ap, c=C: ngon(c[0], c[1], ap / math.cos(math.pi / 8), 8)  # octogone, un pan face à la caméra
base = []
add = base.append
# Tout ce qui est cyan va dans des objets séparés fx_cyan_*, pour que le jeu y fasse pulser la lueur (une seule matière émissive, trone_lueur).
CY = {k: [] for k in ("socle", "dais", "escalier", "cercle", "obelisques", "cone")}


def ring(name, po, pi_, z0, z1, mat):
    """Couronne entre deux polygones de même nombre de sommets : dessus, paroi intérieure, paroi extérieure."""
    n = len(po); v = [(x, y, z) for z in (z0, z1) for p in (po, pi_) for x, y in p]; f = []
    for i in range(n):
        j = (i + 1) % n
        f += [[2 * n + i, 2 * n + j, 3 * n + j, 3 * n + i], [i, j, 2 * n + j, 2 * n + i], [n + i, n + j, 3 * n + j, 3 * n + i]]
    return mesh(name, v, f, mat, NB)


def annulus(name, c, r0, r1, z, mat, n=32):
    v = [(c[0] + r * math.cos(2 * math.pi * i / n), c[1] + r * math.sin(2 * math.pi * i / n), z) for r in (r0, r1) for i in range(n)]
    return mesh(name, v, [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)], mat, 0)


def quad(name, pts, mat):
    return mesh(name, pts, [[0, 1, 2, 3][:len(pts)]], mat, 0)


# ---- Socle : plinthe bleue, dalle de marbre en retrait, blocs de marbre aux coins et près du coin avant, filets lumineux sur le rebord.
S = 6.4
sq = lambda name, cx, cy, w, d, z0, h, mat, ch=0.0: place(box(name, cx, cy, z0, w, d, h, mat, NB, ch), D)  # repère du carré : coin avant = (-,-)
add(sq("plinthe", 0, 0, S, S, 0.0, 0.35, B, 0.45))
add(sq("dalle", 0, 0, S - 0.3, S - 0.3, 0.35, ZT - 0.35, M, 0.35))
for su, sv in ((1, -1), (-1, 1), (1, 1)):
    add(sq(f"coin{su}{sv}", su * 2.55, sv * 2.55, 1.4, 1.4, 0.0, 0.62, M))
add(sq("bloc_avant_g", -2.95, -1.55, 0.6, 1.3, 0.0, 0.62, M)); add(sq("bloc_avant_d", -1.55, -2.95, 1.3, 0.6, 0.0, 0.62, M))
add(sq("plaque_avant", -2.92, -2.92, 0.55, 0.55, ZT, 0.07, M, 0.12))
for k, (cx, cy, w, d) in enumerate(((-3.125, 0.5, 0.06, 2.0), (0.5, -3.125, 2.0, 0.06), (3.125, 0, 0.06, 2.4), (0, 3.125, 2.4, 0.06))):
    CY["socle"].append(sq(f"filet{k}", cx, cy, w, d, 0.35, 0.02, G))

# ---- Dais : grand gradin octogonal à bandeau bleu et parapet, marche bleue, petit gradin, disque lumineux, édicule de la porte.
add(prism("gradin", octo(AP), ZT, ZT + HA, M, NB))
add(prism("gradin_bande", octo(AP + 0.02), ZT + 0.42, ZT + 0.72, B, NB))
add(ring("parapet", octo(AP), octo(AP - 0.3), ZT + HA, ZT + HA + 0.12, M))
add(prism("marche_bleue", octo(1.05), ZT + HA, ZT + HA + 0.1, B, NB))
TOP = ZT + HA + 0.6
add(prism("petit_gradin", octo(0.77), ZT + HA, TOP, M, NB))
add(prism("creux", octo(0.5), TOP, TOP + 0.02, B, NB))
CY["dais"].append(prism("disque", ngon(*C, 0.3, 16), TOP + 0.02, TOP + 0.035, G, 0))
py = C[1] - 0.77 - 0.15
add(loft("edicule", rect(0, py, 0.95, 0.4), ZT + HA, rect(0, py + 0.05, 0.7, 0.3), ZT + HA + 0.5, M, NB))
add(quad("porte", [(-0.3, py - 0.205, ZT + HA + 0.02), (0.3, py - 0.205, ZT + HA + 0.02), (0.24, py - 0.125, ZT + HA + 0.4), (-0.24, py - 0.125, ZT + HA + 0.4)], B))

# ---- Escalier central : marches bleues, en trapèze (plus large à la base), entre deux joues de marbre qui suivent l'évasement.
YB, YT, WT, WB, N = -1.5, C[1] - AP, 1.0, 1.3, 8
wd = lambda y: WB + (WT - WB) * (y - YB) / (YT - YB)
for i in range(N):
    ya = YB + (YT - YB) * i / N
    add(prism(f"marche{i}", [(-wd(ya) / 2, ya), (wd(ya) / 2, ya), (WT / 2, YT), (-WT / 2, YT)], ZT, ZT + HA * (i + 1) / N, B, NB))
for sx in (-1, 1):
    ya, yb = YB + 0.12, YT + 0.15
    p = [(sx * wd(ya) / 2, ya), (sx * (wd(ya) / 2 + 0.4), ya), (sx * (wd(yb) / 2 + 0.4), yb), (sx * wd(yb) / 2, yb)]
    add(loft(f"joue{sx}", p, ZT, p, [ZT + 0.85, ZT + 0.85, ZT + HA + 0.2, ZT + HA + 0.2], M, NB))

# ---- Escaliers latéraux : perpendiculaires aux pans avant en diagonale du gradin, ils descendent en diagonale de part et d'autre de l'escalier central.
L, WS, HS = 1.25, 0.95, 0.55  # ils arrivent sous le bandeau bleu du gradin
for sx in (-1, 1):
    n_, t_ = (sx * math.sqrt(0.5), -math.sqrt(0.5)), (sx * math.sqrt(0.5), math.sqrt(0.5))  # normale du pan, tangente vers l'extérieur
    top = (C[0] + AP * n_[0] + 0.3 * t_[0], C[1] + AP * n_[1] + 0.3 * t_[1])
    parts = [stairs(f"esc_lat{sx}", -WS / 2, WS / 2, -L, 0.0, ZT, ZT + HS, 7, M, NB)]
    for ex in (-1, 1):
        x0, x1 = sorted((ex * WS / 2, ex * (WS / 2 + 0.16))); p = [(x0, -L - 0.1), (x1, -L - 0.1), (x1, 0.0), (x0, 0.0)]
        parts.append(loft(f"limon{sx}{ex}", p, ZT, p, [ZT + 0.2, ZT + 0.2, ZT + HS + 0.2, ZT + HS + 0.2], M, NB))
    for q in parts: add(place(q, Matrix.Translation((*top, 0)) @ rotz(sx * 45)))

# ---- Pylônes : de part et d'autre du dais, un peu en arrière, tournés vers son centre (panneau bleu sur la face intérieure), penchés vers lui.
PHI, PR, PH = 110, 2.1, 1.35
for sx in (-1, 1):
    a = math.radians(PHI); pos = (sx * PR * math.sin(a), C[1] - PR * math.cos(a)); z0 = ZT + 0.3
    yi = lambda z: -0.35 - 0.075 * (z - z0) / PH - 0.006  # face intérieure
    parts = [box("pyl_socle", 0, 0, ZT, 1.2, 1.0, 0.3, M, NB), box("pyl_plinthe", 0, 0, ZT, 1.26, 1.06, 0.14, B, NB),
             loft("pylone", rect(0, 0, 0.9, 0.7), z0, rect(0, -0.15, 0.8, 0.55), [z0 + PH, z0 + PH, z0 + PH + 0.25, z0 + PH + 0.25], M, NB),
             quad("pyl_panneau", [(-0.31, yi(z0 + 0.2), z0 + 0.2), (0.31, yi(z0 + 0.2), z0 + 0.2), (0.28, yi(z0 + PH - 0.2), z0 + PH - 0.2), (-0.28, yi(z0 + PH - 0.25), z0 + PH - 0.25)], B)]
    for q in parts: add(place(q, Matrix.Translation((*pos, 0)) @ rotz(-sx * (180 - PHI))))

# ---- Obélisques des coins gauche et droit : socle, dé bleu, tablette, fût effilé à pointe, panneau bleu et trait lumineux à flèche sur chaque face.
for sx in (-1, 1):
    z = 0.62
    parts = [box("ob_socle", 0, 0, z, 1.25, 1.25, 0.2, M, NB), box("ob_de", 0, 0, z + 0.2, 1.0, 1.0, 0.3, B, NB), box("ob_tablette", 0, 0, z + 0.5, 0.85, 0.85, 0.1, M, NB),
             loft("ob_fut", rect(0, 0, 0.6, 0.6), z + 0.6, rect(0, 0, 0.36, 0.36), z + 2.3, M, NB),
             loft("ob_pointe", rect(0, 0, 0.36, 0.36), z + 2.3, rect(0, 0, 0.02, 0.02), z + 2.52, M, NB)]
    fy = lambda zz, e: -0.3 + 0.12 * (zz - z - 0.6) / 1.7 - e
    for k in range(4):  # panneau bleu à sommet en pointe sur chaque face ; signe lumineux de la 2D sur les deux faces tournées vers l'extérieur
        za, zb = z + 0.63, z + 1.72; e = 0.004
        pan = mesh("ob_pan", [(-0.15, fy(za, e), za), (0.15, fy(za, e), za), (0.115, fy(zb, e), zb), (0, fy(zb + 0.12, e), zb + 0.12), (-0.115, fy(zb, e), zb)], [[0, 1, 2, 3, 4]], B, 0)
        parts.append(place(pan, rotz(90 * k)))
        if k not in ((0, 1) if sx > 0 else (2, 3)): continue
        za, zb, e = z + 0.78, z + 1.66, 0.008; zj = za + 0.17 * (zb - za)  # trait vertical ; deux courtes branches montent d'un point bas : pas une flèche
        seg = [((-0.014, za), (0.014, za), (0.014, zb), (-0.014, zb))]
        seg += [((0, zj - 0.02), (0, zj + 0.02), (sg * 0.062, zj + 0.105), (sg * 0.062, zj + 0.065)) for sg in (-1, 1)]
        for q in seg: CY["obelisques"].append(place(quad("ob_signe", [(x, fy(zz, e), zz) for x, zz in q], G), Matrix.Translation((sx * 3.55, 0, 0)) @ D @ rotz(90 * k)))
    for q in parts: add(place(q, Matrix.Translation((sx * 3.55, 0, 0)) @ D))
group("base", base)

# ---- Parvis (fx_cyan_cercle) : deux anneaux lumineux fermés, plus petits que dans la 2D pour tenir entre l'escalier et les blocs du bord, qui dépassent du sol et les coupaient ;
# trait vers l'escalier et vers le coin avant.
PC, zf = (0, -2.4), ZT + 0.006
CY["cercle"] += [annulus("cercle", PC, 0.3, 0.37, zf, G), annulus("cercle2", PC, 0.57, 0.62, zf, G), prism("cercle_coeur", ngon(*PC, 0.1, 12), ZT, zf, G, 0)]
for ya, yb in ((PC[1] + 0.37, YB), (PC[1] - 1.3, PC[1] - 0.37)):  # le premier trait rejoint le pied de l'escalier
    CY["cercle"].append(quad("trait_parvis", [(-0.03, ya, zf), (0.03, ya, zf), (0.03, yb, zf), (-0.03, yb, zf)], G))
# Bande de l'escalier central : elle suit chaque marche, contremarche puis giron, du sol jusqu'en haut, sans interruption.
dy, dz, e = (YT - YB) / N, HA / N, 0.006
for i in range(N):
    ya, z0, z1 = YB + dy * i, ZT + dz * i, ZT + dz * (i + 1)
    CY["escalier"].append(quad(f"bande_contremarche{i}", [(-0.03, ya - e, z0), (0.03, ya - e, z0), (0.03, ya - e, z1 + e), (-0.03, ya - e, z1 + e)], G))
    CY["escalier"].append(quad(f"bande_giron{i}", [(-0.03, ya - e, z1 + e), (0.03, ya - e, z1 + e), (0.03, ya + dy, z1 + e), (-0.03, ya + dy, z1 + e)], G))

# ---- Couronne en lévitation : cône tronqué étroit et élancé. Noyau bleu octogonal, un pilier de marbre par pan (le bleu reste visible entre eux) :
# les piliers gardent leur largeur alors que le noyau s'effile : beaucoup de bleu en bas, piliers jointifs en haut.
# Quatre grands piliers en diagonale qui forment le bouquet du sommet, pilier avant à l'emblème, pilier arrière, deux piliers bas sur les côtés.
CZ, A0, A1, HK = ZT + 3.3, 1.45, 0.7, 3.25
ap = lambda z: A0 + (A1 - A0) * (z - CZ - 0.5) / HK  # apothème du noyau à la hauteur z
CY["cone"].append(prism("bandeau", octo(1.35), CZ - 0.1, CZ, G, 0))
cr = [loft("collier_bas", octo(1.45), CZ, octo(1.8), CZ + 0.2, M, NB),
      prism("collier", octo(1.8), CZ + 0.2, CZ + 0.6, M, NB), loft("noyau", octo(A0), CZ + 0.6, octo(A1), CZ + 0.5 + HK, B, NB)]


def pilier(name, ang, h, w0, w1, th=0.28, inn=0.1, cap=0.0, sh=0.0):
    """Pilier plaqué sur un pan du noyau : th dépasse dehors, inn s'enfonce dedans, cap abaisse l'arête avant du sommet (chanfrein), sh décale le pied le long du pan (le bleu reste visible de l'autre côté)."""
    za, zb = CZ + 0.45, CZ + 0.35 + h
    p = lambda z, w, s=0.0: [(s - w / 2, -ap(z) - th), (s + w / 2, -ap(z) - th), (s + w / 2, -ap(z) + inn), (s - w / 2, -ap(z) + inn)]
    return place(loft(name, p(za, w0, sh), za, p(zb, w1), [zb - cap, zb - cap, zb, zb], M, NB), Matrix.Translation((*C, 0)) @ rotz(ang))


for ang, sg in ((45, -1), (135, 1), (225, -1), (315, 1)): cr.append(pilier(f"pilier{ang}", ang, 3.75, 0.62, 0.72, 0.32, sh=sg * 0.29))  # serrés contre les piliers avant et arrière
for ang in (90, 270): cr.append(pilier(f"pilier{ang}", ang, 1.9, 0.5, 0.5, 0.3))
cr.append(pilier("pilier180", 180, 3.0, 0.7, 0.7, 0.3, 0.1, 0.2))
TH = 0.4; cr.append(pilier("pilier0", 0, 3.1, 0.95, 0.9, TH, 0.1, 0.2))
# Emblème du pilier avant : disque bleu, anneau lumineux, tige bleue et trait lumineux jusqu'au pied.
fy = lambda z, e: C[1] - ap(z) - TH - e
ez = CZ + 2.65
circ = lambda r, e, n=20: [(r * math.cos(2 * math.pi * i / n), fy(ez + r * math.sin(2 * math.pi * i / n), e), ez + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
cr.append(mesh("embleme_fond", circ(0.39, 0.004), [list(range(20))], B, 0))
CY["cone"].append(mesh("embleme", circ(0.31, 0.008) + circ(0.23, 0.008), [[i, (i + 1) % 20, 20 + (i + 1) % 20, 20 + i] for i in range(20)], G, 0))
za, zb = CZ + 0.62, ez - 0.2
cr.append(quad("embleme_tige", [(-0.17, fy(za, 0.004), za), (0.17, fy(za, 0.004), za), (0.17, fy(zb, 0.004), zb), (-0.17, fy(zb, 0.004), zb)], B))
zb = ez - 0.3
CY["cone"].append(quad("embleme_trait", [(-0.03, fy(za, 0.008), za), (0.03, fy(za, 0.008), za), (0.03, fy(zb, 0.008), zb), (-0.03, fy(zb, 0.008), zb)], G))
group("float_couronne", cr)
for k, v in CY.items(): group(f"fx_cyan_{k}", v)
# ---- Halo entre la couronne et le dais : disque horizontal sous la couronne, objet séparé. Simple support pour l'effet du jeu :
# UV sur 0 à 1 (centre du disque au centre de l'image), matière émissive unie à demi transparente. La lueur elle-même n'est pas imitée.
def halo(r=2.1, z=CZ - 0.12, n=32):
    me = bpy.data.meshes.new("fx_halo"); ring_ = [(C[0] + r * math.cos(2 * math.pi * i / n), C[1] + r * math.sin(2 * math.pi * i / n), z) for i in range(n)]
    me.from_pydata(ring_ + [(*C, z)], [], [[i, (i + 1) % n, n] for i in range(n)]); uv = me.uv_layers.new(name="UVMap")
    for l in me.loops:
        c = me.vertices[l.vertex_index].co; uv.data[l.index].uv = (0.5 + (c.x - C[0]) / (2 * r), 0.5 + (c.y - C[1]) / (2 * r))
    m = glow("trone_halo", (0.2, 0.8, 1.0), 1.0); m.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.35
    m.blend_method = "BLEND"; m.use_backface_culling = False
    me.materials.append(m); me.update(); bpy.context.scene.collection.objects.link(bpy.data.objects.new("fx_halo", me))


halo()
group("fx_rayon", [prism("rayon", ngon(*C, 0.05, 8), TOP + 0.035, CZ - 0.1, G, 0)])

for ob in list(bpy.context.scene.objects):
    if ob.type == "MESH": place(ob, D)

for nm in ("base", "float_couronne"): box_uv(bpy.data.objects[nm])
for nm in [f"fx_cyan_{k}" for k in CY] + ["fx_rayon"]: bbox_uv(bpy.data.objects[nm])
RES = int(os.environ.get("RES", 1536)); T = (0, 0, ZT + 2.37)
shot(os.path.join(here, "rendus", "trone-face.png"), 45, T, 11.8, RES, sun=2.6, amb=0.4)
shot(os.path.join(here, "rendus", "trone-dos.png"), 225, T, 11.8, RES)
export(os.path.join(here, "trone.glb"))
tris = sum(len(q.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for q in o.data.polygons)
names = sorted(o.name for o in bpy.data.objects if o.type == "MESH")
print("TRIS", tris, "OBJETS", names)
assert names == ["base", "float_couronne"] + sorted(f"fx_cyan_{k}" for k in CY) + ["fx_halo", "fx_rayon"], names
