# blender -b -P moissonneur.py  →  moissonneur.glb + rendus/moissonneur-{face,34,profil,dos}.png
# Robot moissonneur Isdaris (ouvrier), piste B « Sonde flottante », d'après xcraft-revues/isdaris/remakes-1012/affine/moissonneur-B2.png.
# Coque de marbre en goutte, crête courbe du front vers l'arrière, panneaux bleus, cristal en losange en façade (-y), deux bras à griffe sous la coque.
# Échelle : 1 px de la planche = 0.00171 ; bas des griffes à z = 0.12, le jeu fait flotter et remet à l'échelle.
# Objets : corps ; bras_g (+x, la gauche du robot qui regarde -y) et bras_d (-x), ORIGINE À L'ÉPAULE (rotation autour de x local = frappe) ; fx_halo.
import os, sys, math
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
from kit import *

reset()
M = marble_img("marbre-v2.jpg")
BL = flat("moissonneur_bleu", (0.05, 0.22, 0.75), 0.35)
CY = glow("moissonneur_lueur", (0.25, 0.85, 1.0), 1.8)
CR = flat("moissonneur_cristal", (0.03, 0.28, 1.0), 0.06, (0.03, 0.35, 1.0), 0.75)
HAL = glow("moissonneur_halo", (0.3, 0.8, 1.0), 0.9); HAL.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.3; HAL.blend_method = "BLEND"
V = Vector


def sweep(name, st, mat, smooth=True, angle=50):
    """Peau tendue entre des sections successives (listes de k points 3D), bouts fermés. Lisse par défaut (arêtes franches posées à la fin, voir lisse)."""
    k = len(st[0]); v = [tuple(p) for s in st for p in s]
    f = [[i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j] for i in range(len(st) - 1) for j in range(k)]
    for i in (0, len(st) - 1):
        if (V(st[i][0]) - V(st[i][k // 2])).length > 1e-4: f.append([i * k + j for j in range(k)])
    o = mesh(name, v, f, mat, 0)
    for p in o.data.polygons: p.use_smooth = smooth
    if smooth and angle: o.data.set_sharp_from_angle(angle=math.radians(angle))  # arêtes franches au-delà de l'angle ; angle=None : tout lisse
    return o


def tube(name, pts, radii, mat, n=8, flat_=1.0, smooth=True, angle=60):
    """Tube à n côtés le long de points 3D ; rayon par point ; flat_ écrase la section dans un sens."""
    pts = [V(p) for p in pts]; st = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        ref = V((1, 0, 0)) if abs(t.x) < 0.9 else V((0, 1, 0))
        u = t.cross(ref).normalized(); w = t.cross(u)
        st.append([p + radii[i] * (math.cos(2 * math.pi * j / n) * u + flat_ * math.sin(2 * math.pi * j / n) * w) for j in range(n)])
    return sweep(name, st, mat, smooth, angle)


def boule(name, c, r, mat, n=8):
    c = V(c); ring = lambda lat: [c + r * V((math.cos(lat) * math.cos(2 * math.pi * j / n), math.cos(lat) * math.sin(2 * math.pi * j / n), math.sin(lat))) for j in range(n)]
    return sweep(name, [ring(math.radians(l)) for l in (-90, -45, 0, 45, 90)], mat, True, None)


# ---- Coque : anneaux elliptiques empilés. (z, échelle) ; demi-largeur RX, demi-profondeur RY. Dessous plat, dos bombé, front fuyant.
RX, RY, NS = 0.23, 0.285, 24
PROF = [(0.315, 0.30), (0.345, 0.55), (0.36, 0.66), (0.40, 0.83), (0.44, 0.93), (0.49, 0.985), (0.53, 1.0), (0.575, 0.995), (0.62, 0.98),
        (0.67, 0.94), (0.71, 0.86), (0.75, 0.75), (0.785, 0.60), (0.81, 0.40), (0.822, 0.15)]


def ech(z):
    for (z0, s0), (z1, s1) in zip(PROF, PROF[1:]):
        if z0 <= z <= z1: return s0 + (s1 - s0) * (z - z0) / (z1 - z0)
    return PROF[0][1] if z < PROF[0][0] else PROF[-1][1]


def surf(a, z, off=0.0, sx=1):
    """Point de la coque à l'angle a (degrés, 0 = façade) et à la hauteur z, décalé de off vers l'extérieur."""
    s = ech(z); r = math.radians(a); cy = 0.06 * max(0.0, z - 0.58) / 0.26  # le haut de la coque recule : le front est fuyant
    fx = 1 - 0.3 * min(1.0, max(0.0, (z - 0.62) / 0.2))  # vue de face la coque se resserre vers le haut (goutte), de profil elle reste bombée
    return V((sx * (RX * s * fx + off) * math.sin(r), cy - (RY * s + off) * math.cos(r), z))


coque = sweep("coque", [[surf((j + 0.5) * 360 / NS, z) for j in range(NS)] for z, _ in PROF], M, True, None)
coque.data.materials.append(BL); coque.data.materials.append(CY)
for p in coque.data.polygons:
    c = p.center; a = math.degrees(math.atan2(abs(c.x), -c.y))
    if c.z < 0.345: p.material_index = 2  # dessous lumineux
    elif 0.62 < c.z < 0.81 and a > 20: p.material_index = 1  # dôme bleu : les plaques de marbre posées dessus lui donnent sa forme
corps = [coque]

# ---- Ailes de marbre sur les flancs : larges à l'avant, effilées vers l'arrière ; leur bord haut borde la bande bleue. (angle, z bas, z haut)
AILE = [(40, 0.41, 0.645), (55, 0.435, 0.66), (72, 0.47, 0.672), (90, 0.505, 0.678), (110, 0.545, 0.676), (130, 0.58, 0.668), (150, 0.60, 0.662), (166, 0.61, 0.685)]
for sx in (-1, 1):
    corps.append(sweep("aile", [[surf(a, zb + (zt - zb) * q, 0.016, sx) for q in (1, 0.67, 0.33, 0)] + [surf(a, (zb + zt) / 2, -0.01, sx)] for a, zb, zt in AILE], M))

# ---- Bande dorsale de marbre : sépare le bleu du dos en deux gouttes. (z, demi-largeur)
DOS = [(0.63, 0.075), (0.68, 0.066), (0.72, 0.05), (0.76, 0.036), (0.795, 0.026), (0.818, 0.016)]
da = lambda z, w: math.degrees(math.asin(min(0.95, w / abs(surf(90, z).x))))
corps.append(sweep("dorsale", [[surf(180 - da(z, w), z, 0.014), surf(180, z, 0.02), surf(180 + da(z, w), z, 0.014), surf(180, z, -0.01)] for z, w in DOS], M))

# ---- Crête : fer de lance du front à la pointe arrière. Section : flanc gauche, haut, flanc droit, bas. (y, z bas, z haut, demi-largeur, z des flancs)
CRETE = [(-0.25, 0.685, 0.70, 0.012, 0.69), (-0.235, 0.66, 0.745, 0.07, 0.705), (-0.20, 0.65, 0.79, 0.094, 0.735), (-0.12, 0.72, 0.865, 0.072, 0.80),
         (-0.02, 0.78, 0.905, 0.046, 0.85), (0.09, 0.86, 0.924, 0.025, 0.885), (0.17, 0.90, 0.926, 0.011, 0.91), (0.225, 0.922, 0.924, 0.001, 0.923)]
corps.append(sweep("crete", [[(-w, y, zs), (-w * 0.5, y, (zs + zt) / 2 + 0.012), (0, y, zt), (w * 0.5, y, (zs + zt) / 2 + 0.012), (w, y, zs), (0, y, zb)] for y, zb, zt, w, zs in CRETE], M, True, 40))
corps.append(tube("ligne_crete", [(0, y, zt + 0.002) for y, zb, zt, w, zs in CRETE[1:7]], [0.003, 0.008, 0.009, 0.008, 0.006, 0.002], CY, 3, smooth=False))

# ---- Façade : cristal en losange facetté (8 facettes + table), écrin bleu, deux plaques de marbre en V qui l'encadrent.
ZC, HC, WC = 0.53, 0.175, 0.115  # plus grand (vigie 10/12 : plus petit et plus terne que la planche)
yf = -RY * ech(ZC)
ext4 = [V(q) for q in ((0, yf - 0.012, ZC + HC), (WC, yf - 0.02, ZC), (0, yf - 0.008, ZC - HC), (-WC, yf - 0.02, ZC))]
tab = [V((q.x * 0.42, yf - 0.072, ZC + (q.z - ZC) * 0.42)) for q in ext4]
fc = [[4, 5, 6, 7]]
for i in range(4): fc += [[i, (i + 1) % 4, 4 + (i + 1) % 4], [i, 4 + (i + 1) % 4, 4 + i]]
cristal = mesh("cristal", [tuple(q) for q in ext4 + tab], fc, CR, 0); corps.append(cristal)  # faces plates : facettes
HE = HC + 0.035; e = [surf(a, ZC + q * HE, 0.008) for a, q in ((0, 1), (-14, 0.5), (-28, 0), (-14, -0.5), (0, -1), (14, -0.5), (28, 0), (14, 0.5))] + [V((0, yf - 0.02, ZC))]
corps.append(mesh("ecrin", [tuple(p) for p in e], [[i, (i + 1) % 8, 8] for i in range(8)], BL, 0))
PLAQUE = [(0.375, 7, 12), (0.42, 12, 33), (0.48, 20, 44), (0.53, 27, 48), (0.60, 19, 47), (0.65, 12, 42), (0.69, 8, 33)]  # (z, angle du bord intérieur, du bord extérieur)
for sx in (-1, 1):
    corps.append(sweep("plaque", [[surf(a0, z, 0.03, sx), surf((a0 + a1) / 2, z, 0.04, sx), surf(a1, z, 0.026, sx), surf((a0 + a1) / 2, z, -0.01, sx)] for z, a0, a1 in PLAQUE], M))

# ---- Lignes cyan : une par flanc (pointe vers l'arrière), une au dos ; grille du dos.
for sx in (-1, 1):
    corps.append(tube("ligne_flanc", [surf(a, z, 0.016, sx) for a, z in ((46, 0.47), (56, 0.53), (72, 0.585), (94, 0.615))], [0.003, 0.008, 0.006, 0.001], CY, 3, smooth=False))
corps.append(tube("ligne_dos", [surf(180, z, off) for z, off in ((0.81, 0.028), (0.76, 0.028), (0.66, 0.028), (0.57, 0.008))], [0.004, 0.011, 0.011, 0.003], CY, 3, smooth=False))
yg = RY * ech(0.49)
corps.append(box("grille", 0, yg - 0.008, 0.458, 0.10, 0.02, 0.064, BL, 0.008))
for i in range(3): corps.append(box("barre", 0, yg - 0.006, 0.470 + 0.016 * i, 0.066, 0.02, 0.009, CY, 0))

# ---- Bras : épaule boule, lien bleu, avant-bras de marbre, griffe crochue à tranchant cyan. Origine de l'objet à l'épaule.
EPAULE = (0.205, -0.149, 0.436)


def bras(name, sx):
    X = lambda p: V((sx * p[0], p[1], p[2]))
    S, A, B, C, T = X(EPAULE), X((0.234, -0.157, 0.388)), X((0.274, -0.226, 0.30)), X((0.275, -0.262, 0.175)), X((0.162, -0.328, 0.12))
    corps.append(tube("douille", [X((0.14, -0.149, 0.436)), X((0.185, -0.149, 0.436))], [0.024, 0.022], BL, 8))
    ctrl = 2 * C - (B + T) / 2; bez = lambda t: (1 - t) ** 2 * B + 2 * t * (1 - t) * ctrl + t * t * T
    dedans = ((B + T) / 2 - C).normalized()  # côté creux de la griffe
    ext = V((sx, 0, 0))
    o = [boule("epaule", S, 0.048, M), tube("lien", [S, A], [0.02, 0.02], BL, 6), boule("coude", A, 0.03, BL),
         tube("avant", [A, A + (B - A) * 0.3, A + (B - A) * 0.7, B], [0.02, 0.037, 0.037, 0.02], M),
         tube("incrustation", [A + (B - A) * q + ext * 0.02 for q in (0.15, 0.4, 0.6, 0.85)], [0.004, 0.022, 0.022, 0.004], BL, 6),
         boule("poignet", B, 0.03, BL),
         tube("griffe", [bez(t) for t in (0, 0.2, 0.4, 0.6, 0.8, 1)], [0.02, 0.036, 0.034, 0.027, 0.016, 0.001], M, 6, 0.75),
         tube("tranchant", [bez(t) + dedans * r for t, r in ((0.3, 0.028), (0.5, 0.026), (0.7, 0.018), (0.88, 0.008), (1, 0))], [0.006, 0.011, 0.011, 0.008, 0.002], CY, 3, smooth=False)]
    b = group(name, o); b.data.transform(Matrix.Translation(-S)); b.location = S; box_uv(b, 1.5)
    return b


bg, bd = bras("bras_g", 1), bras("bras_d", -1)
c = group("corps", corps); box_uv(c, 1.5)
disque("fx_halo", 0.2, 0.01, HAL, 16)

RES = int(os.environ.get("RES", 768)); T = (0, 0, 0.45)
for nom, az in (("face", 0), ("34", 40), ("profil", 90), ("dos", 180)):
    shot(os.path.join(here, "rendus", f"moissonneur-{nom}.png"), az, T, 1.06, RES, 10, sun=2.4, amb=0.45)
bg.rotation_euler = bd.rotation_euler = (math.radians(-55), 0, 0)  # pose de frappe : rotation NÉGATIVE autour de x = griffes vers l'avant (-y) et vers le haut
shot(os.path.join(here, "rendus", "moissonneur-pose.png"), 40, T, 1.06, RES, 10)
bg.rotation_euler = bd.rotation_euler = (0, 0, 0)
export(os.path.join(here, "moissonneur.glb"))
tris = sum(len(q.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for q in o.data.polygons)
names = sorted(o.name for o in bpy.data.objects if o.type == "MESH")
print("TRIS", tris, "OBJETS", names, "EPAULES", tuple(bg.location), tuple(bd.location))
assert names == ["bras_d", "bras_g", "corps", "fx_halo"], names
assert tris < 2500, tris
