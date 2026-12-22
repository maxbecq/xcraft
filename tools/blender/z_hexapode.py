"""The Z Hexapode after its 2D board (Xcraft/revues/z/concepts-1912/origine/hexapode.jpg and its front, side and top
views in Xcraft/revues/z/unites-2012/hexapode/ref; backlog 170): a mechanical ant. A wedge head with red eyes, a cyan
visor, a grille and two mandibles; a long thorax ringed by two blue bands; a round abdomen closed by stepped drums;
copper and steel plates cut out of each segment's own surface with thin joints between them (skin()); its back clear for
its weapon (the twin gun it had: z_canon_hexapode.py); dark machinery below; six legs, each a girder to a big knee drum, a long hooded shin with a blue
band, an ankle and a two-pronged foot. Lengths read off the orthographic views, at the size of the model it replaces
(1.45 long, 1.37 across). Each leg is a node zleg_<pair>_<l|r> pivoting at its hip, its shin zshin_ at the knee
(render/gait.ts walks them).
Usage: Blender -b --factory-startup -P tools/blender/z_hexapode.py -- <texture dir> <out dir> [game=<dir>] [crasse=0|1|2] [low=1]
"""
import math
import os

MODEL, BUDGET = "hexapode", 200000  # no cut here: tools/blender/z_cut.sh takes it down, its relief baked back
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

HALO = True
GRADE = None  # its colour as painted, matt
PBR = (0.0, 0.0, 0.9)

BRONZE = "../../unites-2012/octopode/texture-peinte/peint-manchon-bronze.png"
GRIS = "../../unites-2012/mastodonte/texture-peinte/finale-metal-gris.png"
GRIS_ROUILLE = "../../unites-2012/octopode/texture-peinte/peint-net-coque-gris-rouille.png"


def paint(name, img, tint):
    m = warm(worn(riveted(name + "_hexa", img, tint, 2.0, metal=0.3, rough=0.6, bump=0.12, wear=0.7, bare=(0.75, 0.72, 0.68)),
                  edge=0.008, stain=0.04, streak=0.08, k=4.0), img, 0.0, 0.5)
    per_piece(m)
    return painted(m, img, tint)


RUST = paint("cuivre", BRONZE, (0.64, 0.66, 0.66))
HULLG = paint("coque", GRIS_ROUILLE, (0.6, 0.59, 0.61))
LIMB = paint("pattes", BRONZE, (0.6, 0.65, 0.68))
DARK = paint("sombre", GRIS, (0.46, 0.44, 0.43))
STEELC = paint("acier", GRIS, (0.88, 0.8, 0.74))
BLUEP = paint("bleu", GRIS, (0.12, 1.0, 8.0))
if "peinture=rouille" not in sys.argv:  # user 22/12 on the trial: « Je valide l'essai. On prend ça. »: the Quadripode's paints, its legs' grey hull on the legs
    RUST, HULLG, DARK, STEELC, _, BLUEP = quadri_paints(1 if DIRT is None else DIRT, "hexa")
    LIMB = HULLG.copy()
else:
    for m in (RUST, HULLG, LIMB, DARK, STEELC, BLUEP):
        dirty(m, 1 if DIRT is None else DIRT, (0.05, 0.04, 0.035) if m in (RUST, LIMB) else (0.2, 0.075, 0.03))
NOIR = plain("noir_hexa", (0.01, 0.01, 0.01), rough=0.9)
NOIR.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0.0
RED = plain("yeux_hexa", (0.25, 0.0, 0.0), rough=0.15)
RED.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (1.0, 0.0, 0.0, 1)
RED.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 1.0
CY = plain("cyan_hexa", (0.0, 0.05, 0.08), glow=0.9)
CY.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (0.0, 0.9, 1.0, 1)
OWN_GLOWS = {RED: ((1.0, 0.0, 0.0), 1.0), CY: ((0.0, 0.9, 1.0), 0.9)}
A = Vector((0, -1, 0))

if LOW:
    lean_shapes({"coque": 0.007, "cuisse": 0.006, "tibia": 0.006, "doigt": 0.005})


def sections(sect):
    """The points of a segment: (y, [(x, z), ...]) its right half round from the top, mirrored."""
    return [Vector((sx * x, y, z)) for y, sec in sect for x, z in sec for sx in (-1, 1)]


def plated(pts, xt, zs, cuts, mats, zmin, core=None):
    """A segment: a dark core under plates in rings round it. xt: the back strip's half width; zs: the lines between
    the rows down each flank; cuts: each row's own cuts along Y (the back's first); mats: each row's plates."""
    solid(pts, DARK, 0.004, "coque")
    rows = [((Xp, -xt), (-Xp, -xt), (Zp, zs[0] - 0.02))]
    for sx in (-1, 1):
        lines = [None] + list(zs) + [zmin]
        for i in range(len(zs) + 1):
            rows.append(((Xp * sx, xt), (Zp, lines[i + 1])) + (((-Zp, -lines[i]),) if lines[i] else ()))
    per = len(zs) + 1
    for r_, planes in enumerate(rows):
        k = 0 if r_ == 0 else 1 + (r_ - 1) % per
        cs, ms = cuts[k], mats[k]
        for i, mat in enumerate(ms):
            if mat:
                skin(pts, [*planes, *([cs[i - 1]] if i else []), *([before(cs[i])] if i < len(cs) else [])], mat, 0.007, 0.0014)


# ---------------------------------------------------------------- the head: y -0.68 to -0.43
HEAD = sections([(-0.462, [(0.05, 0.545), (0.095, 0.525), (0.132, 0.475), (0.138, 0.415), (0.11, 0.355)]),
                 (-0.52, [(0.055, 0.55), (0.1, 0.527), (0.134, 0.468), (0.137, 0.405), (0.108, 0.345)]),
                 (-0.61, [(0.053, 0.508), (0.094, 0.487), (0.118, 0.442), (0.12, 0.39), (0.098, 0.334)]),
                 (-0.68, [(0.05, 0.46), (0.078, 0.44), (0.096, 0.408), (0.092, 0.37), (0.06, 0.33)])])
plated(HEAD, 0.056, (0.455,), [[], [], [cut(-0.565, 0.42, -0.4)]], [[HULLG], [RUST], [RUST, HULLG]], 0.38)
FN = Vector((0, -1, 0.05)).normalized()                             # the face, near upright
VN = Vector((0, -1, 0.55)).normalized()                             # the visor, leaning back under the brow
VC = Vector((0, -0.686, 0.438))
box((0.146, 0.04, 0.022), frame(VC, VN), HULLG, 0.005)
box((0.112, 0.029, 0.008), frame(VC + VN * 0.0095, VN), DARK, 0.002)
box((0.098, 0.02, 0.005), frame(VC + VN * 0.0135, VN), CY, 0.0)
box((0.1, 0.02, 0.066), frame((0, -0.678, 0.38), FN), DARK, 0.006)                                  # the grille
for k in range(4):
    box((0.074, 0.008, 0.007), frame((0, -0.69, 0.403 - k * 0.0145), FN), STEELC, 0.0015)
box((0.075, 0.03, 0.03), frame((0, -0.672, 0.333), FN), HULLG, 0.006)                              # the chin
for sx in (-1, 1):
    n = Vector((sx * 0.75, -1, 0.1)).normalized()
    e = Vector((sx * 0.088, -0.666, 0.425))
    cyl(0.026, 0.03, frame(e, n), DARK, 20, 0.004)
    ring(0.021, 0.004, frame(e + n * 0.015, n), STEELC, 20)
    ball(0.0155, e + n * 0.009, RED, 16)
    # the mandible, the Octopode's (user 22/12: « reprendre les mandibules plus "techniques" de l'octopode »): a jointed
    # pincer, a chamfered arm out from its drum, a hinge, a steel blade bending in to a point, teeth on its inner edge, a
    # ram over the hinge driving it
    R0, J1, M, TIP = (Vector((sx * x, y, z)) for x, y, z in ((0.088, -0.61, 0.338), (0.13, -0.678, 0.3), (0.12, -0.735, 0.258), (0.07, -0.757, 0.212)))
    cyl(0.027, 0.042, frame(R0, Xp), DARK, 16, 0.003)
    ring(0.027, 0.004, frame(R0 + Xp * sx * 0.021, Xp), STEELC, 16)
    taper(R0, J1, 0.035, 0.039, 0.03, 0.033, Xp, HULLG, 0.35, "mandibule")
    cyl(0.0235, 0.043, frame(J1, Xp), DARK, 16, 0.003)
    cyl(0.0095, 0.049, frame(J1, Xp), STEELC, 12, 0.002)
    taper(J1, M, 0.028, 0.031, 0.0235, 0.025, Xp, STEELC, 0.4, "lame")
    taper(M, TIP, 0.0235, 0.025, 0.006, 0.008, Xp, STEELC, 0.4, "lame_pointe")
    for k in range(3):
        box((0.014, 0.0095, 0.0095), frame(M + (TIP - M) * (0.15 + 0.3 * k) - Xp * sx * 0.0095, -Xp * sx, Zp), DARK, 0.0015)
    R1 = R0 + Vector((sx * 0.016, -0.008, 0.039))
    rod(R1, R1 + (M + Zp * 0.024 - R1) * 0.55, 0.01, DARK, 10, 0.002)
    rod(R1 + (M + Zp * 0.024 - R1) * 0.5, M + Zp * 0.016, 0.0055, STEELC, 8, 0.0)
    rod((sx * 0.04, -0.668, 0.345), (sx * 0.036, -0.7, 0.285), 0.012, DARK, 8, 0.002, 0.003)       # an inner palp
cyl(0.115, 0.08, frame((0, -0.44, 0.45), A), DARK, 24, 0.006)                                      # the neck
ring(0.112, 0.007, frame((0, -0.448, 0.45), A), STEELC, 28)

# ---------------------------------------------------------------- the thorax: y -0.44 to 0.31
TH = sections([(-0.425, [(0.075, 0.607), (0.132, 0.583), (0.17, 0.522), (0.172, 0.45), (0.135, 0.4)]),
               (-0.34, [(0.075, 0.637), (0.14, 0.611), (0.185, 0.548), (0.19, 0.465), (0.146, 0.393)]),
               (-0.215, [(0.075, 0.657), (0.145, 0.63), (0.195, 0.565), (0.205, 0.475), (0.155, 0.388)]),
               (0.21, [(0.075, 0.657), (0.145, 0.63), (0.195, 0.565), (0.205, 0.475), (0.155, 0.388)]),
               (0.31, [(0.07, 0.64), (0.135, 0.615), (0.18, 0.55), (0.185, 0.47), (0.14, 0.395)])])
B1, B2, B3, B4 = (cut(y, 0.5, 0) for y in (-0.215, -0.14, 0.21, 0.275))
RING4 = [B1, B2, B3, B4]
plated(TH, 0.074, (0.59, 0.49), [RING4, RING4, [B1, B2, cut(0.09, 0.54, 0.5), B3, B4], RING4],
       [[HULLG, None, RUST, None, DARK], [RUST, None, HULLG, None, DARK], [HULLG, None, HULLG, RUST, None, DARK], [RUST, None, RUST, None, DARK]], 0.4)
for a, b in ((B1, B2), (B3, B4)):                                                                    # the blue rings
    skin(TH, [a, before(b), (Zp, 0.4)], BLUEP, 0.0095, 0.001, name="bande")
onto = surface_of(TH)
for sx in (-1, 1):
    light(onto, (0, -0.045, 0.535), (sx, 0, 0), 0.15, 0.011)
    light(onto, (0, -0.03, 0.47), (sx, 0, 0), 0.13, 0.011)
    light(onto, (0, -0.275, 0.482), (sx, -0.25, 0), 0.06, 0.011)
    light(onto, (0, -0.275, 0.452), (sx, -0.25, 0), 0.06, 0.009)
    q, n = onto((sx * 0.5, -0.37, 0.43), (-sx, 0, 0))
    cyl(0.017, 0.016, frame(q + n * 0.004, n), DARK, 16, 0.002)
    ball(0.0115, q + n * 0.01, RED, 12)

# ---------------------------------------------------------------- the abdomen: y 0.3 to 0.725
R8 = [(0.3, 0.86, 0.0), (0.34, 0.95, 0.0), (0.46, 1.0, 0.0), (0.56, 0.98, 0.0), (0.64, 0.83, -0.004), (0.685, 0.6, -0.008)]
prof = [(0.34, 1.0), (0.72, 0.8), (0.95, 0.42), (1.0, 0.0), (0.92, -0.45), (0.62, -0.85), (0.3, -1.0)]
ABD = sections([(y, [(0.215 * k * a, 0.522 + dz + 0.17 * k * b) for a, b in prof]) for y, k, dz in R8])
plated(ABD, 0.072, (0.6, 0.5), [[cut(0.47, 0.6, 0)], [cut(0.58, 0.6, 0.5)], [cut(0.5, 0.55, 0.3)], [cut(0.44, 0.42, -0.4)]],
       [[HULLG, RUST], [RUST, RUST], [HULLG, HULLG], [RUST, RUST]], 0.37)
for r, y, mat in ((0.105, 0.69, DARK), (0.088, 0.703, STEELC), (0.07, 0.713, DARK), (0.042, 0.72, STEELC)):
    cyl(r, 0.022, frame((0, y, 0.515), Yp), mat, 28, 0.004)
onto = surface_of(ABD)
for sx in (-1, 1):
    light(onto, (0, 0.515, 0.59), (sx, 0, 0.35), 0.09, 0.012)
    light(onto, (0, 0.34, 0.51), (sx, 0, 0), 0.045, 0.011)
    q, n = onto((sx * 0.5, 0.418, 0.505), (-sx, 0, 0))                                               # its red eye, under a visor
    m = frame(q + n * 0.009, n, Zp)
    box((0.085, 0.09, 0.016), m, HULLG, 0.005)
    cyl(0.026, 0.012, m @ Matrix.Translation((0, -0.008, 0.008)), DARK, 20, 0.003)
    ball(0.018, m @ Vector((0, -0.008, 0.011)), RED, 16)
    box((0.06, 0.011, 0.006), m @ Matrix.Translation((0, 0.032, 0.008)), CY, 0.0)

# ---------------------------------------------------------------- the machinery under it: a keel, ribs, vents, pipes
box((0.2, 0.62, 0.07), at(0, -0.03, 0.365), DARK, 0.01)
box((0.13, 0.34, 0.05), at(0, 0.0, 0.31), DARK, 0.01)
box((0.09, 0.1, 0.03), at(0, 0.0, 0.283), STEELC, 0.005)
for sx in (-1, 1):
    for y in (-0.13, 0.13):
        box((0.03, 0.1, 0.055), at(sx * 0.125, y, 0.345), HULLG, 0.005)
        for k in range(3):
            box((0.006, 0.08, 0.006), at(sx * 0.142, y, 0.33 + k * 0.014), NOIR, 0.0)
    rod((sx * 0.085, -0.36, 0.345), (sx * 0.085, 0.27, 0.315), 0.011, STEELC, 12, 0.002)
box((0.15, 0.16, 0.05), at(0, 0.36, 0.36), DARK, 0.01)

# ---------------------------------------------------------------- the legs
LEGS = [(0, (0.17, -0.25, 0.325), (0.305, -0.335, 0.39), (0.39, -0.505, 0.122)),
        (1, (0.17, 0.0, 0.325), (0.395, 0.0, 0.42), (0.55, -0.01, 0.125)),
        (2, (0.17, 0.25, 0.325), (0.335, 0.34, 0.39), (0.46, 0.5, 0.122))]
RIG = []
for pair, hip, knee, ankle in LEGS:
    for side in ("l", "r"):
        sx = -1 if side == "l" else 1
        H, K, Ak = (Vector((sx * v[0], v[1], v[2])) for v in (hip, knee, ankle))
        d = Vector((Ak.x - H.x, Ak.y - H.y, 0)).normalized()          # the way the leg reaches
        n = Vector((-d.y, d.x, 0))                                     # across it
        # the hip, still: a big drum on the keel
        s_ = Vector((sx, 0, 0))
        drum(H - s_ * 0.03, s_, 0.06, 0.07, mat=LIMB)
        # the thigh: a plated girder up to the knee, a ram under it
        u = (K - H).normalized()
        un = u.cross(n).normalized()
        un = un if un.z > 0 else -un
        B = lambda a, b, w=0.0: H + u * a + un * b + n * w
        ln = (K - H).length
        UB = [B(a, b, e * w) for e in (-1, 1) for a, b, w in ((0.0, 0.03, 0.02), (0.0, 0.018, 0.032), (0.0, -0.024, 0.032), (0.0, -0.034, 0.02),
                                                               (ln, 0.027, 0.02), (ln, 0.016, 0.03), (ln, -0.02, 0.03), (ln, -0.03, 0.02))]
        c1 = (u, u.dot(B(ln * 0.45, 0)))
        thigh = [solid(UB, DARK, 0.003, "cuisse"), skin(UB, [before(c1), (u, u.dot(B(0.03, 0)))], HULLG if pair == 1 else LIMB, 0.006, name="cuisse_plaque"),
                 skin(UB, [c1, (-u, -u.dot(B(ln - 0.012, 0)))], LIMB, 0.006, name="cuisse_plaque")]
        thigh += drum(H + u * 0.02, n, 0.036, 0.09) + drum(H + u * 0.02, -n, 0.036, 0.09)
        thigh += [rod(B(0.02, -0.045), B(ln * 0.6, -0.043), 0.011, DARK, 12, 0.002), rod(B(ln * 0.55, -0.043), B(ln, -0.035), 0.0065, STEELC, 10, 0.001)]
        # the knee: a drum either side of the shin's hood
        thigh += drum(K + n * 0.03, n, 0.043, 0.034, mat=LIMB) + drum(K - n * 0.03, -n, 0.043, 0.034, mat=LIMB)
        # the shin: a long tapered casing, hooded over the knee, its blue band low down
        ax = (Ak - K).normalized()
        f = (d - ax * d.dot(ax)).normalized()                         # its front
        ls = (Ak - K).length
        G = lambda a, b, w=0.0: K + ax * a + f * b + n * w
        SH = [G(a, b, e * w) for e in (-1, 1) for a, b0, b1, w in ((-0.052, -0.012, 0.02, 0.022), (-0.03, -0.03, 0.042, 0.03), (0.04, -0.034, 0.046, 0.034),
                                                                    (ls * 0.84, -0.026, 0.03, 0.026))
              for b, w in ((b0, w - 0.012), (b0 + 0.012, w), (b1 - 0.012, w), (b1, w - 0.012))]
        cs = [(ax, ax.dot(G(ls * t, 0))) for t in (0.2, 0.56, 0.7)]
        shin = [solid(SH, DARK, 0.003, "tibia"), skin(SH, [before(cs[0])], LIMB, 0.006, name="genou"),
                skin(SH, [cs[0], before(cs[1])], HULLG if pair == 1 else RUST, 0.006, name="tibia_plaque"),
                skin(SH, [cs[1], before(cs[2])], BLUEP, 0.009, 0.001, name="bande"), skin(SH, [cs[2]], LIMB, 0.006, name="tibia_bas")]
        for e in (-1, 1):
            m = frame(G(ls * 0.36, 0.006, e * 0.0385), n * e, ax)
            shin += [box((0.02, 0.034, 0.006), m, DARK, 0.002), box((0.01, 0.022, 0.009), m, CY, 0.0)]
        # the ankle and the foot: a short link, then two long flat prongs and a heel
        shin += [beam(G(ls * 0.8, 0), Ak, 0.03, 0.03, DARK, 0.004, n)] + drum(Ak + n * 0.018, n, 0.029, 0.032, mat=LIMB) + drum(Ak - n * 0.018, -n, 0.029, 0.032, mat=LIMB)
        S = lambda s, z, w=0.0: Vector((Ak.x, Ak.y, 0)) + d * s + n * w + Zp * z
        F = S(0.03, 0.055)
        shin += [beam(Ak, F, 0.034, 0.032, DARK, 0.004, n), cyl(0.0225, 0.085, frame(F, n), DARK, 18, 0.003)]
        for e in (-1, 1):
            shin += [cyl(0.0125, 0.012, frame(F + n * e * 0.043, n * e), STEELC, 14, 0.002),
                     rod(Ak + n * e * 0.02 - f * 0.02, S(-0.005, 0.045, e * 0.02), 0.006, STEELC, 8, 0.001)]
            fan = lambda s, z, w, e=e: S(s, z, e * (0.0235 + max(0.0, s) * 0.12) + w)
            PR = [fan(s, z, a * w) for a in (-1, 1) for s, z, w in ((-0.03, 0.0, 0.017), (-0.03, 0.034, 0.014), (0.02, 0.058, 0.012), (0.045, 0.056, 0.012),
                                                                    (0.05, 0.03, 0.019), (0.05, 0.0, 0.019), (0.122, 0.014, 0.0095), (0.128, 0.0, 0.0095))]
            cf = (d, d.dot(S(0.045, 0)))
            shin += [solid(PR, DARK, 0.003, "doigt"), skin(PR, [cf, (Zp, 0.006)], LIMB, 0.005, name="doigt_plaque"),
                     skin(PR, [before(cf), (Zp, 0.006)], HULLG, 0.005, name="doigt_plaque")]
        shin.append(solid([S(s, z, w) for w in (-0.026, 0.026) for s, z in ((-0.055, 0.0), (-0.05, 0.03), (-0.02, 0.042), (-0.015, 0.0))], STEELC, 0.004, "talon"))
        RIG.append((f"zleg_{pair}_{side}", tuple(H), None, [o for o in thigh if o]))
        RIG.append((f"zshin_{pair}_{side}", tuple(K), f"zleg_{pair}_{side}", [o for o in shin if o]))
piece_colours()
done()
