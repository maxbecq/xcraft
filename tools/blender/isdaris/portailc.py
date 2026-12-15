# blender -b -P portailc.py  →  portailc.glb + rendus/portailc-*.png
# Portail Isdaris, piste C « Monolithe fendu », d'après xcraft-revues/isdaris/remakes-1012/affine/portail-C2.png.
# Façade vers -y. La vue de profil de la planche est fausse : le modèle suit la face et le 3/4.
# Depuis le 14/12 (grille 3×3 de l'équilibreur, mail du 12/12) le Portail est seul en case 5 : son plot et ses trois extensions
# (Miniportail, Cuve génétique, Laboratoire) sont devenus des modules à part, sur leur propre socle (portail_modules.py).
# Tout est dans ce dossier (kit.py, portailc_kit.py, textures/marbre-v2.jpg). Modèle du jeu : node tools/meshy/fable.mjs tools/blender/isdaris
# public/models portail, puis SIZE=1024 bash tools/meshy/compress.sh public/models/portail-meshy.glb.
import os, sys, math
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
from portailc_kit import *

reset()
M, BL, CYM, HAL = materiaux()

# ---- Socle : trois gradins. Entre le premier et le deuxième, la bande bleue en retrait.
Z1, ZB, Z2, Z3 = 0.24, 0.32, 0.64, 1.0   # haut du gradin 1, de la bande, du gradin 2, du gradin 3
base = gradin("g1", 0, 0, 4.6, 3.0, 0, Z1, 0.2, M)
base += gradin("g2", 0, 0, 4.2, 2.6, ZB, Z2, 0.16, M) + gradin("g3", 0, 0, 3.66, 2.06, Z2, Z3, 0.1, M)
base += [prism("bande", rect(0, 0, 4.48, 2.88, 0.18), Z1, ZB, BL, 0)]
# ---- Rampe devant, du sol au dessus du gradin 3, un peu plus large en bas.
YR0, YR1, WR0, WR1 = -2.95, -1.03, 0.7, 0.54
base.append(loft("rampe", [(-WR0, YR0), (WR0, YR0), (WR1, YR1), (-WR1, YR1)], 0, [(-WR0, YR0), (WR0, YR0), (WR1, YR1), (-WR1, YR1)], [0.05, 0.05, Z3, Z3], M, 0))
# ---- Monolithe fendu.
W, D, H, G = 3.0, 1.4, 4.3, 0.135
base += monolithe(W, D, H, Z3, G, 0.06, 0.3, 0.38, "moitie", M)
# ---- Couleur du joueur (point 281) : un panneau mat par moitié, en façade et au dos, comme les panneaux `bleu` des autres bâtiments Isdaris.
TM = blue()
base += [box("panneau", sx * (W / 2 - 0.62), sy * (D / 2 + 0.01), Z3 + 0.4, 0.62, 0.04, H - 1.25, TM, 0.01) for sx in (-1, 1) for sy in (-1, 1)]
b = group("base", base); box_uv(b)

f = box("fx_fente", 0, 0, Z3, 2 * G + 0.02, D - 0.2, H - 0.12, CYM, 0); bbox_uv(f)
ZC, RC = Z3 + 0.5 * H, 0.48
c = group("fx_cyan_cercle", [anneau("cercle", lambda r, a, s=s: (r * math.cos(a), s * (D / 2 + 0.015), ZC + r * math.sin(a)), RC - 0.11, RC, (0, s, 0), CYM) for s in (-1, 1)]); bbox_uv(c)

tris = sum(len(q.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for q in o.data.polygons)
names = sorted(o.name for o in bpy.data.objects if o.type == "MESH")
print("TRIS", tris, "OBJETS", names)
assert names == ["base", "fx_cyan_cercle", "fx_fente"], names
assert tris < 4500, tris
export(os.path.join(here, "portailc.glb"))

RES = int(os.environ.get("RES", 1536)); R = lambda n: os.path.join(here, "rendus", f"portailc-{n}.png")
VUES = dict(sun=2.4, amb=0.45)
for nom, az, cible, large, el in (("face", 0, (0, 0, 2.6), 8.6, 10), ("planche", 27, (0, 0, 2.3), 9.6, 30), ("jeu", -52, (0, 0, 2.0), 9.6, 45),
                                  ("dessus", 0, (0, 0, 0), 9.6, 89.9), ("dos", 215, (0, 0, 2.3), 9.6, 30)):
    shot(R(nom), az, cible, large, RES, el, **VUES)
