"""Frigg 2D : descend la ceinture (buste allongé, bas raccourci) par une déformation verticale identique sur les 4 vues.
Les repères (y de destination -> y de la source) passent par une courbe monotone lissée (Fritsch-Carlson).
Usage : Blender -b --factory-startup -P deforme.py -- source.png sortie.png "dst:src,dst:src,..." """
import sys, bpy, numpy as np
a = sys.argv[sys.argv.index("--") + 1:]
im = bpy.data.images.load(a[0]); w, h = im.size
P = np.array(im.pixels[:], np.float32).reshape(h, w, 4)[::-1]  # ligne 0 en haut
K = np.array([[float(v) for v in k.split(":")] for k in a[2].split(",")])
x, y = K[:, 0], K[:, 1]
d = np.diff(y) / np.diff(x)
m = np.r_[d[0], (d[:-1] + d[1:]) / 2, d[-1]]
for i in range(len(d)):  # Fritsch-Carlson : pas de dépassement, la courbe reste croissante
    if d[i] == 0: m[i] = m[i + 1] = 0; continue
    al, be = m[i] / d[i], m[i + 1] / d[i]; s = al * al + be * be
    if s > 9: t = 3 / np.sqrt(s); m[i], m[i + 1] = t * al * d[i], t * be * d[i]
yd = np.arange(h, dtype=np.float64)
i = np.clip(np.searchsorted(x, yd) - 1, 0, len(x) - 2)
hh = x[i + 1] - x[i]; t = (yd - x[i]) / hh
src = (2*t**3 - 3*t**2 + 1) * y[i] + (t**3 - 2*t**2 + t) * hh * m[i] + (-2*t**3 + 3*t**2) * y[i + 1] + (t**3 - t**2) * hh * m[i + 1]
src = np.clip(src, 0, h - 1); j = np.floor(src).astype(int); f = (src - j)[:, None, None]; j2 = np.minimum(j + 1, h - 1)
Q = P[j] * (1 - f) + P[j2] * f
out = bpy.data.images.new("o", w, h, alpha=True); out.pixels[:] = Q[::-1].ravel()
out.filepath_raw = a[1]; out.file_format = "PNG"; out.save()
for v in (63, 145, 190, 300, 735): print("source", v, "-> dest", round(float(np.interp(v, src, yd)), 1))
