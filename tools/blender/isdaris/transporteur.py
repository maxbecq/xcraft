# blender -b -P transporteur.py  →  transporteur.glb + rendus/transporteur-*.png
# Transporteur Isdaris (point 412, mail d'Adrien du 20/12 : « s'inspirer de l'unité Devilfish des Tau »), d'après l'option 4 choisie
# par l'utilisateur le 22/12 (xcraft-revues/isdaris/points-2212/412/option-4.png, « Ce modèle me semble plus Isdaris ») : coque ovoïde
# de plaques de marbre qui se chevauchent, ventre bleu d'équipe à traits cyan, deux paires d'ailerons en flèche, deux réacteurs à
# l'arrière (bague bleue, chambre cyan : fx_reacteur, où sortiront les flammes blanches du Boost), un canon fin sous le nez.
# Il lévite : le ventre à 0,19 du sol, un halo cyan dessous. Nez vers -y (la façade), origine au sol sous le centre.
# Modèle du jeu : node tools/meshy/fable.mjs tools/blender/isdaris public/models transporteur, puis compress.sh.
# Puis allégé (point 399, 23/12) : node tools/meshy/decimate.mjs <avant> <après> 3000, et node tools/meshy/webp.mjs <après> <jeu>.
import os, sys, math
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
from kit import *

reset()
M = marble_img("marbre-v3.jpg")
BL = flat("transporteur_bleu", (0.02, 0.2, 0.9), 0.35)
CREUX = flat("transporteur_creux", (0.01, 0.05, 0.2), 0.5)
CY = glow("transporteur_lueur", (0.25, 0.85, 1.0), 2.2)
RE = glow("fx_reacteur_lueur", (0.05, 0.7, 1.0), 1.6)
HAL = glow("transporteur_halo", (0.3, 0.85, 1.0), 1.2); HAL.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.35; HAL.blend_method = "BLEND"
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


W, H = 0.36, 0.3
Y0, YA, YB, YT = -1.1, 0.12, 0.38, 0.8      # nez, fin de la plaque avant, fin de la bande du milieu, queue
fn = lambda y: max(0.0, min(1.0, (y - Y0) / (YA - Y0)))   # 0 à la pointe du nez, 1 à la fin de la plaque avant
DN = 0.07   # le nez plonge (21/12 : « la courbe finale du nez devrait plonger davantage »)
def zc(y): return ZC - DN * (1 - fn(y)) ** 3 if y < YA else ZC
def hw(y):   # demi-largeur de la coque ; avant large et émoussé, une grosse ogive ronde comme la 2D (v10, 22/12)
    if y < YA: return max(0.004, W * (1 - (1 - fn(y)) ** 4) ** 0.4)
    return max(0.01, W * math.sqrt(max(0.0, 1 - (max(0.0, y - 0.5) / (YT - 0.5)) ** 2)))
def hh(y):   # hauteur de la coque au-dessus du pont
    if y < YA: return max(0.004, H * (1 - (1 - fn(y)) ** 2.2) ** 0.75)   # profil plus doux, plus effilé (v13, 22/12)
    return max(0.01, H * math.sqrt(max(0.0, 1 - (max(0.0, y - 0.4) / (YT - 0.4)) ** 2)))
lin = lambda a, b, n: [a + (b - a) * i / n for i in range(n + 1)]
# la gueule de requin (v11-v12, 22/12 : « couper la carlingue à ce niveau ») : la coque de marbre s'arrête au-dessus d'une
# courbe en croissant sous le nez (gt, angle depuis le pont) ; dessous, en retrait, le bleu
YG = lin(Y0 + 0.015, -0.5, 10)
def gt(y):
    if not YG[0] < y < YG[-1]: return 0.0
    u = (y - YG[0]) / (YG[-1] - YG[0])
    return 0.04 + 0.2 * math.sin(math.pi * u) ** 0.8 + 0.13 * (1 - abs(2 * u - 1)) ** 0.7 + 0.025
def joue(y, k=14):
    g = gt(y); return [(hw(y) * math.cos(t), y, zc(y) + hh(y) * math.sin(t)) for t in lin(g, math.pi - g, k)]
corps = [anneaux("plaque_avant", [joue(y) for y in lin(Y0, YA, 18)], M)]  # la joue, en retrait sous le capot
corps.append(anneaux("plaque_milieu", [demi(y, W * 1.05, H * 1.07) for y in (YA - 0.06, YB)], M))
corps.append(anneaux("plaque_arriere", [demi(y, hw(y), hh(y)) for y in lin(YB - 0.04, YT, 10)], M, (True, False)))
# capot avant (le détail du Voyageur repris, l'utilisateur 22/12) : une plaque de marbre posée sur l'avant, plus large que la
# coque, qui s'arrête sur une couture courbe : basse près du nez, elle remonte en diagonale sur le flanc jusqu'à la bande du
# milieu. Sous elle, la joue de la coque ; son bord fait une lèvre en surplomb.
KC = 1.09
def P(y, t, k=KC): return (k * hw(y) * math.cos(t), y, zc(y) + k * hh(y) * math.sin(t))
def Q(y, t, k=1.0): return (k * hw(y) * math.cos(t), y, zc(y) + k * hh(y) * math.sin(t))   # sur la joue
YCAP = lin(Y0 + 0.002, YA - 0.06, 18)   # depuis la pointe : plus de creux entre capot et joue (v10)
# couture bombée vers le haut (21/12) : elle s'aplatit vers l'arrière et, vers l'avant, plonge jusqu'au socle bleu sans se
# redresser (v7) ; devant ce point le capot descend jusqu'au socle et finit en pointe
YS = -0.74
def ts(y): return max(gt(y), math.pi * 0.32 * (1 - (1 - max(0.0, min(1.0, (y - YS) / (YCAP[-1] - YS)))) ** 3))
corps.append(anneaux("capot", [[P(y, t) for t in lin(ts(y), math.pi - ts(y), 14)] for y in YCAP], M, (False, False)))
# la marche sous la lèvre (arête nette : maillage à part) et le méplat du nez
for side in (0, 1):
    tt = (lambda y: ts(y)) if side == 0 else (lambda y: math.pi - ts(y))
    vs = [q for y in YCAP for q in (P(y, tt(y)), Q(y, tt(y)))]
    fs = [[2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1] for i in range(len(YCAP) - 1)]
    o = mesh("capot_levre", vs, fs, M, 0); corps.append(o)
y = YCAP[0]
corps.append(mesh("capot_meplat", [Q(y, ts(y))] + [P(y, t) for t in lin(ts(y), math.pi - ts(y), 14)] + [Q(y, math.pi - ts(y))], [list(range(16))], M, 0))
# fuseaux : la coque se prolonge en deux fuseaux arrondis jusqu'aux réacteurs
XN, ZN = 0.18, ZC + 0.19
def rond(x, y, z, r, n=16): return [(x + r * math.cos(2 * math.pi * q / n), y, z + r * math.sin(2 * math.pi * q / n)) for q in range(n)]
fx = []
for s in (-1, 1):
    x = s * XN
    fus = [rond(x, y, ZN, 0.135 * math.sin(math.pi / 2 * min(1.0, (y + 0.1) / 0.55)) ** 0.6 + 0.004) for y in lin(-0.1, 0.64, 8)]
    corps.append(anneaux("fuseau", fus, M, (False, True)))
    corps += [cyl_y("reacteur_bague", x, ZN, 0.15, 0.62, 0.71, BL), cyl_y("reacteur_col", x, ZN, 0.138, 0.71, 0.77, M)]
    corps.append(anneaux("reacteur_chapeau", [rond(x, 0.93, ZN, 0.145), rond(x, 1.0, ZN, 0.145), rond(x, 1.04, ZN, 0.12), rond(x, 1.06, ZN, 0.07)], M))
    fx.append(cyl_y("fx_reacteur", x, ZN, 0.128, 0.77, 0.93, RE))
# ventre bleu : une demi-coque sous le pont qui suit le contour de la coque, fond aplati
def vw(y): return hw(y) * (0.82 if y < 0.2 else 0.82 + 0.28 * min(1.0, (y - 0.2) / 0.3))
YV = -1.04   # le ventre bleu avance sous le nez, comme sur la 2D (v11, 22/12 : « allonger la partie bleue vers l'avant »)
def vd(y): return 0.19 * min(1.0, ((y - YV) / 0.35) ** 0.5 if y < YV + 0.35 else 1.0) * (math.sqrt(max(0.0, 1 - (max(0.0, y - 0.55) / 0.22) ** 2)) if y > 0.55 else 1.0)
def vsec(y, k=12):
    w, d = vw(y), max(0.005, vd(y))
    # sous le pont, qui plonge avec le nez (zc) : le bleu ne perce pas la coque devant
    return [(w * math.copysign(abs(math.cos(math.pi * q / k)) ** 0.5, math.cos(math.pi * q / k)), y, zc(y) + 0.002 - d * abs(math.sin(math.pi * q / k)) ** 0.35) for q in range(k + 1)][::-1]
corps.append(anneaux("ventre", [vsec(y) for y in lin(YV, 0.77, 16)], BL))
# ailerons : lames de marbre effilées, pointe vers l'avant, collées au flanc (en haut sur la bande, en bas à l'arrière)
def lame(nom, y0, y1, L, tilt, ax, az, sweep, s, t0=0.06):
    """Aile profilée (21/12 : « plus aérodynamiques ») : bord d'attaque arrondi, profil épais devant et fin au bord de fuite,
    flèche vers l'arrière (sweep), corde qui se réduit jusqu'au saumon."""
    c, n_ = math.cos(math.radians(tilt)), math.sin(math.radians(tilt))
    def P(u, v, t): return (s * (ax + v * c - t * n_), u, az + v * n_ + t * c)
    xs = [0.5 - 0.5 * math.cos(math.pi * i / 6) for i in range(7)]
    prof = lambda x: math.sqrt(x) * (1 - x) / 0.385
    le = lambda f: y0 + sweep * f ** 1.4
    te = lambda f: y1 + 0.4 * sweep * f - 0.6 * (y1 - y0) * f ** 2
    rings = []
    for k in range(7):
        f = k / 6; v = L * f; a_, b_ = le(f), max(te(f), le(f) + 0.03); th = t0 * (1 - 0.75 * f)
        top = [P(a_ + x * (b_ - a_), v, th / 2 * prof(x)) for x in xs]
        bot = [P(a_ + x * (b_ - a_), v, -th / 2 * prof(x)) for x in xs[-2:0:-1]]
        rings.append(top + bot)
    o = anneaux(nom, rings, M, (True, True))
    f = 0.55; a_, b_ = le(f), te(f); th = t0 * (1 - 0.75 * f)
    li = [P(a_ + (b_ - a_) * x, L * f, th / 2 + 0.003) for x in (0.2, 0.75)]
    return o, li, (c, n_)
lames = []
for s in (-1, 1):
    for args in ((-0.3, 0.32, 0.2, 48, 0.22, ZC + 0.24, 0.22), (0.12, 0.8, 0.2, 6, 0.35, ZC - 0.03, 0.3)):
        o, li, cn = lame("aileron", *args, s); corps.append(o); lames.append((li, cn, s))
# canon sous le nez, à gauche, niché sous la lèvre du capot dans un renfoncement du ventre : culasse de marbre, collier bleu, bagues cyan
CX, CZ = -0.1, ZC - 0.13   # abaissé : il sort du bleu (v12, 22/12 : « abaisser le canon, qui doit sortir de la partie bleue »)
CY0 = -0.8   # culasse logée dans l'avant du ventre ; fixe (v11 : le ventre avance, le canon reste, la longueur aussi)
corps += [box("canon_niche", CX, CY0, CZ - 0.05, 0.12, 0.03, 0.1, CREUX, 0.008),
          cyl_y("canon_culasse", CX, CZ, 0.042, CY0 - 0.1, CY0, M, 14), cyl_y("canon", CX, CZ, 0.026, CY0 - 0.33, CY0 - 0.1, M, 10),   # allongé (v12), un peu raccourci (v13)
          cyl_y("canon_collier", CX, CZ, 0.042, CY0 - 0.24, CY0 - 0.2, BL, 12)]
fx += [cyl_y("fx_canon", CX, CZ, 0.022, CY0 - 0.345, CY0 - 0.33, CY, 10), cyl_y("fx_canon_bague", CX, CZ, 0.046, CY0 - 0.08, CY0 - 0.065, CY, 14)]
# dans la découpe : le bord du marbre (son épaisseur), puis le fond bleu en retrait jusqu'au socle
KG = 0.94
for side in (0, 1):
    tt = (lambda t: t) if side == 0 else (lambda t: math.pi - t)
    rg = [[Q(y, tt(gt(y))), Q(y, tt(gt(y)), KG), Q(y, tt(gt(y) / 2), KG), Q(y, tt(0.0), KG)] for y in YG]
    fs = [[4 * i + j, 4 * i + j + 1, 4 * i + j + 5, 4 * i + j + 4] for i in range(len(YG) - 1) for j in range(3)]
    o = mesh("gueule", [q for r in rg for q in r], [f if side else f[::-1] for f in fs], BL, 0)
    o.data.polygons.foreach_set("material_index", [0] * len(o.data.polygons))
    if M.name not in o.data.materials: o.data.materials.append(M)
    for i, pg in enumerate(o.data.polygons): pg.material_index = 1 if i % 3 == 0 else 0
    corps.append(o)
b = group("base", corps); box_uv(b, 0.55)
# traits cyan : le dos de la plaque avant, les joints des plaques, son bord bas, les fentes du ventre, le liseré des ailerons
def ligne(nom, pts, w=0.014, h=0.006):
    return anneaux(nom, [[(x - w, y, z), (x + w, y, z), (x + w, y, z + h), (x - w, y, z + h)] for x, y, z in pts], CY, smooth=False)
def ligne_v(nom, pts, w=0.014, h=0.006):
    return anneaux(nom, [[(x, y, z - w), (x + h, y, z - w), (x + h, y, z + w), (x, y, z + w)] for x, y, z in pts], CY, smooth=False)
def bande(nom, ys, tf, dt, kf):
    pts = [(kf(y, tf(y) - dt), kf(y, tf(y) + dt)) for y in ys]
    vs = [q for pr in pts for q in pr]
    return mesh(nom, vs, [[2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2] for i in range(len(pts) - 1)], CY, 0)
YD_ = lin(Y0 + 0.08, YA - 0.08, 18)
lumiere = [bande("trait_dos", YD_, lambda y: math.pi * (0.5 + 0.15 * (1 - (y - YD_[0]) / (YD_[-1] - YD_[0])) ** 2), 0.022, lambda y, t: P(y, t, KC + 0.006))]
for y, kw, kh in ((YA - 0.06, 1.05, 1.07), (YB - 0.04, 1.0, 1.0)):
    w0, h0 = (W * kw, H * kh) if kw > 1 else (hw(y), hh(y))
    lumiere.append(anneaux("trait_joint", [demi(y - 0.012, w0 * 1.012, h0 * 1.02 + 0.004), demi(y + 0.012, w0 * 1.012, h0 * 1.02 + 0.004)], CY, (False, False)))
# fentes du ventre : bandes posées sur le flanc bleu, qui en suivent la courbe (22/12 : « doivent suivre la forme de la carlingue »)
def flanc(y, a, k=1.012):
    w, d = vw(y), max(0.005, vd(y))
    return (k * w * math.cos(a) ** 0.5, y, zc(y) + 0.002 - k * d * math.sin(a) ** 0.35)
for s in (-1, 1):
    for y0 in (-0.6, -0.15, 0.3):
        ys = lin(y0, y0 + 0.24, 6)
        vs = [(s * x, y, z) for y in ys for x, _, z in (flanc(y, 0.045), flanc(y, 0.11))]
        lumiere.append(mesh("fente_ventre", vs, [[2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1][::s] for i in range(len(ys) - 1)], CY, 0))
for (p0, p1), (c, n_), s in lames:
    lumiere.append(anneaux("trait_aileron", [[(x - 0.012, y, z), (x + 0.012, y, z), (x + 0.012, y, z + 0.005), (x - 0.012, y, z + 0.005)] for x, y, z in (p0, p1)], CY, smooth=False))
# la couture cyan, logée dans le creux sous la lèvre, des deux côtés
for side in (0, 1):
    tt = (lambda y: ts(y) - 0.045) if side == 0 else (lambda y: math.pi - ts(y) + 0.045)
    lumiere.append(bande("trait_couture", [y for y in YCAP if y > YS] , tt, 0.025, lambda y, t: Q(y, t, 1.008)))
l = group("lueur_traits", lumiere); bbox_uv(l)
# la lueur sous le ventre, puis le halo au sol
# plus de plaque cyan nette sous le ventre (22/12 : « une lueur diffuse sous le ventre ») : seul le halo, qui s'estompe du
# milieu vers le bord (en jeu : fableHalo ; ici le même dégradé pour les rendus)
nt = HAL.node_tree; bs = nt.nodes["Principled BSDF"]
tc, mp, gr, pw = (nt.nodes.new(t) for t in ("ShaderNodeTexCoord", "ShaderNodeMapping", "ShaderNodeTexGradient", "ShaderNodeMath"))
mp.inputs["Location"].default_value = (-1, -1, 0); mp.inputs["Scale"].default_value = (2, 2, 1); gr.gradient_type = "SPHERICAL"
pw.operation = "POWER"; pw.inputs[1].default_value = 2.0
nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"]); nt.links.new(mp.outputs["Vector"], gr.inputs["Vector"])
nt.links.new(gr.outputs["Fac"], pw.inputs[0]); nt.links.new(pw.outputs[0], bs.inputs["Alpha"])
bs.inputs["Emission Strength"].default_value = 3.0   # la lueur se voit comme sur la 2D
for o in fx: bbox_uv(o)
# plus large que la coque et les ailerons : la lueur déborde autour du ventre comme sur la 2D (22/12) ; pas plus longue
# que le vaisseau, et au sol (point le plus bas : le modèle est posé dessus), pour ne changer ni son échelle ni sa hauteur
h = disque("fx_halo", 0.3, 0.01, HAL, 24)
h.scale = (3.2, 3.4, 1); bpy.context.view_layer.objects.active = h; h.select_set(True); bpy.ops.object.transform_apply(scale=True)

RES = int(os.environ.get("RES", 1600)); R = lambda n: os.path.join(here, "rendus", f"transporteur-{n}.png")
T = (0, -0.05, 0.32)
shot(R("34"), -40, T, 2.4, RES, 35, sun=2.4, amb=0.45)
shot(R("34b"), 38, T, 2.4, RES, 35, sun=2.4, amb=0.45)
shot(R("profil"), 90, T, 2.4, RES, 5, sun=2.4, amb=0.45)
shot(R("avant"), 40, (0.0, -0.62, 0.36), 1.05, RES, 32, sun=2.4, amb=0.45)
shot(R("dessus"), 0, T, 2.4, RES, 89.9, sun=2.4, amb=0.45)
export(os.path.join(here, "transporteur.glb"))
tris = sum(len(q.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for q in o.data.polygons)
print("TRIS", tris, "OBJETS", sorted(o.name for o in bpy.data.objects if o.type == "MESH"))
assert tris < 4500, tris
