# blender -b -P droneprotecteur.py  →  droneprotecteur.glb + rendus/droneprotecteur-face.png, droneprotecteur-dos.png
# Drone protecteur Isdaris (unité), d'après suites-118/mistral/droneprotecteur-c-1.png : un losange de marbre en lévitation (deux pyramides, pointe en haut
# et pointe en bas), une ceinture cyan entre les deux, quatre plaques bleues à plat en orbite à la hauteur de la ceinture.
# Vu comme la 2D : 45° d'azimut, 30° d'élévation, 456 px par unité. Les coins du losange sont sur les diagonales, les plaques sur les axes.
# Objets : base (les deux pyramides), spin_plaques (origine sur l'axe : à faire tourner autour de z), fx_cyan_ceinture, fx_coeur (pointe du bas), fx_halo (au sol).
import os, sys, math
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
from kit import *

reset()
M = marble_img("marbre-v2.jpg")
BL = flat("drone_bleu", (0.03, 0.08, 0.42), 0.35)
CYM = glow("drone_lueur", (0.25, 0.85, 1.0), 1.8)
RC, ZB, HT, HB, G = 0.5, 0.77, 0.58, 0.67, 0.025  # rayon aux coins, hauteur de la ceinture, hauteur des deux pyramides, demi-fente
car = lambda r: ngon(0, 0, r, 4)  # carré, coins sur les diagonales
ZT0, ZP = ZB - HB + 0.09, ZB - HB  # la pointe du bas est un petit cœur lumineux, séparé
rb = lambda z: RC * (z - ZP) / (HB - G)  # rayon de la pyramide du bas à la hauteur z
base = [loft("haut", car(RC), ZB + G, car(0.004), ZB + HT, M, 0.02), loft("bas", car(rb(ZT0)), ZT0, car(RC), ZB - G, M, 0.02)]


def ruban(nom, pts, w0, w1, t, a, mat, off=0.0):
    """Lame qui suit pts [(r, z)] dans le plan radial d'angle a : section w (tangentielle, de w0 à w1) × t (normale), décalée de off le long de la normale."""
    ca, sa = math.cos(a), math.sin(a); vs, fs = [], []; n = len(pts)
    for i, (r, z) in enumerate(pts):
        j0, j1 = max(i - 1, 0), min(i + 1, n - 1); dr, dz = pts[j1][0] - pts[j0][0], pts[j1][1] - pts[j0][1]; L = math.hypot(dr, dz)
        nr, nz = dz / L, -dr / L
        w = w0 + (w1 - w0) * i / (n - 1)
        for sw, st in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            rr, zz = r + nr * (off + st * t / 2), z + nz * (off + st * t / 2); tx = sw * w / 2
            vs.append((rr * ca - tx * sa, rr * sa + tx * ca, zz))
    for i in range(n - 1):
        for q in range(4): fs.append([4 * i + q, 4 * i + (q + 1) % 4, 4 * (i + 1) + (q + 1) % 4, 4 * (i + 1) + q])
    fs += [[3, 2, 1, 0], [4 * (n - 1) + q for q in range(4)]]
    return mesh(nom, vs, fs, mat, 0.008)


def anneau(name, pt, r0, r1, normale, mat, n=24):
    """Couronne plate sans épaisseur : pt(r, a) donne le point 3D ; la face regarde vers normale."""
    v = [pt(r, 2 * math.pi * i / n) for i in range(n) for r in (r0, r1)]
    o = mesh(name, v, [[2 * i, 2 * i + 1, 2 * ((i + 1) % n) + 1, 2 * ((i + 1) % n)] for i in range(n)], mat, 0)
    if o.data.polygons[0].normal.dot(Vector(normale)) < 0: o.data.flip_normals()
    return o


# Point 413 (21/12, piste T3 retenue) : trépied de trois lames courbes, chacune en trois éclats de marbre séparés par des jours cyan, sur un patin lumineux
jours, patins = [], []
for k in range(3):
    a = math.radians(90 + 120 * k)
    pts = [(0.36 + 0.34 * math.sin(math.pi / 2 * s / 12), (ZB - 0.06) * math.cos(math.pi / 2 * s / 12) ** 0.8) for s in range(13)]
    for s0, s1 in ((0, 4), (5, 8), (9, 12)):
        base.append(ruban("pied", pts[s0:s1 + 1], 0.14 - 0.006 * s0, 0.13 - 0.006 * s1, 0.08, a, M))
    for g in (4, 8):
        jours.append(ruban("jour", pts[g - 1:g + 2], 0.06, 0.06, 0.04, a, CYM))
    base.append(ruban("pied_bleu", pts[1:4], 0.07, 0.07, 0.02, a, BL, -0.045))
    patins.append(anneau("patin", lambda r, t, a=a: (0.7 * math.cos(a) + r * math.cos(t), 0.7 * math.sin(a) + r * math.sin(t), 0.008), 0.04, 0.075, (0, 0, 1), CYM, 12))
b = group("base", base); box_uv(b, 1.5)
bbox_uv(group("fx_jour", jours)); bbox_uv(group("fx_patin", patins))
c = prism("fx_cyan_ceinture", car(RC - 0.03), ZB - G, ZB + G, CYM, 0); bbox_uv(c)
k = loft("fx_coeur", car(0.004), ZP, car(rb(ZT0)), ZT0, CYM, 0); bbox_uv(k)
RHO, CP, EP = 0.64, 0.25, 0.03  # rayon de l'orbite, côté et épaisseur des plaques
s = group("spin_plaques", [place(box("plaque", 0, -RHO, ZB - EP / 2, CP, CP, EP, BL, 0.006), rotz(90 * i + 20)) for i in range(4)]); box_uv(s)
HAL = glow("drone_halo", (0.3, 0.8, 1.0), 0.9); HAL.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.3; HAL.blend_method = "BLEND"
disque("fx_halo", 0.22, 0.01, HAL, 16)

RES = int(os.environ.get("RES", 1536)); T = (0, 0, 0.65)
shot(os.path.join(here, "rendus", "droneprotecteur-face.png"), 45, T, 1.96, RES, 30, sun=2.4, amb=0.45)
shot(os.path.join(here, "rendus", "droneprotecteur-dos.png"), 225, T, 1.96, RES, 30)
s.rotation_euler = (0, 0, math.radians(30))  # une pose de l'animation : les plaques ont tourné
shot(os.path.join(here, "rendus", "droneprotecteur-pose.png"), 45, T, 1.96, RES, 30, sun=2.4, amb=0.45)
s.rotation_euler = (0, 0, 0)
export(os.path.join(here, "droneprotecteur.glb"))
tris = sum(len(q.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for q in o.data.polygons)
names = sorted(o.name for o in bpy.data.objects if o.type == "MESH")
print("TRIS", tris, "OBJETS", names)
assert names == ["base", "fx_coeur", "fx_cyan_ceinture", "fx_halo", "fx_jour", "fx_patin", "spin_plaques"], names
assert tris < 2000, tris
