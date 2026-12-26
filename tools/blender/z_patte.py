"""The Kit Patte ultramécanique's arm (634, the user 26/12 on its size B: « B, mais elle est basique. il faut la détailler
et la texturer mieux, en s'inspirant du design des pattes existantes et des éléments techniques Z »), built as the
walkers' legs: dark drums, chamfered hull and rust plates set flush, a blue band, small cyan lights. A cradle bolted on
the hull holds the shoulder; the upper arm is a fork the forearm folds into; two rams, a cylinder and its rod each a node
of its own, slide as the elbow and the wrist bend; a turntable carries the fingers.

Drawn straight up, in the arm's own units (render/zfx.ts clawArm: x across, y along the arm, z the way it folds), its
shoulder FOOT over the ground. Nodes: clawShoulder > clawElbow > clawWrist > clawFinger (one; the game sets three),
clawRam0/1, their rods clawRod0/1 (drawn aside, hung by the game on the empty clawPin0/1).
Usage: Blender -b --factory-startup -P tools/blender/z_patte.py -- <texture dir> <out dir> [game=<dir>]
and once more with low=1, then: SIZE=512 REBAKE=1 bash tools/blender/z_cut.sh kitpatte <triangles> <game dir> <work dir>
      mv public/models/kitpatte-meshy.glb public/models/kitpatte.glb
"""
import math
import os

MODEL, BUDGET = "kitpatte", 200000  # no cut here: z_cut.sh
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

HALO = True
GRADE = None
PBR = (0.0, 0.0, 0.9)
RUST, HULLG, DARK, STEELC, GUN, BLUEP = quadri_paints(1, "patte")


def paler(m, k):
    """Its paint k times lighter: brown on the hull's brown, the arm was lost from the game's camera."""
    N, L, p = m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes["Principled BSDF"]
    x = N.new("ShaderNodeMix")
    x.data_type, x.blend_type = "RGBA", "MULTIPLY"
    x.inputs["Factor"].default_value = 1.0
    L.new(p.inputs["Base Color"].links[0].from_socket, x.inputs[6])
    x.inputs[7].default_value = (k, k, k, 1)
    L.new(x.outputs[2], p.inputs["Base Color"])


for m_, k_ in ((HULLG, 2.0), (RUST, 1.3), (STEELC, 1.8)):
    paler(m_, k_)
dirty(BLUEP, 2)  # chipped and grimy as the Octopode's: clean, the band read as an added block
NOIR = plain("noir_patte", (0.012, 0.012, 0.012), rough=0.9)
CY = plain("cyan_patte", (0.0, 0.05, 0.08), glow=0.9)
CYAN_NAMES = (CY.name,)
CYAN_GLOW = 0.62
FOOT, UPPER, FORE = 0.4, 0.62, 0.56   # the ground's distance, the two segments (zfx.ts poseClaw)
E, W = UPPER, UPPER + FORE            # the elbow and the wrist, along the arm


if LOW:  # the shape the cut starts from: no bevel, few sides, no bolt nor thin ring (painted by the bake)
    _cyl, _solid = cyl, solid
    cyl = lambda r, depth, m, mat, verts=32, bevel=0.0, smooth=True, r2=None: None if max(r, r2 or 0) < 0.0085 and depth < 0.04 else _cyl(
        r, depth, m, mat, 5 if r < 0.012 else 6 if r < 0.02 else 8 if r < 0.032 else 10 if r < 0.045 else 12, 0, False, r2)
    ring = lambda *a, **k: None
    solid = lambda pts, mat, bevel=0.0, name="piece": _solid(pts, mat, 0, name)


KX = 1.15  # the arm's width, over the figures below: it holds its place beside the walkers' legs


def P(x, y, z):
    return Vector((x * KX, -z, y + FOOT))


def plate(x0, x1, outline, mat, bevel=0.003):
    """A block from x0 to x1 across, its side outline [(y, z), ...] in the arm's units."""
    return solid([P(x, y, z) for x in (x0, x1) for y, z in outline], mat, bevel)


def disc(x0, x1, y, z, r, mat, n=24, b=0.003, r2=None):
    return cyl(r, abs(x1 - x0) * KX, frame(P((x0 + x1) / 2, y, z), X * (1 if x1 > x0 else -1)), mat, n, b, True, r2)


def up(y0, y1, r, mat, x=0, z=0, n=20, b=0.002, r2=None):
    """A tube along the arm."""
    return cyl(r, y1 - y0, frame(P(x, (y0 + y1) / 2, z), Zp), mat, n, b, True, r2)


def arc_(y, z, r, a0, a1, n=7):
    return [(y + r * math.cos(math.radians(a0 + (a1 - a0) * k / n)), z + r * math.sin(math.radians(a0 + (a1 - a0) * k / n))) for k in range(n + 1)]


def hose(pts, r=0.0095, mat=None):
    """A ribbed hose through pts, bent, not folded."""
    Q, T = [P(*p) for p in pts], []
    R = [Q[0] * 2 - Q[1]] + Q + [Q[-1] * 2 - Q[-2]]
    for a, b, c, d in zip(R, R[1:], R[2:], R[3:]):
        for i in range(5):
            t = i / 5
            T.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    T.append(Q[-1])
    if LOW:
        T = T[::4]
    for k, (a, b) in enumerate(zip(T, T[1:])):
        rod(a, b, r if LOW else r * (1.12 if k % 2 else 0.95), mat or NOIR, 8, 0)


_seen, SEGS = set(bpy.data.objects), {}


def mark(node):
    global _seen
    SEGS[node] = [o for o in bpy.data.objects if o not in _seen]  # what was built since the last mark
    _seen = set(bpy.data.objects)


def ram(y, z, x, length, r):
    """A ram's cylinder from its eye at (x, y, z) up the arm."""
    disc(x - r * 0.9, x + r * 0.9, y, z, r * 1.25, DARK, 16, 0.002)
    up(y, y + length, r, GUN, x, z, 16)
    for a, b in ((0.1, 0.16), (0.88, 1.0)):
        up(y + length * a, y + length * b, r * 1.22, DARK, x, z, 16)
    up(y + length * 0.42, y + length * 0.5, r * 1.1, RUST, x, z, 16)


def rod_aside(k, length, r):
    """A ram's bright rod, drawn beside the arm, its eye on its pin, reaching up."""
    x = 0.4 + 0.2 * k
    disc(x - r * 1.4, x + r * 1.4, 0, 0, r * 2.0, DARK, 16, 0.002)
    up(0, length, r, STEELC, x, 0, 12, 0.001)
    mark(f"clawRod{k}")
    return P(x, 0, 0)


# ---------------------------------------------------------------- the cradle on the hull, on a round base it turns on
cyl(0.118, 0.05, frame(P(0, -0.125, 0), Zp), DARK, 32, 0.005)
cyl(0.108, 0.016, frame(P(0, -0.099, 0), Zp), RUST, 32, 0.003)
plate(-0.074, 0.074, [(-0.13, -0.092), (-0.13, 0.092), (-0.105, 0.1), (-0.078, 0.097), (-0.078, -0.097), (-0.105, -0.1)], DARK, 0.005)
plate(-0.062, 0.062, [(-0.082, -0.1), (-0.082, 0.1), (-0.07, 0.092), (-0.07, -0.092)], HULLG)
for s in (-1, 1):
    a, b = sorted((s * 0.049, s * 0.074))
    plate(a, b, [(-0.1, -0.095), (-0.1, 0.095)] + arc_(0, 0, 0.074, 62, -62), DARK, 0.004)
    a, b = sorted((s * 0.07, s * 0.079))                                     # its rust plate, flush in the cheek's foot
    plate(a, b, [(-0.095, -0.083), (-0.095, 0.083), (-0.058, 0.066), (-0.058, -0.066)], RUST)
    for z in (-0.06, 0.06):
        disc(s * 0.078, s * 0.084, -0.079, z, 0.0085, STEELC, 8, 0.001)
mark("corps")

# ---------------------------------------------------------------- the upper arm: a fork for the forearm to fold into
disc(-0.047, 0.047, 0, 0, 0.066, DARK, 28, 0.004)
for s in (-1, 1):
    disc(s * 0.07, s * 0.082, 0, 0, 0.05, GUN, 24, 0.003)
    ring(0.036, 0.0045, frame(P(s * 0.082, 0, 0), X), STEELC, 24)
    disc(s * 0.078, s * 0.0855, 0, 0, 0.0125, CY, 12, 0)
plate(-0.04, 0.04, [(0.03, -0.046), (0.03, 0.044), (0.3, 0.043), (0.41, 0.02), (0.41, -0.05), (0.36, -0.058), (0.1, -0.058)], DARK, 0.005)
for s in (-1, 1):                                                              # its side plates, set flush, a joint between
    a, b = sorted((s * 0.036, s * 0.049))
    plate(a, b, [(0.075, -0.05), (0.075, 0.037), (0.2, 0.037), (0.225, -0.05)], HULLG)
    plate(a, b, [(0.232, -0.05), (0.207, 0.037), (0.292, 0.036), (0.33, 0.028), (0.35, -0.05)], RUST)
    a, b = sorted((s * 0.0445, s * 0.066))                                     # the fork's cheeks round the elbow
    plate(a, b, [(0.33, -0.052), (0.36, 0.022)] + arc_(E, 0, 0.066, 100, -100, 9), HULLG, 0.004)
    a, b = sorted((s * 0.062, s * 0.0695))
    plate(a, b, [(0.375, -0.041), (0.39, 0.016), (0.535, 0.034), (0.535, -0.046)], RUST)
    disc(s * 0.0665, s * 0.072, 0.4, -0.012, 0.0085, STEELC, 8, 0.001)
    disc(s * 0.0665, s * 0.072, 0.515, -0.006, 0.0085, STEELC, 8, 0.001)
plate(-0.03, 0.03, [(0.1, -0.053), (0.1, -0.067), (0.2, -0.067), (0.2, -0.053)], HULLG)      # along its back
plate(-0.03, 0.03, [(0.206, -0.053), (0.206, -0.067), (0.35, -0.067), (0.36, -0.053)], RUST)
plate(-0.03, 0.03, [(0.13, 0.038), (0.13, 0.05), (0.27, 0.049), (0.28, 0.038)], RUST)
A0 = (-0.094, 0.13, -0.06)                                                   # the elbow ram's foot
disc(-0.04, -0.1, A0[1], A0[2] + 0.012, 0.02, DARK, 16, 0.003)
hose([(0.05, 0.1, 0.0), (0.066, 0.15, 0.012), (0.07, 0.24, 0.016), (0.074, 0.33, 0.004), (0.068, 0.38, -0.02)])
mark("clawShoulder")
ram(A0[1], A0[2], A0[0], 0.3, 0.021)
mark("clawRam0")
ROD0 = rod_aside(0, 0.3, 0.0125)

# ---------------------------------------------------------------- the forearm: the walkers' shin
disc(-0.043, 0.043, E, 0, 0.056, DARK, 28, 0.004)
for s in (-1, 1):
    disc(s * 0.066, s * 0.0775, E, 0, 0.047, GUN, 24, 0.003)
    ring(0.034, 0.0045, frame(P(s * 0.0775, E, 0), X), STEELC, 24)
    disc(s * 0.074, s * 0.081, E, 0, 0.0115, CY, 12, 0)
B0 = (-0.094, -0.07, 0.055)                                                  # the elbow ram's rod end: a crank by the elbow
plate(-0.0805, -0.068, [(E - 0.02, -0.038), (E + 0.038, 0.012), (E + B0[1] + 0.012, B0[2] + 0.02), (E + B0[1] - 0.018, B0[2] + 0.008),
                        (E + B0[1] - 0.012, B0[2] - 0.018)], DARK)
disc(-0.068, -0.112, E + B0[1], B0[2], 0.012, STEELC, 14, 0.002)
plate(-0.037, 0.037, [(E + 0.03, -0.04), (E + 0.03, 0.036), (E + 0.36, 0.03), (E + 0.36, -0.034)], DARK, 0.005)
F = lambda y, z: (E + y, z)
for s in (-1, 1):
    a, b = sorted((s * 0.033, s * 0.0435))
    plate(a, b, [F(0.075, -0.034), F(0.075, 0.03), F(0.19, 0.027), F(0.215, -0.033)], RUST)
    plate(a, b, [F(0.222, -0.033), F(0.197, 0.027), F(0.258, 0.026), F(0.258, -0.032)], HULLG)
    a, b = sorted((s * 0.0425, s * 0.0455))
    plate(a, b, [F(0.105, -0.008), F(0.105, 0.004), F(0.165, 0.004), F(0.165, -0.008)], CY, 0)  # a lit slot, as the shins'
# its back, turned up when folded: the shin guard in two plates, a rib between
plate(-0.036, 0.036, [F(0.055, -0.034), F(0.075, -0.054), F(0.185, -0.051), F(0.185, -0.034)], RUST, 0.004)
plate(-0.034, 0.034, [F(0.192, -0.034), F(0.192, -0.05), F(0.258, -0.0475), F(0.258, -0.03)], HULLG, 0.004)
plate(-0.011, 0.011, [F(0.09, -0.05), F(0.1, -0.06), F(0.17, -0.058), F(0.18, -0.049)], DARK)
plate(-0.006, 0.006, [F(0.108, -0.056), F(0.108, -0.0615), F(0.162, -0.06), F(0.162, -0.055)], CY, 0)
plate(-0.0437, 0.0437, [F(0.262, -0.049), F(0.262, 0.03), F(0.338, 0.028), F(0.338, -0.046)], BLUEP, 0.003)   # the player's band
up(E + 0.335, E + 0.5, 0.037 if LOW else 0.03, NOIR, n=16)  # the neck: a ribbed dark sleeve
for k in range(0 if LOW else 5):
    up(E + 0.352 + k * 0.026, E + 0.366 + k * 0.026, 0.038 - 0.001 * k, GUN, n=20)
for s in (-1, 1):                                                              # the wrist's fork
    a, b = sorted((s * 0.03, s * 0.044))
    plate(a, b, [F(0.47, -0.026), F(0.47, 0.026)] + arc_(W, 0, 0.034, 90, -90, 6), HULLG)
plate(-0.044, 0.044, [F(0.462, -0.03), F(0.462, 0.03), F(0.492, 0.028), F(0.492, -0.028)], DARK, 0.004)
A1 = (-0.06, E + 0.15, -0.03)                                                # the wrist ram's foot
disc(-0.04, -0.066, A1[1], A1[2], 0.014, DARK, 14, 0.002)
hose([(0.04, E + 0.09, 0.018), (0.056, E + 0.14, 0.02), (0.058, E + 0.25, 0.018), (0.054, E + 0.36, 0.014), (0.045, E + 0.44, 0.008)], 0.008)
mark("clawElbow")
ram(A1[1], A1[2], A1[0], 0.24, 0.0125)
mark("clawRam1")
ROD1 = rod_aside(1, 0.24, 0.0075)

# ---------------------------------------------------------------- the wrist and its turntable
disc(-0.029, 0.029, W, 0, 0.034, DARK, 24, 0.003)
for s in (-1, 1):
    disc(s * 0.043, s * 0.05, W, 0, 0.024, STEELC, 20, 0.002)
    disc(s * 0.048, s * 0.053, W, 0, 0.01, CY, 12, 0)
B1 = (-0.06, 0.02, -0.05)
plate(-0.058, -0.03, [(W + 0.036, -0.02), (W + 0.036, -0.04), (W + 0.02, -0.062), (W + 0.004, -0.05), (W + 0.014, -0.034)], DARK)
disc(-0.05, -0.07, W + B1[1], B1[2], 0.009, STEELC, 12, 0.001)
PINS = P(B0[0], E + B0[1], B0[2]), P(B1[0], W + B1[1], B1[2])
FEET = P(*A0), P(*A1)
KX = 1.0
up(W + 0.018, W + 0.052, 0.04, DARK, n=24, r2=0.062, b=0.003)
up(W + 0.05, W + 0.072, 0.068, RUST, n=28, b=0.004)
up(W + 0.072, W + 0.082, 0.062, GUN, n=28)
for k in range(12):
    t = k * math.pi / 6 + 0.26
    if k % 4 != 1:
        cyl(0.006, 0.006, frame(P(0.069 * math.cos(t), W + 0.061, 0.069 * math.sin(t)), Vector((math.cos(t), -math.sin(t), 0))), STEELC, 8, 0.001)
up(W + 0.08, W + 0.092, 0.03, NOIR, n=20)                                     # the palm's eye
up(W + 0.09, W + 0.096, 0.017, CY, n=16, b=0)
for i in range(3):                                                             # a clevis for each finger
    t = i * 2 * math.pi / 3
    R = lambda x, y, z: P(x * math.cos(t) + z * math.sin(t), W + y, -x * math.sin(t) + z * math.cos(t))
    for s in (-1, 1):
        solid([R(s * x, y, z) for x in (0.031, 0.044) for y, z in ((0.07, 0.028), (0.07, 0.07), (0.1, 0.068), (0.108, 0.05), (0.1, 0.032))], HULLG, 0.002)
mark("clawWrist")

# ---------------------------------------------------------------- one finger, hung at (0, 0.09, 0.05) from the wrist
f0 = W + 0.09
KX = 1.5
G = lambda y, z: (f0 + y, 0.05 + z)
disc(-0.0205, 0.0205, *G(0, 0), 0.021, DARK, 20, 0.002)
disc(-0.034, 0.034, *G(0, 0), 0.0085, STEELC, 12, 0.001)
plate(-0.018, 0.018, [G(0.0, -0.013), G(0.0, 0.013), G(0.19, 0.012), G(0.19, -0.011)], DARK, 0.003)
plate(-0.0225, 0.0225, [G(0.026, 0.006), G(0.034, 0.026), G(0.1, 0.025), G(0.1, 0.006)], HULLG, 0.003)     # plated on its back
plate(-0.021, 0.021, [G(0.104, 0.006), G(0.104, 0.0245), G(0.168, 0.022), G(0.178, 0.006)], RUST, 0.003)
for s in (-1, 1):
    rod(P(s * 0.013, *G(0.03, -0.017)), P(s * 0.011, *G(0.165, -0.015)), 0.0045, STEELC, 8, 0)
    a, b = sorted((s * 0.0165, s * 0.023))
    plate(a, b, [G(0.16, -0.012), G(0.16, 0.012)] + [(f0 + y, 0.05 + z) for y, z in arc_(0.2, 0, 0.018, 80, -80, 5)], HULLG, 0.002)
disc(-0.027, 0.027, *G(0.2, 0), 0.0095, STEELC, 12, 0.001)
hook = []                                                                      # its claw, curved in, bright at the tip
for k in range(6):
    t = k / 5
    y, z = 0.2 * (1 - t) ** 2 + 0.292 * 2 * t * (1 - t) + 0.287 * t * t, 0.0 * (1 - t) ** 2 + 0.004 * 2 * t * (1 - t) - 0.11 * t * t
    dy, dz = 2 * (1 - t) * 0.092 - 2 * t * 0.005, 2 * (1 - t) * 0.004 - 2 * t * 0.114
    n = math.hypot(dy, dz)
    hook.append((y, z, dy / n, dz / n, 0.02 * (1 - t) + 0.002, 0.024 * (1 - t) + 0.003))
for k, (a, b) in enumerate(zip(hook, hook[1:])):
    solid([P(s * w, *G(y - q * nz * d, z + q * ny * d)) for y, z, ny, nz, w, d in (a, b) for s in (-1, 1) for q in (-1, 1)],
          GUN if k < 1 else STEELC, 0.0)
mark("clawFinger")

RIG = [("clawShoulder", P(0, 0, 0), None), ("clawElbow", P(0, E, 0), "clawShoulder"), ("clawWrist", P(0, W, 0), "clawElbow"),
       ("clawFinger", P(0, f0, 0.05), "clawWrist"), ("clawRam0", FEET[0], "clawShoulder"), ("clawPin0", PINS[0], "clawElbow"),
       ("clawRam1", FEET[1], "clawElbow"), ("clawPin1", PINS[1], "clawWrist"), ("clawRod0", ROD0, None), ("clawRod1", ROD1, None)]
RIG = [(n, tuple(p), up_, SEGS.get(n, [])) for n, p, up_ in RIG]
piece_colours(7)
done()
