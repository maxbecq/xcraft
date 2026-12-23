"""Two pictures of the desert's ground, for tools/biomes/textures.sh.

Wind ripples of the desert's sand banks: a relief grown on a wrapping square (so the picture repeats without a seam),
near-parallel crests that fork and die out as real ones do, steep on their lee side.
Out: a PPM, red and green the slope across x and y (0.5 = flat), blue the height.

Fine gravel of its stony flats: a height as a PGM (0.5 = the ground), grains of two to six pixels, denser here than there.

python desert.py ripples.ppm gravel.pgm   (needs numpy: Blender's own Python has it)"""
import sys

import numpy as np

N = 1024
f = np.fft.fftfreq(N, 1 / N)
kx, ky = np.meshgrid(f, f)


def waves(crests, along, steps, seed):
    """Swift-Hohenberg, its favoured wave across the wind (y). Few steps and a low `along` leave many forks."""
    u = np.random.default_rng(seed).normal(0, 0.1, (N, N))
    lin = 0.35 - 4 * ((kx ** 2 + ky ** 2) / crests ** 2 - 1) ** 2 - along * (kx / crests) ** 2
    dt = 0.25
    keep = (np.abs(kx) < N / 3) & (np.abs(ky) < N / 3)
    for _ in range(steps):
        u = np.fft.ifft2(np.fft.fft2(u - dt * u ** 3) / (1 - dt * lin) * keep).real
    return np.clip(u / np.percentile(np.abs(u), 99), -1, 1)


def soft(cells, seed, down=None):
    """Wrapping smooth noise, 0..1; `down`: its cells across the wind, if not the same."""
    g = np.random.default_rng(seed).normal(size=(N, N))
    n = np.fft.ifft2(np.fft.fft2(g) * np.exp(-(kx ** 2 / cells ** 2 + ky ** 2 / (down or cells) ** 2) / 2)).real
    return (n - n.min()) / (n.max() - n.min())


def at(img, dx, dy):
    """img read at an offset, wrapping, bilinear."""
    y, x = np.mgrid[0:N, 0:N].astype(float)
    x, y = (x + dx) % N, (y + dy) % N
    x0, y0 = np.floor(x).astype(int) % N, np.floor(y).astype(int) % N
    a, b = x - np.floor(x), y - np.floor(y)
    x1, y1 = (x0 + 1) % N, (y0 + 1) % N
    return (img[y0, x0] * (1 - a) + img[y0, x1] * a) * (1 - b) + (img[y1, x0] * (1 - a) + img[y1, x1] * a) * b


CRESTS = 26
# Narrow crests over wide troughs, that sway, join and die out: strong for a few of them, then almost gone, where finer
# ripples show. Each is pushed downwind: a gentle back, a steep lee.
main = ((waves(CRESTS, 0.9, 70, 7) + 1) / 2) ** 1.25
fine = ((waves(50, 0.9, 60, 8) + 1) / 2) ** 1.4
strong = np.clip((soft(7, 13, 9) - 0.5) * 2.6 + 0.62, 0.22, 1)
bend = (soft(6, 11) - 0.5) * N / CRESTS * 1.1
main, strong, fine = at(main, 0, bend), at(strong, 0, bend), at(fine, 0, bend * 0.6)
main = at(main, 0, main * strong * N / CRESTS * 0.14)
h = main * strong + fine * (0.26 - 0.18 * strong)
sx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2
sy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
m = np.percentile(np.abs(sy), 99.7)
img = np.stack([0.5 + 0.5 * np.clip(sx / m, -1, 1), 0.5 + 0.5 * np.clip(sy / m, -1, 1), np.clip(0.5 + (h - h.mean()) * 0.7, 0, 1)], -1)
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
