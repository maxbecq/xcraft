"""
Our own explosion textures (backlog 203), rendered from a small volume simulation, after the technique studied in
StarCraft II (a fireball baked from a volume simulation into a flipbook that turns from fire into smoke; big smoke
puffs lit from above in the picture itself). Nothing of theirs is used: everything here is computed.

  public/textures/fx-boule.png   8x8 flipbook, 192 px a frame: a fireball boiling up then cooling into smoke.
  public/textures/fx-fumee-volute.png   4x4 flipbook, 256 px a frame: a puff living out its life, a dense billow
    swelling, its edge torn into wisps, holes opening, thinning away (the user 18/12: « les fumées pourraient être
    mieux rendues »; after Warcraft III's smoke, which breaks up rather than fades: xcraft-revues/effets/wc3-analyse/).

Channels (the game tints them, render/blast.ts): R the fire's light (heat seen through the volume), G the smoke's light
(lit from above, dark in its folds), A how much it covers.

Run with Blender's Python, which has numpy:
  /Applications/Blender.app/Contents/Resources/*/python/bin/python3.13 tools/fx/boule.py
"""

import os
import sys
import zlib
import struct

import numpy as np

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'textures')
rng = np.random.default_rng(203)
LATTICE = rng.random((32, 32, 32)).astype(np.float32)


def noise(x, y, z):
    """Smooth value noise on a 32-periodic lattice, trilinear with a smoothstep."""
    xi, yi, zi = np.floor(x), np.floor(y), np.floor(z)
    fx, fy, fz = x - xi, y - yi, z - zi
    fx, fy, fz = (f * f * (3 - 2 * f) for f in (fx, fy, fz))
    xi, yi, zi = (a.astype(np.int64) % 32 for a in (xi, yi, zi))
    x1, y1, z1 = (xi + 1) % 32, (yi + 1) % 32, (zi + 1) % 32
    L = LATTICE

    def lerp(a, b, t):
        return a + (b - a) * t

    c00 = lerp(L[xi, yi, zi], L[x1, yi, zi], fx)
    c10 = lerp(L[xi, y1, zi], L[x1, y1, zi], fx)
    c01 = lerp(L[xi, yi, z1], L[x1, yi, z1], fx)
    c11 = lerp(L[xi, y1, z1], L[x1, y1, z1], fx)
    return lerp(lerp(c00, c10, fy), lerp(c01, c11, fy), fz)


def fbm(x, y, z, octaves=5):
    s, a, f = 0.0, 0.5, 1.0
    for i in range(octaves):
        s = s + a * noise(x * f + i * 7.3, y * f + i * 3.1, z * f + i * 5.7)
        a *= 0.5
        f *= 2.03
    return s


def grid(n, nz):
    ax = np.linspace(-1, 1, n, dtype=np.float32)
    az = np.linspace(-1, 1, nz, dtype=np.float32)
    # x right, y up (row 0 at the top of the picture), z towards the viewer
    Y, X = np.meshgrid(-ax, ax, indexing='ij')
    return X, Y, az


def render(density, heat, light_k=5.0, step=1.0):
    """Front-to-back through z (axis 2 = depth, front last): fire light, smoke light, cover."""
    ny, nx, nz = density.shape
    # light from above: how much reaches each cell through the volume over it
    over = np.cumsum(density, axis=0) - density * 0.5
    lit = np.exp(-light_k * over / ny * 2.0)
    T = np.ones((ny, nx), np.float32)
    fire = np.zeros((ny, nx), np.float32)
    smoke = np.zeros((ny, nx), np.float32)
    for k in range(nz - 1, -1, -1):
        d = density[:, :, k]
        a = 1 - np.exp(-d * step * 0.35)
        h = heat[:, :, k]
        fire += T * a * h ** 1.8 * 2.2
        smoke += T * a * (0.18 + 0.82 * lit[:, :, k])
        T *= 1 - a
    cover = 1 - T
    smoke = np.where(cover > 1e-4, smoke / np.maximum(cover, 1e-4), 0)
    return np.clip(fire, 0, 1), np.clip(smoke, 0, 1), np.clip(cover, 0, 1)


def fireball_frame(t, n=192, nz=144):
    """t from 0 to 1: the ball boiling up, burning white then orange, cooling into smoke that breaks up."""
    X, Y, az = grid(n, nz)
    X, Y, Z = X[:, :, None], Y[:, :, None], az[None, None, :]
    grow = 1 - np.exp(-t * 5.5)
    # a cluster of lobes thrown out from the heart, rising a little as it cools
    density = np.full((n, n, nz), -1.0, np.float32)
    core = np.full_like(density, -1.0)
    lobes = np.random.default_rng(7).random((9, 4))
    rise = 0.22 * t ** 1.3
    for i, (a, b, c, s) in enumerate(lobes):
        th, ph = a * 6.283, (b - 0.35) * 2.2
        reach = (0.22 + 0.26 * c) * grow
        cx, cy, cz = np.cos(th) * np.cos(ph) * reach, np.sin(ph) * reach * 0.8 - 0.12 + rise, np.sin(th) * np.cos(ph) * reach
        r = (0.3 + 0.17 * s) * (0.3 + 0.7 * grow) * (1 + 0.2 * t)
        dd = np.sqrt((X - cx) ** 2 + (Y - cy) ** 2 + (Z - cz) ** 2) / r
        density = np.maximum(density, 1 - dd)
        core = np.maximum(core, 1 - dd * (1.3 + 0.6 * t))
    # billows: the edge pushed out and in by curling noise, sliding up as it boils
    q = 3.2
    n1 = fbm(X * q + 11, Y * q - t * 2.2 + 5, Z * q + 3)
    n2 = fbm(X * q * 2.1 + 2, Y * q * 2.1 - t * 3.0, Z * q * 2.1 + 9, octaves=3)
    # the noise only shapes the ball's edge, never makes smoke out of nothing round it
    near = np.clip(density + 0.45, 0, 1)
    shape = density + ((n1 - 0.5) * 0.85 + (n2 - 0.5) * 0.35) * near
    # late on, the smoke thins and breaks up into holes, then goes
    thin = 0.12 + 0.55 * max(0.0, (t - 0.55) / 0.45) ** 1.4
    dens = np.clip((shape - thin) * 5.5, 0, 1) * (1 - max(0.0, (t - 0.88) / 0.12))
    # heat: white-hot in its heart at first, cooling from the outside in; gone by 0.55
    # the whole ball glows at first (its skin too), then cools from the outside in
    cool = np.clip(1.35 - t * 2.0, 0, 1)
    heat = np.clip(0.55 + core * 1.2 + (n1 - 0.5) * 0.9, 0, 1) * cool
    heat = np.clip(heat, 0, 1)
    return render(dens * 6, heat, light_k=3.0)


def volute(t, n=256, nz=128):
    """t from 0 to 1: one puff's life, lit from above; it swells, its billows tear into wisps and it thins away."""
    X, Y, az = grid(n, nz)
    # zoomed in: the puff fills its frame
    X, Y, Z = X[:, :, None] * 0.74, Y[:, :, None] * 0.74, az[None, None, :] * 0.74
    g = np.random.default_rng(77)
    swell = 0.7 + 0.3 * (1 - np.exp(-t * 3.0))
    q = 2.6
    o = t * 1.4
    # the space warped by curling noise, harder as it ages: the billows' edges drawn out into wisps
    wk = 0.18 + 0.32 * t
    Xw = X + (fbm(X * q + 4, Y * q - o, Z * q + 1, 4) - 0.5) * wk * 2
    Yw = Y + (fbm(X * q + 13, Y * q - o + 7, Z * q + 5, 4) - 0.5) * wk * 2 - 0.1 * t
    Zw = Z + (fbm(X * q + 21, Y * q - o + 2, Z * q + 9, 3) - 0.5) * wk
    density = np.full((n, n, nz), -1.0, np.float32)
    for a, b, c, s in g.random((26, 4)):
        th = a * 6.283
        reach = (0.05 + 0.5 * c ** 0.7) * swell
        # wider than tall, heavier and rounder at its top where it is lit
        cx, cy, cz = np.cos(th) * reach * (1 + 0.2 * t), (b - 0.45) * 0.75 * swell, np.sin(th) * reach * 0.55
        r = (0.13 + 0.15 * s) * swell * (1.15 - 0.3 * c)
        density = np.maximum(density, 1 - np.sqrt((Xw - cx) ** 2 + (Yw - cy) ** 2 + (Zw - cz) ** 2) / r)
    # fine boiling on the billows' skin
    det = (fbm(Xw * 7 + 3, Yw * 7 - o * 2, Zw * 7, 3) - 0.5) * (0.35 + 0.3 * t) + (noise(Xw * 16 + 5, Yw * 16 - o * 3, Zw * 16) - 0.5) * 0.16
    shape = density + det * np.clip(density + 0.6, 0, 1)
    # young: a hard skin; old: eaten from the edge inwards into wisps and holes, then gone
    thin = 0.05 + 0.42 * t ** 1.4
    soft = 2.6 - 1.4 * t
    fade = max(0.0, 1 - max(0.0, (t - 0.82) / 0.18)) ** 0.8
    dens = np.clip((shape - thin) * soft, 0, 1) ** (1.2 - 0.4 * t) * fade
    _, smoke, cover = render(dens * (4.2 - 2.2 * t), np.zeros_like(dens), light_k=5.0)
    return smoke, cover


def png(path, rgba):
    """A plain RGBA PNG writer (no Pillow in Blender's Python)."""
    h, w, _ = rgba.shape
    raw = b''.join(b'\x00' + rgba[y].tobytes() for y in range(h))

    def chunk(t, d):
        c = struct.pack('>I', len(d)) + t + d
        return c + struct.pack('>I', zlib.crc32(t + d) & 0xFFFFFFFF)

    data = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(data)


def to8(a):
    return (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)


def main():
    which = sys.argv[1:] or ['boule', 'volute']
    if 'volute' in which:
        C = 256
        atlas = np.zeros((4 * C, 4 * C, 4), np.uint8)
        for i in range(16):
            smoke, cover = volute(i / 15, C)
            r, c = divmod(i, 4)
            atlas[r * C:(r + 1) * C, c * C:(c + 1) * C] = np.stack([to8(np.zeros_like(smoke)), to8(smoke), to8(np.zeros_like(smoke)), to8(cover)], -1)
            print('volute', i, file=sys.stderr)
        png(os.path.join(OUT, 'fx-fumee-volute.png'), atlas)
    if 'boule' in which:
        F, C = 8, 192
        atlas = np.zeros((F * C, F * C, 4), np.uint8)
        for i in range(F * F):
            fire, smoke, cover = fireball_frame(i / (F * F - 1), C)
            r, c = divmod(i, F)
            atlas[r * C:(r + 1) * C, c * C:(c + 1) * C] = np.stack([to8(fire), to8(smoke), to8(np.zeros_like(fire)), to8(cover)], -1)
            print('boule', i, file=sys.stderr)
        png(os.path.join(OUT, 'fx-boule.png'), atlas)

if __name__ == '__main__':
    main()
