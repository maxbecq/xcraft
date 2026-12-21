# Boards of point 432 from tools/blender/z_plateforme_etapes.py's stills: the hologram steps banded and tinted as the
# Déphasage's (cyan, bands sliding sideways, a magenta split), then each option's four steps side by side, captioned.
# Usage: python3 tools/blender/z_plateforme_planche.py <stills dir> <out dir>
import os
import random
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFont

src, out = sys.argv[1:3]
os.makedirs(out, exist_ok=True)
FONT = '/System/Library/Fonts/Supplemental/Arial.ttf'


def holo(name, p):
    base = Image.open(f'{src}/{name}.png').convert('RGBA')
    unit = Image.open(f'{src}/{name}-holo.png').convert('RGBA')
    rnd = random.Random(name)
    r, g, b, a = unit.split()
    lum = Image.merge('RGB', (r, g, b)).convert('L')
    cyan = Image.merge('RGB', (lum.point(lambda v: v * 0.35), lum.point(lambda v: min(255, 60 + v * 1.1)), lum.point(lambda v: min(255, 90 + v * 1.2))))
    colour = Image.blend(cyan, Image.merge('RGB', (r, g, b)), p ** 2)
    alpha = a.point(lambda v: int(v * (0.35 + 0.65 * p)))
    layer = Image.merge('RGBA', (*colour.split(), alpha))
    banded = Image.new('RGBA', layer.size)
    y = 0
    while y < layer.height:  # bands sliding sideways, less as it comes into phase
        h = rnd.randint(6, 26)
        dx = int(rnd.choice([0, 0, 1, -1]) * rnd.randint(4, 22) * (1 - p))
        banded.paste(layer.crop((0, y, layer.width, y + h)), (dx, y))
        y += h
    ghost = banded.copy()  # the magenta split
    gr, gg, gb, ga = ghost.split()
    ghost = Image.merge('RGBA', (gr.point(lambda v: 255 if v else 0), gg.point(lambda v: 0), gb.point(lambda v: 200 if v else 0), ga.point(lambda v: int(v * 0.35 * (1 - p)))))
    base.alpha_composite(ImageChops.offset(ghost, int(10 * (1 - p)) + 2, 0))
    base.alpha_composite(banded)
    return base.convert('RGB')


def still(name):
    if os.path.exists(f'{src}/{name}-holo.png'):
        return holo(name, {'B1': 0.25, 'B2': 0.6, 'B3': 0.92}[name])
    return Image.open(f'{src}/{name}.png').convert('RGB')


def board(key, title, captions):
    crop = (120, 60, 820, 640)
    w, h = crop[2] - crop[0], crop[3] - crop[1]
    top, cap = 70, 96
    page = Image.new('RGB', (w * 4, top + h + cap), (238, 238, 238))
    d = ImageDraw.Draw(page)
    d.text((20, 16), title, font=ImageFont.truetype(FONT, 34), fill=(30, 30, 30))
    small = ImageFont.truetype(FONT, 22)
    for i, text in enumerate(captions):
        page.paste(still(f'{key}{i + 1}').crop(crop), (i * w, top))
        d.text((i * w + 14, top + 8), str(i + 1), font=ImageFont.truetype(FONT, 40), fill=(40, 40, 40))
        for k, line in enumerate(text.split('\n')):
            d.text((i * w + 16, top + h + 12 + k * 28), line, font=small, fill=(40, 40, 40))
    page.save(f'{out}/432-option-{key}.png')


DOWN = 'prêt : il descend la rampe\net rejoint son point de sortie'
board('A', 'A — assemblage sur le pont (celui du jeu aujourd’hui), puis la descente par la rampe', [
    'le bras soude le socle\ncouche par couche, ligne cyan', 'à mi-hauteur', 'terminé sur le pont', DOWN])
board('B', 'B — matérialisation glitch, comme le Déphasage : hologramme cyan qui se fige', [
    'hologramme pâle, bandes\nqui glissent, reflet magenta', 'il s’épaissit, les bandes\nse calment', 'presque solide,\nderniers sauts', DOWN])
board('C', 'C — monte-charge : une trappe s’ouvre au milieu du pont, l’unité monte', [
    'la trappe s’ouvre,\nliseré cyan', 'l’unité monte du puits', 'arrivée sur le pont,\nla trappe se referme', DOWN])
