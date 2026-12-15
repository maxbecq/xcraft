# blender -b -P conseil.py  →  conseil.glb + rendus/conseil-face.png, conseil-dos.png, conseil-equipe.png
# Conseil des Échevins (Humains) d'après refonte-humains/conseil-chatgpt-dome-hd.png. Portail vers -y ; vue de la planche : azimut 45°.
# Construit en unités de dessin (8,45 de large), puis réduit à l'emprise du Conseil en jeu (4,8).
import os, sys, math
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
import kit
from kit import *

reset()
S = 4.8 / 8.45


def pierre(nt):
    n, p = nt.nodes, nt.nodes["Principled BSDF"]; p.inputs["Roughness"].default_value = 0.75
    t = n.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(os.path.join(here, "textures", "calcaire.jpg"))
    nt.links.new(t.outputs["Color"], p.inputs["Base Color"])


P = kit._mat("calcaire", pierre)
PS = flat("pierre_sombre", (0.2, 0.21, 0.23), 0.8)
AR = flat("ardoise", (0.035, 0.055, 0.17), 0.6)
TEAM = flat("meshy", (0.8, 0.8, 0.8), 0.6)  # zone de couleur d'équipe : teamSkin ne repeint que ce matériau
MET = flat("metal", (0.05, 0.06, 0.07), 0.5)
BOIS = flat("bois", (0.16, 0.08, 0.035), 0.7)
SOL = flat("sol_dome", (0.02, 0.1, 0.14), 0.5)
AMB = flat("ambre", (0.35, 0.13, 0.0), 0.4, (1.0, 0.45, 0.04), 1.0)
CY = glow("cyan", (0.05, 0.8, 1.0), 1.3)
VER = flat("verre", (0.2, 0.75, 0.85), 0.15, (0.2, 0.8, 0.9), 0.25)
VER.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.4; VER.blend_method = "BLEND"; VER.use_backface_culling = False

base, cyf, amb = [], [], []
face = lambda name, pts, mat: mesh(name, pts, [list(range(len(pts)))], mat, 0)
lancette = lambda cx, y, z0, half, hs: face("lancette", [(cx + x, y, z) for x, z in ogive(half, 2 * half, hs, z0, 5)], AMB)


def carre(h, n=32):  # carré de demi-côté h, échantillonné aux mêmes angles qu'un cercle à n points (pour le loft du toit)
    return [(h * math.cos(a) / max(abs(math.cos(a)), abs(math.sin(a))), h * math.sin(a) / max(abs(math.cos(a)), abs(math.sin(a)))) for a in (2 * math.pi * (i + 0.5) / n for i in range(n))]


# ---- Soubassement sombre à talus, murs, gouttière, toit d'ardoise qui monte vers l'anneau du dôme.
W, ZE = 3.1, 3.3
base += [box("socle", 0, 0, 0, 7.5, 7.5, 0.62, PS, 0), loft("talus", rect(0, 0, 7.5, 7.5), 0.62, rect(0, 0, 6.5, 6.5), 0.9, P, 0),
         box("murs", 0, 0, 0.8, 2 * W, 2 * W, ZE - 0.8, P, 0),
         box("gouttiere", 0, 0, ZE - 0.04, 6.76, 6.76, 0.1, MET, 0),
         loft("toit", carre(3.34), ZE + 0.06, ngon(0, 0, 2.7, 32, math.pi / 32), 4.5, AR, 0)]

# ---- Par face : avant-corps, pignon à redents, toit du pignon, fenêtres ambre, filets cyan du soubassement. Face 0 : portail et escalier.
RED = [(1.35, ZE), (1.35, 3.8), (1.0, 3.8), (1.0, 4.25), (0.65, 4.25), (0.65, 4.7), (0.3, 4.7), (0.3, 5.15)]
for k in range(4):
    R = rotz(90 * k); e, a, c = [], [], []
    e.append(box("avantcorps", 0, -3.35, 0.8, 2.7, 0.7, ZE - 0.8, P, 0))
    e.append(xz_prism("pignon", [(-x, z) for x, z in RED] + [(x, z) for x, z in reversed(RED)], -3.7, -3.4, P, 0))
    e.append(xz_prism("toit_pignon", [(-1.3, ZE), (1.3, ZE), (0, 4.65)], -3.42, -2.5, AR, 0))
    e.append(face("niche", [(-0.09, -3.715, 4.3), (0.09, -3.715, 4.3), (0.09, -3.715, 4.55), (-0.09, -3.715, 4.55)], MET))
    for sx in (-1, 1):
        a += [lancette(sx * 1.72, -W - 0.015, 1.5, 0.16, 0.8), lancette(sx * 2.1, -W - 0.015, 1.5, 0.16, 0.8)]
        c.append(box("filet", sx * 1.95, -3.76, 0.42, 1.0, 0.04, 0.1, CY, 0))
    if k == 0:
        e += [face("porte", [(x, -3.716, z) for x, z in ogive(0.5, 0.8, 0.7, 0.8, 6)], BOIS),
              ogive_ring("arc_porte", 0.68, 0.98, 0.7, 0, 0.18, -3.82, -3.7, P, 0.8, 0, 6),
              stairs("escalier", -0.72, 0.72, -4.55, -3.75, 0, 0.8, 5, P, 0)]
        for sx in (-1, 1): e.append(loft("joue", rect(sx * 0.95, -4.15, 0.45, 0.9), 0, rect(sx * 0.95, -4.15, 0.45, 0.9), [0.45, 0.45, 1.25, 1.25], P, 0))
        a += [lancette(x, -3.715, 2.6, 0.17, 0.7 if x == 0 else 0.45) for x in (-0.44, 0, 0.44)]
    else:
        a += [lancette(x, -3.715, 1.5, 0.2, 1.45 if x == 0 else 1.1) for x in (-0.52, 0, 0.52)]
        c.append(box("filet", 0, -3.76, 0.42, 2.4, 0.04, 0.1, CY, 0))
    # contrefort d'angle (un par face, au coin +x) : pied sombre, talus, fût, bande cyan, chapeau, étage étroit, flèche
    q = (3.35, -3.35)
    e += [box("ctf_pied", *q, 0, 1.75, 1.75, 0.62, PS, 0), loft("ctf_talus", rect(*q, 1.75, 1.75), 0.62, rect(*q, 1.1, 1.1), 1.05, P, 0),
          box("ctf_fut", *q, 1.05, 1.1, 1.1, 2.85, P, 0), box("ctf_chapeau", *q, 3.9, 1.25, 1.25, 0.15, P, 0),
          box("ctf_etage", *q, 4.05, 0.66, 0.66, 0.55, P, 0), loft("ctf_fleche", rect(*q, 0.66, 0.66), 4.6, rect(*q, 0.04, 0.04), 6.25, P, 0)]
    c += [box("ctf_bande", *q, 3.72, 1.14, 1.14, 0.12, CY, 0), box("ctf_filet", *q, 0.42, 1.79, 1.79, 0.1, CY, 0)]
    # bannières d'équipe (absentes de la 2D) : une par face extérieure du contrefort, à pointe
    for bx, by, ax in ((3.35, -3.91, 0), (3.91, -3.35, 1)):
        pr = [(-0.27, 3.55), (0.27, 3.55), (0.27, 2.25), (0, 1.95), (-0.27, 2.25)]
        e.append(face("banniere", [(bx + u, by, z) if ax == 0 else (bx, by + u, z) for u, z in pr], TEAM))
    base += [place(o, R) for o in e]; amb += [place(o, R) for o in a]; cyf += [place(o, R) for o in c]

# ---- Dôme : anneau de pierre et quatre dés aux diagonales, sol sombre, socle de la colonne ; armature de métal ; verre à facettes.
ZA, RD, ND = 4.8, 2.4, 10
base += [secteur("anneau", 2.35, 2.8, 0, 360, 4.4, ZA, P, 20), disque("sol_dome", 2.37, 4.62, SOL, 20), prism("socle_colonne", ngon(0, 0, 0.6, 12), 4.6, 5.0, P, 0)]
for k in range(4): base.append(place(box("de", 0, -2.75, 4.4, 0.6, 0.5, 0.7, P, 0), rotz(45 + 90 * k)))
PHI = [0, 30, 57, 79]; v = [(RD * math.cos(math.radians(f)) * math.cos(2 * math.pi * i / ND), RD * math.cos(math.radians(f)) * math.sin(2 * math.pi * i / ND), ZA + 0.85 * RD * math.sin(math.radians(f))) for f in PHI for i in range(ND)]
f_ = [[j * ND + i, j * ND + (i + 1) % ND, (j + 1) * ND + (i + 1) % ND, (j + 1) * ND + i] for j in range(len(PHI) - 1) for i in range(ND)] + [list(range((len(PHI) - 1) * ND, len(PHI) * ND))]
arm = mesh("armature", v, f_, MET, 0); wf = arm.modifiers.new("fil", "WIREFRAME"); wf.thickness = 0.075; wf.use_boundary = True; base.append(arm)
ver = mesh("fx_verre", v, f_, VER, 0)
group("base", base); group("fx_cyan_filets", cyf); group("fx_fenetres", amb)
prism("fx_cyan_colonne", ngon(0, 0, 0.19, 8), 5.0, 6.3, CY, 0)
group("fx_cyan_anneaux", [secteur("an1", 1.0, 1.15, 0, 360, 4.63, 4.65, CY, 20), secteur("an2", 1.7, 1.83, 0, 360, 4.63, 4.65, CY, 20)])

# ---- Échelle du jeu, UV, rendus (face, dos, zone d'équipe en rouge pour la montrer), export.
for o in bpy.data.objects: o.data.transform(Matrix.Scale(S, 4)); o.data.update()
box_uv(bpy.data.objects["base"], 1.6 * S)
for nm in ("fx_verre", "fx_cyan_filets", "fx_fenetres", "fx_cyan_colonne", "fx_cyan_anneaux"): bbox_uv(bpy.data.objects[nm])
res = int(os.environ.get("RES", 1536)); cam = ((0, 0, 2.9 * S), 13.6 * S); EL = float(os.environ.get("EL", 35))
shot(os.path.join(here, "rendus", "conseil-face.png"), 45, *cam, res, EL, sun=2.6, amb=0.45)
shot(os.path.join(here, "rendus", "conseil-dos.png"), 225, *cam, res, EL)
export(os.path.join(here, "conseil.glb"))
TEAM.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.75, 0.05, 0.04, 1)
shot(os.path.join(here, "rendus", "conseil-equipe.png"), 45, *cam, res, EL)
names = sorted(o.name for o in bpy.data.objects if o.type == "MESH")
print("TRIS", sum(len(q.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for q in o.data.polygons), "OBJETS", names)
assert names == ["base", "fx_cyan_anneaux", "fx_cyan_colonne", "fx_cyan_filets", "fx_fenetres", "fx_verre"], names
