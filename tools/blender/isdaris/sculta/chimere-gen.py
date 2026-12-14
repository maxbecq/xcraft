# Génère chimere.sculta : Sculta n'a pas de concaténation de listes, les croissants sont écrits en points littéraux.
from math import cos, sin, radians
def croissant(ro, ri, a0, a1, b0, b1, n=40):
    o = [(ro*cos(radians(a0+(a1-a0)*i/n)), ro*sin(radians(a0+(a1-a0)*i/n))) for i in range(n+1)]
    r = [(ri*cos(radians(b1+(b0-b1)*i/n)), ri*sin(radians(b1+(b0-b1)*i/n))) for i in range(n+1)]
    return "[" + ",".join(f"({x:.4f},{y:.4f})" for x, y in o + r) + "]"
src = open("chimere.tpl").read()
for nom, args in {"LAME": (1.25,1.0,-62,242,-38,218), "GORGE": (1.0,0.88,-30,210,-24,204),
                  "INTERIEUR": (0.88,0.76,-24,204,-14,194), "BORD": (1.225,1.19,-50,230,-46,226)}.items():
    src = src.replace("{"+nom+"}", croissant(*args))
open("chimere.sculta", "w").write(src)
