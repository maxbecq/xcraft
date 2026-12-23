"""The Z weapon modules after the user's sketches (backlog 475, 23/12: « Pour le laser simple : 2, pour le laser lourd : 1 »;
« J'aime bien le lance roquettes de celui là »), in the Quadripode's paints: the Laser, one glowing wire wound in a cone
round its barrel; the Laser lourd, a thick glowing tube in dark collars, each stretch between two collars a node of its own
(zring_<k>, breech to muzzle: render/units.ts pulseRings lights them); the Lance-roquettes, four tubes between two open
plates; the Lance-flammes, a lance in a pierced sleeve, its pilot light burning, two red cans; the Mitrailleuse, six barrels
in a bundle (« Piste 1, sans les cartouches »); the Réparateur, four thin arms in a fan, a tool each; the Arc électrique, two
mandibles built as the Octopode's (« à l'image des mandibules de l'octo et l'ehxapode »), a copper needle at each tip, its
bolts in two shapes, each a node of its own (zbolt_0, zbolt_1: render/units.ts shows one, then the other). The Canon X-04 is the
Hexapode's old double gun (sources-3d/reserve/canon-hexapode.glb), only cut. The module's convention (render/units.ts WEAPON_MODELS): base on the ground, its foot on the origin, front -Y
(glTF +Z). A nose takes what stands in front of BACK and over the foot alone (NOSE_FIT), a wing or the Quadripode's back the
rack alone (RACK).
Usage: Blender -b --factory-startup -P tools/blender/z_armes.py -- <texture dir> <out dir> <name> game=<dir>
then: bash tools/blender/z_arme_cut.sh <name> <triangles> <game dir> <work dir>
"""
import math
import random
import os
import sys

NAME = sys.argv[sys.argv.index("--") + 3]
MODEL, BUDGET = f"zw_{NAME}", 200000  # no cut here: z_arme_cut.sh
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

HALO = True
GRADE = None
PBR = (0.0, 0.0, 0.9)
RUST, HULLG, DARK, STEELC, GUN, _ = quadri_paints(1, "arme")
NOIR = plain("noir_arme", (0.012, 0.012, 0.012), rough=0.9)
RED = plain("ogive_arme", (0.33, 0.035, 0.02), rough=0.55)
CY = plain("cyan_arme", (0.0, 0.05, 0.08), glow=0.9)
CYAN_NAMES = (CY.name,)
CYAN_GLOW = 0.62  # a light, not a halo that drowns its unit
MOVING = {}
FLAME = plain("veilleuse_arme", (0.1, 0.02, 0.0), glow=0.9)
GREEN = plain("vert_arme", (0.0, 0.08, 0.02), glow=0.9)
ELEC = plain("eclair_arme", (0.02, 0.05, 0.12), glow=0.9)
COPPER = plain("cuivre_arme", (0.3, 0.1, 0.035), rough=0.42)
OWN_GLOWS = {FLAME: ((1.0, 0.36, 0.04), 0.9), GREEN: ((0.05, 0.9, 0.25), 0.6), ELEC: ((0.16, 0.45, 1.0), 0.9)}
GUN_GLB = os.path.expanduser("~/Documents/INFORMATIQUE/Xcraft/sources-3d/reserve/canon-hexapode.glb")
A, V = Vector((0, -1, 0)), Vector


def fr(x, y, z, n=A, up=V((0, 0, 1))):
    return frame((x, y, z), n, up)


def tub(r, y0, y1, mat, x=0, z=0, n=20, r2=None, b=0.003):
    """A tube along the barrel, from y0 to y1."""
    return cyl(r, abs(y1 - y0), fr(x, (y0 + y1) / 2, z), mat, n, b, True, r2)


def casing(s, mat):
    """A chamfered box through [(y, half width, half height, chamfer), ...]."""
    P = []
    for y, w, h, c in s:
        for sx in (-1, 1):
            for sz in (-1, 1):
                P += [V((sx * (w - c), y, sz * h)), V((sx * w, y, sz * (h - c)))]
    return solid(P, mat, 0.004)


def cheeks(prof, h0, h1, z):
    """The plates either side, low, so the game's camera sees the weapon between them: prof [(y, inner, outer)], half as high as
    h0 at the breech and h1 at the tip."""
    n = len(prof) - 1
    for sx in (-1, 1):
        P = []
        for i, (y, a, b) in enumerate(prof):
            h = h0 + (h1 - h0) * i / n
            for sz in (-1, 1):
                P += [V((sx * a, y, z + sz * h)), V((sx * (a * 0.4 + b * 0.6), y, z + sz * h)), V((sx * b, y, z + sz * h * 0.6))]
        solid(P, DARK, 0.003)
        ym, xi = prof[1][0] + 0.03, min(p[1] for p in prof) + 0.02
        skin(P, [(Xp * sx, xi), (Yp, ym)], HULLG, 0.008)
        skin(P, [(Xp * sx, xi), (-Yp, -ym)], RUST, 0.008)


def spring(y0, y1, r0, r1, turns, t):
    """The Laser's wire: 14 steps a turn, six sides."""
    c = bpy.data.curves.new("ressort", "CURVE")
    c.dimensions, c.bevel_depth, c.bevel_resolution = "3D", t, 1
    s, n = c.splines.new("POLY"), turns * 14
    s.points.add(n)
    for i in range(n + 1):
        k = i / n
        a, r = 2 * math.pi * turns * k, r0 + (r1 - r0) * k
        s.points[i].co = (r * math.cos(a), y0 + (y1 - y0) * k, r * math.sin(a), 1)
    o = bpy.data.objects.new("ressort", c)
    bpy.context.collection.objects.link(o)
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target="MESH")
    return finish(bpy.context.object, CY, 0, True)


def laser():
    tub(0.062, 0, -0.05, DARK, n=8)
    casing([(-0.025, 0.066, 0.063, 0.025), (-0.11, 0.066, 0.063, 0.025)], HULLG)
    tub(0.03, -0.1, -0.45, GUN, r2=0.02)
    tub(0.074, -0.1, -0.125, DARK, n=28)
    spring(-0.14, -0.385, 0.062, 0.032, 5, 0.0125)
    tub(0.036, -0.4, -0.425, RUST)
    tub(0.032, -0.425, -0.47, GUN)
    tub(0.02, -0.465, -0.4715, CY, n=14, b=0)
    cheeks([(-0.04, 0.066, 0.096), (-0.12, 0.072, 0.104), (-0.24, 0.066, 0.078)], 0.045, 0.02, -0.03)


def laserlourd():
    tub(0.062, 0, -0.05, DARK, n=8)
    casing([(-0.025, 0.1, 0.095, 0.025), (-0.1, 0.1, 0.095, 0.025)], RUST)
    tub(0.105, -0.09, -0.13, DARK, n=32)
    for k in range(5):  # a stretch of light, its collar ahead of it (the last one: the muzzle)
        MOVING[f"zring_{k}"] = [tub(0.074, -0.125 - k * 0.066, -0.191 - k * 0.066, CY, n=24, b=0)]
        if k < 4:
            tub(0.086, -0.184 - k * 0.066, -0.2 - k * 0.066, GUN, n=28)
    tub(0.108, -0.455, -0.515, HULLG, n=32)
    tub(0.086, -0.5, -0.517, NOIR, n=28, b=0)
    tub(0.06, -0.51, -0.5185, CY, n=24, b=0)
    cheeks([(-0.02, 0.1, 0.135), (-0.18, 0.108, 0.155), (-0.44, 0.1, 0.118)], 0.062, 0.03, -0.05)


def roquettes():
    box((0.09, 0.3, 0.05), at(0, 0.01, -0.045), DARK, 0.006)
    for sx in (-1, 1):
        solid([V((sx * x, y, z)) for x, y, z in (
            (0.12, 0.16, -0.07), (0.15, 0.13, -0.07), (0.12, -0.15, -0.07), (0.15, -0.12, -0.07), (0.15, 0.17, 0.06), (0.18, 0.13, 0.06),
            (0.155, -0.2, 0.06), (0.185, -0.15, 0.06), (0.12, 0.13, 0.155), (0.145, 0.1, 0.15), (0.12, -0.13, 0.155), (0.145, -0.1, 0.15))], DARK, 0.004)
        for m, y0, y1 in ((RUST, -0.175, -0.045), (HULLG, -0.035, 0.15)):  # its plates, on the outer face
            f = lambda y: 1 if -0.13 < y < 0.1 else 0.6
            solid([V((sx * x, y, 0.02 + (z - 0.02) * f(y))) for y in (y0, y1)
                   for x, z in ((0.13, -0.066), (0.162, -0.066), (0.17, 0.06), (0.194, 0.06), (0.13, 0.145), (0.156, 0.145))], m, 0.004)
        for y in (0.09, -0.08):
            beam(V((0, y, -0.03)), V((sx * 0.14, y, -0.03)), 0.03, 0.03, DARK, 0.004, Yp)
    for x in (-0.058, 0.058):
        for z in (0.015, 0.105):
            tub(0.04, 0.15, -0.13, STEELC, x, z)
            tub(0.043, 0.1, 0.07, RUST, x, z)
            tub(0.043, -0.06, -0.09, GUN, x, z)
            tub(0.04, -0.13, -0.23, RED, x, z, 20, 0.004, 0)
            tub(0.03, 0.15, 0.17, NOIR, x, z, 16)
    box((0.24, 0.03, 0.02), at(0, 0.02, 0.055), DARK, 0.003)


def red_paint():
    """The rust plates' own paint, its hue pulled to a warning red."""
    m = RUST.copy()
    m.name = "rouge_arme"
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    src = p.inputs["Base Color"].links[0].from_socket
    x = nt.nodes.new("ShaderNodeMix")
    x.data_type = "RGBA"
    x.inputs["Factor"].default_value = 0.66
    x.inputs[7].default_value = (0.42, 0.01, 0.006, 1)
    nt.links.new(src, x.inputs[6])
    nt.links.new(x.outputs[2], p.inputs["Base Color"])
    return m


def flammes():
    red = red_paint()
    tub(0.062, 0, -0.05, DARK, n=24)
    tub(0.05, -0.04, -0.21, GUN, n=24)
    tub(0.056, -0.17, -0.2, RUST, n=24)
    for sx in (-1, 1):  # the cans, and their hoses to the lance
        x = sx * 0.098
        tub(0.047, -0.02, -0.2, red, x, 0.045, 24, b=0.014)
        for y in (-0.06, -0.16):
            tub(0.05, y + 0.007, y - 0.007, DARK, x, 0.045, 24)
        tub(0.017, -0.2, -0.215, STEELC, x, 0.045, 14)
        P = [V((sx * a, y, z)) for a, y, z in ((0.098, -0.21, 0.045), (0.096, -0.25, 0.035), (0.06, -0.29, 0.012), (0.034, -0.31, 0))]
        for a, b in zip(P, P[1:]):
            rod(a, b, 0.011, DARK, 8, 0.001)
    tub(0.02, -0.2, -0.54, STEELC)
    for k in range(5):  # the sleeve: rings and bars, open between
        tub(0.036, -0.222 - k * 0.046, -0.236 - k * 0.046, GUN, n=24)
    for a in range(6):
        t = a * math.pi / 3 + 0.52
        d = V((math.cos(t), 0, math.sin(t)))
        box((0.011, 0.2, 0.007), frame(V((0, -0.322, 0)) + d * 0.034, d, Yp), RUST, 0.001)
    tub(0.027, -0.5, -0.53, GUN)
    tub(0.024, -0.525, -0.575, DARK, r2=0.034)
    tub(0.026, -0.57, -0.5765, NOIR, b=0)
    tub(0.0095, -0.2, -0.53, STEELC, 0, 0.052, 10)  # the pilot light's tube, over the lance: seen from the game's camera
    tub(0.016, -0.5, -0.53, RUST, 0, 0.052, 12)
    cyl(0.017, 0.075, fr(0, -0.566, 0.056, V((0, -1, 0.12))), FLAME, 10, 0, True, 0.001)


def mitrailleuse():
    tub(0.062, 0, -0.05, DARK, n=8)
    casing([(-0.025, 0.08, 0.076, 0.025), (-0.12, 0.08, 0.076, 0.025)], HULLG)
    tub(0.068, -0.11, -0.17, RUST, n=24)
    tub(0.02, -0.16, -0.46, DARK, n=8, b=0)
    for k in range(6):
        x, z = 0.046 * math.cos(k * math.pi / 3), 0.046 * math.sin(k * math.pi / 3)
        tub(0.0175, -0.16, -0.5, STEELC, x, z, 12)
        tub(0.011, -0.49, -0.5015, NOIR, x, z, 10, b=0)
    for y in (-0.25, -0.36, -0.455):
        tub(0.07, y, y - 0.018, GUN, n=24)
    cheeks([(-0.04, 0.076, 0.106), (-0.13, 0.08, 0.114), (-0.27, 0.076, 0.088)], 0.05, 0.022, -0.04)


def reparateur():
    casing([(-0.025, 0.07, 0.067, 0.025), (-0.09, 0.07, 0.067, 0.025)], HULLG)
    tub(0.062, 0, -0.05, DARK, n=8)
    cyl(0.06, 0.15, fr(0, -0.115, 0.015, Xp), GUN, 24, 0.004)
    for sx in (-1, 1):
        cyl(0.035, 0.012, fr(sx * 0.08, -0.115, 0.015, Xp * sx), GREEN, 16, 0)
    elbows = ((-0.17, -0.17, 0.19), (-0.075, -0.27, 0.2), (0.075, -0.2, 0.25), (0.17, -0.19, 0.17))
    tips = ((-0.21, -0.36, 0.05), (-0.075, -0.5, 0.005), (0.075, -0.45, 0.11), (0.21, -0.38, 0.0))
    for i, (e, t) in enumerate(zip(elbows, tips)):
        a, e, t = V(((-1.5 + i) * 0.04, -0.12, 0.05)), V(e), V(t)
        w = e + (t - e) * 0.62
        d = (t - w).normalized()
        beam(a, e, 0.034, 0.03, HULLG, 0.003, X)
        beam(e, w, 0.03, 0.026, RUST, 0.003, X)
        rod(w, t, 0.0125, STEELC, 10, 0.001)
        cyl(0.027, 0.044, fr(*e, Xp), DARK, 14, 0.002)
        ball(0.0155, w, DARK, 10)
        if i == 0:  # pliers
            for s in (-1, 1):
                q = t + d * 0.04 + X * s * 0.036
                beam(t, q, 0.02, 0.017, STEELC, 0.002, X)
                beam(q, t + d * 0.1 + X * s * 0.008, 0.017, 0.014, STEELC, 0.002, X)
        elif i == 1:  # saw
            cyl(0.065, 0.009, fr(*(t + d * 0.02), Xp), STEELC, 14, 0, False)
            cyl(0.018, 0.016, fr(*(t + d * 0.02), Xp), RUST, 12, 0.002)
        elif i == 2:  # welder
            tub(0.016, t.y + 0.02, t.y - 0.02, GUN, t.x, t.z, 12)
            ball(0.027, t + V((0, -0.03, -0.002)), GREEN, 12)
        else:  # needle
            rod(t, t + d * 0.11, 0.011, STEELC, 10, 0, 0.001)
            rod(t - d * 0.05, t, 0.022, GREEN, 12, 0.002)


def across(p, q):
    return Zp.cross((q - p).normalized()).normalized()


def hinge(p, r, h):
    cyl(r, h, at(*p), DARK, 14, 0.003)
    cyl(r * 0.4, h + 0.012, at(*p), STEELC, 10, 0.002)


def bolt(p, q, r, seed, jag, n):
    """A jagged line from p to q, its points off to the sides only (along it, it looped), square in section."""
    rnd, side = random.Random(seed), across(p, q)
    up = side.cross((q - p).normalized())
    P = [p + (q - p) * i / n + (side * rnd.uniform(-jag, jag) + up * rnd.uniform(-jag, jag) if 0 < i < n else V((0, 0, 0))) for i in range(n + 1)]
    return [rod(a, b, r, ELEC, 4, 0) for a, b in zip(P, P[1:])]


def arc():
    tub(0.062, 0, -0.05, DARK, n=8)
    casing([(-0.025, 0.075, 0.071, 0.025), (-0.1, 0.075, 0.071, 0.025)], HULLG)
    casing([(-0.07, 0.1, 0.034, 0.02), (-0.13, 0.085, 0.03, 0.02)], DARK)
    tips, mids, w = [], [], 1.18
    for sx in (-1, 1):
        R0, J1, M, TIP = (V((sx * x, y, z)) for x, y, z in ((0.09, -0.1, 0), (0.205, -0.22, 0.012), (0.185, -0.37, 0.012), (0.1, -0.475, 0.004)))
        side = across(R0, J1)
        hinge(R0, 0.034 * w, 0.06 * w)
        taper(R0, J1, 0.05 * w, 0.052 * w, 0.04 * w, 0.042 * w, side, HULLG, 0.35)
        taper(R0 + (J1 - R0) * 0.25 + Zp * 0.026 * w, R0 + (J1 - R0) * 0.78 + Zp * 0.023 * w, 0.034 * w, 0.014, 0.027 * w, 0.012, side, RUST)
        hinge(J1, 0.029 * w, 0.056 * w)
        taper(J1, M, 0.036 * w, 0.038 * w, 0.028 * w, 0.03 * w, across(J1, M), STEELC, 0.4)
        taper(M, TIP, 0.028 * w, 0.03 * w, 0.009, 0.01, across(M, TIP), STEELC, 0.4)
        n = across(M, TIP) * (-1 if across(M, TIP).x * sx > 0 else 1)
        for k in range(3):  # teeth on the inner edge
            box((0.018, 0.011, 0.012), frame(M + (TIP - M) * (0.08 + 0.24 * k) + n * 0.0165, n, Zp), DARK, 0)
        a, b = R0 + V((sx * 0.024, -0.004, 0.042)), M + Zp * 0.024  # the ram over the hinge
        rod(a, a + (b - a) * 0.55, 0.0148, DARK, 8, 0.002)
        rod(a + (b - a) * 0.5, b, 0.008, STEELC, 6, 0)
        d = V((-sx * 0.62, -0.78, 0))
        rod(TIP - d * 0.012, TIP + d * 0.05, 0.007, COPPER, 8, 0, 0.0025)
        H = [V((sx * x, y, z)) for x, y, z in ((0.03, -0.1, 0.06), (0.06, -0.13, 0.085), (0.11, -0.17, 0.08), (0.16, -0.2, 0.045))]
        for p, q in zip(H, H[1:]):
            rod(p, q, 0.01, DARK, 7, 0)
        tips.append(TIP + d * 0.05)
        mids.append(M + V((-sx * 0.015, 0.01, 0.01)))
    for k in (0, 1):
        MOVING[f"zbolt_{k}"] = bolt(*tips, 0.006, 4 + k, 0.014, 6) + bolt(*mids, 0.0055, 9 + 4 * k, 0.03, 9) + bolt(*mids, 0.003, 31 + k, 0.045, 7)


if NAME == "canonx04":  # already baked: sized, its base on the ground, written as done() would
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.import_scene.gltf(filepath=GUN_GLB)
    parts = [o for o in bpy.data.objects if o.type == "MESH"]
    for o in parts:
        o.data.transform(Matrix.Scale(1.2, 4) @ o.matrix_world)
        o.parent, o.matrix_world = None, Matrix()
        if "glow" in o.data.materials[0].name:
            o.data.materials[0] = flat("cyan_glow", (0.05, 0.9, 0.85), CYAN_GLOW)
    os.makedirs(GAME, exist_ok=True)
    export(parts, os.path.join(GAME, f"{MODEL}-meshy.glb"))
    sys.exit()

# What each is drawn in, its place in the module: (scale, how far ahead of the foot its back starts, its axis' height)
SIZE, BACK, AXIS = {"laser": (1.3, 0.02, 0.3), "laserlourd": (1.3, 0.02, 0.3), "roquettes": (1.28, 0.0, 0.16)}.get(NAME, (1.3, 0.02, 0.3))
globals()[NAME]()
M = Matrix.Translation((0, -BACK, AXIS)) @ Matrix.Scale(SIZE, 4)
for o in [o for o in bpy.data.objects if o.type == "MESH"]:
    o.data.transform(M @ o.matrix_world)
    o.matrix_world = Matrix()
# its foot, off every nose, wing and back that has a mount of its own
if NAME == "roquettes":
    cyl(0.17, 0.035, at(0, 0, 0.0175), DARK, 28, 0.004)
    cyl(0.1, 0.05, at(0, 0, 0.055), GUN, 24, 0.003)
else:
    cyl(0.2, 0.045, at(0, 0, 0.0225), DARK, 28, 0.004)
    cyl(0.15, 0.04, at(0, 0, 0.06), RUST, 28, 0.004)
    W = 0.13 if NAME == "laserlourd" else 0.095
    solid([V((x, y, z)) for x in (-W * 0.7, W * 0.7) for y, z in ((0.0, 0.07), (0.15, 0.07), (0.03, 0.2), (0.17, 0.2))], DARK, 0.004)
    casing_ = [(0.2, W * 0.72, W * 0.72, 0.03), (0.12, W, W * 0.95, 0.03), (0.0, W, W * 0.95, 0.03)]
    casing(casing_, RUST if NAME == "laser" else HULLG).data.transform(Matrix.Translation((0, 0, AXIS)))
piece_colours(7)
done()
