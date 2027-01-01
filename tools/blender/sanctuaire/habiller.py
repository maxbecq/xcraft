"""The temples' paint (backlog 690): the passes of temples.py put together, grass and moss blade by blade, the board's own ivy.
habiller.py <racines|porte> <board.png> <passes folder> <out.png>: the temple alone, clear round it, at the board's framing."""
import json, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
NAME, BOARD, IN, OUT = sys.argv[1:5]
rnd = random.Random(7); gen = np.random.default_rng(7)
def load(n): return np.asarray(Image.open(f'{IN}/{NAME}-{n}.png').convert('RGBA'), np.float32) / 255
col, kind, light, free = (load(n) for n in ('couleur', 'genre', 'lumiere', 'libre'))
H2, W2 = col.shape[:2]
grey = lambda a: a[..., :3].mean(-1)
shade = np.clip(grey(light) / np.maximum(grey(free), 0.05), 0, 1)
wood = kind[..., 2] > 0.5; ground = kind[..., 1] > 0.5
full = np.where(wood, np.clip(grey(light) / 0.66, 0.25, 1.15), shade ** 1.25 * 0.9 + 0.1)
rgb = col[..., :3] * full[..., None]
if NAME == 'racines': rgb[ground] = np.array([0.07, 0.15, 0.05]) * (0.35 + 0.65 * full[ground][:, None])
# the earth's rim: worn away in patches, the blades below carry it out again
def blur(a, r): return np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255
solid = col[..., 3]
field = blur((solid > 0.5).astype(np.float32), 26); n = blur(gen.random((H2, W2)).astype(np.float32), 9); n = (n - n.mean()) / n.std()
alpha = np.where(ground, np.clip((field - 0.72 + n * 0.1) * 7, 0, 1) * solid, solid)
pic = Image.fromarray((np.clip(np.dstack([rgb, alpha]), 0, 1) * 255).astype(np.uint8), 'RGBA')
# --- ivy: the board's own leaves, lifted by their green; where each bunch hangs now (the pixel its top left corner goes to)
board = Image.open(BOARD).convert('RGB')
IVY = {'racines': [((405, 285, 545, 545), (384, 268), 1.0), ((778, 395, 836, 560), (775, 436), 1.0)], 'porte': [((460, 345, 525, 485), (474, 364), 1.0), ((740, 325, 780, 420), (812, 318), 1.0), ((442, 480, 478, 540), (474, 486), 1.0)]}[NAME]
def hang(pic):
    for (x0, y0, x1, y1), (px, py), s in IVY:
        a = np.asarray(board.crop((x0, y0, x1, y1)).resize((int((x1 - x0) * 2 * s), int((y1 - y0) * 2 * s)), Image.LANCZOS), np.float32) / 255
        g = np.clip((a[..., 1] - np.maximum(a[..., 0] * 1.06, a[..., 2] * 1.25)) * 14 - 0.35, 0, 1)
        g = blur(g, 1.2); g = np.clip(g * 1.7 - 0.3, 0, 1)
        leaf = Image.fromarray((np.dstack([a, g]) * 255).astype(np.uint8), 'RGBA')
        drop = Image.new('RGBA', leaf.size, (0, 8, 8, 0)); drop.putalpha(leaf.getchannel('A').filter(ImageFilter.GaussianBlur(4)).point(lambda v: int(v * 0.6)))
        mask = pic.getchannel('A'); pic.alpha_composite(drop, (px * 2 + 5, py * 2 + 7)); pic.alpha_composite(leaf, (px * 2, py * 2))
    return pic
pic = hang(pic)
# --- grass and moss, far ones first, each in the light of where it stands
TONES = [(18, 40, 14), (34, 66, 18), (58, 92, 22), (88, 120, 28), (122, 146, 40)] if NAME == 'racines' else [(26, 36, 14), (48, 62, 18), (78, 90, 24), (108, 116, 30), (138, 142, 44)]
blades = ImageDraw.Draw(pic)
for x, y, earthy, g in sorted(json.load(open(f'{IN}/{NAME}-herbe.json')), key=lambda t: t[1]):
    X, Y = x * 2, y * 2; i, j = int(min(max(Y, 0), H2 - 1)), int(min(max(X, 0), W2 - 1))
    lit = shade[i, j] if solid[i, j] > 0.5 else 1
    if earthy and field[i, j] < 0.6 + 0.12 * rnd.random(): continue
    for _ in range(3 if earthy else 2):
        t = min(4, max(0, int(rnd.gauss(1.5 + 1.6 * g, 0.9)))); c = tuple(int(v * (0.3 + 0.7 * lit)) for v in TONES[t])
        a, r = rnd.gauss(0, 0.55), rnd.uniform(7, 17) * (1 if earthy else 0.6)
        bx, by = X + rnd.uniform(-5, 5), Y + rnd.uniform(-3, 3); tx, ty = bx + np.sin(a) * r, by - np.cos(a) * r * 0.8
        mx, my = (bx + tx) / 2 - np.cos(a) * r * 0.12, (by + ty) / 2; w = rnd.uniform(1.1, 2.1)
        blades.polygon([(bx - w, by), (mx - w * 0.8, my), (tx, ty), (mx + w * 0.8, my), (bx + w, by)], fill=c + (255,))
# the rim goes out into the paving: thinner and thinner, in patches, no edge to be seen
wide = blur(gen.random((H2, W2)).astype(np.float32), 34); wide = (wide - wide.mean()) / wide.std()
out, torn = (0.62, 0.11) if NAME == 'racines' else (0.42, 0.05)  # the door's earth is thin under its steps
fade = np.clip((field - out + n * 0.07 + wide * torn) * 2.6, 0, 1); fade = fade * fade * (3 - 2 * fade)
stones = blur(((kind[..., 0] + kind[..., 2]) > 0.5).astype(np.float32), 1)
px = np.asarray(pic, np.float32).copy(); px[..., 3] *= np.maximum(fade, np.clip(stones * 1.5, 0, 1)); pic = Image.fromarray(px.astype(np.uint8), 'RGBA')
pic = pic.resize((W2 // 2, H2 // 2), Image.LANCZOS); pic.save(OUT)
