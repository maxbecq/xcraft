# python3 icones.py <dossier des rendus 512 px de nanoext.py (ICONES=…)> <public/icons>  →  mod*.png, 128 px, dessin cadré à 112 px
import sys
from PIL import Image
for n in ("modassembleur", "modbalise", "modtotem"):
    i = Image.open(f"{sys.argv[1]}/{n}.png").convert("RGBA"); i = i.crop(i.getbbox()); k = 112 / max(i.size)
    i = i.resize((round(i.width * k), round(i.height * k)), Image.LANCZOS); o = Image.new("RGBA", (128, 128)); o.alpha_composite(i, ((128 - i.width) // 2, (128 - i.height) // 2))
    o.save(f"{sys.argv[2]}/{n}.png")
