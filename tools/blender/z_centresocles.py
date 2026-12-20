"""The Z Centre des socles, rebuilt after the simplified concept 2 (the user 19/12: « 2 », socles-simple-2.png): on a
plinth with stairs in front and down its right side, a bay walled at the back and on the left, a raised block on the
right with a box over its back corner; over the bay a gantry on two striped pillars, its trolley holding a chunky
socle above its pad. Textured like the Assimilateur (steel and rust images, edge wear, occlusion), a painted cyan halo.
2.55 across, 2.8 deep, about 1.75 high, as the model it replaces.
Usage: Blender -b --factory-startup -P tools/blender/z_centresocles.py -- <texture dir> <out dir> [game=<dir>]
"""
import os

MODEL, BUDGET = "centresocles", 24000
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

HALO = True
WALL = riveted("mur_socles", STEEL_PLATES, (1.25, 1.25, 1.3), 0.5, metal=0.5)
TRIM = riveted("cadre_socles", HULL_IMG, (0.72, 0.6, 0.52), 0.7)
ROBOT = riveted("robot_socles", "tuile-rouille-rivetee.png", (1.1, 0.95, 0.85), 1.4)
HAZ = stripes()  # yellow and near black
HAZ.node_tree.nodes["Color Ramp"].color_ramp.elements[1].color = (0.06, 0.06, 0.06, 1)
YEL = plain("liseré_socles", (0.75, 0.5, 0.05), rough=0.6)
RED = plain("yeux_socles", (1.0, 0.08, 0.02), glow=2.0)
OWN_GLOWS = {RED: ((1.0, 0.08, 0.02), 0.9)}
FRONT, RIGHT = Vector((0, -1, 0)), Vector((1, 0, 0))

W, Y0, Y1, PH = 1.2, -1.15, 1.3, 0.27  # half width, plinth front and back, plinth height
RX = 0.42                              # the right block starts here
TOP = 0.8                              # walls' and the right block's height


def cap(x, y, z, sx, sy, sz):
    """A chamfered rust cap, bolted at its corners."""
    box((sx, sy, sz), at(x, y, z), TRIM, 0.03)
    for cx in (-1, 1):
        for cy in (-1, 1):
            rivet(Vector((x + cx * sx * 0.36, y - sy / 2 - 0.004, z + cy * sz * 0.3)), FRONT, 0.014)


def rim(cx, cy, z, sx, sy, t=0.07, h=0.05):
    """A rust lip round a rectangle's top, leaving the steel inside."""
    for dy in (-1, 1):
        box((sx + t, t, h), at(cx, cy + dy * sy / 2, z), TRIM, 0.01)
    for dx in (-1, 1):
        box((t, sy + t, h), at(cx + dx * sx / 2, cy, z), TRIM, 0.01)


def window(p, n, w, h):
    """A cyan window in a rust frame."""
    m = frame(p, n)
    box((w + 0.06, h + 0.06, 0.03), m, TRIM, 0.008)
    box((w, h, 0.02), m @ at(0, 0, 0.014), CYAN, 0.004)


# the plinth: dark steel, a rust lip, a band of team blue on its faces
box((2 * W, Y1 - Y0, PH), at(0, (Y0 + Y1) / 2, PH / 2), WALL, 0.03)
rim(0, (Y0 + Y1) / 2, PH, 2 * W, Y1 - Y0)
box((2 * W + 0.012, Y1 - Y0 + 0.012, 0.08), at(0, (Y0 + Y1) / 2, 0.11), BLUE, 0.004)
for x in (-1.0, 0.9):  # rust corner posts on the front
    box((0.18, 0.06, PH), at(x, Y0 - 0.02, PH / 2), TRIM, 0.01)
window(Vector((0.42, Y0 - 0.03, 0.14)), FRONT, 0.32, 0.08)

# the main stairs in front, between two striped ramps
SX = -0.4
for k in range(5):
    d = 0.06 * (k + 1)
    box((0.5, d, PH - k * PH / 5), at(SX, Y0 - d / 2, (PH - k * PH / 5) / 2), WALL, 0.006)
for sx in (-1, 1):
    x = SX + sx * 0.31
    box((0.11, 0.32, PH + 0.04), at(x, Y0 - 0.15, (PH + 0.04) / 2), TRIM, 0.01)
    plate((0.1, 0.36, 0.012), frame(Vector((x, Y0 - 0.15, PH + 0.047)), Vector((0, 0, 1))), HAZ)

# the bay's floor in plates, the walls at the back and on the left, a band of blue along them
for x in (-0.6, 0.0):
    box((0.012, 1.8, 0.01), at(x, 0.0, PH + 0.028), DARK, 0.0)
box((2 * W - 0.1, 0.16, TOP - PH), at(0, Y1 - 0.13, (TOP + PH) / 2), WALL, 0.02)                   # back wall
box((0.16, Y1 + 0.6, TOP - PH), at(-W + 0.13, (Y1 - 0.6) / 2, (TOP + PH) / 2), WALL, 0.02)          # left wall
box((2 * W - 0.08, 0.17, 0.07), at(0, Y1 - 0.13, 0.62), BLUE, 0.004)
box((0.17, Y1 + 0.62, 0.07), at(-W + 0.13, (Y1 - 0.6) / 2, 0.62), BLUE, 0.004)
box((2 * W - 0.06, 0.2, 0.05), at(0, Y1 - 0.13, TOP), TRIM, 0.01)
box((0.2, Y1 + 0.64, 0.05), at(-W + 0.13, (Y1 - 0.6) / 2, TOP), TRIM, 0.01)

# the right block, a cyan window to the front, stairs down its right side, a box over its back corner
box((W - RX, Y1 + 0.35, TOP - PH), at((W + RX) / 2, (Y1 - 0.35) / 2, (TOP + PH) / 2), WALL, 0.025)
rim((W + RX) / 2, (Y1 - 0.35) / 2, TOP, W - RX, Y1 + 0.35)
box((W - RX + 0.012, Y1 + 0.35 + 0.012, 0.07), at((W + RX) / 2, (Y1 - 0.35) / 2, 0.66), BLUE, 0.004)
window(Vector(((W + RX) / 2, -0.35 - 0.015, 0.48)), FRONT, 0.4, 0.09)
for k in range(6):  # side stairs down the right face, from the ground at the front up to the block's top
    h = PH + (k + 1) * (TOP - PH) / 6
    box((0.26, 0.09, h), at(W + 0.13, -0.1 + k * 0.09, h / 2), WALL, 0.005)
box((0.05, 0.62, 0.08), at(W + 0.28, 0.12, 0.6), TRIM, 0.008)
plate((0.04, 0.62, 0.012), frame(Vector((W + 0.31, 0.12, 0.6)), RIGHT), HAZ)
BX = (W + RX) / 2 + 0.04
box((W - RX - 0.1, 0.62, 0.42), at(BX, Y1 - 0.38, TOP + 0.21), WALL, 0.04)    # the box over the corner
box((W - RX - 0.06, 0.66, 0.08), at(BX, Y1 - 0.38, TOP + 0.24), BLUE, 0.004)
for sx in (-1, 1):
    box((0.12, 0.66, 0.44), at(BX + sx * (W - RX - 0.16) / 2, Y1 - 0.38, TOP + 0.22), TRIM, 0.03)
window(Vector((BX, Y1 - 0.71, TOP + 0.33)), FRONT, 0.3, 0.07)

# the gantry: two striped pillars, a beam across, a trolley in the middle with a hook
GZ, PY = 1.5, -0.62
PXL, PXR = -0.95, RX - 0.08
for x in (PXL, PXR):
    box((0.2, 0.22, GZ - PH), at(x, PY, (GZ + PH) / 2), WALL, 0.02)
    plate((0.16, GZ - PH - 0.5, 0.012), frame(Vector((x, PY - 0.112, (GZ + PH) / 2 + 0.1)), FRONT), HAZ)
    cap(x, PY, PH + 0.2, 0.28, 0.3, 0.26)
    cap(x, PY, GZ + 0.03, 0.3, 0.3, 0.26)
box((0.012, 0.18, 0.46), at(PXL - 0.104, PY, 0.62), BLUE, 0.003)   # the blue panel on the left pillar's outer face
box((PXR - PXL, 0.18, 0.16), at((PXL + PXR) / 2, PY, GZ + 0.05), TRIM, 0.015)
for x in (PXL + 0.35, PXR - 0.35):
    box((0.012, 0.19, 0.14), at(x, PY, GZ + 0.05), DARK, 0.0)
TX = (PXL + PXR) / 2
cap(TX, PY, GZ + 0.04, 0.28, 0.26, 0.24)
box((0.14, 0.14, 0.12), at(TX, PY, GZ - 0.14), DARK, 0.015)
for sx in (-1, 1):  # the hook's two links down to the socle's back
    rod((TX + sx * 0.04, PY, GZ - 0.2), (TX + sx * 0.08, -0.56, PH + 0.1 + 0.9 * 0.6), 0.016, STEEL, 8)

# the pad in the bay, outlined yellow, cyan along its front
PADY, PX = -0.6, TX
box((0.66, 0.56, 0.1), at(PX, PADY, PH + 0.05), TRIM, 0.012)
for sy in (-1, 1):
    box((0.56, 0.02, 0.01), at(PX, PADY + sy * 0.22, PH + 0.105), YEL, 0.0)
for sx in (-1, 1):
    box((0.02, 0.46, 0.01), at(PX + sx * 0.28, PADY, PH + 0.105), YEL, 0.0)
box((0.3, 0.012, 0.04), at(PX, PADY - 0.285, PH + 0.05), CYAN, 0.003)

# On the pad, a Hexapode's socle being built (the user, 20/12: « au lieu du robot humanoïde, il faudrait un début de
# socle d'hexapode »): its abdomen and thorax shells in bronze, the thorax still open at the front on its ribs, no head
# yet, the four back legs fitted, the front pair not yet; held up by the gantry's hook.
K = 0.9                                   # the Hexapode's own size (tools/blender/z_hexapode.py), a little under
HX, HY, HZ = PX, PADY + 0.08, PH + 0.1    # its feet's level and its middle


def hx(x, y, z):
    return Vector((HX + K * x, HY + K * y, HZ + K * z))


def seg(profile, mat, cz, scale, n):
    o = lathe_y(profile, mat, 0.0, scale, n)
    o.data.transform(Matrix.Translation(hx(0, 0, cz)) @ Matrix.Scale(K, 4))
    return o


seg([(0.0, 0.14), (0.12, 0.16), (0.19, 0.24), (0.21, 0.38), (0.2, 0.55), (0.15, 0.67), (0.06, 0.72), (0.0, 0.725)], ROBOT, 0.37, (1.0, 0.85), 10)
seg([(0.214, 0.21), (0.218, 0.22), (0.218, 0.29), (0.214, 0.3)], BLUE, 0.37, (1.0, 0.85), 10)
seg([(0.0, -0.08), (0.2, -0.06), (0.21, 0.04), (0.13, 0.1), (0.0, 0.11)], ROBOT, 0.385, (0.95, 1.05), 10)   # the thorax's back half
for k in range(4):  # its ribs reaching forward, not yet plated
    t = math.pi * (0.15 + 0.7 * k / 3)
    a = hx(0.2 * math.cos(t), -0.06, 0.385 + 0.2 * math.sin(t))
    b = hx(0.12 * math.cos(t), -0.28, 0.385 + 0.12 * math.sin(t))
    rod(a, b, 0.016 * K, DARK, 6)
ring(0.13 * K, 0.012 * K, frame(hx(0, -0.28, 0.385), Vector((0, 1, 0))), DARK, 16)                        # the neck ring, bare
cyl(0.11 * K, 0.06 * K, frame(hx(0, 0.12, 0.37), Vector((0, 1, 0))), DARK, 16, 0.01)
for pair, hip, knee, ankle, foot in [(1, (0.22, -0.048, 0.254), (0.4, -0.06, 0.41), (0.5, -0.08, 0.221), (0.6, -0.09, 0.0)),
                                     (2, (0.244, 0.321, 0.218), (0.4, 0.4, 0.41), (0.514, 0.49, 0.222), (0.62, 0.53, 0.0))]:
    for sx in (-1, 1):
        H, Kn, A, F = (hx(sx * v[0], v[1], v[2]) for v in (hip, knee, ankle, foot))
        ball(0.04 * K, H, DARK, 12)
        rod(H, Kn, 0.04 * K, ROBOT, 8)
        ball(0.035 * K, Kn, DARK, 10)
        rod(Kn, A, 0.034 * K, ROBOT, 8)
        cyl(0.04 * K, 0.03 * K, frame(Kn + (A - Kn) * 0.55, A - Kn), BLUE, 10, 0.003)
        rod(A, Vector((F.x, F.y, PH + 0.11)), 0.03 * K, ROBOT, 8)

# The welding arm (the user, 20/12: « une animation avec un bras de soudure et des étincelles pendant une recherche »):
# standing on the bay's floor behind the socle, its upper arm zarm_0 turning on its shoulder, its forearm zarm_0_tip
# bending at the elbow down to the torch, whose point zarm_0_weld is where render/ambient.ts throws the sparks.
SH = Vector((PX - 0.45, 0.32, PH + 0.42))          # the shoulder, over the base
EL = SH + Vector((0.18, -0.38, 0.34))              # the elbow, up and forward
TI = EL + Vector((0.2, -0.28, -0.12))              # the torch's point, on the socle's back
base = [cyl(0.13, 0.08, at(SH.x, SH.y, PH + 0.04), DARK, 16, 0.01),
        cyl(0.07, SH.z - PH - 0.08, at(SH.x, SH.y, (SH.z + PH + 0.08) / 2), ROBOT, 12, 0.01)]
upper = [ball(0.075, SH, DARK, 12), rod(SH, EL, 0.05, ROBOT, 8), box((0.1, 0.12, 0.2), frame(SH + (EL - SH) * 0.45, EL - SH), TRIM, 0.015),
         cyl(0.06, 0.03, frame(SH + (EL - SH) * 0.8, EL - SH), BLUE, 12, 0.003)]
fore = [ball(0.06, EL, DARK, 12), rod(EL, TI + (EL - TI) * 0.25, 0.04, ROBOT, 8), rod(TI + (EL - TI) * 0.25, TI, 0.022, STEEL, 8, 0.002, 0.012)]
tip = [ball(0.016, TI, DARK, 8)]
RIG = [("zarm_0", tuple(SH), None, upper), ("zarm_0_tip", tuple(EL), "zarm_0", fore), ("zarm_0_weld", tuple(TI), "zarm_0_tip", tip)]

done()
