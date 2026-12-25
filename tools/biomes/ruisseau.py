"""The strange world's streams in its chasms (render/streams.ts), for tools/biomes/textures.sh, painted here, light included.

bed: along x 16 tiles, across y 4, seamless along: red how far inside the matter (0.5 its edge, 1.2 tiles from 0 to 1), green a
grain, blue how high the rock its bed is cut in stands over it, 1 the ground: streams.ts looks down into it and lights it.
matter: what runs there, 4 tiles along by 2 across, seamless both ways: slow threads of a milky turquoise in a deep indigo.

python ruisseau.py bed.ppm matter.ppm   (needs numpy: Blender's own Python has it)"""
import sys

import numpy as np


def save(path, a):
    with open(path, 'wb') as f:
        f.write(b'P6 %d %d 255\n' % (a.shape[1], a.shape[0]) + (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8).tobytes())


def noise(h, w, ry, rx, seed):
    """Wrapping noise in 0..1, its patches ry by rx pixels."""
    n = np.random.default_rng(seed).normal(size=(h, w))
    g = np.exp(-2 * np.pi ** 2 * ((np.fft.fftfreq(h)[:, None] * ry) ** 2 + (np.fft.fftfreq(w)[None] * rx) ** 2))
    n = np.fft.ifft2(np.fft.fft2(n) * g).real
    return np.argsort(np.argsort(n.ravel())).reshape(h, w) / (h * w)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def smooth(a):
    for k in (0, 1, 0, 1):
        a = (np.roll(a, 1, k) + 2 * a + np.roll(a, -1, k)) / 4
    return a


def cells(h, w, size, seed):
    """Broken blocks about `size` pixels wide, seamless along: a number of its own for each (0..1), and how near its joints a point is, in pixels."""
    rng = np.random.default_rng(seed)
    ny, nx = round(h / size), round(w / size)
    py, px = (np.arange(ny)[:, None] + rng.random((ny, nx))) * h / ny, (np.arange(nx)[None] + rng.random((ny, nx))) * w / nx
    own = rng.random((ny, nx))
    iy, ix = np.mgrid[0:h, 0:w]
    near, second, mine = np.full((h, w), 1e9), np.full((h, w), 1e9), np.zeros((h, w))
    for dy in (-2, -1, 0, 1, 2):
        for dx in (-2, -1, 0, 1, 2):
            cy, cx = iy * ny // h + dy, ix * nx // w + dx
            ky, kx = cy % ny, cx % nx
            d = np.hypot(py[ky, kx] + (cy // ny) * h - iy, px[ky, kx] + (cx // nx) * w - ix)
            first = d < near
            second = np.where(first, near, np.minimum(second, d))
            mine = np.where(first, own[ky, kx], mine)
            near = np.where(first, d, near)
    return mine, (second - near) / 2


def bed():
    h, w, px = 256, 1024, 64  # px to a tile
    y, x = np.mgrid[0:h, 0:w]
    v = (y + 0.5 - h / 2) / px
    # Each bank wanders on its own, then breaks off block by block.
    side = lambda s: 0.17 * (noise(4, w, 0.01, 42, s)[0] - 0.5) * 2 + 0.09 * (noise(4, w, 0.01, 11, s + 1)[0] - 0.5) * 2
    half = np.where(v < 0, 0.84 + side(3)[None], 0.84 + side(5)[None])
    crumb = noise(h, w, 5, 6, 11) * 0.6 + noise(h, w, 2, 2, 12) * 0.4
    block, joint = cells(h, w, 36, 51)
    small, split = cells(h, w, 13, 52)
    d = half - abs(v) + (block - 0.5) * 0.24 + (small - 0.5) * 0.08 + (crumb - 0.5) * 0.06  # inside the stream, in tiles
    # The bed is cut into the rock: a sheer wall broken block by block, a ledge or two, then the ground (1).
    out = np.maximum(0, -d)
    ledge = 0.4 + 0.45 * block  # how high the first wall stands
    top = 0.08 + 0.26 * np.roll(block, 7, 1)  # how far back the next one
    tall = ledge * step(0.0, 0.05, out) + (1 - ledge) * step(top, top + 0.07, out)
    tall -= (0.16 * step(2.4, 0.4, joint) + 0.10 * (small - 0.5) + 0.12 * (crumb - 0.5)) * step(0.42, 0.25, out)
    # A few stones fallen across its edges, biting into the matter.
    rng = np.random.default_rng(61)
    for k in range(17):
        cx, sign, r, turn = (k + rng.random() * 0.8) * w / 17, rng.choice([-1, 1]), rng.uniform(0.2, 0.4), rng.random() * np.pi
        cy = h / 2 + sign * (half[h // 2 + int(sign * 9), int(cx) % w] - rng.uniform(-0.12, 0.12)) * px
        dx, dy = ((x - cx + w / 2) % w - w / 2) / px / r, (y - cy) / px / r
        a, b = dx * np.cos(turn) + dy * np.sin(turn), (dy * np.cos(turn) - dx * np.sin(turn)) * 1.35
        # Its sides flat, five to seven of them.
        n, off = rng.integers(5, 8), rng.random() * 6
        face = np.max([a * np.cos(2 * np.pi * i / n + off) + b * np.sin(2 * np.pi * i / n + off) + rng.uniform(-0.12, 0.12) for i in range(n)], axis=0)
        d = np.minimum(d, np.where(face < 0.8, (face - 0.8) * r * 2.5, (face - 0.8) * r))
        tall = np.where(face < 0.8, 0.25 + 0.6 * np.minimum(1, (0.8 - face) / 0.4) + (crumb - 0.5) * 0.1, tall)
    tall = np.where(d > 0, 0, np.clip(tall, 0.02, 1))
    bank = noise(h, w, 3, 3, 23)
    return np.stack([0.5 + d / 1.2, bank, tall], 2)


def matter():
    h, w = 256, 512
    # Threads drawn out along the flow, bent by slower eddies.
    wy = (noise(h, w, 26, 60, 41) - 0.5) * 80
    wx = (noise(h, w, 30, 40, 42) - 0.5) * 70
    iy, ix = np.mgrid[0:h, 0:w]
    at = lambda a, k=1.0: a[(iy + wy * k).astype(int) % h, (ix + wx * k).astype(int) % w]
    wide, thin = at(noise(h, w, 11, 52, 43)), at(noise(h, w, 4, 30, 44), 1.2)
    thread = np.exp(-((wide - 0.5) / 0.05) ** 2) * 0.9 + np.exp(-((thin - 0.5) / 0.07) ** 2) * 0.4
    body = step(0.35, 1.0, at(noise(h, w, 20, 70, 45)))
    c = lambda *k: np.array(k)[None, None]
    a = c(0.085, 0.05, 0.27) * (1 - body[..., None]) + c(0.07, 0.36, 0.52) * body[..., None]
    a = a + smooth(thread)[..., None] * (0.25 + 0.75 * body[..., None]) * c(0.55, 0.72, 0.8)
    return a


save(sys.argv[1], bed())
save(sys.argv[2], matter())
