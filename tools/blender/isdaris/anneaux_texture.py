# python3 anneaux_texture.py  →  $FABLE/textures/anneaux.png (bandeau des anneaux du Psycho-assembleur, recadré) et anneaux-lueur.png
# (son liseré cyan seul, sur noir : texture d'émission). Source : la texture donnée par l'utilisateur, fond noir autour du bandeau.
import os
from PIL import Image
here = os.environ.get("FABLE", "/Users/keub/Documents/INFORMATIQUE/Xcraft/recherches-visuelles/isdaris-batiments/3d/blender-fable")
SRC = os.environ.get("SRC", "/Users/keub/Documents/INFORMATIQUE/xcraft-revues/psycho-assembleur/anneaux-texture.png")
im = Image.open(SRC).convert("RGB").crop((166, 83, 1306, 232))  # le bandeau seul : du dessus blanc au liseré cyan
glow = Image.new("RGB", im.size)
for y in range(im.height):
    for x in range(im.width):
        r, g, b = im.getpixel((x, y))
        if g > 170 and b > 200 and r < 210 and b - r > 30: glow.putpixel((x, y), (r, g, b))  # cyan seulement : ni le blanc, ni le bleu
im.save(os.path.join(here, "textures", "anneaux.png")); glow.save(os.path.join(here, "textures", "anneaux-lueur.png")); print(im.size)
