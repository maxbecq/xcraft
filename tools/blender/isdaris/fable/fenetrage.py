# Texture des fenêtres flamboyantes du Grand Conseil, tirée du dessin fourni par l'utilisateur
# (refonte-humains/remplage-flamboyant-chatgpt.png : une grande fenêtre à 3 lancettes, une petite à 2).
# blender -b --factory-startup -P fenetrage.py  →  textures/fenetrage.png (couleur ; alpha : 1 sur la pierre, 0 sur le verre, pour
# découper les couches de remplage en relief) et textures/fenetrage-emit.png (lueur de l'ambre, demi-taille).
# Les deux fenêtres sont reprises entières, avec leur encadrement de pierre, à leurs proportions : aucune déformation.
# La pierre est ramenée au ton du Conseil. Importé par grandconseil.py, qui lit FENETRES, boucle() et uv().
import os, math, numpy as np

DESSIN = "/Users/keub/Library/Application Support/Claude/side-session-notes/local_e63aee6d-4ca1-4eb8-a8b4-d79235446a7b/refonte-humains/remplage-flamboyant-chatgpt.png"
# En pixels du dessin (y vers le bas) : axe ; boîte découpée ; contours intérieur (remplage) et extérieur (encadrement), chacun
# demi-largeur, bas, naissance et pointe de l'arc ; case de l'atlas (x, y, largeur, hauteur).
FENETRES = {
    "grande": dict(cx=536, boite=(170, 28, 902, 972), int=(312, 930, 470, 100), ext=(355, 966, 470, 38), case=(0, 0, 300, 387)),
    "petite": dict(cx=1186, boite=(968, 268, 1404, 972), int=(176, 930, 525, 320), ext=(207, 966, 525, 278), case=(304, 0, 200, 323)),
}
TAILLE = 512
PIERRE = np.array((0.60, 0.585, 0.56))


def boucle(f, quoi, n=6, marge=0.0):
    """Contour fermé (pixels du dessin ; quoi : int, ext, ou mi pour le milieu de l'encadrement ; marge : élargi d'autant) : bas gauche, bas droit, arc brisé à deux centres par la droite, pointe, retour par la gauche."""
    cx = f["cx"]; h, yb, yp, ya = f[quoi] if quoi in f else [(a + b) / 2 for a, b in zip(f["int"], f["ext"])]; h, yb, ya = h + marge, yb + marge, ya - 1.25 * marge; fl = yp - ya; r = (fl * fl + h * h) / (2 * h); a1 = math.atan2(fl, r - h)
    d = [(cx + h - r + r * math.cos(a1 * i / n), yp - r * math.sin(a1 * i / n)) for i in range(n + 1)]
    return [(cx - h, yb), (cx + h, yb)] + d + [(2 * cx - x, y) for x, y in d[-2::-1]]


def uv(nom, x, y):
    """Coordonnées d'atlas d'un pixel du dessin."""
    f = FENETRES[nom]; x0, y0, x1, y1 = f["boite"]; ax, ay, cw, ch = f["case"]
    return ((ax + (x - x0) / (x1 - x0) * cw) / TAILLE, (ay + (y1 - y) / (y1 - y0) * ch) / TAILLE)


def flou(a, k):
    for ax in (0, 1):
        a = sum(np.roll(a, i, ax) for i in range(-k, k + 1)) / (2 * k + 1)
    return a


def atlas():
    import bpy
    src = bpy.data.images.load(DESSIN); img = np.array(src.pixels[:], np.float32).reshape(src.size[1], src.size[0], 4)[::-1]  # y vers le bas
    A = np.zeros((2, TAILLE, TAILLE, 4), np.float32); A[0, :, :, :3] = PIERRE; A[0, :, :, 3] = 1  # couleur + alpha (0 : verre, 1 ailleurs), lueur
    for f in FENETRES.values():
        x0, y0, x1, y1 = f["boite"]; ax, ay, cw, ch = f["case"]; c = img[y0:y1, x0:x1, :3]; plein = (img[y0:y1, x0:x1, 3] > 0.5) & (c.max(2) > 0.08)
        # verre : l'ambre est saturé, la pierre non ; le cœur des jours, presque blanc, reste très rouge devant le bleu
        verre = plein & (((c.max(2) - c.min(2)) / np.maximum(c.max(2), 1e-3) > 0.68) | ((c[:, :, 0] > 0.8) & (c[:, :, 0] - c[:, :, 2] > 0.3)))
        # liseré noir : les pixels sombres qui touchent le fond (ombre et frange autour du dessin) sont du fond, pas de la pierre
        fond = ~plein; sombre = ~verre & (c.max(2) < 0.33)
        for _ in range(60): fond = fond | (sombre & (np.roll(fond, 1, 0) | np.roll(fond, -1, 0) | np.roll(fond, 1, 1) | np.roll(fond, -1, 1)))
        plein = ~fond; verre = verre & plein; pierre = plein & ~verre; ton = PIERRE / c[pierre].mean(0)
        col = np.where(pierre[:, :, None], c * ton, np.where(verre[:, :, None], c, PIERRE)); emit = np.where(verre[:, :, None], c * np.array((0.85, 0.66, 0.34)), 0.0)  # lueur : ambre avivé, tiré vers l'orangé
        ys = ((np.arange(ch) + 0.5) / ch * (y1 - y0)).astype(int)[::-1]; xs = ((np.arange(cw) + 0.5) / cw * (x1 - x0)).astype(int)
        for i, t in enumerate((np.dstack([col, (~verre).astype(np.float32)]), emit)): A[i, ay:ay + ch, ax:ax + cw, :t.shape[2]] = np.clip(flou(t, 1)[ys][:, xs], 0, 1)
    return A


def jours(nom, pas=4, tol=1.3):
    """Contours des jours (le verre) d'une fenêtre, en pixels du dessin : polygones fermés, le verre à gauche. Relevés sur le masque
    réduit de pas, arêtes chaînées puis simplifiées (Douglas-Peucker, tol en mailles). Sert à dresser les flancs du remplage extrudé."""
    import bpy
    f = FENETRES[nom]; x0, y0, x1, y1 = f["boite"]; src = bpy.data.images.load(DESSIN, check_existing=True)
    c = np.array(src.pixels[:], np.float32).reshape(src.size[1], src.size[0], 4)[::-1][y0:y1, x0:x1]; plein = (c[:, :, 3] > 0.5) & (c[:, :, :3].max(2) > 0.08); c = c[:, :, :3]
    verre = plein & (((c.max(2) - c.min(2)) / np.maximum(c.max(2), 1e-3) > 0.68) | ((c[:, :, 0] > 0.8) & (c[:, :, 0] - c[:, :, 2] > 0.3)))
    H, W = verre.shape[0] // pas, verre.shape[1] // pas; g = verre[:H * pas, :W * pas].reshape(H, pas, W, pas).mean((1, 3)) > 0.5; g = np.pad(g, 1)
    suiv = {}  # arêtes orientées entre coins de mailles (ligne, colonne), verre à gauche en y vers le bas
    for i, j in zip(*np.nonzero(g)):
        for (di, dj), a, b in (((-1, 0), (i, j + 1), (i, j)), ((1, 0), (i + 1, j), (i + 1, j + 1)), ((0, -1), (i, j), (i + 1, j)), ((0, 1), (i + 1, j + 1), (i, j + 1))):
            if not g[i + di, j + dj]: suiv.setdefault(a, []).append(b)

    def dp(pts):
        if len(pts) < 3: return pts
        a, b = np.array(pts[0], float), np.array(pts[-1], float); v = b - a; n = np.hypot(*v) or 1; d = [abs(v[0] * (q[1] - a[1]) - v[1] * (q[0] - a[0])) / n for q in pts[1:-1]]; k = int(np.argmax(d)) + 1
        return dp(pts[:k + 1])[:-1] + dp(pts[k:]) if d[k - 1] > tol else [pts[0], pts[-1]]

    out = []
    while suiv:
        a = next(iter(suiv)); l = [a]
        while True:
            b = suiv[l[-1]].pop()
            if not suiv[l[-1]]: del suiv[l[-1]]
            if b == a: break
            l.append(b)
        if len(l) < 14: continue  # miettes
        k = max(range(len(l)), key=lambda q: (l[q][0] - l[0][0]) ** 2 + (l[q][1] - l[0][1]) ** 2); l = dp(l[:k + 1])[:-1] + dp(l[k:] + [l[0]])[:-1]
        if len(l) >= 3: out.append([(x0 + (j - 1) * pas, y0 + (i - 1) * pas) for i, j in l])
    return out


def images(dossier):
    """Écrit couleur (alpha : la pierre) et lueur (demi-taille), et les renvoie chargées dans Blender."""
    import bpy
    A = atlas(); out = []
    for nom, a in (("fenetrage.png", A[0]), ("fenetrage-emit.png", np.dstack([A[1, ::2, ::2, :3], np.ones((TAILLE // 2, TAILLE // 2, 1), np.float32)]))):
        im = bpy.data.images.new(nom, a.shape[1], a.shape[0], alpha=True); im.alpha_mode = "STRAIGHT"; im.pixels = a.ravel()
        im.filepath_raw = os.path.join(dossier, nom); im.file_format = "PNG"; im.save(); out.append(bpy.data.images.load(im.filepath_raw)); out[-1].alpha_mode = "CHANNEL_PACKED"  # couleur non multipliée par l'alpha
    return out


if __name__ == "__main__":
    for nom, f in FENETRES.items():  # autocontrôle : contour fermé par la pointe, encadrement autour du remplage, coins dans la case
        i, e = boucle(f, "int"), boucle(f, "ext"); assert abs(i[8][0] - f["cx"]) < 1e-6 and abs(i[8][1] - f["int"][3]) < 1e-6 and f["ext"][0] > f["int"][0], nom
        assert all(0 <= v <= 1 for p in e for v in uv(nom, *p)), nom
    images(os.path.join(os.path.dirname(os.path.abspath(__file__)), "textures"))
