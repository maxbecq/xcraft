"""The desert's scree at the cliffs' feet, for tools/biomes/textures.sh: small angular stones half sunk in dirt, calculated.

Out: a PPM that repeats without a seam, red and green the slope across x and y (0.5 = flat), blue the tone (dirt dark,
stones pale, each its own; the hollows round them darker). The light comes from the game.

python scree.py scree.ppm [rock]   (`rock`: the strange world's bare plateaus, a broken bedrock under more stones; needs numpy: Blender's own Python has it)"""
import sys

import numpy as np

N = 1024
ROCK = len(sys.argv) > 2
f = np.fft.fftfreq(N, 1 / N)
kx, ky = np.meshgrid(f, f)
rng = np.random.default_rng(5)


def blur(img, cells):
    return np.fft.ifft2(np.fft.fft2(img) * np.exp(-(kx ** 2 + ky ** 2) / (2 * cells ** 2))).real


def soft(cells, seed):
    n = blur(np.random.default_rng(seed).normal(size=(N, N)), cells)
    return (n - n.mean()) / n.std()


# Dirt: lumps of every size, none of them drawn.
h = soft(6, 1) * 2.0 + soft(25, 2) * 0.8 + soft(90, 3) * 0.35 + soft(260, 4) * 0.12
tone = 0.30 + 0.035 * soft(9, 6) + 0.03 * soft(200, 7)
rough = soft(130, 10) + soft(45, 11) * 1.4
where = soft(5, 8)  # stones in drifts, bare dirt between
sizes = np.concatenate([rng.uniform(16, 28, 130), rng.uniform(8, 16, 750), rng.uniform(4, 8, 2600), rng.uniform(2, 4, 4500)])[::-1]
if ROCK:  # the bedrock's low broken shelves first, overlapping, then the stones on them
    sizes = np.concatenate([rng.uniform(60, 130, 110), rng.uniform(29, 60, 330), sizes, rng.uniform(5, 12, 900)])
for r in sizes:
    shelf = r > 29
    x, y = rng.integers(N), rng.integers(N)
    if not shelf and where[y, x] + rng.normal(0, 0.45) < (0.1 if r > 8 else -0.2):
        continue
    R = int(r * 1.6) + 2
    v, u = np.mgrid[-R:R + 1, -R:R + 1].astype(float)
    # A broken stone: a tilted top cut by a few flat faces, of uneven reach.
    n = rng.integers(6, 10)
    t = (np.arange(n) + rng.uniform(-0.28, 0.28, n)) * 2 * np.pi / n + rng.uniform(0, 7)
    a = rng.uniform(0, np.pi)
    s = np.full(u.shape, 9e9)
    for k in t:
        # longer one way than the other
        reach = r * rng.uniform(0.75, 1.1) * (0.68 + 0.32 * abs(np.cos(k - a)))
        s = np.minimum(s, (reach - (u * np.cos(k) + v * np.sin(k))) * rng.uniform(0.5, 1.3))
    lean = rng.uniform(0, 2 * np.pi)
    top = r * rng.uniform(0.3, 0.55) + (u * np.cos(lean) + v * np.sin(lean)) * rng.uniform(0.1, 0.4)
    if shelf:  # flat-topped, a little tilted, its flanks steep
        top = rng.uniform(6, 15) + (u * np.cos(lean) + v * np.sin(lean)) * rng.uniform(0.08, 0.26)
    s = np.minimum(s, top) + rough[(y + v.astype(int)) % N, (x + u.astype(int)) % N] * (0.3 if shelf else min(r * 0.02, 0.35))
    yy, xx = (y + v.astype(int)) % N, (x + u.astype(int)) % N
    old = h[yy, xx]
    base = old.mean() - (rng.uniform(2, 6) if shelf else r * 0.12)  # sunk
    on = base + s > old
    on &= s > 0
    h[yy, xx] = np.where(on, base + s, old)
    tone[yy, xx] = np.where(on, (rng.uniform(0.27, 0.36) if shelf else rng.uniform(0.38, 0.5)) + rough[yy, xx] * 0.02, tone[yy, xx])
h += soft(300, 9) * 0.12
if ROCK:  # its worn faces: lumps across the shelves, and scratches
    h += soft(14, 21) * 1.6 + soft(40, 22) * 0.5
h = blur(h, 300)
hollow = np.clip(blur(h, 60) - h, 0, 4) / 4
sx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2
sy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
tone = blur(tone, 330) * (1 - 0.8 * hollow)
img = np.stack([0.5 + 0.5 * np.clip(sx / 1.8, -1, 1), 0.5 + 0.5 * np.clip(sy / 1.8, -1, 1), np.clip(tone, 0, 1)], -1)
with open(sys.argv[1], "wb") as out:
    out.write(b"P6 %d %d 255\n" % (N, N) + (img * 255 + 0.5).astype("uint8").tobytes())
