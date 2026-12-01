# NOM=bleu / NOM=rouge TEAM=c8402f blender -b -P psychoassembleur.py, puis python3 planche-equipes.py  →  $FABLE/psycho-assembleur-planche-v6.jpg :
# planche 2D | angle du jeu en bleu | en rouge, puis tourné de 70° en bleu | en rouge | gros plan du socle, bleu à gauche, rouge à droite.
import os
from PIL import Image, ImageDraw, ImageFont
here = os.environ.get("FABLE", "/Users/keub/Documents/INFORMATIQUE/Xcraft/recherches-visuelles/isdaris-batiments/3d/blender-fable")
C, PAD, HEAD = 1400, 24, 96
F = lambda n: ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", n)
R = lambda n: os.path.join(here, f"rendus/psychoassembleur-{n}.png")
out = Image.new("RGB", (3 * (C + PAD) + PAD, 2 * (C + HEAD + PAD) + PAD), (236, 236, 238)); d = ImageDraw.Draw(out)
def cell(i, titre, im):
    x, y = PAD + (i % 3) * (C + PAD), PAD + (i // 3) * (C + HEAD + PAD)
    d.text((x + C // 2, y + HEAD // 2), titre, font=F(54), fill=(40, 44, 60), anchor="mm"); out.paste(im.resize((C, C), Image.LANCZOS), (x, y + HEAD))
op = lambda f: Image.open(f).convert("RGB")
for i, (t, f) in enumerate((("Planche 2D choisie", os.path.join(here, "../src/nanoassembleur.png")), ("Angle du jeu, joueur bleu", R("jeu-bleu")), ("Angle du jeu, joueur rouge", R("jeu-rouge")),
                            ("Tourné de 70°, bleu", R("70-bleu")), ("Tourné de 70°, rouge", R("70-rouge")))):
    cell(i, t, op(f))
k = op(R("jeu-bleu")).width / 1024; b = tuple(int(v * k) for v in (402, 420, 622, 860))  # le socle, à l'angle du jeu
g = Image.new("RGB", (C, C), (236, 236, 238))
for j, n in enumerate(("bleu", "rouge")): g.paste(op(R("jeu-" + n)).crop(b).resize((C // 2 - 6, C), Image.LANCZOS), (j * (C // 2 + 6), 0))
cell(5, "Gros plan du socle, bleu | rouge", g)
out.save(os.path.join(here, f"psycho-assembleur-planche-v{os.environ.get('V', 6)}.jpg"), quality=92); print(out.size)
