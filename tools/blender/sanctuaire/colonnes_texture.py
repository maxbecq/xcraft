"""The fallen columns' one texture (backlog 690), 1024 x 1024, from a flat stone painted for it: no light in it but the flutes'
own hollows, the pieces being turned any way in the game. colonnes_texture.py <stone.png> <out.png>
Left: the shaft unrolled, twelve flutes across, long then short; right: three broken ends, plain stone below. See colonnes.py."""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
gen = np.random.default_rng(690)
T = np.asarray(Image.open(sys.argv[1]).convert('RGB').resize((1024, 1024), Image.LANCZOS), np.float32) / 255
T = np.clip((T * 0.45 + T.mean(-1, keepdims=True) * 0.55) * np.array((1.1, 1.19, 1.13), np.float32), 0, 1)  # the board's pale sage stone
def blur(x, r): return gaussian_filter(x, (r, r) + (0,) * (x.ndim - 2), mode='wrap')
def noise(h, w, r): x = blur(gen.random((h, w)).astype(np.float32), r); return (x - x.mean()) / x.std()
def crop(x, y, w, h): return T[y:y + h, x:x + w].copy()
grey = lambda a: a.mean(-1, keepdims=True)
out = crop(0, 0, 1024, 1024)
def shaft(w, h, x, y):
    a = crop(x, y, w, h); a = (a - a.mean((0, 1))) * 1.25 + a.mean((0, 1))
    f = (np.arange(w) / w * 12) % 1; f = np.minimum(f, 1 - f) * 2  # 0 on a ridge, 1 in a hollow
    f = f[None] + noise(h, w, 9) * 0.05
    k = 1.06 - 0.14 * np.clip(f, 0, 1); k -= 0.5 * np.clip((f - 0.66) / 0.24, 0, 1) ** 1.5; k += 0.22 * np.clip(1 - f / 0.14, 0, 1) * np.clip(0.8 + noise(h, w, 6) * 0.5, 0, 1)
    a *= k[..., None]
    d = np.minimum(np.arange(h), h - 1 - np.arange(h))[:, None] + noise(h, w, 5) * 2.5  # its two ends: chipped, paler
    a = a + np.clip(1 - d / 7, 0, 1)[..., None] * 0.16 - (np.clip(1 - np.abs(d - 9) / 3, 0, 1) * 0.09)[..., None]
    return a
def cracks(a, n, long):
    h, w = a.shape[:2]; m = np.zeros((h, w), np.float32)
    for _ in range(n):
        x, y, q = gen.uniform(0, w), gen.uniform(0, h), gen.uniform(0, 6.28)
        for _ in range(int(long)):
            q += gen.normal(0, 0.1) + (gen.normal(0, 0.5) if gen.random() < 0.05 else 0); x += np.cos(q); y += np.sin(q)
            if 1 <= x < w - 2 and 1 <= y < h - 2: m[int(y), int(x)] = 1
    dark = blur(m, 0.7)[..., None]; lit = np.roll(blur(m, 0.8), (2, 2), (0, 1))[..., None]
    return a * (1 - 0.6 * np.clip(dark * 1.7, 0, 1)) + 0.12 * lit * (1 - dark)
def moss(a, much):
    n = noise(*a.shape[:2], 16) + 0.45 * noise(*a.shape[:2], 3); k = np.clip((n - much) * 2.2, 0, 1)[..., None]
    g = np.array([0.2, 0.31, 0.1]) * (1 + 0.3 * noise(*a.shape[:2], 1.3))[..., None]
    return a * (1 - k) + g * k
for (y, h, n) in ((0, 448, 5), (448, 208, 3), (656, 208, 3)): out[y:y + h, :512] = moss(cracks(shaft(512, h, int(gen.integers(0, 300)), y), n, 110), 1.75)
yy, xx = np.mgrid[0:170, 0:170]; r = np.hypot(xx - 84.5, yy - 84.5) / 80; q = np.arctan2(yy - 84.5, xx - 84.5)
for k in range(3):
    a = crop(520 + k * 150, 700, 170, 170) * 1.06
    wob = noise(170, 170, 9) * 8 + noise(170, 170, 3) * 2; lines = np.full((170, 170), 9.0)  # split from a heart out to the edge, as stone drums do
    for j in range(3): c = j * 2.1 + gen.uniform(-0.6, 0.6); d = np.abs((q - c - 0.012 * wob / np.maximum(r, 0.15) + np.pi) % (2 * np.pi) - np.pi) * r * 80; lines = np.minimum(lines, np.where(r > (0, 0.35, 0.6)[j], d, 9))
    a *= (1 - 0.55 * np.clip(1.2 - lines, 0, 1))[..., None]; a += (np.clip(1 - np.abs(lines - 2.6), 0, 1) * 0.07)[..., None]
    a += np.clip((r - 0.9 + noise(170, 170, 4) * 0.03) * 8, 0, 1)[..., None] * 0.14
    out[:170, 512 + k * 170:512 + k * 170 + 170] = moss(a, 2.1)
p = crop(512, 170, 512, 854); p = (p - p.mean((0, 1))) * 1.2 + p.mean((0, 1)) * 1.06; out[170:1024, 512:1024] = moss(cracks(p, 6, 120), 1.9)
Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(sys.argv[2])
