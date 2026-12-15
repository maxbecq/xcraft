# python3 calcaire-texture.py  →  textures/calcaire.jpg : pierre calcaire claire à blocs lisibles, 512 px, tuilable (4 assises, joints décalés).
import os, random
from PIL import Image, ImageDraw, ImageFilter
here = os.path.dirname(os.path.abspath(__file__)); N, H, L, J = 512, 128, 256, 3
random.seed(7); im = Image.new("RGB", (N, N)); d = ImageDraw.Draw(im)
for r in range(4):
    for c in range(-1, 3):
        x = c * L + (L // 2 if r % 2 else 0); k = random.uniform(0.93, 1.05); col = tuple(int(v * k) for v in (205, 194, 172))
        for xx in (x, x + N, x - N): d.rectangle((xx, r * H, xx + L - 1, r * H + H - 1), fill=col, outline=None)
grain = Image.effect_noise((N, N), 14).filter(ImageFilter.GaussianBlur(1.2)).convert("RGB")
im = Image.blend(im, Image.composite(im, grain, Image.new("L", (N, N), 200)), 1.0); d = ImageDraw.Draw(im)
JC = (150, 141, 126)
for r in range(4):
    d.rectangle((0, r * H, N, r * H + J - 1), fill=JC)
    for c in range(3):
        x = (c * L + (L // 2 if r % 2 else 0)) % N; d.rectangle((x, r * H, x + J - 1, r * H + H), fill=JC)
im.save(os.path.join(here, "textures", "calcaire.jpg"), quality=90); print(im.size)
