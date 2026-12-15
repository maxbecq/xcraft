"""Frigg refaite dans Sculta (l'utilisateur 15/12 : « refais complètement le modèle en entier, via Sculta ») :
générateur du fichier .sculta. Chaque volume est un loft de sections (z, cx, cy, demi-largeur, demi-profondeur devant,
demi-profondeur derrière, exposant de superellipse) ; devant = -y, z en haut, sol à 0, sommet du crâne à 4.0.
Proportions calées sur Athéna v8 (voir plus bas).
Usage : python3 gen.py > frigg.sculta"""
import math

N = 24


def sec(z, cx, cy, a, bf, bb=None, n=2.0):
    bb = bf if bb is None else bb
    pts = []
    for i in range(N):
        t = 2 * math.pi * i / N
        c, s = math.cos(t), math.sin(t)
        x = a * math.copysign(abs(c) ** (2 / n), c)
        y = math.copysign(abs(s) ** (2 / n), s)
        y *= bb if y > 0 else bf  # devant (-y) et derrière (+y) de profondeurs différentes
        pts.append(f"({cx + x:.4f},{cy + y:.4f})")
    return f"({z:.3f},[{','.join(pts)}])"


def lo(name, rows, tail=""):
    return f"{name} = loft([{','.join(sec(*r) for r in rows)}]){tail}"


SKIN = "mat('peau', color=(0.93,0.68,0.55), roughness=0.55)"
ROBE = "mat('robe', color=(0.35,0.17,0.50), roughness=0.85)"
CUIR = "mat('cuir', color=(0.33,0.18,0.12), roughness=0.7)"
OR = "mat('or', color=(0.85,0.58,0.22), metallic=0.8, roughness=0.35)"

out = []
# la tête : menton en avant, joues, pommettes, yeux, front, crâne (z, cx, cy, a, devant, derrière)
# calage sur Athéna v8 (l'utilisateur 15/12 : « On cale sur Athéna, y compris en largeur. ») : ses mesures, crâne estimé
# sous le casque à 3.228, mises à l'échelle 4.0 / 3.228 = 1.239 ; tête 0.452 (1/8,85), taille (ceinture) à 2.60
def head_z(t): return 3.548 + (t - 3.43) * (4.0 - 3.548) / (4.0 - 3.43)
HW = 0.86  # la tête moins large d'autant (Athéna : visage étroit)
out.append(lo("tete", [(head_z(z), cx, cy * 0.8, a * HW, f * HW * 0.95, (b if b is not None else f) * HW * 0.95)
                       for z, cx, cy, a, f, *b in [
    (3.43, 0, -0.10, 0.035, 0.035),
    (3.47, 0, -0.07, 0.085, 0.085, 0.07),
    (3.53, 0, -0.04, 0.125, 0.13, 0.11),
    (3.61, 0, -0.02, 0.150, 0.17, 0.15),
    (3.70, 0, 0.00, 0.163, 0.19, 0.18),
    (3.79, 0, 0.01, 0.168, 0.195, 0.205),
    (3.87, 0, 0.02, 0.165, 0.19, 0.215),
    (3.93, 0, 0.03, 0.150, 0.17, 0.20),
    (3.975, 0, 0.035, 0.115, 0.13, 0.155),
    (4.0, 0, 0.04, 0.05, 0.06, 0.07),
] for b in [b[0] if b else None]], f" | smooth() | {SKIN}"))
out.append(lo("cou", [(3.30, 0, 0.03, 0.08, 0.075), (3.45, 0, 0.025, 0.065, 0.062), (3.62, 0, 0.02, 0.065, 0.065)], f" | smooth() | {SKIN}"))
# le buste (corsage) jusqu'aux hanches, puis la jupe jusqu'à l'ourlet (largeurs d'Athéna)
out.append(lo("buste", [
    (2.35, 0, 0.02, 0.385, 0.30, 0.33),
    (2.48, 0, 0.02, 0.33, 0.25, 0.27),
    (2.60, 0, 0.01, 0.27, 0.19, 0.21),
    (2.78, 0, 0.0, 0.255, 0.17, 0.18),
    (2.88, 0, -0.01, 0.27, 0.22, 0.17),
    (2.97, 0, -0.01, 0.28, 0.26, 0.17),
    (3.08, 0, 0.0, 0.29, 0.20, 0.17, 2.6),
    (3.20, 0, 0.02, 0.385, 0.13, 0.15, 3.2),
    (3.27, 0, 0.03, 0.33, 0.11, 0.12, 3.0),
    (3.32, 0, 0.03, 0.17, 0.09, 0.09),
    (3.36, 0, 0.03, 0.085, 0.08, 0.08),
], f" | smooth() | {ROBE}"))
out.append(lo("jupe", [
    (0.05, 0, 0.10, 0.605, 0.61, 0.62),
    (0.50, 0, 0.06, 0.55, 0.53, 0.55),
    (1.00, 0, 0.0, 0.48, 0.45, 0.45),
    (1.60, 0, 0.0, 0.43, 0.42, 0.41),
    (2.00, 0, 0.01, 0.40, 0.34, 0.35),
    (2.40, 0, 0.02, 0.36, 0.28, 0.30),
], f" | smooth() | {ROBE}"))
# les bras en pose A : épaule, coude, poignet ; manchette, main provisoire (la main CC0 revient à l'étape 4)
SH, EL, WR = (0.33, 0.02, 3.18), (0.46, 0.04, 2.70), (0.56, 0.0, 2.28)
def lerp(p, q, t): return tuple(a + (b - a) * t for a, b in zip(p, q))
arm = [SH, lerp(SH, EL, 0.5), EL, lerp(EL, WR, 0.5), WR]
out.append(f"bras_g = tube({[tuple(round(v, 3) for v in p) for p in arm]}, r=0.055) | {ROBE}")
out.append(f"bras_d = tube({[tuple(round(v * (-1 if i == 0 else 1), 3) for i, v in enumerate(p)) for p in arm]}, r=0.055) | {ROBE}")
for s, nm in ((1, "g"), (-1, "d")):
    out.append(f"main_{nm} = sphere(0.06) | scale(0.7,1.1,1.9) | move({s*0.585:.3f},0.0,2.14) | {SKIN}")
out.append(f"pieds = union([box(0.11,0.26,0.05, at=(sx*0.12,-0.05,0.025)) for sx in [-1,1]]) | {CUIR}")
print("\n".join(out))
