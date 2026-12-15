"""Frigg A3 : le bras droit (-x) plié pour tenir le bâton (l'utilisateur 15/12 : « Le haut du bras doit partir
légèrement vers l'arrière. Le coude doit faire un angle quelque part entre 45 et 80 degrés. L'avant-bras doit donc être
dirigé vers l'avant. Le poignet peut être légèrement cassé vers le haut. La lance doit passer dans le creux de la main
et être perpendiculaire par rapport à l'axe du poignet. »).
Sur le corps de frigg-corps.py (pose A, bras pendants) : trois rotations emboîtées, chacune pondérée en fondu autour de
son articulation (épaule, coude, poignet), comme odinarmure.py plie l'avant-bras d'Odin :
- le haut du bras reculé de UPPER degrés autour de l'épaule ;
- le coude fléchi de FLEX degrés (l'angle lu comme flexion : avant-bras vers l'avant et un peu vers le bas) ;
- le poignet cassé vers le haut de WRIST degrés.
Le bâton passe par le creux de la main, perpendiculaire à l'axe de la main, la pointe penchée vers l'avant : sa prise
(point et direction) est écrite à côté de la sortie (.json), frigg-assemble.py la lit.
Usage : Blender -b --factory-startup -P frigg-pose.py -- corps.glb corps-pose.glb [--flex=75] [--haut=12] [--poignet=15]"""
import sys, json, bpy, numpy as np
from mathutils import Vector, Matrix

ARGS = sys.argv[sys.argv.index("--") + 1:]
src, dst = ARGS[:2]
opt = lambda k, d: float(next((a.split("=", 1)[1] for a in ARGS if a.startswith(f"--{k}=")), d))
FLEX, UPPER, WRIST = opt("flex", 75), opt("haut", 12), opt("poignet", 15)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]; me = body.data
V = np.array([v.co[:] for v in me.vertices])

# shortcut: articulations lues sur ce tirage Meshy (TOP 4) par coupes horizontales ; à remesurer pour un autre tirage
SH = np.array([-0.46, 0.01, 3.22])  # l'épaule
EL = np.array([-0.55, -0.02, 2.50])  # le coude
WR = np.array([-0.62, -0.10, 2.12])  # le poignet (au-dessus de la manchette)

# le bras : sous le coude, tout ce qui est au-delà de x -0.44 (un vide le sépare de la robe) ; au-dessus, à moins de
# 0.1 de l'axe épaule-coude et hors du buste (pas de croissance sur les arêtes : la manchette est une pièce à part)
def seg_dist(P, a, b):
    d = b - a; t = np.clip(((P - a) @ d) / (d @ d), 0, 1)
    return np.linalg.norm(P - (a + t[:, None] * d), axis=1)
arm = (V[:, 2] > 1.76) & (((V[:, 2] < 2.62) & (V[:, 0] < -0.44))
                          | ((V[:, 2] >= 2.62) & (seg_dist(V, SH, EL) < 0.1) & (V[:, 0] < -0.4)))
print("bras", int(arm.sum()), "sommets, z", round(float(V[arm, 2].min()), 2), "..", round(float(V[arm, 2].max()), 2), flush=True)


def ramp(P, at, axis, half):  # 0 avant l'articulation, 1 après, fondu sur +-half le long de l'axe
    t = np.clip(((P - at) @ axis) / (2 * half) + 0.5, 0, 1)
    return t * t * (3 - 2 * t)


def turn(P, w, R, at):
    return P + w[:, None] * ((P - at) @ R.T + at - P)


def rot(axis, deg):
    return np.array(Matrix.Rotation(np.radians(deg), 3, Vector(axis.tolist())))


X = np.array([1.0, 0, 0])
up_dir = (EL - SH) / np.linalg.norm(EL - SH)
# 1. le haut du bras vers l'arrière (+y) : rotation autour de x à l'épaule, fondue sur le premier tiers du bras
R1 = rot(X, UPPER)  # (autour de +x, le bas du bras part vers +y, l'arrière)
w1 = arm * ramp(V, SH, up_dir, 0.18)
V = turn(V, w1, R1, SH)
EL1 = (EL - SH) @ R1.T + SH; WR1 = (WR - SH) @ R1.T + SH
# 2. le coude : l'avant-bras amené de sa direction pendante à la flexion voulue, vers l'avant (-y) et un peu dehors
a = (SH - EL1) / np.linalg.norm(SH - EL1)  # du coude vers l'épaule
fwd = np.array([-0.12, -1.0, 0.0]); fwd -= (fwd @ a) * a; fwd /= np.linalg.norm(fwd)
interior = np.radians(180 - FLEX)
F = np.cos(interior) * a + np.sin(interior) * fwd
f0 = (WR1 - EL1) / np.linalg.norm(WR1 - EL1)
R2 = np.array(Vector(f0.tolist()).rotation_difference(Vector(F.tolist())).to_matrix())
w2 = arm * ramp(V, EL1, f0, 0.07)
V = turn(V, w2, R2, EL1)
WR2 = (WR1 - EL1) @ R2.T + EL1
# 3. le poignet cassé vers le haut : la main tournée autour de l'axe horizontal perpendiculaire à l'avant-bras
side = np.cross(F, [0, 0, 1.0]); side /= np.linalg.norm(side)
R3 = rot(side, WRIST)
if ((F @ R3.T)[2]) < F[2]: R3 = R3.T  # (le sens qui relève la main)
w3 = arm * ramp(V, WR2, F, 0.04)
V = turn(V, w3, R3, WR2)
me.vertices.foreach_set("co", V.ravel()); me.update()
h = F @ R3.T  # l'axe de la main

# la prise : le bâton perpendiculaire à l'axe de la main, dans le plan vertical qui le contient, pointe en haut
spear = np.array([0, 0, 1.0]) - h[2] * h; spear /= np.linalg.norm(spear)
hand = arm & (((V - WR2) @ h) > 0.03)
# la main de Meshy, ouverte, laissait le bâton passer entre ses doigts (l'utilisateur 15/12 : « on voit que son bâton
# passe à travers ») : remplacée par un poing modélisé refermé sur lui (plus bas) ; le bâton passe à mi-longueur de la
# main, au creux des doigts repliés
HL = float((((V[hand] - WR2) @ h)).max())  # la longueur de la main, du poignet au bout des doigts
grip = WR2 + h * 0.55 * HL
# hors de la robe : penché vers l'avant, son bas traversait la jupe évasée ; tourné autour de l'axe de la main (il y
# reste perpendiculaire) du plus petit angle qui tient tout son bas à CLEAR du corps
from mathutils.kdtree import KDTree
rest = np.flatnonzero(~arm)
kd = KDTree(len(rest))
for j, i in enumerate(rest): kd.insert(Vector(V[i]), j)
kd.balance()
CLEAR = 0.06
def clearance(d):
    ts = np.linspace(0.25, grip[2] / d[2], 40)  # du dessous de la main jusqu'au sol
    return min(kd.find(Vector((grip - t * d).tolist()))[2] for t in ts)
base_dir = spear
for psi in sorted(np.arange(-40, 41, 1.0), key=abs):
    d = base_dir @ rot(h, psi).T
    if clearance(d) > CLEAR: spear = d; break
print("bâton tourné autour de la main", psi, "° ; écart à la robe", round(clearance(spear), 3), flush=True)
angle = lambda u, v: round(float(np.degrees(np.arccos(np.clip(u @ v, -1, 1)))), 1)
print("coude : angle intérieur", angle(a, F), "° ; avant-bras sous l'horizontale", round(float(np.degrees(-np.arcsin(F[2]))), 1),
      "° ; main", round(float(np.degrees(np.arcsin(h[2]))), 1), "° ; bâton penché vers l'avant", round(float(np.degrees(np.arctan2(-spear[1], spear[2]))), 1),
      "° ; prise", np.round(grip, 3).tolist(), flush=True)
json.dump({"grip": grip.tolist(), "dir": spear.tolist()}, open(dst[:-4] + ".json", "w"))

# --- le poing : la main de Meshy retirée au-delà du poignet (sa manchette dorée cache la coupe), à sa place une paume
# du poignet au bâton, quatre doigts en anneaux refermés autour du bâton, empilés le long de lui, et le pouce par-dessus
# l'index ; peint d'un seul texel de peau de la main (l'éclairage fait le modelé), marqué bras et avant-bras pour godrig.ts
import bmesh
RS = 0.05  # le rayon du bâton à la prise (sa bague dorée ; le fût 0.045)
cut = arm & (((V - WR2) @ h) > 0.035)
# la couleur : l'UV d'un sommet de peau de la main
uvl_ = me.uv_layers.active.data
lu = np.empty(len(uvl_) * 2); uvl_.foreach_get("uv", lu); lu = lu.reshape(-1, 2)
lv = np.empty(len(me.loops), np.int64); me.loops.foreach_get("vertex_index", lv)
img = me.materials[0].node_tree.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node.image
IW, IH = img.size; PXI = np.array(img.pixels[:], np.float32).reshape(IH, IW, 4)
cl = PXI[(lu[:, 1] * (IH - 1)).astype(int).clip(0, IH - 1), (lu[:, 0] * (IW - 1)).astype(int).clip(0, IW - 1), :3]
okl = cut[lv] & (cl[:, 0] > 0.6) & (cl[:, 1] > 0.4) & (cl[:, 2] > 0.3)
skin_uv = lu[okl][np.argmin(np.abs(cl[okl].sum(1) - np.percentile(cl[okl].sum(1), 80)))]  # (la médiane, trop orangée à côté du bras)
print("main retirée", int(cut.sum()), "sommets ; peau", np.round(cl[okl].mean(0), 2).tolist(), flush=True)
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.flatnonzero(cut)], context="VERTS")
d_ = spear; n_ = np.cross(d_, h); n_ /= np.linalg.norm(n_); hh = np.cross(n_, d_)  # hh : du bâton vers... la main, en travers
uvlay = bm.loops.layers.uv.active
new = []


def quads(rows):  # une grille de sommets (liste de rangées) en faces
    vs = [[bm.verts.new(Vector(p.tolist())) for p in row] for row in rows]
    new.extend(v for row in vs for v in row)
    for i in range(len(vs) - 1):
        for j in range(len(vs[0]) - 1):
            f = bm.faces.new((vs[i][j], vs[i][j + 1], vs[i + 1][j + 1], vs[i + 1][j]))
            f.smooth = True
            for lp in f.loops: lp[uvlay].uv = skin_uv


def ring(c, ax, e1, R, rr, a0, a1, n=18, m=8):  # un tore (ou son arc a0..a1) autour de ax, centré en c
    e2 = np.cross(ax, e1)
    rows = []
    for k in range(n + 1):
        t = a0 + (a1 - a0) * k / n
        rad = np.cos(t) * e1 + np.sin(t) * e2
        rows.append([c + rad * (R + rr * np.cos(u)) + ax * rr * np.sin(u) for u in np.linspace(0, 2 * np.pi, m + 1)])
    quads(rows)


def capsule(a, b, rr, n=8, m=10):  # un fuseau arrondi de a à b
    ax = (b - a) / np.linalg.norm(b - a); e1 = np.cross(ax, [0.3, 0.5, 0.8]); e1 /= np.linalg.norm(e1); e2 = np.cross(ax, e1)
    rows = []
    for k in range(m + 1):
        t = k / m; s_ = np.sin(np.pi * t) ** 0.35  # bouts arrondis
        c = a + (b - a) * t
        rows.append([c + rr * s_ * (np.cos(u) * e1 + np.sin(u) * e2) for u in np.linspace(0, 2 * np.pi, n + 1)])
    quads(rows)


FT = 0.04  # l'épaisseur d'un doigt
FW = FT * 0.8  # leur pas le long du bâton : serrés, ils se touchent (écartés, le poing se lisait comme un ressort)
toward = -h  # du bâton vers le poignet


def blob(c, ex, ey, ez, ax, ay, az, p=2.6, n=16, m=12):  # un pavé arrondi (superellipsoïde) de demi-axes ax, ay, az
    sg = lambda x, e: np.sign(x) * np.abs(x) ** e
    rows = []
    for i in range(m + 1):
        th = -np.pi / 2 + np.pi * i / m
        rows.append([c + ex * ax * sg(np.cos(th), 2 / p) * sg(np.cos(ph), 2 / p) + ey * ay * sg(np.cos(th), 2 / p) * sg(np.sin(ph), 2 / p)
                     + ez * az * sg(np.sin(th), 2 / p) for ph in np.linspace(0, 2 * np.pi, n + 1)])
    quads(rows)


# les quatre doigts : l'index en haut, l'auriculaire en bas, un peu plus fin, refermés autour du bâton
for k, sc_ in enumerate((1.0, 1.0, 0.95, 0.85)):
    off = (1.5 - k) * FW
    ring(grip + d_ * off, d_, toward, RS + FT * 0.5 * sc_, FT * 0.5 * sc_, -0.6, 2 * np.pi + 0.6, n=24)
# la paume et le dos de la main : un pavé arrondi plein du poignet jusqu'aux doigts
L0 = float((grip - WR2) @ h) - RS * 0.4
blob(WR2 + h * (L0 / 2 + 0.005) + d_ * 0.2 * FW, h, n_, d_, L0 / 2 + 0.02, RS + FT * 0.75, 2.1 * FW + FT * 0.35)
# le pouce : de la base de la paume, côté index, refermé par-dessus l'index autour du bâton
ring(grip + d_ * (1.5 * FW + FT * 0.75), d_, toward, RS + FT * 0.42, FT * 0.42, -0.4, 2.0)
capsule(WR2 + h * 0.3 * L0 + d_ * 1.6 * FW + n_ * (RS * 0.5), grip + d_ * (1.5 * FW + FT * 0.75) + toward * (RS + FT * 0.42), FT * 0.48)
bm.to_mesh(me); bm.free(); me.update()
nv = len(me.vertices)
fist = np.zeros(nv, bool); fist[nv - len(new):] = True
for nm in ("_ARM", "_FORE"):
    a_ = np.zeros(nv, np.float32); me.attributes[nm].data.foreach_get("value", a_); a_[fist] = 1
    me.attributes[nm].data.foreach_set("value", a_)
print("poing", int(fist.sum()), "sommets ; doigt", round(FT, 3), flush=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=95,
                          export_apply=True, export_attributes=True)
print("->", dst)
