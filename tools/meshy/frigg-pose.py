"""Frigg A3 : le bras droit (-x) plié pour tenir le bâton (l'utilisateur 15/12 : « Le haut du bras doit partir
légèrement vers l'arrière. Le coude doit faire un angle quelque part entre 45 et 80 degrés. L'avant-bras doit donc être
dirigé vers l'avant. Le poignet peut être légèrement cassé vers le haut. La lance doit passer dans le creux de la main
et être perpendiculaire par rapport à l'axe du poignet. »).
Sur le corps de frigg-corps.py (pose A, bras pendants) : trois rotations emboîtées, chacune pondérée en fondu autour de
son articulation (épaule, coude, poignet), comme odinarmure.py plie l'avant-bras d'Odin :
- le haut du bras reculé de UPPER degrés autour de l'épaule ;
- le coude fléchi de FLEX degrés (l'angle lu comme flexion : avant-bras vers l'avant et un peu vers le bas) ;
- le poignet cassé vers le haut de WRIST degrés.
Le bâton passe par le creux de la main, perpendiculaire à l'axe de la main, la pointe penchée vers l'avant : sa prise
(point et direction) est écrite à côté de la sortie (.json), frigg-assemble.py la lit.
v5 (tirage Meshy 7.1) : la main de Meshy gardée, tournée pour que le bâton passe en travers de la paume, ses doigts
enroulés autour de lui et le pouce en sens inverse (le poing modélisé de la v4 est retiré).
Usage : Blender -b --factory-startup -P frigg-pose.py -- corps.glb corps-pose.glb [--flex=75] [--haut=12] [--poignet=15]
  v5 : --epaule=-0.42,0.05,3.22 --coude=-0.49,-0.06,2.72 --poignet-pos=-0.67,-0.22,2.26 --zmin=1.85 --serre=5.0
  v7 (main greffée par frigg-main.py) : idem v5 avec --zmin=1.6 --greffe --serre=2.1 --pouce-angle=55 --pouce-sens=-1 --ecart=0
  v8 (main agrandie, frigg-main --longueur=1.1 --enfonce=0.05 --effile=0.25) : --zmin=1.6 --greffe --serre=3.6 --pouce-sens=1
      --serrage=0.7 --bouts=0.1 --auriculaire=8"""
import sys, json, bpy, numpy as np
from mathutils import Vector, Matrix

ARGS = sys.argv[sys.argv.index("--") + 1:]
src, dst = ARGS[:2]
opt = lambda k, d: float(next((a.split("=", 1)[1] for a in ARGS if a.startswith(f"--{k}=")), d))
FLEX, UPPER, WRIST = opt("flex", 75), opt("haut", 12), opt("poignet", 15)
vec = lambda k, d: np.array([float(t) for t in next((a.split("=", 1)[1] for a in ARGS if a.startswith(f"--{k}=")), d).split(",")])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]; me = body.data
V = np.array([v.co[:] for v in me.vertices])

# shortcut: articulations lues à l'image sur chaque tirage Meshy (TOP 4) ; défauts : tirage t2.5 (v1-v4), --epaule etc. pour un autre
SH = vec("epaule", "-0.46,0.01,3.22")  # l'épaule
EL = vec("coude", "-0.55,-0.02,2.50")  # le coude
WR = vec("poignet-pos", "-0.62,-0.10,2.12")  # le poignet (au-dessus de la manchette)
ZMIN = opt("zmin", 1.76)  # le bout des doigts

# le bras : sous le coude, tout ce qui est au-delà de x -0.44 (un vide le sépare de la robe) ; au-dessus, à moins de
# 0.1 de l'axe épaule-coude et hors du buste (pas de croissance sur les arêtes : la manchette est une pièce à part)
def seg_dist(P, a, b):
    d = b - a; t = np.clip(((P - a) @ d) / (d @ d), 0, 1)
    return np.linalg.norm(P - (a + t[:, None] * d), axis=1)
if "--epaule=" in " ".join(ARGS):  # tirage 7.1 : le bras près du buste et de la basque, pris par distance aux os
    arm = (V[:, 2] > ZMIN) & (((seg_dist(V, SH, EL) < 0.1) & (V[:, 0] < SH[0] + 0.05)) | (seg_dist(V, EL, WR) < 0.1)
                              | ((V[:, 2] < WR[2]) & (np.linalg.norm(V - WR, axis=1) < 0.42) & (V[:, 0] < WR[0] + 0.12)))
else:
    arm = (V[:, 2] > ZMIN) & (((V[:, 2] < 2.62) & (V[:, 0] < -0.44))
                              | ((V[:, 2] >= 2.62) & (seg_dist(V, SH, EL) < 0.1) & (V[:, 0] < -0.4)))
print("bras", int(arm.sum()), "sommets, z", round(float(V[arm, 2].min()), 2), "..", round(float(V[arm, 2].max()), 2), flush=True)


def ramp(P, at, axis, half):  # 0 avant l'articulation, 1 après, fondu sur +-half le long de l'axe
    t = np.clip(((P - at) @ axis) / (2 * half) + 0.5, 0, 1)
    return t * t * (3 - 2 * t)


def turn(P, w, R, at):
    return P + w[:, None] * ((P - at) @ R.T + at - P)


def rot(axis, deg):
    return np.array(Matrix.Rotation(np.radians(deg), 3, Vector(axis.tolist())))


X = np.array([1.0, 0, 0])
up_dir = (EL - SH) / np.linalg.norm(EL - SH)
# 1. le haut du bras vers l'arrière (+y) : rotation autour de x à l'épaule, fondue sur le premier tiers du bras
R1 = rot(X, UPPER)  # (autour de +x, le bas du bras part vers +y, l'arrière)
w1 = arm * ramp(V, SH, up_dir, 0.18)
V = turn(V, w1, R1, SH)
EL1 = (EL - SH) @ R1.T + SH; WR1 = (WR - SH) @ R1.T + SH
# 2. le coude : l'avant-bras amené de sa direction pendante à la flexion voulue, vers l'avant (-y) et un peu dehors
a = (SH - EL1) / np.linalg.norm(SH - EL1)  # du coude vers l'épaule
fwd = np.array([-0.12, -1.0, 0.0]); fwd -= (fwd @ a) * a; fwd /= np.linalg.norm(fwd)
interior = np.radians(180 - FLEX)
F = np.cos(interior) * a + np.sin(interior) * fwd
f0 = (WR1 - EL1) / np.linalg.norm(WR1 - EL1)
R2 = np.array(Vector(f0.tolist()).rotation_difference(Vector(F.tolist())).to_matrix())
w2 = arm * ramp(V, EL1, f0, 0.07)
V = turn(V, w2, R2, EL1)
WR2 = (WR1 - EL1) @ R2.T + EL1
# 3. le poignet cassé vers le haut : la main tournée autour de l'axe horizontal perpendiculaire à l'avant-bras
side = np.cross(F, [0, 0, 1.0]); side /= np.linalg.norm(side)
R3 = rot(side, WRIST)
if ((F @ R3.T)[2]) < F[2]: R3 = R3.T  # (le sens qui relève la main)
w3 = arm * ramp(V, WR2, F, 0.04)
V = turn(V, w3, R3, WR2)
me.vertices.foreach_set("co", V.ravel()); me.update()
h = F @ R3.T  # l'axe de la main
Rtot = R3 @ R2 @ R1

# la main de Meshy gardée (l'utilisateur 15/12 sur la v4 : « la main est mal faite » ; le poing modélisé est retiré) :
# ses axes par ACP (longueur h, largeur b le long des jointures, épaisseur n côté paume), tournée autour de l'avant-bras
# pour que le bâton passe en travers de la paume, puis ses doigts enroulés autour de lui
RS = 0.05  # le rayon du bâton à la prise (sa bague dorée ; le fût 0.045)
U0 = opt("phalange", 0.5)  # la ligne des jointures, en part de la longueur de la main
FTH = opt("doigt", 0.035)  # l'épaisseur d'un doigt


E = np.array([e.vertices[:] for e in me.edges])
def islands(mask):
    par = np.arange(len(V))
    def f(i):
        while par[i] != i: par[i] = par[par[i]]; i = par[i]
        return i
    for a_, b2 in E[mask[E[:, 0]] & mask[E[:, 1]]]:
        ra, rb = f(a_), f(b2)
        if ra != rb: par[ra] = rb
    roots = np.array([f(i) for i in np.flatnonzero(mask)])
    return [np.flatnonzero(mask)[roots == r] for r in np.unique(roots)]


def hand_axes(V, h):
    hand = arm & (((V - WR2) @ h) > 0.0)
    if "--greffe" in ARGS:  # des bouts épars de manche faussent la longueur : l'île la plus grande seule
        hand = np.zeros(len(V), bool); hand[max(islands(arm & (((V - WR2) @ h) > 0.0)), key=len)] = True
    P = V[hand] - WR2
    HL = float((P @ h).max())
    Pf = P[(P @ h) > U0 * HL]  # les doigts seuls : le pouce écarté fausse l'ACP de la main entière
    ev = np.linalg.svd(Pf - Pf.mean(0), full_matrices=False)[2]
    n = ev[2]
    n -= (n @ h) * h; n /= np.linalg.norm(n)
    if n @ (np.array([opt("paume", 1.0), 0, 0]) @ Rtot.T) < 0: n = -n  # au repos la paume regarde la cuisse (+x)
    print("  axes : n", np.round(n, 2).tolist(), "b", np.round(np.cross(h, n), 2).tolist(), "h", np.round(h, 2).tolist(), flush=True)
    return hand, n, np.cross(h, n), HL


hand, n_, b_, HL = hand_axes(V, h)
# le bâton : perpendiculaire à l'axe de la main, pointe en haut ; tourné autour de la main du plus petit angle qui tient
# tout son bas à CLEAR du corps (penché vers l'avant, il traversait la jupe évasée)
from mathutils.kdtree import KDTree
rest = np.flatnonzero(~arm)
kd = KDTree(len(rest))
for j, i in enumerate(rest): kd.insert(Vector(V[i]), j)
kd.balance()
CLEAR = 0.06
grip = WR2 + h * U0 * HL + n_ * (RS + FTH)
def clearance(d, g):
    ts = np.linspace(0.25, g[2] / d[2], 40)  # du dessous de la main jusqu'au sol
    return min(kd.find(Vector((g - t * d).tolist()))[2] for t in ts)
spear = np.array([0, 0, 1.0]) - h[2] * h; spear /= np.linalg.norm(spear)
base_dir = spear
for psi in sorted(np.arange(-40, 41, 1.0), key=abs):
    d = base_dir @ rot(h, psi).T
    if clearance(d, grip) > CLEAR: spear = d; break
# la main tournée (pronation, fondue le long de l'avant-bras) pour que sa largeur b suive le bâton
sg = lambda u, v, ax: float(np.degrees(np.arctan2(np.cross(u, v) @ ax, u @ v)))
phi = min((sg(b_, s * spear, h) for s in (1, -1)), key=abs)
tw = arm * np.clip(((V - EL1) @ F) / np.linalg.norm(WR2 - EL1), 0, 1) ** 1.5
ax, th = h / np.linalg.norm(h), np.radians(phi) * tw
Q = V - WR2; c_, s_ = np.cos(th)[:, None], np.sin(th)[:, None]
V = WR2 + Q * c_ + np.cross(ax, Q) * s_ + ax * (Q @ ax)[:, None] * (1 - c_)  # Rodrigues, angle par sommet
hand, n_, b_, HL = hand_axes(V, h)
spear = b_ if b_[2] > 0 else -b_
print("bâton", np.round(spear, 2).tolist(), "main tournée de", round(phi, 1), "° ; bâton penché vers l'avant", round(float(np.degrees(np.arctan2(-spear[1], spear[2]))), 1), "°", flush=True)
# les doigts : au-delà de la ligne des jointures, chaque point roulé sur un cylindre autour du bâton (la distance le long
# du doigt devient un angle) ; le dessous des doigts serre le bâton, leur bout revient vers la paume
P0 = WR2 + h * U0 * HL
u = (V - WR2) @ h
pn = (V - P0) @ n_
# le pouce de Meshy pend côté paume, parallèle aux doigts : à part (sinon il passe dans le bâton), enroulé en sens inverse
if "--greffe" in ARGS:
    # main greffée (frigg-main.py) : doigts écartés, pouce détaché ; chaque doigt est une île du maillage au-delà d'une
    # coupe en travers de la main, le pouce celle qui pousse le plus côté paume ; la ligne des jointures = la racine
    # médiane des quatre doigts
    scan = [(cut, [c for c in islands(hand & (u > cut * HL)) if len(c) > 15]) for cut in np.arange(0.85, 0.2, -0.025)]
    best = max(len(i) for _, i in scan)
    cut, isl = [ci for ci in scan if len(ci[1]) == best][-1]  # la coupe la plus basse où les doigts restent séparés
    isl = sorted(isl, key=len, reverse=True)[:5]
    ti = min(range(len(isl)), key=lambda k: float(u[isl[k]].max()))  # le pouce : le bout le moins loin
    others = np.concatenate([c for k, c in enumerate(isl) if k != ti])
    tcol = isl[ti]
    for c2 in np.arange(cut - 0.025, 0.0, -0.025):  # le pouce suivi vers sa racine tant qu'il ne rejoint pas les doigts
        grown = next(c for c in islands(hand & (u > c2 * HL)) if isl[ti][0] in c)
        if np.isin(others, grown).any(): break
        tcol = grown
    thumb = np.zeros(len(V), bool); thumb[tcol] = True
    rootsu = [float(u[c].min()) for k, c in enumerate(isl) if k != ti]
    U0 = float(np.median(rootsu)) / HL
    P0 = WR2 + h * U0 * HL; pn = (V - P0) @ n_
    # les quatre doigts resserrés (l'utilisateur 15/12 : « les quatre doigts principaux doivent être serrés ») : vus
    # depuis le poignet ils s'ouvrent en éventail ; chaque doigt, repéré par les trous entre les angles de ses sommets
    # près des bouts, est tourné d'un bloc dans le plan de la main jusqu'à toucher son voisin, en fondu à sa racine
    bc = (V - WR2) @ b_
    al = np.arctan2(bc, u)
    FB = opt("fondu-bas", 0.02)  # le fondu commence sous la ligne des jointures (l'auriculaire s'écarte plus bas)
    zone = hand & ~thumb & (u > U0 * HL - FB)
    umax = float(u[zone].max())
    tips = np.sort(al[zone & (u > U0 * HL + opt("bouts", 0.45) * (umax - U0 * HL))])
    # quatre doigts par k-moyennes sur l'angle (deux doigts se touchent : pas de trou entre eux)
    cen = np.percentile(tips, [12, 37, 63, 88])
    for _ in range(30):
        lab_ = np.argmin(np.abs(tips[:, None] - cen[None]), 1)
        cen = np.array([tips[lab_ == g].mean() if (lab_ == g).any() else cen[g] for g in range(4)])
    lo = np.array([tips[lab_ == g].min() for g in range(4)]); hi = np.array([tips[lab_ == g].max() for g in range(4)])
    edges = np.concatenate([[-np.inf], (cen[:-1] + cen[1:]) / 2, [np.inf]])
    w_ = (hi - lo) * opt("serrage", 0.92)  # un peu moins que leur largeur : les doigts se touchent
    start = (lo[0] + hi[-1]) / 2 - w_.sum() / 2
    target = start + np.cumsum(w_) - w_ / 2
    # l'auriculaire (le groupe le plus loin du pouce) ramené d'autant en plus : il s'écarte dès sa racine
    target[0 if float(bc[thumb].mean()) > float(bc[zone].mean()) else -1] += np.radians(opt("auriculaire", 0)) * (1 if float(bc[thumb].mean()) > float(bc[zone].mean()) else -1)
    k_ = np.searchsorted(edges, al) - 1
    print("  groupes", [(int(((k_ == g) & zone).sum()), round(float(bc[(k_ == g) & zone].mean()), 3), round(float(np.degrees((lo[g] + hi[g]) / 2)), 1)) for g in range(len(lo))], "pouce b", round(float(bc[thumb].mean()), 3), flush=True)
    rr = np.hypot(bc, u)
    fade = np.clip((u - (U0 * HL - FB)) / (FB + 0.03), 0, 1); fade = fade * fade * (3 - 2 * fade)
    a2 = al + zone * fade * (target - (lo + hi) / 2)[np.clip(k_, 0, len(lo) - 1)]
    V += np.outer(rr * np.sin(a2) - bc, b_) + np.outer(rr * np.cos(a2) - u, h)
    print("  doigts resserrés :", len(lo), "groupes, écarts", np.round(np.degrees(target - (lo + hi) / 2), 1).tolist(), "°", flush=True)
    u = (V - WR2) @ h
    print("  greffe : coupe", round(cut, 3), "îles", [len(c) for c in isl], "pouce", len(isl[ti]), "jointures U0", round(U0, 3), flush=True)
else:
    thumb = hand & (u > 0.25 * HL) & (pn > opt("pouce", 0.03))
fing = hand & (u > U0 * HL) & ~thumb
dm = float(np.median(pn[fing]))  # le plan moyen des doigts
R = RS + FTH / 2
C = P0 + n_ * (dm + R)  # l'axe du bâton passe là, le long de b
Lf = u[fing] - U0 * HL
K = max(1.0, opt("serre", 4.4) * R / float(Lf.max()))
d = (V[fing] - P0) @ n_ - dm
if "--greffe" in ARGS:  # doigts au repos déjà fléchis : l'épaisseur comptée depuis l'axe du doigt à chaque hauteur, pas depuis un plan
    nb = np.minimum((Lf / max(float(Lf.max()), 1e-6) * 16).astype(int), 15)
    d = d - np.array([np.median(d[nb == k]) if (nb == k).any() else 0 for k in range(16)])[nb]
r = R - d; t = K * Lf / R
V[fing] = C + np.outer((V[fing] - P0) @ b_, b_) + r[:, None] * (-np.outer(np.cos(t), n_) + np.outer(np.sin(t), h))
# le pouce : roulé autour du bâton depuis le côté paume, vers l'avant puis vers les doigts (le sens opposé)
if thumb.sum() < 20: thumb[:] = False  # pas de pouce distinct : tout se replie avec les doigts
ut0 = float(np.percentile(u[thumb], 10)) if thumb.any() else 0.0
Lt = u[thumb] - ut0
dt = float(np.median(pn[thumb])) if thumb.any() else 0.0
rt0 = max(dt - (dm + R), RS + FTH / 2)
rt = rt0 + (pn[thumb] - dt)
tt = np.clip(Lt, 0, None) * opt("pouce-serre", 1.3) / rt0
if "--greffe" in ARGS:
    # pouce de la main greffée : il part le long du bâton (pouce levé) ; l'utilisateur 15/12 : « Le pouce à l'opposé
    # forme une pince et tient la lance par l'autre côté. » Il est plié à sa racine pour passer en travers du bâton
    # (tangent à lui, dans le sens opposé aux doigts), puis roulé autour, collé à sa surface
    P_ = V[thumb]
    r0 = P_[Lt <= np.percentile(Lt, 8)].mean(0)
    tip = P_[np.argmax(Lt)]
    rho = (r0 - C) - ((r0 - C) @ b_) * b_
    e_r = rho / np.linalg.norm(rho)
    rr = max(float(np.linalg.norm(rho)), RS + opt("pouce-epais", 0.016))
    e_t = opt("pouce-sens", 1.0) * np.cross(b_, e_r)
    d0 = (tip - r0) / np.linalg.norm(tip - r0)
    Rb = np.array(Vector(d0.tolist()).rotation_difference(Vector(e_t.tolist())).to_matrix())
    fadeT = np.clip(Lt / (0.2 * float(Lt.max())), 0, 1)
    P_ = P_ + fadeT[:, None] * ((P_ - r0) @ Rb.T + r0 - P_)
    q = (P_ - r0) @ e_r; s2 = (P_ - r0) @ e_t; z = (P_ - C) @ b_
    th_ = np.clip(s2, 0, None) / rr * opt("pouce-serre", 1.0)
    rad_ = np.maximum(rr + q, RS + 0.006)
    Vt = C + np.outer(z, b_) + rad_[:, None] * (np.outer(np.cos(th_), e_r) + np.outer(np.sin(th_), e_t))
    keep = s2 <= 0  # le bas de la racine, du côté opposé : laissé plié sans roulis
    Vt[keep] = P_[keep]
    tt = th_
else:
    Vt = C + np.outer((V[thumb] - C) @ b_, b_) + rt[:, None] * (np.outer(np.cos(tt), n_) + np.outer(np.sin(tt), h))
print("  bout du pouce avant", np.round(V[thumb][np.argmax(Lt)], 3).tolist(), "après", np.round(Vt[np.argmax(Lt)], 3).tolist(), "C", np.round(C, 3).tolist(), flush=True)
V[thumb] = Vt
print("  pouce", int(thumb.sum()), "sommets ; plan", round(dt, 3), "rayon", round(rt0, 3), "jusqu'à", round(float(np.degrees(tt.max())) if thumb.any() else 0, 0), "°", flush=True)
Wf = V[fing] - C; Wf -= np.outer(Wf @ b_, b_); rad = np.linalg.norm(Wf, axis=1)
print("  P0", np.round(P0, 3).tolist(), "C", np.round(C, 3).tolist(), "paume x", np.round(np.percentile(V[hand & ~fing, 0], [5, 50, 95]), 3).tolist()); print("  rayon des doigts au bâton", np.round(np.percentile(rad, [5, 50, 95]), 3).tolist(), "R", round(R, 3), "dm", round(dm, 3), "K", round(K, 2), flush=True)
me.vertices.foreach_set("co", V.ravel()); me.update()
grip = C
print("doigts", int(fing.sum()), "sommets ; main", round(HL, 3), "; enroulés jusqu'à", round(float(np.degrees(t.max())), 0), "° ; écart à la robe",
      round(clearance(spear, grip), 3), "; prise", np.round(grip, 3).tolist(), flush=True)
angle = lambda u, v: round(float(np.degrees(np.arccos(np.clip(u @ v, -1, 1)))), 1)
print("coude : angle intérieur", angle(a, F), "° ; avant-bras sous l'horizontale", round(float(np.degrees(-np.arcsin(F[2]))), 1), "°", flush=True)
json.dump({"grip": grip.tolist(), "dir": spear.tolist()}, open(dst[:-4] + ".json", "w"))
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=95,
                          export_apply=True, export_attributes=True)
print("->", dst)
