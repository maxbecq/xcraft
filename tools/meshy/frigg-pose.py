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
grip = V[hand].mean(0)
# le creux de la main : sous les doigts repliés, côté dehors (-x)
grip[0] -= 0.02  # (au milieu de la main, le bâton longeait le bord de ses doigts)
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
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=95,
                          export_apply=True, export_attributes=True)
print("->", dst)
