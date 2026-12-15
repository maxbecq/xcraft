# python3 verre-texture.py  →  textures/verre.jpg : le vitrage de la flèche gauche, redressé depuis la planche 2D (3d/src/portail.png).
# Dans la 2D le verre est une bande en gradins de 12 à 24 px de large sur 353 px de haut. Chaque ligne est prise entre ses deux bords
# (relevés à la main, 2 px de marge) et étalée sur toute la largeur : le bord en gradins devient droit. Gauche de l'image = extérieur de la flèche.
import os
from PIL import Image, ImageFilter
here = os.path.dirname(os.path.abspath(__file__)); W, H = 128, 1024
src = Image.open(os.path.join(here, "../src/portail.png")).convert("RGB")
EDGE = [(425, 325, 337), (515, 325, 337), (535, 313, 337), (625, 313, 337), (648, 302, 326), (778, 302, 326)]  # y, bord gauche, bord droit
def span(y):
    for (ya, la, ra), (yb, lb, rb) in zip(EDGE, EDGE[1:]):
        if y <= yb: t = (y - ya) / (yb - ya); return la + (lb - la) * t + 2, ra + (rb - ra) * t - 2
out = Image.new("RGB", (W, H))
for j in range(H):
    y = 425 + 353 * j / (H - 1); a, b = span(y)
    out.paste(src.resize((W, 1), Image.BICUBIC, box=(a, y - 0.5, b, y + 0.5)), (0, j))
out.filter(ImageFilter.GaussianBlur(1.2)).save(os.path.join(here, "textures", "verre.jpg"), quality=92); print(out.size)
