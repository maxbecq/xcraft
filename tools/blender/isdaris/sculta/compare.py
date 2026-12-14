# python3 compare.py <nom> <planche-2d.png> [sortie.jpg] : la planche 2D à gauche, puis les rendus face, 3/4, profil et vue de planche.
import sys
from PIL import Image
R = "/Users/keub/Documents/INFORMATIQUE/xcraft-revues/isdaris/sculta-1412"
nom, ref = sys.argv[1:3]; out = sys.argv[3] if len(sys.argv) > 3 else f"{R}/{nom}-compare.jpg"
ims = [Image.open(ref).convert("RGB")] + [Image.open(f"{R}/{nom}-{v}.png").convert("RGB") for v in ("face", "trois-quarts", "profil", "planche")]
S = 600; s = Image.new("RGB", (S * 5, S), (30, 30, 34))
for k, i in enumerate(ims):
    i.thumbnail((S, S)); s.paste(i, (k * S + (S - i.width) // 2, (S - i.height) // 2))
s.save(out, quality=90); print(out)
