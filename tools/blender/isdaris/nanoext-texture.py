# blender -b --factory-startup -P nanoext-texture.py  →  textures/nanoext-peint.png (couleur) et textures/nanoext-peint-lueur.png (lumière)
# Atlas peint des trois extensions du Psycho-assembleur (annotations du 12/12 : « la technique de la peinture », traits fins et halo).
# Cases (px, origine en haut à gauche) reprises par nanoext.py : CASES. Le dessus de la coupe vient de codex-imagegen
# (textures/nanoext-coupe-dessus.png) ; le reste est peint ici sur le marbre du bâtiment (marbre-v2.jpg).
import os, bpy, numpy as np
here = os.path.dirname(os.path.abspath(__file__)); T = lambda f: os.path.join(here, "textures", f)
N = 1024
CASES = {"coupe": (0, 0, 512, 512), "baie": (512, 0, 512, 444), "totem": (0, 512, 284, 512), "tunnel": (288, 512, 512, 168), "cristal": (288, 688, 64, 256), "fond": (360, 688, 32, 32),
         "sol": (512, 448, 512, 60), "toit": (800, 512, 224, 512)}
HW, TW, WH, HH, LONG, JOINTS = 1.42, 0.97, 1.3, 2.0, 4.067, (2.5, 3.5)   # profil de la baie mesuré sur la planche 2D, comme nanoext.py
CYAN, BLANC, NUIT = np.array((0.25, 0.8, 1.0)), np.array((0.86, 0.97, 1.0)), np.array((0.1, 0.38, 0.66))
col = np.zeros((N, N, 3)); lum = np.zeros((N, N, 3))
def lis(f):
    """Image en tableau (haut en premier), valeurs 0 à 1 telles qu'écrites dans le fichier."""
    i = bpy.data.images.load(T(f)); w, h = i.size; a = np.empty(w * h * 4, np.float32); i.pixels.foreach_get(a); return a.reshape(h, w, 4)[::-1, :, :3].astype(float)
def ecris(f, a):
    h, w = a.shape[:2]; i = bpy.data.images.new(f, w, h, alpha=False); i.colorspace_settings.name = "sRGB"
    i.pixels.foreach_set(np.dstack([np.clip(a, 0, 1), np.ones((h, w))])[::-1].astype(np.float32).ravel()); i.filepath_raw = T(f); i.file_format = "PNG"; i.save()
marbre = lis("marbre-v2.jpg")

def fond_marbre(w, h, pxu, dx=0, dy=0):
    """Marbre du bâtiment à la même échelle que sur ses murs (une répétition pour 1,5 unité)."""
    k = pxu * 1.5 / 512; ys = ((np.arange(h) + dy) / k).astype(int) % 512; xs = ((np.arange(w) + dx) / k).astype(int) % 512
    return marbre[ys][:, xs]

def trait(d, coeur, halo):
    """Trait lumineux à la distance d (unités) : cœur presque blanc, halo cyan qui s'étale sur le marbre."""
    return np.exp(-(d / coeur) ** 2), np.exp(-d / halo)

def peins(case, base, c, h, fc=1.0, fh=0.55):
    x0, y0, w, hh = CASES[case]; c, h = c[..., None], h[..., None]
    b = base * (1 - 0.6 * h) + CYAN * 0.6 * h; b = b * (1 - c) + BLANC * c
    col[y0:y0 + hh, x0:x0 + w] = b; lum[y0:y0 + hh, x0:x0 + w] = np.clip(c * np.array((0.6, 0.92, 1.0)) * fc + h * np.array((0.06, 0.42, 0.85)) * fh, 0, 1)

def dist_poly(X, Z, pts):
    d = np.full(X.shape, 1e9)
    for (ax, az), (bx, bz) in zip(pts, pts[1:]):
        vx, vz = bx - ax, bz - az; t = np.clip(((X - ax) * vx + (Z - az) * vz) / (vx * vx + vz * vz), 0, 1)
        d = np.minimum(d, np.hypot(X - ax - t * vx, Z - az - t * vz))
    return d

# ---- Face de la baie : 2,84 x 2,0 unités (la case en couvre 2,46 de haut) ; un trait fin suit l'arche à mi-épaisseur du cadre de marbre.
x0, y0, w, h = CASES["baie"]; pxu = w / (2 * HW)
X, Z = np.meshgrid((np.arange(w) + 0.5) / pxu - HW, (h - 0.5 - np.arange(h)) / pxu)
vo = lambda k: [(-HW * k, -0.2), (-HW * k, WH * k), (-TW * k, HH * k), (TW * k, HH * k), (HW * k, WH * k), (HW * k, -0.2)]
d = dist_poly(X, Z, vo(0.85)); c, hl = trait(d, 0.022, 0.1); hl = np.maximum(hl, 0.6 * np.exp(-d / 0.3))   # halo large et doux de la planche, par-dessus le halo serré
peins("baie", fond_marbre(w, h, pxu), c, hl, fh=0.75)

# ---- Sol devant la baie (bande de la dalle) : la lueur de l'ouverture s'y répand.
x0, y0, w, h = CASES["sol"]; pxu = w / (2 * HW)
X, Z = np.meshgrid((np.arange(w) + 0.5) / pxu - HW, (np.arange(h) + 0.5) / pxu)
hl = np.exp(-Z / 0.22) * np.clip(1 - (np.abs(X) / (0.8 * HW)) ** 4, 0, 1)
peins("sol", fond_marbre(w, h, pxu, 40, 90), np.zeros_like(hl), hl, fh=0.75)

# ---- Intérieur de la baie, déroulé : u = le tour (sol, mur droit, pan, voûte, pan, mur gauche), v = la profondeur (haut de la case = l'entrée).
x0, y0, w, h = CASES["tunnel"]; K = 0.645; pan = np.hypot(HW - TW, HH - WH) * K; tour = [2 * HW * K, WH * K, pan, 2 * TW * K, pan, WH * K]; P = sum(tour); pxu = w / P
U, V = np.meshgrid((np.arange(w) + 0.5) / pxu, (np.arange(h) + 0.5) / h)
base = fond_marbre(w, h, pxu, 200, 10) * np.array((0.62, 0.9, 1.0)); base = base * (1 - V[..., None] ** 0.7) + NUIT * V[..., None] ** 0.7
d = np.minimum(np.abs(U - (HW * K - 0.42)), np.abs(U - (HW * K + 0.42))); d = np.where((V > 0.04) & (V < 0.7), d, np.hypot(d, np.maximum(0.04 - V, V - 0.7) * 1.6))
c, hl = trait(d, 0.018, 0.09); hl = np.maximum(np.maximum(hl * 0.9, 0.6 * np.exp(-d / 0.28)), 0.55 * (1 - V) ** 1.5)
peins("tunnel", base, c, hl, fh=0.75)
x0, y0, w, h = CASES["fond"]; col[y0:y0 + h, x0:x0 + w] = NUIT; lum[y0:y0 + h, x0:x0 + w] = NUIT * 0.5

# ---- Dessus de la baie (planche 2D) : deux rangées de dalles, une rainure en long au milieu, deux joints en travers. Pas de lumière.
# La case couvre une moitié du dessus (u = 0 sur la rainure en long, u = 1 au bord), posée en miroir des deux côtés : deux fois plus de finesse.
# Rainure fine et légère, mais en relief : un trait d'ombre, un liseré clair sur une lèvre, une ombre douce sur l'autre.
x0, y0, w, h = CASES["toit"]
X, Y = np.meshgrid((np.arange(w) + 0.5) / w * TW, (h - 0.5 - np.arange(h)) / h * LONG)   # bas de la case = l'entrée
def rainure(s, l):
    """s : distance signée au fil de la rainure, l : sa demi-largeur. Rend (ombre, clair)."""
    return 0.62 * np.exp(-(s / l) ** 2) + 0.1 * np.exp(-np.abs(s + 2.5 * l) / (4 * l)) * (s < 0), 0.36 * np.exp(-((s - 2.4 * l) / (1.1 * l)) ** 2)
o1, c1 = rainure(X, 0.011); t = [rainure(Y - j, 0.014) for j in JOINTS]
o = np.maximum(o1, np.max([a for a, _ in t], axis=0))[..., None]; c = np.maximum(c1, np.max([b for _, b in t], axis=0))[..., None] * (1 - o)
b = fond_marbre(w, h, 180, 500, 40); col[y0:y0 + h, x0:x0 + w] = b * (1 - o) * (1 - c) + np.array((0.4, 0.44, 0.52)) * o * (1 - c) + 1.3 * c

# ---- Flanc du totem : 1,25 x 2,25 unités, trois traits horizontaux à 14, 39 et 64 % de la hauteur (planche 2D), qui font le tour du bloc.
x0, y0, w, h = CASES["totem"]; pxu = h / 2.25
X, Z = np.meshgrid((np.arange(w) + 0.5) / pxu, (h - 0.5 - np.arange(h)) / pxu)
d = np.min([np.abs(Z - f * 2.25) for f in (0.14, 0.39, 0.64)], axis=0)
c, hl = trait(d, 0.055, 0.16)
peins("totem", fond_marbre(w, h, pxu, 300, 260), c, hl)

# ---- Cristal : verre bleu pâle, arêtes claires, plus clair vers la pointe.
x0, y0, w, h = CASES["cristal"]; U, V = np.meshgrid((np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h)
bord = np.exp(-np.minimum(U, 1 - U) / 0.07)[..., None]; g = (1 - V)[..., None]
b = np.array((0.45, 0.8, 1.0)) * (1 - 0.45 * g) + BLANC * 0.45 * g; b = b * (1 - 0.7 * bord) + BLANC * 0.7 * bord
col[y0:y0 + h, x0:x0 + w] = b; lum[y0:y0 + h, x0:x0 + w] = b * (0.18 + 0.22 * bord)

# ---- Dessus de la coupe (codex-imagegen) : la lumière = ce qui est cyan dans la peinture.
x0, y0, w, h = CASES["coupe"]; im = lis("nanoext-coupe-dessus.png"); r = 620 / 627 * im.shape[1] / 2; cx = im.shape[1] / 2
k = 4; t = ((np.arange(w * k) + 0.5) / (w * k) * 2 * r + cx - r).astype(int)   # réduction : moyenne de 4 x 4 échantillons
im = im[t][:, t].reshape(h, k, w, k, 3).mean(axis=(1, 3))
m = np.clip((im[..., 2] - im[..., 0]) * 2.4, 0, 1)[..., None]
R = np.hypot(*np.meshgrid((np.arange(w) + 0.5) / w * 2 - 1, (np.arange(h) + 0.5) / h * 2 - 1))
prof = [m[(R > r - 0.004) & (R <= r + 0.004)].mean() for r in np.arange(0.75, 0.97, 0.004)]; r0 = 0.75 + 0.004 * int(np.argmax(prof)); print("anneau à", round(r0, 3))
vif = np.exp(-((R - r0) / 0.011) ** 2)[..., None]   # le cœur blanc de l'anneau (blanc, donc absent de m) ; le bassin, large, luit peu (il blanchissait en jeu)
col[y0:y0 + h, x0:x0 + w] = im; lum[y0:y0 + h, x0:x0 + w] = np.clip(im * m * 0.22 + vif * np.array((0.42, 0.7, 0.8)), 0, 1)

# Ton : le marbre du jeu est assombri par son shader, pas cette peinture ; au soleil, les faces du dessus blanchissaient sous le bloom.
for case, ton in (("coupe", 0.9), ("sol", 0.9), ("toit", 0.74), ("baie", 0.86), ("totem", 0.86)):
    x0, y0, w, h = CASES[case]; col[y0:y0 + h, x0:x0 + w] *= ton
ecris("nanoext-peint.png", col); ecris("nanoext-peint-lueur.png", lum)
print("atlas", N)
