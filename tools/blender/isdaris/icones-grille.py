# python3 icones-grille.py <public/icons>  →  the Orbe's and the Trône's grid modules (point 321): mod*.png, 128 px, cut
# from the HD exports of their Sculta models (sculta/hd.py, 3/4 view on a flat grey ground, keyed out from the corners).
import sys
from PIL import Image, ImageDraw
R = "/Users/keub/Documents/INFORMATIQUE/xcraft-revues/isdaris"
SRC = {
    "modpyramide": f"{R}/extensions-jeu/pyramide-3-4.png", "modporte": f"{R}/extensions-jeu/porte-3-4.png",
    "modobservatoire": f"{R}/extensions-jeu/observatoire-3-4.png", "modautel": f"{R}/sculta-1412/hd-1412/autel-hd.png",
    "modrelais": f"{R}/sculta-1412/hd-1412/relais-hd.png", "modconcentrateur": f"{R}/sculta-1412/hd-1412/concentrateur-hd.png",
}
for n, f in SRC.items():
    i = Image.open(f).convert("RGBA").resize((640, 640), Image.LANCZOS)
    for c in ((0, 0), (639, 0), (0, 639), (639, 639)):
        ImageDraw.floodfill(i, c, (0, 0, 0, 0), thresh=6)
    i = i.crop(i.getbbox()); k = 112 / max(i.size)
    i = i.resize((round(i.width * k), round(i.height * k)), Image.LANCZOS); o = Image.new("RGBA", (128, 128)); o.alpha_composite(i, ((128 - i.width) // 2, (128 - i.height) // 2))
    o.save(f"{sys.argv[1]}/{n}.png")
