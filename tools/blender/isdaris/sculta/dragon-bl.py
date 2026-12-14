# blender -b --factory-startup -P dragon-bl.py : Dragon (unité volante Isdaris) modelé en bpy d'après la planche
# xcraft-revues/isdaris/nuit-1312/choix/dragon-B.png, puis exporté brut vers modeles/dragon-sculta.glb (peint.py fait la finition).
# Nez vers -y, haut +z, envergure ~3,6 m. Cotes relevées sur la planche par reprojection (vue az ~34°, él ~23°, ~214 px/m).
# Pièces arrondies : nom d'objet avec « lisse » (peint.py garde leur lissage) ; arêtes vives par découpe d'arêtes (angle).
# Matériaux lus par le peintre : marbre, bleu, lueur_*, fx_reacteur, fx_cristal.
import bpy, bmesh, os, math
import numpy as np

here = os.path.dirname(os.path.abspath(__file__))
bpy.ops.wm.read_factory_settings(use_empty=True)
MATS = {}
ECH = 0.92                                                        # cotes relevées pour 3,9 m d'envergure, ramenées à 3,6 m


def mat(nom, rgb, emis=0.0):
    if nom not in MATS:
        m = bpy.data.materials.new(nom); m.use_nodes = True; p = m.node_tree.nodes["Principled BSDF"]
        p.inputs["Base Color"].default_value = (*rgb, 1); p.inputs["Roughness"].default_value = 0.4
        if emis: p.inputs["Emission Color"].default_value = (*rgb, 1); p.inputs["Emission Strength"].default_value = emis
        MATS[nom] = m
    return MATS[nom]


MARBRE = lambda: mat("marbre", (0.86, 0.86, 0.85))
BLEU = lambda: mat("bleu", (0.006, 0.11, 0.62))
CYAN = (0.3, 0.85, 1.0)


def spl(X, Y, x):
    """Courbe lisse par les points (X, Y) (Hermite cubique, tangentes par différences), évaluée en x."""
    X, Y, x = np.asarray(X, float), np.asarray(Y, float), np.asarray(x, float)
    d = np.gradient(Y, X); i = np.clip(np.searchsorted(X, x) - 1, 0, len(X) - 2); h = X[i + 1] - X[i]; t = np.clip((x - X[i]) / h, 0, 1)
    return (2 * t**3 - 3 * t**2 + 1) * Y[i] + (t**3 - 2 * t**2 + t) * h * d[i] + (-2 * t**3 + 3 * t**2) * Y[i + 1] + (t**3 - t**2) * h * d[i + 1]


def objet(nom, verts, faces, mats, fmat=None, angle=35.0, recalc=True):
    """Un objet maillé. « lisse » dans le nom : ombrage lisse, arêtes vives au-delà de « angle » ; sinon facettes plates."""
    me = bpy.data.meshes.new(nom); me.from_pydata([tuple(float(c) * ECH for c in v) for v in verts], [], [tuple(f) for f in faces])
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5 * ECH)
    if recalc: bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    for m in (mats if isinstance(mats, (list, tuple)) else [mats]): me.materials.append(m)
    if fmat is not None and len(fmat) == len(me.polygons):
        for p, k in zip(me.polygons, fmat): p.material_index = k
    o = bpy.data.objects.new(nom, me); bpy.context.scene.collection.objects.link(o)
    lisse = "lisse" in nom
    for p in me.polygons: p.use_smooth = lisse
    if lisse:
        md = o.modifiers.new("vives", "EDGE_SPLIT"); md.split_angle = math.radians(angle)
    return o


def miroir(v):
    v = np.array(v, float); v[:, 0] *= -1; return v


def fuseau(st, n=40, m=28, e=0.8, a=0.7, b=1.0, f=0.5):
    """Corps effilé le long de y. st : (y, z bas, z haut, demi-largeur, décalage x). Section : flancs |cos|^e, dessus sin^a, dessous sin^b,
    plus grande largeur à la fraction f de la hauteur. Rend (sommets, faces, haut(x, y)) ; haut = z de la peau supérieure."""
    st = np.array(st, float)
    ys = st[0, 0] + (st[-1, 0] - st[0, 0]) * (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, n)))
    par = lambda y: [spl(st[:, 0], st[:, k], y) for k in (1, 2, 3, 4)]
    zb, zt, hw, x0 = par(ys); th = np.linspace(0, 2 * np.pi, m, endpoint=False); c, s = np.cos(th), np.sin(th)
    V = []
    for i in range(n):
        zm = zb[i] + f * (zt[i] - zb[i])
        x = x0[i] + hw[i] * np.sign(c) * np.abs(c) ** e
        z = np.where(s >= 0, zm + (zt[i] - zm) * np.abs(s) ** a, zm - (zm - zb[i]) * np.abs(s) ** b)
        V += [(x[j], ys[i], z[j]) for j in range(m)]
    F = [(i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j) for i in range(n - 1) for j in range(m)]
    F += [tuple(range(m)), tuple(range((n - 1) * m, n * m))]

    def haut(x, y):
        b_, t_, w_, x_ = par(y); zm = b_ + f * (t_ - b_); cc = np.clip(np.abs(x - x_) / np.maximum(w_, 1e-6), 0, 1) ** (1 / e)
        return zm + (t_ - zm) * np.sqrt(1 - cc**2) ** a
    return V, F, haut


def tour(profil, c, seg=40):
    """Solide de révolution autour d'un axe parallèle à y passant par c ; profil : (rayon, y)."""
    V = [(c[0] + r * math.cos(2 * math.pi * k / seg), c[1] + y, c[2] + r * math.sin(2 * math.pi * k / seg)) for r, y in profil for k in range(seg)]
    n = len(profil)
    F = [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k) for i in range(n - 1) for k in range(seg)
         if profil[i][0] > 1e-6 or profil[i + 1][0] > 1e-6]
    return V, F


def boite(c, ax, ay, az):
    """Pavé de centre c et de demi-axes (vecteurs) ax, ay, az."""
    c, ax, ay, az = map(np.array, (c, ax, ay, az))
    V = [c + i * ax + j * ay + k * az for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]
    return V, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]


def colle(*parts):
    V, F = [], []
    for v, f in parts:
        k = len(V); V += list(v); F += [tuple(i + k for i in q) for q in f]
    return V, F


# ---------------------------------------------------------------- aile : raie manta plate, bord d'attaque net
ENV = 1.57                                                        # demi-envergure de l'aile (jusqu'au réacteur)
_LE = ([0, 0.12, 0.28, 0.5, 0.8, 1.1, 1.45, 1.6], [-0.92, -0.76, -0.56, -0.36, -0.2, -0.1, -0.04, -0.03])
_TE = ([0, 0.3, 0.6, 0.9, 1.2, 1.6], [1.0, 1.06, 1.06, 1.0, 0.9, 0.72])
LE = lambda x: spl(*_LE, np.abs(x)); TE = lambda x: spl(*_TE, np.abs(x))
EP = lambda x: spl([0, 0.5, 1.0, 1.6], [0.11, 0.075, 0.05, 0.035], np.abs(x))      # bombé du dessus
bord = lambda v: 0.05 * (1 - v) + 0.014 * v                       # hauteur de la tranche : avant nette, arrière fine
galbe = lambda v: np.sin(np.pi * np.asarray(v, float) ** 0.75)


def aile_haut(x, y):
    v = np.clip((y - LE(x)) / (TE(x) - LE(x)), 0, 1); return bord(v) / 2 + EP(x) * galbe(v)


def aile():
    xs = np.linspace(-ENV, ENV, 113); vs = 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, 30)); nx, nv = len(xs), len(vs)
    V = []
    for sg in (1, -1):                                             # dessus puis dessous
        for x in xs:
            y = LE(x) + vs * (TE(x) - LE(x)); z = bord(vs) / 2 + EP(x) * galbe(vs)
            V += [(x, y[j], z[j] if sg > 0 else -bord(vs[j]) / 2 - 0.3 * EP(x) * galbe(vs[j])) for j in range(nv)]
    T = lambda i, j: i * nv + j; B = lambda i, j: nx * nv + i * nv + j
    F = []
    for i in range(nx - 1):
        F += [(T(i, j), T(i + 1, j), T(i + 1, j + 1), T(i, j + 1)) for j in range(nv - 1)]
        F += [(B(i, j), B(i, j + 1), B(i + 1, j + 1), B(i + 1, j)) for j in range(nv - 1)]
        F += [(T(i, 0), B(i, 0), B(i + 1, 0), T(i + 1, 0)), (T(i, nv - 1), T(i + 1, nv - 1), B(i + 1, nv - 1), B(i, nv - 1))]
    for i in (0, nx - 1): F.append(tuple(T(i, j) for j in range(nv)) + tuple(B(i, j) for j in reversed(range(nv))))
    return V, F


objet("aile_lisse", *aile(), MARBRE(), angle=40)


def nappe(xs, y0, y1, dz, haut=aile_haut, ny=7):
    """Peau posée sur l'aile entre deux bords y0(x) et y1(x)."""
    V = [(x, y0(x) + (y1(x) - y0(x)) * k / (ny - 1), 0) for x in xs for k in range(ny)]
    V = [(x, y, float(haut(x, y)) + dz) for x, y, _ in V]
    F = [(i * ny + k, (i + 1) * ny + k, (i + 1) * ny + k + 1, i * ny + k + 1) for i in range(len(xs) - 1) for k in range(ny - 1)]
    return V, F


def ruban(pts, larg, dz, n=48, haut=aile_haut, pic=None, socle=0.0):
    """Filet posé sur une peau, le long d'une courbe (x, y) ; largeur nulle aux deux bouts, « larg » au milieu.
    pic : fraction de la longueur où le filet est le plus large (croissant de la planche : épais au coude, longue pointe vers le bout d'aile).
    socle : demi-largeur ajoutée au pied ; rend alors aussi (sommets, faces) d'une nervure de marbre qui porte le filet à la hauteur dz."""
    pts = np.array(pts, float); t = np.r_[0, np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]; u = np.linspace(0, t[-1], n)
    x, y = spl(t, pts[:, 0], u), spl(t, pts[:, 1], u); dx, dy = np.gradient(x), np.gradient(y); L = np.hypot(dx, dy)
    w = larg / 2 * np.sin(np.pi * u / t[-1]) ** 0.6
    if pic: f = u / t[-1]; w = larg / 2 * np.where(f < pic, f / pic, (1 - f) / (1 - pic)) ** 0.8
    dzi = dz * (0.25 + 0.75 * (2 * w / larg) ** 0.5) if socle else np.full(n, dz)      # la nervure s'efface vers les pointes
    V = []
    for i in range(n):
        for sg, k in ((-1, 1), (1, 1)) + (((-1, socle), (1, socle)) if socle else ()):      # filet, puis pied de la nervure (plus large, au ras de la peau)
            ww = w[i] * (1 + 0.15 * (k > 1)) + (k > 1) * min(k, 4 * w[i])
            px, py = x[i] - sg * ww * dy[i] / L[i], y[i] + sg * ww * dx[i] / L[i]; V.append((px, py, float(haut(px, py)) + (dzi[i] if k == 1 else -0.002)))
    if not socle: return V, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n - 1)]
    q = lambda i, a, b: (4 * i + a, 4 * i + b, 4 * i + 4 + b, 4 * i + 4 + a)
    return [v for i, v in enumerate(V) if i % 4 < 2], [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n - 1)], V, [f for i in range(n - 1) for f in (q(i, 0, 1), q(i, 2, 0), q(i, 1, 3))]


def paire(nom, V, F, m, **k):
    """La pièce côté droit (+x) et son miroir côté gauche."""
    objet(nom.replace("@", "d"), V, F, m, **k); objet(nom.replace("@", "g"), miroir(V), F, m, **k)


# large bande bleu roi le long de l'aile, dans son tiers arrière, qui s'élargit vers le fuselage
_BX = [0.2, 0.4, 0.6, 0.9, 1.2, 1.5]
bande = nappe(np.linspace(0.2, 1.5, 40), lambda x: spl(_BX, [-0.1, 0.17, 0.33, 0.39, 0.35, 0.28], x), lambda x: spl(_BX, [0.48, 0.64, 0.74, 0.76, 0.69, 0.575], x), 0.005)
paire("bande_@_lisse", *bande, BLEU())
# filet cyan du dessus (un seul par aile sur la planche) : croissant fin qui part du bord d'attaque près du nez, tourne et file vers le bout d'aile
FILET = [(0.41, -0.38), (0.41, -0.26), (0.43, -0.15), (0.5, -0.02), (0.6, 0.07), (0.75, 0.14), (0.9, 0.17), (1.05, 0.16), (1.22, 0.12)]
# porté par une nervure de marbre de 2,4 cm (l'arête de plaque de la planche) : le filet s'écarte de la peau, son halo peint y est moins fort
fv, ff, nv, nf = ruban(FILET, 0.028, 0.024, n=64, pic=0.35, socle=0.008)
paire("lueur_aile_@", fv, ff, mat("lueur_aile", CYAN, 2.0)); paire("nervure_@_lisse", nv, nf, MARBRE(), angle=60)

# lueur sous l'aile, juste derrière le bord d'attaque, près de l'emplanture (reflet cyan du dessous sur la planche)
lx = np.linspace(0.22, 0.8, 24); lw = 0.012 * np.sin(np.pi * (lx - 0.22) / 0.58) ** 0.6
lv = [(x, LE(x) + 0.03 + sg * w, -bord(0.03) / 2 - 0.3 * float(EP(x)) * float(galbe(0.03)) - 0.004) for x, w in zip(lx, lw) for sg in (-1, 1)]
paire("lueur_dessous_@", lv, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(23)], mat("lueur_dessous", CYAN, 2.0))

# ---------------------------------------------------------------- fuselage fin et effilé, nez en pente qui porte la gemme
fus = fuseau([(-1.0, -0.01, 0.0, 0.004, 0), (-0.95, -0.03, 0.03, 0.045, 0), (-0.75, -0.07, 0.17, 0.2, 0), (-0.52, -0.09, 0.33, 0.23, 0), (-0.1, -0.1, 0.34, 0.22, 0),
              (0.4, -0.09, 0.3, 0.19, 0), (0.8, -0.05, 0.2, 0.11, 0), (1.06, 0.03, 0.06, 0.01, 0)], n=56, a=0.55)
objet("fuselage_lisse", fus[0], fus[1], MARBRE())

# ---------------------------------------------------------------- grande corne courbe couchée vers l'arrière, filet cyan sur le dos
cor = fuseau([(-0.62, 0.12, 0.26, 0.1, 0), (-0.3, 0.15, 0.43, 0.18, 0), (0.0, 0.18, 0.5, 0.18, 0), (0.3, 0.31, 0.6, 0.145, 0), (0.6, 0.44, 0.665, 0.1, 0),
              (0.9, 0.54, 0.67, 0.06, 0), (1.15, 0.585, 0.66, 0.03, 0), (1.32, 0.615, 0.622, 0.003, 0)], n=56, a=0.5, b=1.3, f=0.62)
objet("corne_lisse", cor[0], cor[1], MARBRE())
objet("lueur_dos", *ruban([(0, -0.5), (0, 0.0), (0, 0.6), (0, 1.18)], 0.034, 0.004, haut=cor[2]), mat("lueur_dos", CYAN, 2.0))

# ---------------------------------------------------------------- deux petites ailettes couchées, et les épaules bleues entre ailette et corne
ail = fuseau([(-0.05, 0.1, 0.2, 0.02, 0.2), (0.3, 0.1, 0.29, 0.045, 0.28), (0.52, 0.2, 0.34, 0.04, 0.32), (0.73, 0.3, 0.375, 0.025, 0.35), (0.87, 0.38, 0.39, 0.003, 0.365)],
             n=32, m=16, a=0.6, b=1.2, f=0.6)
paire("ailette_@_lisse", ail[0], ail[1], MARBRE())
ep = fuseau([(0.0, 0.2, 0.22, 0.01, 0.15), (0.2, 0.15, 0.35, 0.07, 0.16), (0.5, 0.15, 0.37, 0.075, 0.17), (0.8, 0.2, 0.34, 0.055, 0.18), (0.92, 0.26, 0.3, 0.01, 0.18)], n=24, m=16)
paire("epaule_@_lisse", ep[0], ep[1], BLEU())
cone = fuseau([(0.78, 0.2, 0.345, 0.06, 0.18), (0.9, 0.23, 0.34, 0.05, 0.18), (1.08, 0.3, 0.31, 0.003, 0.18)], n=12, m=16)
paire("cone_@_lisse", cone[0], cone[1], MARBRE())

# ---------------------------------------------------------------- gemme taillée, enchâssée dans la pente du nez
PENTE = math.radians(35); GC = np.array((0, -0.7, 0.17))        # centre de la gemme sur la pente du nez
gu, gt, gn = np.array((1, 0, 0)), np.array((0, math.cos(PENTE), math.sin(PENTE))), np.array((0, -math.sin(PENTE), math.cos(PENTE)))
G6 = [(0, 0.28), (0.15, 0.13), (0.115, -0.02), (0, -0.32), (-0.115, -0.02), (-0.15, 0.13)]
loc = lambda u, t, n: GC + u * gu + t * gt + n * gn
gv = [loc(u, t, 0.03) for u, t in G6] + [loc(u * 0.4, t * 0.4 + 0.03, 0.075) for u, t in G6] + [loc(0, -0.02, -0.07)]   # rondiste relevé : la peau du nez est bombée
gf, gm = [], []
for k in range(6):
    j = (k + 1) % 6
    gf += [(k, j, 6 + k), (j, 6 + j, 6 + k), (j, k, 12)]; gm += [(0, 2, 2, 1, 0, 1)[k], (1, 1, 2, 2, 1, 0)[k], 2]
gf.append(tuple(range(6, 12))); gm.append(1)                      # table en dernier : la première face fixe le slot 0 après l'aller-retour glb
# slot 0 « fx_cristal » : facettes claires (le peintre règle sa lueur) ; les deux autres tons restent tels quels et font lire la taille
objet("fx_cristal", gv, gf, [mat("fx_cristal", CYAN, 2.0), mat("fx_cristal_bleu", (0.02, 0.25, 1.0), 1.0), mat("fx_cristal_fonce", (0.01, 0.1, 0.7), 0.5)], fmat=gm)
# sertissage bleu sous la gemme, plaqué sur la peau du nez
sv, sf = [], []
C36 = [np.array(G6[k // 6]) * (1 - k % 6 / 6) + np.array(G6[(k // 6 + 1) % 6]) * (k % 6 / 6) for k in range(36)]      # contour de la gemme, redécoupé
for r in range(7):
    for u, t in C36:
        p = loc(u * 1.07 * r / 6, t * 1.05 * r / 6, 0); sv.append((p[0], p[1], float(fus[2](p[0], p[1])) + 0.004))
    if r: sf += [((r - 1) * 36 + k, (r - 1) * 36 + (k + 1) % 36, r * 36 + (k + 1) % 36, r * 36 + k) for k in range(36)]
objet("sertissage_lisse", sv, sf, BLEU())

# ---------------------------------------------------------------- réacteurs en bout d'aile : disque lumineux tourné vers l'avant, griffes courtes
RC = (1.74, 0.07, 0.0); R = 0.2


def reacteur():
    capot = tour([(R - 0.045, -0.15), (R - 0.012, -0.17), (R, -0.15), (R, -0.07), (R - 0.03, -0.07), (R - 0.03, 0.0), (R, 0.0), (R, 0.3), (0.15, 0.5), (0.07, 0.62), (0.0, 0.65)], RC)
    parts = [capot]
    for k in range(4):                                             # quatre griffes courtes posées sur l'anneau
        a = math.radians(70 + 90 * k); rad = np.array((math.cos(a), 0, math.sin(a))); tan = np.array((-math.sin(a), 0, math.cos(a)))
        parts.append(boite(np.array(RC) + rad * (R + 0.005) + np.array((0, -0.13, 0)), rad * 0.028, np.array((0, 0.065, 0)), tan * 0.03))
    return colle(*parts)


paire("reacteur_@_lisse", *reacteur(), MARBRE(), angle=30)
paire("bague_@_lisse", *tour([(R - 0.03, -0.068), (R - 0.008, -0.068), (R - 0.008, -0.002), (R - 0.03, -0.002)], RC), BLEU(), angle=30)
paire("cuvette_@_lisse", *tour([(R - 0.04, -0.15), (0.13, -0.1), (0.0, -0.08)], RC), BLEU())
orb = [(RC[0] + 0.1 * math.sin(p) * math.cos(t), RC[1] - 0.1 - 0.06 * math.cos(p), RC[2] + 0.1 * math.sin(p) * math.sin(t))
       for p in np.linspace(0, math.pi / 2, 7) for t in np.linspace(0, 2 * math.pi, 24, endpoint=False)]
paire("fx_reacteur_@_lisse", orb, [(i * 24 + k, i * 24 + (k + 1) % 24, (i + 1) * 24 + (k + 1) % 24, (i + 1) * 24 + k) for i in range(6) for k in range(24)],
      mat("fx_reacteur", CYAN, 2.5))
der = fuseau([(RC[1] + 0.0, R - 0.03, R + 0.0, 0.03, RC[0]), (RC[1] + 0.25, R - 0.04, R + 0.07, 0.04, RC[0]), (RC[1] + 0.5, R - 0.03, R + 0.13, 0.03, RC[0]),
              (RC[1] + 0.68, R + 0.14, R + 0.17, 0.003, RC[0])], n=20, m=14, f=0.6)
paire("derive_@_lisse", der[0], der[1], MARBRE())

# ---------------------------------------------------------------- contrôle et export
xs = [v.co.x for o in bpy.data.objects for v in o.data.vertices]
assert 3.5 < max(xs) - min(xs) < 3.7, max(xs) - min(xs)
assert all(o.data.materials and len(o.data.polygons) for o in bpy.data.objects)
os.makedirs(os.path.join(here, "modeles"), exist_ok=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=os.path.join(here, "modeles", "dragon-sculta.glb"), export_format="GLB", export_apply=True, export_yup=True)
print("dragon-bl ok", len(bpy.data.objects), "objets", sum(len(o.data.polygons) for o in bpy.data.objects), "faces")
