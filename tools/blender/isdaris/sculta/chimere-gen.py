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
src = open("chimere.tpl").read()
src = src.replace("{LAME}", faucille(1.28, 0.92, -66, 246, -36, 216, 0.16, 0.28))
src = src.replace("{CORPS}", faucille(1.16, 0.92, -62, 242, -36, 216, 0.16, 0.24))
src = src.replace("{BANDE}", liseré(1.16, -62, 242, 0.24, 0.975, 0.87))
src = src.replace("{GORGE}", faucille(0.93, 0.83, -30, 210, -24, 204, 0.0, 0.0, c=0.16))
src = src.replace("{INTERIEUR}", faucille(0.83, 0.72, -26, 206, -14, 194, 0.0, 0.0, c=0.16))
src = src.replace("{BORD}", liseré(1.28, -66, 246, 0.28, 0.99, 0.965))
open("chimere.sculta", "w").write(src)
