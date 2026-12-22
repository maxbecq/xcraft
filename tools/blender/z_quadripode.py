"""The Z Quadripode after its 2D board (Xcraft/revues/z/concepts-1912/origine/quadripode.jpg and its front, side and top
views in Xcraft/revues/z/unites-2012/quadripode/ref; backlog 170): a squat gun walker. A long faceted hull, its steel
and rust plates cut out of its own surface with thin joints between them (skin()), a worn blue band along each
shoulder; an octagonal pod with two drums on each flank; a long gun out of its nose; a sensor box and two lamps
on its back, the rest left clear for the radar; under it a turret ring and a vented pelvis; four legs in an X, each an arched armoured
thigh, a knee of two drums round a cyan piston, a rust shin guard, a foot with four claws. Lengths read off the
orthographic views. Each leg is a node zleg_<pair>_<l|r> pivoting at its hip, its shin zshin_ at the knee
(render/gait.ts walks them).
Usage: Blender -b --factory-startup -P tools/blender/z_quadripode.py -- <texture dir> <out dir> [game=<dir>] [low=1]
"""
import math
import os

MODEL, BUDGET = "quadripode", 200000  # no cut here: tools/blender/z_cut.sh takes it down, its relief baked back
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

HALO = True
GRADE = None  # its colour as painted (z_octopode.py)
PBR = (0.0, 0.0, 0.9)

# its paints, shared with the trials on the Hexapode and the Octopode (z_kit.py)
RUST, HULLG, DARK, STEELC, GUN, BLUEP = quadri_paints(1 if DIRT is None else DIRT)   # worn and dirty, degree 1 (user 22/12)
CHROME = plain("chrome_quadri", (0.42, 0.43, 0.45), metal=0.6, rough=0.35)
REDD = plain("rouge_eteint_quadri", (0.16, 0.008, 0.006), rough=0.3)
NOIR = plain("noir_quadri", (0.01, 0.01, 0.01), rough=0.9)
NOIR.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0.0
RED = plain("feux_quadri", (0.25, 0.0, 0.0), rough=0.15)
RED.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (1.0, 0.0, 0.0, 1)
RED.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 1.0
CY = plain("cyan_quadri", (0.0, 0.05, 0.08), glow=0.9)
CY.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (0.0, 0.9, 1.0, 1)
OWN_GLOWS = {RED: ((1.0, 0.0, 0.0), 1.0), CY: ((0.0, 0.9, 1.0), 0.9)}

if LOW:
    lean_shapes({"coque": 0.008, "pod": 0.008, "bassin": 0.004, "cuisse": 0.008, "tibia": 0.008, "pied": 0.008})  # the pelvis less: its light stays out


def lamp(p, r=0.012):
    """A red dome lamp in a dark collar."""
    cyl(r * 1.5, 0.01, at(*p), DARK, 14, 0.002)
    ball(r, Vector(p) + Vector((0, 0, 0.008)), RED, 12)


def slot(p, n, w, h):
    """A small cyan light set in a dark frame, facing n."""
    up = Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((0, 1, 0))
    return [box((w + 0.012, h + 0.012, 0.008), frame(p, n, up), DARK, 0.002),
            box((w, h, 0.01), frame(p + n * 0.002, n, up), CY, 0.0)]


# ---------------------------------------------------------------- the hull: y -0.32 to 0.41, z 0.39 to 0.66
# right half of each section, from the top round to the bottom: (y, [(x, z), ...]), read off the 2D's side and front views
SECT = [(-0.32, [(0.06, 0.6), (0.105, 0.578), (0.118, 0.52), (0.1, 0.455), (0.06, 0.435)]),
        (-0.17, [(0.085, 0.655), (0.15, 0.62), (0.18, 0.55), (0.175, 0.46), (0.11, 0.39)]),
        (0.1, [(0.085, 0.66), (0.15, 0.632), (0.187, 0.56), (0.185, 0.46), (0.12, 0.389)]),
        (0.33, [(0.08, 0.642), (0.14, 0.615), (0.175, 0.56), (0.165, 0.47), (0.11, 0.42)]),
        (0.41, [(0.06, 0.575), (0.1, 0.565), (0.13, 0.545), (0.12, 0.51), (0.07, 0.49)])]
HULL = [Vector((sx * x, y, z)) for y, sec in SECT for x, z in sec for sx in (-1, 1)]
onto = surface_of(HULL)
solid(HULL, DARK, 0.004, "coque")


def hull_plate(mat, *planes, t=0.008, name="plaque"):
    return skin(HULL, planes, mat, t, name=name)


XT, ZU, ZM = 0.088, 0.606, 0.5      # the top's half width; the shoulder's and the flank's lower lines
# the back, front to rear: nose plates, the deck, the tail
C = [cut(-0.215, 0.64, -0.4), cut(-0.09, 0.655, 0), cut(0.03, 0.655, 0), cut(0.17, 0.655, 0), cut(0.335, 0.64, -0.6)]
for i, mat in enumerate((HULLG, HULLG, STEELC, HULLG, RUST, HULLG)):
    pl = ([C[i - 1]] if i else []) + ([before(C[i])] if i < len(C) else [])
    hull_plate(mat, (Xp, -XT), (-Xp, -XT), (Zp, 0.585), *pl, name="dos")
for sx in (-1, 1):
    out = lambda x: (Xp * sx, x)
    # the shoulder, the flank and the underside, each cut at its own places so that no joint runs round like a grid
    rows = (((out(XT), (Zp, ZU)), (cut(-0.2, 0.62, 0.7), cut(-0.055, 0.62, 0.7), cut(0.24, 0.62, -0.5)),
             (HULLG, RUST, HULLG, HULLG)),
            ((out(0.08), (-Zp, -ZU), (Zp, ZM)), (cut(-0.235, 0.55, 0.3), cut(-0.07, 0.55, -0.4), cut(0.27, 0.55, 0.5)),
             (HULLG, HULLG, RUST, HULLG)),
            ((out(0.08), (-Zp, -ZM), (Zp, 0.38)), (cut(-0.2, 0.45, -0.6), cut(-0.02, 0.45, 0), cut(0.23, 0.45, 0.6)),
             (HULLG, RUST, HULLG, HULLG)))
    for ring_, cuts, mats in rows:
        for i, mat in enumerate(mats):
            hull_plate(mat, *ring_, *([cuts[i - 1]] if i else []), *([before(cuts[i])] if i < len(cuts) else []), name="flanc")
# the blue band, on both sides (the user 22/12: « Mettre la couleur joueur des deux côtés »): along the shoulder, its front end
# bent down the flank
F1 = cut(-0.075, 0.606, 0.72)
for sx in (-1, 1):
    hull_plate(BLUEP, (Xp * sx, XT + 0.002), (Zp, 0.61), F1, before(cut(0.225, 0.62, -0.5)), t=0.0105, name="bande")
    hull_plate(BLUEP, (Xp * sx, XT), (-Zp, -0.614), (Zp, 0.565), F1, before(cut(0.045, 0.606, 1.3)), t=0.0105, name="bande")


for sx in (-1, 1):
    light(onto, (0, -0.223, 0.511), (sx, 0, 0), 0.034, 0.018, True)
    light(onto, (0, -0.141, 0.474), (sx, 0, 0), 0.026, 0.018, True)
    light(onto, (0, -0.087, 0.435), (sx, 0, -0.3), 0.05, 0.01)
    light(onto, (0, 0.05, 0.43), (sx, 0, -0.35), 0.05, 0.01)
    light(onto, (0, 0.305, 0.576), (sx, 0, 0), 0.046, 0.022, mat=RED)                         # the rear side lamps
    light(onto, (0, 0.33, 0.52), (sx, 0, 0), 0.034, 0.034, mat=NOIR)                              # the rear louvres
    light(onto, (sx * 0.05, 0.25, 0.45), (0, 1, 0.1), 0.05, 0.016, mat=NOIR)
light(onto, (0, 0.075, 0.5), (0, 0, 1), 0.05, 0.036, True, up=Yp)                                  # on the deck

for (x, y, w, l), mat in (((0.02, -0.06, 0.07, 0.07), HULLG), ((0.0, 0.135, 0.085, 0.05), RUST), ((-0.055, 0.03, 0.04, 0.1), STEELC)):
    q, qn = onto((x, y, 1), (0, 0, -1))                             # hatches on the deck, each on its dark seat
    m = frame(q + qn * 0.008, qn, Yp)
    box((w + 0.006, l + 0.006, 0.006), m, DARK, 0.001)
    box((w, l, 0.011), m, mat, 0.003)
    for a in (-1, 1):
        for b in (-1, 1):
            cyl(0.0032, 0.004, m @ Matrix.Translation((a * (w / 2 - 0.008), b * (l / 2 - 0.008), 0.0065)), DARK, 8, 0.0)

# ---------------------------------------------------------------- the nose: brow light, red eyes, vents, gun mount
GZ = 0.51
A = Vector((0, -1, 0))
box((0.13, 0.03, 0.05), frame((0, -0.322, 0.588), Vector((0, -1, 0.55))), HULLG, 0.008)          # the brow
box((0.105, 0.012, 0.024), frame((0, -0.337, 0.592), Vector((0, -1, 0.55))), DARK, 0.003)
box((0.085, 0.006, 0.014), frame((0, -0.344, 0.595), Vector((0, -1, 0.55))), CY, 0.0)
for sx in (-1, 1):
    n = Vector((sx * 0.35, -1, 0)).normalized()
    cyl(0.019, 0.024, frame((sx * 0.093, -0.318, 0.558), n), DARK, 20, 0.003)
    ring(0.0155, 0.003, frame(Vector((sx * 0.093, -0.318, 0.558)) + n * 0.012, n), STEELC, 20)
    ball(0.0125, Vector((sx * 0.093, -0.318, 0.558)) + n * 0.011, RED, 14)
    solid([Vector((sx * x, y, z)) for x, y, z in ((0.076, -0.345, 0.54), (0.118, -0.33, 0.54), (0.076, -0.345, 0.478), (0.114, -0.33, 0.478),
                                                   (0.08, -0.3, 0.55), (0.125, -0.29, 0.55), (0.08, -0.3, 0.465), (0.12, -0.29, 0.465))], HULLG, 0.004, "ouie")
    for k in range(3):
        box((0.026, 0.004, 0.0085), frame((sx * 0.097, -0.3395, 0.526 - k * 0.0145), n), CY, 0.0)
    cyl(0.013, 0.02, frame((sx * 0.09, -0.325, 0.452), n), DARK, 16, 0.002)
    cyl(0.007, 0.022, frame((sx * 0.09, -0.327, 0.452), n), STEELC, 12, 0.002)
# the mount: an octagonal steel collar stepping down to the breech
for r, y, d, mat in ((0.078, -0.325, 0.05, DARK), (0.068, -0.35, 0.045, HULLG), (0.058, -0.372, 0.03, DARK)):
    cyl(r, d, frame((0, y, GZ), A) @ Matrix.Rotation(math.pi / 8, 4, "Z"), mat, 8, 0.004, False)
for k in range(8):                                                                                  # its clamps
    a = math.pi / 8 + k * math.pi / 4
    q = Vector((math.cos(a), 0, math.sin(a)))
    box((0.02, 0.012, 0.05), frame(Vector((0, -0.365, GZ)) + q * 0.055, A, q), STEELC if k % 2 else DARK, 0.003)
_before = set(bpy.data.objects)
cyl(0.05, 0.075, frame((0, -0.41, GZ), A), GUN, 28, 0.004)                                          # the breech
for sx in (-1, 1):
    box((0.034, 0.034, 0.01), frame((sx * 0.049, -0.408, GZ), Xp * sx), DARK, 0.003)
    box((0.02, 0.02, 0.012), frame((sx * 0.051, -0.408, GZ), Xp * sx), STEELC, 0.002)
cyl(0.0455, 0.18, frame((0, -0.54, GZ), A), GUN, 28, 0.003)                                         # the barrel
for y, d in ((-0.4605, 0.033), (-0.63, 0.028)):                                                      # rust collars
    cyl(0.0575, d, frame((0, y, GZ), A), RUST, 28, 0.004)
    cyl(0.052, d + 0.014, frame((0, y, GZ), A), DARK, 28, 0.002)
cyl(0.037, 0.07, frame((0, -0.675, GZ), A), NOIR, 24, 0.0)                                         # the ribbed cage
for k in range(10):
    a = k * math.pi / 5
    q = Vector((math.cos(a), 0, math.sin(a)))
    box((0.0145, 0.012, 0.068), frame(Vector((0, -0.675, GZ)) + q * 0.041, A, q), GUN, 0.002)
lathe_ring = lambda y, r, t, mat: ring(r, t, frame((0, y, GZ), A), mat, 28)
cyl(0.0545, 0.026, frame((0, -0.718, GZ), A), RUST, 28, 0.004)                                      # the muzzle
lathe_ring(-0.731, 0.0465, 0.006, RUST)
cyl(0.0425, 0.004, frame((0, -0.731, GZ), A), GUN, 28, 0.0)
lathe_ring(-0.732, 0.036, 0.0035, STEELC)
cyl(0.0315, 0.006, frame((0, -0.732, GZ), A), NOIR, 24, 0.0)
NOSE_GUN = set(bpy.data.objects) - _before

# ---------------------------------------------------------------- the flank pods: octagonal from the side, two drums
POD = [(-0.057, 0.5), (0.0, 0.572), (0.15, 0.582), (0.215, 0.53), (0.205, 0.43), (0.125, 0.386), (0.0, 0.386), (-0.052, 0.45)]
PC = Vector((0, 0.075, 0.482))
for sx in (-1, 1):
    pts = []
    for y, z in POD:
        v = Vector((0, y, z)) - PC
        pts += [PC + v * k + Xp * sx * x for x, k in ((0.13, 0.97), (0.232, 1.0), (0.262, 0.74))]
    solid(pts, DARK, 0.004, "pod")
    out = lambda x: (Xp * sx, x)
    skin(pts, [(-Xp * sx, -0.232), out(0.16), (Zp, 0.5), (Yp, 0.03)], HULLG, name="pod_dessus")
    skin(pts, [(-Xp * sx, -0.232), out(0.16), (Zp, 0.5), (-Yp, -0.03)], RUST, name="pod_avant")
    skin(pts, [(-Xp * sx, -0.232), out(0.16), (-Zp, -0.5), (Yp, 0.06)], HULLG, name="pod_dessous")
    skin(pts, [(-Xp * sx, -0.232), out(0.16), (-Zp, -0.5), (-Yp, -0.06)], HULLG, name="pod_dessous")
    # the bevel round its face, in plates that follow the octagon
    for (n1, d1), mat in ((((0, -0.75, 1), 0.53), HULLG), (((0, 1, 0.8), 0.53), HULLG), (((0, -1, -0.8), -0.386), RUST),
                          (((0, 0.75, -1), -0.375), HULLG)):
        skin(pts, [out(0.234), (-Xp * sx, -0.2605), (n1, d1)], mat, 0.006, name="pod_biseau")
    n = Xp * sx
    for y, z, r in ((0.05, 0.478, 0.05), (0.132, 0.5, 0.034)):
        cyl(r, 0.022, frame((sx * 0.27, y, z), n), DARK, 28, 0.004)
        ring(r * 0.86, r * 0.09, frame((sx * 0.281, y, z), n), STEELC, 28)
        cyl(r * 0.66, 0.014, frame((sx * 0.284, y, z), n), DARK, 24, 0.003)
        ring(r * 0.5, r * 0.07, frame((sx * 0.291, y, z), n), STEELC, 24)
        cyl(r * 0.28, 0.02, frame((sx * 0.286, y, z), n), STEELC, 16, 0.003)
    box((0.05, 0.022, 0.012), frame((sx * 0.264, 0.13, 0.432), n, Vector((0, 0.5, 1))), DARK, 0.003)
    top_ = frame((sx * 0.195, 0.07, 0.5835), Vector((0, -0.067, 1)), Yp)
    box((0.05, 0.075, 0.008), top_, HULLG, 0.003)                                           # a hatch, its cyan bars
    box((0.032, 0.036, 0.01), top_, DARK, 0.002)
    for e in (-1, 1):
        box((0.009, 0.028, 0.012), top_ @ Matrix.Translation((e * 0.0065, 0, 0)), CY, 0.0)

# ---------------------------------------------------------------- the pelvis: a turret ring, a vented block, four arms
cyl(0.125, 0.03, at(0, 0.0, 0.385), DARK, 32, 0.004)
cyl(0.112, 0.02, at(0, 0.0, 0.367), STEELC, 32, 0.003)
BAS = [Vector((sx * x, sy * y, z)) for sx in (-1, 1) for sy in (-1, 1)
       for x, y, z in ((0.075, 0.1, 0.36), (0.085, 0.085, 0.36), (0.075, 0.1, 0.3), (0.085, 0.085, 0.3), (0.055, 0.07, 0.262))]
solid(BAS, DARK, 0.004, "bassin")
for sy in (-1, 1):
    Ys = Yp * sy
    skin(BAS, [(Ys, 0.07), (Xp, -0.05), (-Xp, -0.05), (-Zp, -0.336)], RUST, name="bassin_plaque")
    for k in range(4):
        box((0.066, 0.006, 0.006), at(0, sy * 0.1085, 0.292 + k * 0.011), NOIR, 0.001)
    box((0.075, 0.012, 0.02), at(0, sy * 0.1, 0.348), DARK, 0.002)
    box((0.06, 0.012, 0.014), frame((0, sy * 0.101, 0.348), Ys), CY, 0.0)
for sx in (-1, 1):
    skin(BAS, [(Xp * sx, 0.06), (Yp, -0.062), (-Yp, -0.062)], RUST, name="bassin_plaque")
    for k in range(3):
        box((0.006, 0.09, 0.006), at(sx * 0.0925, 0, 0.312 + k * 0.012), NOIR, 0.001)
    box((0.02, 0.05, 0.03), at(sx * 0.09, 0, 0.275), DARK, 0.004)

# ---------------------------------------------------------------- on the back: the sensor box, two lamps
SX = -0.03
box((0.03, 0.034, 0.03), at(SX, -0.185, 0.67), DARK, 0.004)
box((0.05, 0.05, 0.046), at(SX, -0.185, 0.703), DARK, 0.005)
for z in (0.682, 0.724):
    box((0.054, 0.054, 0.006), at(SX, -0.185, z), STEELC, 0.002)
box((0.036, 0.006, 0.03), at(SX, -0.2105, 0.703), NOIR, 0.002)
ring(0.0125, 0.002, frame((SX, -0.214, 0.703), A), STEELC, 18)
cyl(0.006, 0.006, frame((SX, -0.213, 0.703), A), CY, 14, 0.0)
for sx in (-1, 1):  # (no fire stacks: the radar's place, user 22/12)
    solid([Vector((sx * a, 0.195 + b, c)) for a in (0.112, 0.142) for b in (-0.018, 0.018) for c in (0.625, 0.657)], DARK, 0.003, "socle_feu")
    lamp((sx * 0.127, 0.195, 0.66), 0.0115)

# ---------------------------------------------------------------- the legs
# (each ankle in its thigh's own plane: a little out of it, the shin leant 7.6 degrees sideways, user 22/12: « ce bras est
# un peu en biais »)
LEGS = [(0, (0.15, -0.2, 0.314), (0.3, -0.345, 0.222), (0.3815, -0.4238, 0.068)),
        (1, (0.15, 0.2, 0.314), (0.3, 0.345, 0.222), (0.3815, 0.4238, 0.068))]
RIG = []


for pair, hip, knee, ankle in LEGS:
    for side in ("l", "r"):
        sx = -1 if side == "l" else 1
        H, K, Ak = (Vector((sx * v[0], v[1], v[2])) for v in (hip, knee, ankle))
        d = Vector((K.x - H.x, K.y - H.y, 0)).normalized()             # the way the leg reaches
        n = Vector((-d.y, d.x, 0))                                     # across it
        L = lambda s, z, w=0.0, o=H: Vector((o.x, o.y, 0)) + d * s + Zp * z + n * w

        def armour(poly, w, ch=0.026, shrink=0.8, o=H):
            """The points of a plated block: its side outline [(s, z)], w half across, its long edges chamfered."""
            cs, cz = sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly)
            return [L(cs + (s - cs) * f, cz + (z - cz) * f, e * ww, o) for s, z in poly for e in (-1, 1)
                    for f, ww in ((1.0, w - ch), (shrink, w))]

        # the arm from the pelvis to the hip, still: a dark girder in a steel sleeve
        c = Vector((sx * 0.05, 0.05 * (1 if pair else -1), 0.314))
        u = (H - c).normalized()
        beam(c, H, 0.07, 0.07, DARK, 0.006, n)
        beam(c + u * 0.05, c + u * 0.105, 0.084, 0.082, HULLG, 0.008, n)
        thigh = drum(H, n, 0.042, 0.1, REDD) + drum(H, -n, 0.042, 0.1, REDD)
        # the thigh: a girder and a ram under a big arched armour, its plates cut by three joints
        thigh.append(beam(H, K, 0.06, 0.055, DARK, 0.006, n))
        for e in (-1, 1):
            a, b = L(0.02, 0.285, e * 0.034), L(0.17, 0.215, e * 0.034)
            thigh += [rod(a, a.lerp(b, 0.55), 0.011, DARK, 12, 0.002), rod(a.lerp(b, 0.5), b, 0.0065, CHROME, 10, 0.001)]
        TH = armour([(0.0, 0.345), (0.005, 0.385), (0.075, 0.41), (0.145, 0.39), (0.218, 0.33), (0.24, 0.282), (0.16, 0.262), (0.07, 0.318)], 0.064)
        thigh.append(solid(TH, DARK, 0.004, "cuisse"))
        cu = lambda s, z, lean: (lambda m: (m, m.dot(L(s, z))))((d + Zp * lean).normalized())
        c1, c2 = cu(0.075, 0.38, -0.25), cu(0.17, 0.33, -0.9)
        rusty = RUST if (pair == 0) == (sx < 0) else HULLG
        thigh += [skin(TH, [before(c1)], HULLG, name="cuisse_haut"), skin(TH, [c1, before(c2)], rusty, name="cuisse_mil"),
                  skin(TH, [c2], HULLG, name="cuisse_bas")]
        # the knee: two drums either side, the cyan piston between them
        thigh += drum(K + n * 0.044, n, 0.044, 0.042) + drum(K - n * 0.044, -n, 0.044, 0.042)
        ax = (Ak - K).normalized()
        f = (d - ax * d.dot(ax)).normalized()                         # the shin's front
        G = lambda a, b, w=0.0: K + ax * a + f * b + n * w
        shin = [cyl(0.03, 0.05, frame(K, n), STEELC, 20, 0.003), rod(G(0.0, 0.028), G(0.07, 0.03), 0.0125, CHROME, 14, 0.001),
                rod(G(0.028, 0.03), G(0.05, 0.03), 0.0145, CY, 14, 0.0), rod(G(0.05, 0.03), G(0.07, 0.03), 0.017, DARK, 14, 0.002)]

        def block(poly, w, ch, shrink=0.8):
            ca, cb = sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly)
            return [G(ca + (a - ca) * g, cb + (b - cb) * g, e * ww) for a, b in poly for e in (-1, 1) for g, ww in ((1.0, w - ch), (shrink, w))]
        shin.append(beam(K, Ak, 0.05, 0.05, DARK, 0.005, n))
        SH = block([(0.045, 0.012), (0.05, 0.062), (0.125, 0.07), (0.158, 0.05), (0.158, 0.012)], 0.052, 0.02)     # rust guard
        shin += [solid(SH, DARK, 0.004, "tibia"), skin(SH, [(f, f.dot(G(0, 0.016)))], RUST, name="tibia_plaque")]
        BK_ = block([(0.035, -0.04), (0.035, 0.008), (0.15, 0.008), (0.14, -0.034)], 0.05, 0.012)
        shin += [solid(BK_, HULLG, 0.004, "tibia_ar")]
        for e in (-1, 1):                                              # its cyan slot, either side
            m = frame(G(0.092, -0.014, e * 0.0505), n * e, ax)
            shin += [box((0.022, 0.06, 0.006), m, DARK, 0.002), box((0.01, 0.044, 0.01), m, CY, 0.0)]
        shin += drum(Ak + n * 0.03, n, 0.032, 0.05) + drum(Ak - n * 0.03, -n, 0.032, 0.05)
        for k in range(3):                                             # the ankle's bellows
            shin.append(box((0.05, 0.03, 0.006), frame(G(0.145 + k * 0.011, 0.028), ax, f), STEELC, 0.002))
        # the foot: a sloping instep over a flat sole, four claws ahead, a heel behind
        S = lambda s, z, w=0.0: Vector((Ak.x, Ak.y, 0)) + d * s + n * w + Zp * z
        FT = [S(s, z, e * w) for e in (-1, 1) for s, z, w in ((-0.07, 0.0, 0.046), (-0.065, 0.03, 0.04), (-0.02, 0.05, 0.036), (0.03, 0.054, 0.04),
                                                               (0.06, 0.04, 0.05), (0.065, 0.0, 0.054), (0.0, 0.0, 0.054))]
        shin += [solid(FT, DARK, 0.004, "pied"), skin(FT, [(Zp, 0.02), (d, d.dot(S(0.012, 0)))], HULLG, name="pied_dessus"),
                 skin(FT, [(Zp, 0.012), (-d, -d.dot(S(-0.03, 0)))], HULLG, name="talon")]
        # two claws ahead, one on each side set back and turned out, shorter, its root against the hoof (user 22/12: « ils semblent
        # détachés du sabot »), hung from the ankle (« l'idée de la 2D d'avoir les deux griffes latérales en retrait et un peu orientées vers l'extérieur »)
        for s0, w0, turn, k in ((0.0, -0.026, -0.05, 1.0), (0.0, 0.026, 0.05, 1.0), (-0.05, -0.029, -0.42, 0.92), (-0.05, 0.029, 0.42, 0.92)):
            o_, dd = S(s0, 0, w0), d * math.cos(turn) + n * math.sin(turn)
            nn = Vector((-dd.y, dd.x, 0))
            c = lambda s, z, a: o_ + dd * s * k + nn * a + Zp * z * k
            shin.append(solid([c(s, z, a) for a in (-0.0165, 0.0165) for s, z in ((0.03, 0.005), (0.03, 0.05), (0.078, 0.045), (0.088, 0.012))]
                              + [c(s, z, a) for a in (-0.008, 0.008) for s, z in ((0.035, 0.064), (0.066, 0.058))], HULLG, 0.003, "phalange"))
            shin.append(solid([c(0.078, z, a) for a in (-0.0125, 0.0125) for z in (0.008, 0.038)] + [c(0.088, 0.048, 0), c(0.122, 0.03, 0.0065),
                              c(0.122, 0.03, -0.0065), c(0.16, 0.0, 0)], STEELC, 0.002, "griffe"))
            if s0:
                shin.append(beam(Ak + n * (0.05 if w0 > 0 else -0.05), c(0.045, 0.05, 0), 0.02, 0.026, DARK, 0.004, nn))
        RIG.append((f"zleg_{pair}_{side}", tuple(H), None, [o for o in thigh if o]))
        RIG.append((f"zshin_{pair}_{side}", tuple(K), f"zleg_{pair}_{side}", [o for o in shin if o]))
piece_colours()
if GAME:  # its weapon module takes the nose gun's place (user 22/12; render/units.ts NOSE_MOUNTS); after piece_colours, whose tints go by order
    for o in NOSE_GUN:
        bpy.data.objects.remove(o, do_unlink=True)
done()
