"""Two pictures of the desert's ground, for tools/biomes/textures.sh.

Wind ripples of the desert's sand banks: not drawn, but left by grains blown over a wrapping square (so the picture
repeats without a seam). Forks, dying crests and uneven spacing come by themselves.
Out: a PPM, red and green the slope across x and y (0.5 = flat), blue the height.

Fine gravel of its stony flats: a height as a PGM (0.5 = the ground), grains of two to six pixels, denser here than there.

python desert.py ripples.ppm gravel.pgm   (needs numpy: Blender's own Python has it)"""
import sys

import numpy as np

N = 1024
f = np.fft.fftfreq(N, 1 / N)
kx, ky = np.meshgrid(f, f)


def soft(cells, seed):
    """Wrapping smooth noise, 0..1."""
    g = np.random.default_rng(seed).normal(size=(N, N))
    n = np.fft.ifft2(np.fft.fft2(g) * np.exp(-(kx ** 2 + ky ** 2) / (2 * cells ** 2))).real
    return (n - n.min()) / (n.max() - n.min())


def wind(steps, seed):
    """Sand blown down y: each grain knocked loose hops some way (further off a crest) and lands there; the faces turned to
    the wind lose most, and the ground slumps a little at each step. Heights in pixels."""
    rng = np.random.default_rng(seed)
    y0, x0 = np.mgrid[0:N, 0:N]
    h = rng.normal(0, 0.05, (N, N))
    turn = (soft(4, seed + 1) - 0.5) * 0.6  # the wind's way and the hop change slowly from place to place
    hop = 6 * (0.55 + 0.9 * soft(5, seed + 2))
    c, s = np.cos(turn), np.sin(turn)
    for _ in range(steps):
        up = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2 * c + (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2 * s
        gone = 0.1 * np.clip(1 + up / 0.35, 0, 2.5)
        far = np.maximum(hop + h, 1) * np.clip(1 + 0.35 * rng.normal(size=(N, N)), 0.2, 2)
        y, x = y0 + far * c, x0 + far * s
        j, i = np.floor(y).astype(int), np.floor(x).astype(int)
        b, a = y - j, x - i
        for jj, ii, w in ((j, i, (1 - b) * (1 - a)), (j, i + 1, (1 - b) * a), (j + 1, i, b * (1 - a)), (j + 1, i + 1, b * a)):
            h += np.bincount((jj % N * N + ii % N).ravel(), (gone * w).ravel(), N * N).reshape(N, N)
        h -= gone
        across, along = (np.roll(h, 1, 0) + np.roll(h, -1, 0)) / 2 - h, (np.roll(h, 1, 1) + np.roll(h, -1, 1)) / 2 - h
        h += 0.06 * across + 0.14 * along
    return h - h.mean()


h = wind(420, 3)[::-1]  # the steep sides to the sun: pale crests, where thin shadows looked like cracks
h = np.fft.ifft2(np.fft.fft2(h) * np.exp(-(kx ** 2 + ky ** 2) / (2 * 125 ** 2))).real  # the last grains rubbed out
sx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2
sy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
m = np.percentile(np.abs(sy), 99.7)
img = np.stack([0.5 + 0.5 * np.clip(sx / m, -1, 1), 0.5 + 0.5 * np.clip(sy / m, -1, 1), np.clip(0.5 + h / np.percentile(np.abs(h), 99.5) / 2, 0, 1)], -1)
with open(sys.argv[1], "wb") as out:
    out.write(b"P6 %d %d 255\n" % (N, N) + (img * 255 + 0.5).astype("uint8").tobytes())

W, H = 1024, 768
rng = np.random.default_rng(23)
grey = np.full((H, W), 0.5)
dense = soft(6, 31)[:H]  # it wraps across; down it is blended by textures.sh
for _ in range(70000):
    x, y, big = rng.integers(W), rng.integers(H), rng.random() ** 3
    if rng.random() > (dense[y, x] * 1.7 - 0.25):
        continue
    a, b, t = 1.0 + 2.0 * big, 0.8 + 1.4 * big, rng.uniform(0, np.pi)
    tone = rng.uniform(0.15, 0.5)
    dy, dx = np.mgrid[-4:5, -4:5]
    u, v = dx * np.cos(t) + dy * np.sin(t), dy * np.cos(t) - dx * np.sin(t)
    k = np.clip(1.4 - np.hypot(u / a, v / b), 0, 1)
    yy, xx = (y + dy) % H, (x + dx) % W
    grey[yy, xx] = np.maximum(grey[yy, xx], 0.5 + tone * k)
with open(sys.argv[2], "wb") as out:
    out.write(b"P5 %d %d 255\n" % (W, H) + (np.clip(grey, 0, 1) * 255 + 0.5).astype("uint8").tobytes())
