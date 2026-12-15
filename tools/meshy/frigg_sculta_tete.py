"""Frigg étape 2 : la tête et le visage, relevés sur les vues A3 de face et de profil (frigg-front-a-pose.png,
frigg-profil-gauche.png, rognées 200x240 en +412+70 et agrandies x4 : « px » ci-dessous = pixels de ce zoom).
Sommet du crâne (sous les cheveux) à 35 px, menton à 605 px = 0.452 de haut (tête calée sur Athéna, étape 1).
Chaque section : largeur (vue de face), avant et arrière (vue de profil), puis les reliefs du visage (nez, orbites,
arcades, pommettes, lèvres, menton) ajoutés vers l'avant. Renvoie les lignes Sculta (tete, oreilles)."""
import math

K = 0.452 / 570            # unités par px
Z = lambda py: 4.0 - (py - 35) * K
XF = lambda px: (px - 404) * K          # vue de face : centre du visage à 404 px
YP = lambda px: (px - 390) * K + 0.02   # vue de profil : l'oreille à 390 px, à y = +0.02
Y0 = 0.02                               # centre des sections (l'oreille)
N = 128

# (py, demi-largeur px, avant px (profil, sans nez ni lèvres), arrière px (crâne sans cheveux))
ROWS = [
    (35, 40, 330, 420), (45, 95, 260, 520), (60, 125, 215, 565), (80, 150, 185, 595), (110, 165, 158, 615),
    (150, 172, 138, 628), (200, 172, 124, 632), (250, 170, 114, 632), (285, 168, 110, 628), (310, 167, 118, 622),
    (335, 166, 126, 614), (370, 164, 132, 602), (400, 160, 135, 590), (430, 155, 136, 575), (455, 150, 137, 560),
    (480, 139, 132, 545), (505, 121, 126, 470), (530, 104, 124, 405), (555, 86, 126, 345), (575, 66, 128, 295),
    (592, 50, 138, 250), (604, 38, 156, 212), (610, 14, 190, 196),
]


def g(x, s): return math.exp(-0.5 * (x / s) ** 2)


# (py, avance px sur l'axe, demi-largeur px) : de la glabelle au menton
NEZ = [(290, 0, 40), (305, 7, 32), (325, 6, 18), (345, 11, 11), (375, 14, 10), (405, 12, 13), (422, 4, 15),
       (433, -2, 16), (446, 16, 11), (457, 31, 9), (472, 26, 14), (490, 15, 26), (510, 8, 28), (530, 5, 28),
       (555, 1, 30), (575, -7, 30), (595, 0, 30)]


def interp(T, py):
    """valeurs de la table T à la hauteur py, courbe cubique à pentes centrées (pas de palier à chaque relevé)"""
    if py <= T[0][0] or py >= T[-1][0]: return 0.0, 1.0
    n = len(T)
    i = max(k for k in range(n - 1) if T[k][0] <= py)
    def m(k, j):
        a, b = max(0, k - 1), min(n - 1, k + 1)
        return (T[b][j] - T[a][j]) / (T[b][0] - T[a][0])
    h = T[i + 1][0] - T[i][0]; t = (py - T[i][0]) / h
    h00, h10, h01, h11 = 2*t**3 - 3*t**2 + 1, t**3 - 2*t**2 + t, -2*t**3 + 3*t**2, t**3 - t**2
    return tuple(h00 * T[i][j] + h10 * h * m(i, j) + h01 * T[i + 1][j] + h11 * h * m(i + 1, j) for j in (1, 2))


def relief(xp, py):
    """relief vers l'avant (px) au point de largeur xp (px depuis l'axe) et de hauteur py"""
    ax = abs(xp)
    d = 0.0
    # nez : arête étroite de la racine (330) à la pointe (430), puis la base (455) ; ailes à ±32 px
    if 315 < py < 470:
        if py <= 428:
            h = 5 + 62 * ((py - 315) / 113) ** 1.4
            s = 11 + 10 * ((py - 315) / 113) ** 2
        else:
            # descente sous la pointe jusqu'à 0 à 470 px, pente raccordée à celle de l'arête (pas de pli en travers)
            u = (py - 428) / 42; m0 = 62 * 1.4 / 113 * 42
            h = 67 * (2*u**3 - 3*u**2 + 1) + m0 * (u**3 - 2*u**2 + u)
            s = 21 - 6 * u
        d += h * g(ax, s)
    d += 28 * g(ax - 29, 10) * g(py - 449, 9)          # ailes du nez
    d -= 20 * g(ax - 90, 30) * g(py - 335, 22)        # orbites
    d += 6 * g(ax - 93, 22) * g(py - 337, 9)          # paupières / globe
    d += 10 * g(ax - 75, 45) * g(py - 290, 14)        # arcades
    d += 10 * g(ax, 16) * g(py - 424, 13)             # boule du nez
    d += 10 * g(ax, 19) * g(py - 443, 9)              # la pointe arrondie vers le bas (profil A3)
    d += 12 * g(ax - 122, 32) * g(py - 392, 32)       # pommettes
    d -= 14 * g(ax - 112, 28) * g(py - 470, 30)        # creux sous les pommettes
    # nez affiné (l'utilisateur 15/12 : « le nez est à affiner ») : écart du profil A3 mesuré ligne par ligne sur
    # l'axe du visage, rattrapé avec la largeur du nez à cette hauteur (arête plus haute et droite, dessous rempli)
    c, w = interp(NEZ, py)
    d += c * g(ax, w)
    d += 17 * g(ax, 34) * g(py - 489, 11)             # lèvre du haut
    d += 16 * g(ax, 30) * g(py - 520, 11)             # lèvre du bas
    d -= 5 * g(ax, 60) * g(py - 506, 3)               # la fente de la bouche
    d -= 6 * g(ax, 25) * g(py - 548, 9)               # creux sous la lèvre
    d += 16 * g(ax, 32) * g(py - 578, 16)             # menton
    return d


def section(py, w, f, b):
    z = Z(py)
    a = w * K
    df, db = Y0 - YP(f), YP(b) - Y0
    pts = []
    for i in range(N):
        t = 2 * math.pi * i / N
        c, s = math.cos(t), math.sin(t)
        x = a * math.copysign(abs(c) ** (2 / 2.3), c)
        e = math.copysign(abs(s) ** (2 / 2.3), s)
        if e < 0:  # l'avant (-y) : relief du visage, pesé par l'orientation vers l'avant
            y = Y0 + e * df - relief(x / K, py) * K * (-e) ** 2
        else:
            y = Y0 + e * db
        pts.append(f"({x:.4f},{y:.4f})")
    return f"({z:.4f},[{','.join(pts)}])"


def dense(step=3):
    """les sections relevées, interpolées tous les `step` px par une courbe cubique (Hermite, pentes centrées) : une
    interpolation droite casse la pente à chaque relevé et raye le visage de bandes"""
    P = [r[0] for r in ROWS]; V = [r[1:] for r in ROWS]; n = len(P)
    def slope(i, j):
        a, b = max(0, i - 1), min(n - 1, i + 1)
        return (V[b][j] - V[a][j]) / (P[b] - P[a])
    out = []
    for i in range(n - 1):
        h = P[i + 1] - P[i]; m = max(1, round(h / step))
        for k in range(m):
            t = k / m; h00, h10, h01, h11 = 2*t**3 - 3*t**2 + 1, t**3 - 2*t**2 + t, -2*t**3 + 3*t**2, t**3 - t**2
            out.append((P[i] + h * t, *(h00 * V[i][j] + h10 * h * slope(i, j) + h01 * V[i + 1][j] + h11 * h * slope(i + 1, j)
                                        for j in range(3))))
    return out + [ROWS[-1]]


def lines(skin):
    out = [f"tete = loft([{','.join(section(*r) for r in dense())}]) | smooth(180) | {skin}"]
    # oreilles : vue de face de 345 à 455 px de haut, à ±(166+12) px ; vue de profil centrées à 390 px
    zc, yc = Z(400), YP(392)
    out.append(f"oreilles = sphere(1, segs=24) | scale({14*K:.4f},{40*K:.4f},{56*K:.4f}) | rot(0,0,-12) "
               f"| move({176*K:.4f},{yc:.4f},{zc:.4f}) | mirror(x) | smooth() | {skin}")
    return out


if __name__ == "__main__":
    print("\n".join(lines("mat('peau', color=(0.93,0.68,0.55), roughness=0.55)")))
