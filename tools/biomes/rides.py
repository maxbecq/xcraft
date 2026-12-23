"""Wind ripples of the desert's sand banks: a relief grown on a wrapping square (so the picture repeats without a seam),
near-parallel crests that fork and die out as real ones do, steep on their lee side.
Out: a PPM, red and green the slope across x and y (0.5 = flat), blue the height.
Run by tools/biomes/textures.sh (needs numpy: Blender's own Python has it)."""
import sys

import numpy as np

N, CRESTS, SEED = 1024, 34, 7
rng = np.random.default_rng(SEED)
f = np.fft.fftfreq(N, 1 / N)
kx, ky = np.meshgrid(f, f)
# Swift-Hohenberg, its favoured wave across the wind (y) and only a little along it.
k0 = CRESTS
u = rng.normal(0, 0.1, (N, N))
r = np.hypot(kx * 1.0, ky) / k0
lin = 0.35 - 4 * (r * r - 1) ** 2 - 2.2 * (kx / k0) ** 2
dt = 0.25
E = 1 / (1 - dt * np.maximum(lin, -400))
keep = (np.abs(kx) < N / 3) & (np.abs(ky) < N / 3)
for _ in range(110):
    u = np.fft.ifft2((np.fft.fft2(u - dt * u ** 3)) * E * keep).real
u /= np.abs(u).max()


def soft(cells, seed):
    """Wrapping smooth noise, 0..1."""
    g = np.random.default_rng(seed).normal(size=(N, N))
    n = np.fft.ifft2(np.fft.fft2(g) * np.exp(-(kx ** 2 + ky ** 2) / (2 * cells ** 2))).real
    return (n - n.min()) / (n.max() - n.min())


def at(img, dx, dy):
    """img read at an offset, wrapping, bilinear."""
    y, x = np.mgrid[0:N, 0:N].astype(float)
    x, y = (x + dx) % N, (y + dy) % N
    x0, y0 = np.floor(x).astype(int) % N, np.floor(y).astype(int) % N
    a, b = x - np.floor(x), y - np.floor(y)
    x1, y1 = (x0 + 1) % N, (y0 + 1) % N
    return (img[y0, x0] * (1 - a) + img[y0, x1] * a) * (1 - b) + (img[y1, x0] * (1 - a) + img[y1, x1] * a) * b


# The lines bend together over a few crests; here strong, there almost smooth.
bend = (soft(3, 11) - 0.5) * N / CRESTS * 1.8
h = at(u, 0, bend)
h = at(h, 0, h * N / CRESTS * 0.13)  # crests pushed downwind: a gentle back, a steep lee
h = h * (0.3 + 0.7 * np.clip(soft(7, 13) * 1.8 - 0.35, 0, 1)) + (soft(90, 17) - 0.5) * 0.10
sx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2
sy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
m = np.percentile(np.abs(sy), 99.7)
img = np.stack([0.5 + 0.5 * np.clip(sx / m, -1, 1), 0.5 + 0.5 * np.clip(sy / m, -1, 1), np.clip((h + 1) / 2, 0, 1)], -1)
with open(sys.argv[1], "wb") as out:
    out.write(b"P6 %d %d 255\n" % (N, N) + (img * 255 + 0.5).astype("uint8").tobytes())
