# python3 voile-texture.py  →  textures/voile.jpg : le voile de la porte, redressé depuis la planche 2D (3d/src/portail.png).
# Cadre du voile dans la 2D (px) : bords x 507 et 560, clé y 435, pied y 768 à gauche et 760 à droite (léger biais de la vue).
# Hors du voile (coins, liseré blanc du bord), chaque ligne est prolongée par la couleur du bord : la texture peut onduler sans montrer la pierre.
import os
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__)); W, H = 256, 1024
src = Image.open(os.path.join(here, "../src/portail.png")).convert("RGB")
t = src.transform((W, H), Image.QUAD, (507, 439, 507, 768, 560, 760, 560, 431), Image.BICUBIC)
# Dans la 2D le haut du voile est décentré (les nervures proches le cachent) : son bord gauche part en arc de cercle depuis la ligne 270
# jusqu'à la clé, le bord droit depuis la ligne 190. Contour relevé à la main sur l'image redressée, avec 8 px de marge.
px = t.load(); RA, RB = (255 ** 2 + 120 ** 2) / 240, (170 ** 2 + 107 ** 2) / 214
for y in range(H - 1, -1, -1):
    if y < 24:
        for x in range(W): px[x, y] = px[x, 24]
        continue
    a, b = 16 + (int(RA - (RA * RA - (270 - y) ** 2) ** 0.5) if y < 270 else 0), 245 - (int(RB - (RB * RB - (190 - y) ** 2) ** 0.5) if y < 190 else 0)
    a, b = min(a, 126), max(b, 134)
    for x in range(a): px[x, y] = px[a, y]
    for x in range(b + 1, W): px[x, y] = px[b, y]
t.save(os.path.join(here, "textures", "voile.jpg"), quality=92); print(t.size)
