# T1: the Meshy paint, kept, with baked light: AO in its hollows, hammered gold with glints, the cape's folds a deeper
# red, the skin warmer toward the feet, the laurel's veins. In: b/*.npy (bake.py). Out: t1.png (1024, sRGB).
import sys, numpy as np, png
P = dict(ao=0.7, ao_cape=0.9, cav=0.35, cav_cape=0.6, hammer=0.07, glint=0.35, vein=0.9, warm=0.10)
for kv in sys.argv[2:]: k, v = kv.split("="); P[k] = float(v)
L = lambda n: np.load("b/" + n + ".npy")
base, ao, nrm, pos, pt = L("base"), L("ao")[..., 0], L("nrm"), L("pos"), L("pointy")[..., 0]
cov = L("cover")[..., 0] > 0.5
r, g, b = base[..., 0], base[..., 1], base[..., 2]
# under 0.45: the yellowish patches Meshy left on his skin (b/r 0.45-0.55) are skin
gold = (b < 0.45 * r) & (g > 0.45 * r) & (r > 0.5) & ~(r > 2 * g)
red = (r > 0.25) & (r > 2 * g) & (r > 2 * b)
navy = (b > r + 0.05) & (b > g)
cape = red | navy
cream = ~gold & ~cape
z = pos[..., 2]
out = base.copy()
# AO: softened (its 0 under the cape is a hollow, not a black hole), stronger in the cape's folds
a = np.clip(ao, 0, 1) ** 0.8
k = np.where(cape, P["ao_cape"], P["ao"])
# hollows of the forms (pointiness under its middle) darker, its ridges a little lighter: the folds, muscles, locks
cv = np.clip((0.515 - pt) / 0.07, -1, 1)
kc = np.where(cape, P["cav_cape"], P["cav"])
shade = (1 - k * (1 - a)) * (1 - kc * np.clip(cv, 0, 1)) * (1 + 0.25 * kc * np.clip(-cv, 0, 1))
# cape: hollows toward a deeper, slightly cooler red (team pass keeps it in the mask: r > 2.2 g)
deep = np.stack([0.55 + 0.45 * shade, 0.45 + 0.55 * shade, 0.6 + 0.4 * shade], -1)
out = np.where(cape[..., None], base * deep * shade[..., None] ** 0.5, out)
# skin and cream cloth: AO, warmer and a touch darker toward the feet
t = np.clip(1 - z / 1.8, 0, 1) ** 1.5
warm = np.stack([1 - 0.1 * P["warm"] * t, 1 - 0.6 * P["warm"] * t, 1 - 1.4 * P["warm"] * t], -1)
out = np.where(cream[..., None], base * warm * (0.35 + 0.65 * shade[..., None]), out)
# gold: hammered (a cell of ~2 cm, each its own tilt), glints from the game's god light
q = pos / 0.02
cell = np.floor(q)
best = np.full(z.shape, 9.0); hv = np.zeros(z.shape)
for dx in (-1, 0, 1):
    for dy in (-1, 0, 1):
        for dz in (-1, 0, 1):
            c = cell + (dx, dy, dz)
            h = np.sin(c @ np.array([12.9898, 78.233, 37.719])) * 43758.5453
            h = h - np.floor(h)
            f = c + 0.5 + 0.4 * np.stack([np.sin(h * 6.28), np.cos(h * 9.1), np.sin(h * 4.7)], -1)
            dd = ((q - f) ** 2).sum(-1)
            m = dd < best; best = np.where(m, dd, best); hv = np.where(m, h, hv)
ham = 1 + P["hammer"] * (hv - 0.5) * 2
Lg = np.array([-0.55, -0.58, 0.6]); Lg /= np.linalg.norm(Lg)
V = np.array([0.0, -0.6, 0.8]); H = Lg + V; H /= np.linalg.norm(H)
n = nrm / np.maximum(np.linalg.norm(nrm, axis=-1, keepdims=True), 1e-6)
spec = np.clip((n * H).sum(-1), 0, 1) ** 12 * (0.6 + 0.8 * (hv > 0.7))
gl = base * ham[..., None] * (0.3 + 0.7 * shade[..., None]) + P["glint"] * spec[..., None] * np.array([1.0, 0.92, 0.7])
# laurel and locks: the creases between leaves and down their middles darker, the ridges lit
head = z > 1.6
v = np.clip((0.5 - pt) / 0.06, -1, 1)
gl = np.where((head)[..., None], gl * (1 - P["vein"] * 0.35 * np.clip(v, 0, 1))[..., None] * (1 + 0.15 * np.clip(-v, 0, 1))[..., None], gl)
out = np.where(gold[..., None], gl, out)
out = np.where(cov[..., None], out, base)
png.save(sys.argv[1], out)
print("t1", sys.argv[1], {k: v for k, v in P.items()})
