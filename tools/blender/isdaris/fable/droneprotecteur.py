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
b = group("base", base); box_uv(b, 1.5)
c = prism("fx_cyan_ceinture", car(RC - 0.03), ZB - G, ZB + G, CYM, 0); bbox_uv(c)
k = loft("fx_coeur", car(0.004), ZP, car(rb(ZT0)), ZT0, CYM, 0); bbox_uv(k)
RHO, CP, EP = 0.64, 0.25, 0.03  # rayon de l'orbite, côté et épaisseur des plaques
s = group("spin_plaques", [place(box("plaque", 0, -RHO, ZB - EP / 2, CP, CP, EP, BL, 0.006), rotz(90 * i)) for i in range(4)]); box_uv(s)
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
assert names == ["base", "fx_coeur", "fx_cyan_ceinture", "fx_halo", "spin_plaques"], names
assert tris < 600, tris
