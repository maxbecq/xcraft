# V=3 python3 planche.py  →  $FABLE/psycho-assembleur-planche-v$V.jpg : planche 2D | angle du jeu | formes en gris mat, puis tourné de 70° | dos | gris tourné.
import os
from PIL import Image, ImageDraw, ImageFont
here = os.environ.get("FABLE", "/Users/keub/Documents/INFORMATIQUE/Xcraft/recherches-visuelles/isdaris-batiments/3d/blender-fable")
C, PAD, HEAD = 1400, 24, 96
F = lambda n: ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", n)
R = lambda n: f"rendus/psychoassembleur-{n}.png"
cells = [("Planche 2D choisie", "../src/nanoassembleur.png"), ("3D, angle du jeu", R("jeu")), ("Formes seules, gris mat", R("gris")),
         ("3D, tourné de 70°", R("70")), ("3D, dos", R("dos")), ("Formes seules, tourné de 70°", R("gris70"))]
out = Image.new("RGB", (3 * (C + PAD) + PAD, 2 * (C + HEAD + PAD) + PAD), (236, 236, 238)); d = ImageDraw.Draw(out)
for i, (titre, f) in enumerate(cells):
    x, y = PAD + (i % 3) * (C + PAD), PAD + (i // 3) * (C + HEAD + PAD)
    d.text((x + C // 2, y + HEAD // 2), titre, font=F(54), fill=(40, 44, 60), anchor="mm")
    out.paste(Image.open(os.path.join(here, f)).convert("RGB").resize((C, C), Image.LANCZOS), (x, y + HEAD))
out.save(os.path.join(here, f"psycho-assembleur-planche-v{os.environ.get("V", 3)}.jpg"), quality=92); print(out.size)
