# Génère chimere.sculta : Sculta n'a pas de concaténation de listes, les croissants sont écrits en points littéraux.
# Faucille : bord extérieur qui se resserre vers les pointes (crochet), bord intérieur excentré vers l'avant (-y) : lame large à l'arrière.
from math import cos, sin, radians, atan2, degrees, hypot
def rext_f(ro, a0, a1, h):
    span = max(abs(a0 - 90), abs(a1 - 90))
    return lambda a: ro * (1 - h * (abs(a - 90) / span) ** 4)
def fmt(pts): return "[" + ",".join(f"({x:.4f},{y:.4f})" for x, y in pts) + "]"
def faucille(ro, ri, a0, a1, b0, b1, e, h, c=0.0, n=60):
    rext = rext_f(ro, a0, a1, h)
    o = [(rext(a) * cos(radians(a)), rext(a) * sin(radians(a))) for a in (a0 + (a1 - a0) * i / n for i in range(n + 1))]
    r = []
    for a in (b1 + (b0 - b1) * i / n for i in range(n + 1)):
        x, y = ri * cos(radians(a)), ri * sin(radians(a)) - e
        ang = degrees(atan2(y, x)); ang = ang + 360 if ang < -90 else ang
        lim = rext(min(max(ang, a0), a1)) - 0.05; d = hypot(x, y)
        if d > lim: x, y = x * lim / d, y * lim / d
        r.append((x, y))
    return fmt([(x, y - c) for x, y in o + r])
def liseré(ro, a0, a1, h, k0, k1, n=60):
    rext = rext_f(ro, a0, a1, h); aa = [a0 + 6 + (a1 - a0 - 12) * i / n for i in range(n + 1)]
    return fmt([(rext(a) * k0 * cos(radians(a)), rext(a) * k0 * sin(radians(a))) for a in aa] +
               [(rext(a) * k1 * cos(radians(a)), rext(a) * k1 * sin(radians(a))) for a in reversed(aa)])
def bord(ro, a0, a1, b0, b1, h=0.2, e=0.03, n=40):
    """Liseré sur le bord extérieur d une lame (mêmes ro, a0, a1, h), entre les angles b0 et b1 : de ro-e à ro+0.004."""
    ac, half = (a0 + a1) / 2, (a1 - a0) / 2
    R = lambda a: ro * (1 - h * (abs(a - ac) / half) ** 4)
    aa = [b0 + (b1 - b0) * i / n for i in range(n + 1)]
    return fmt([((R(a) + 0.004) * cos(radians(a)), (R(a) + 0.004) * sin(radians(a))) for a in aa] + [((R(a) - e) * cos(radians(a)), (R(a) - e) * sin(radians(a))) for a in reversed(aa)])
def bande_int(ro, w, a0, a1, k, h=0.2, p=2.0, n=72):
    """Bande le long du bord intérieur d une lame (mêmes paramètres), sur la fraction k de sa largeur."""
    ac, half = (a0 + a1) / 2, (a1 - a0) / 2
    aa = [a0 + (a1 - a0) * i / n for i in range(1, n)]
    R = lambda a: ro * (1 - h * (abs(a - ac) / half) ** 4)
    W = lambda a: w * max(0.0, 1 - (abs(a - ac) / half) ** p)
    i = [((R(a) - W(a)) * cos(radians(a)), (R(a) - W(a)) * sin(radians(a))) for a in aa]
    o = [((R(a) - W(a) * (1 - k)) * cos(radians(a)), (R(a) - W(a) * (1 - k)) * sin(radians(a))) for a in reversed(aa)]
    return fmt(i + o)
def lame(ro, w, a0, a1, h=0.2, p=2.0, n=72):
    """Lame en arc effilée aux deux bouts : bord extérieur ro (resserré en crochet près des pointes, h), largeur w au milieu -> 0 aux pointes."""
    ac, half = (a0 + a1) / 2, (a1 - a0) / 2
    aa = [a0 + (a1 - a0) * i / n for i in range(n + 1)]
    R = lambda a: ro * (1 - h * (abs(a - ac) / half) ** 4)
    W = lambda a: w * max(0.0, 1 - (abs(a - ac) / half) ** p)
    o = [(R(a) * cos(radians(a)), R(a) * sin(radians(a))) for a in aa]
    r = [((R(a) - W(a)) * cos(radians(a)), (R(a) - W(a)) * sin(radians(a))) for a in reversed(aa[1:-1])]
    return fmt(o + r)
src = open("chimere.tpl").read()
T, X = -55.0, 1.2                       # bascule de l anneau (degrés autour de x) et étirement en largeur
P = {"A_FIL": lame(1.28, 0.48, -70, 180), "A_CORPS": lame(1.22, 0.42, -64, 174), "A_BLEU": lame(1.22, 0.44, -64, 174),
     "B_FIL": lame(1.15, 0.4, 138, 250), "B_CORPS": lame(1.1, 0.35, 142, 245), "B_BLEU": lame(1.1, 0.37, 142, 245),
     "A_LUEUR": bord(1.28, -70, 180, -64, 0, e=0.008), "B_LUEUR": bord(1.15, 138, 250, 180, 246, e=0.008),
     "A_BANDE": bande_int(1.22, 0.42, -64, 174, 0.35), "B_BANDE": bande_int(1.1, 0.35, 142, 245, 0.35),
     "I_MARBRE": faucille(0.78, 0.7, -26, 206, -18, 198, 0.0, 0.0, c=0.16), "I_BLEU": faucille(0.775, 0.68, -24, 204, -16, 196, 0.0, 0.0, c=0.16)}
# capsule et moyeux : centre de l anneau intérieur (0, -0.16) tourné de -30° puis étiré, rayon intérieur 0.66 étiré
cx, cz = -0.16 * sin(radians(30)) * X, -0.16 * cos(radians(30))
ri = 0.66 * X; hg, hd = cx - (ri - 0.08), cx + (ri - 0.08)
fg, fd = hg + 0.1, hd - 0.1; L = 0.7; e0, e1 = cx - L / 2, cx + L / 2
ty, tz = -cz * sin(radians(T)), cz * cos(radians(T))
V = {"T": T, "X": X, "Z": cz, "P4Y": ty, "P4Z": tz - cz, "HG": hg, "HD": hd, "FG": fg + 0.015, "FD": fd - 0.015, "XG": fg + 0.037, "XD": fd - 0.037,
     "CX": cx, "CL": L, "OG": e0 - 0.014, "AG": e0 + 0.006, "BD": e1 + 0.011,
     "RGC": (fg + 0.037 + e0) / 2, "RGL": e0 - (fg + 0.037), "RDC": (e1 + fd - 0.037) / 2, "RDL": (fd - 0.037) - e1}
for k, v in V.items(): P[k] = f"{v:.4f}"
for k, v in P.items(): src = src.replace("{" + k + "}", v)
assert "{A_" not in src and "{B_" not in src
open("chimere.sculta", "w").write(src)
