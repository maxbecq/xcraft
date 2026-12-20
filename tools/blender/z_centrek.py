"""The Z Centre K, built by hand after its chosen 2D (the user 20/12: « H2 »; xcraft-revues/z/concepts-1912/centrek-pistes/
v3/centrek-h-2.png), by the Tourelle's method: a factory under a tall riveted rust dome on a square plinth of nine steel
tiles, a band of team blue round its foot; a gate cut in it, its frame in hazard stripes, a warm lit tunnel and a ramp;
over the gate a red beacon in a cage (it turns while a research is under way: render/unitfx.ts beaconFx); one quarter
of the dome slid open as an observatory's, and out of it a jointed crane arm with a claw, carrying nothing; vents and
orange lamps on the dome. Front -Y here (glTF +Z), the open quarter towards +X, as on the board.
Usage: Blender -b --factory-startup -P tools/blender/z_centrek.py -- <texture dir> <out dir> [game=<dir>]
"""
import os

MODEL, BUDGET = "centrek", 24000
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

HALO = False  # its painted cyan halo washed the plinth pale (user 20/12: « enlever ce halo de lumière blanche »)
GRADE = (1.0, 1.05, 0.0)
# Worn edges in dark steel, not the kit's pale one: it drew a white line round every part, the claw most of all
# (user 20/12: « il y a toujours un liseré blanc, qu'on voit bien sur la pince »); the cyan lit less, its bloom washed
# the arm pale.
BARE = (0.1, 0.08, 0.07)
CYAN_GLOW = 0.3
DARK = riveted("acier_sombre_k", STEEL_PLATES, (0.85, 0.85, 0.9), 0.6, metal=0.5, bare=BARE)
DOME = riveted("dome_k", HULL_IMG, (0.58, 0.42, 0.36), 0.7, bare=BARE)
SLABM = riveted("dalle_k", STEEL_PLATES, (0.72, 0.6, 0.55), 0.45, metal=0.5, bare=BARE)
ARMM = riveted("bras_k", COPPER_IMG, (0.85, 0.66, 0.52), 1.6, metal=0.55, rough=0.45, bare=BARE)
BAND = plain("bande_k", (0.03, 0.1, 0.62), metal=0.3, rough=0.45)
YELLOW = plain("jaune_k", (0.85, 0.6, 0.04), metal=0.2, rough=0.55)
HAZBLK = plain("noir_k", (0.04, 0.04, 0.04), metal=0.2, rough=0.6)
WARM = plain("tunnel_k", (0.9, 0.42, 0.1), glow=0.45, metal=0.3, rough=0.6)   # the gate's tunnel lit orange, as on H2
INSIDE = plain("dedans_k", (0.05, 0.04, 0.035), metal=0.2, rough=0.9)
GYRO = plain("gyrophare", (1.0, 0.06, 0.02), glow=1.0)
OWN_GLOWS = {GYRO: ((1.0, 0.07, 0.03), 0.6)}

SL = 0.22                    # the plinth's top
R0, ZB = 1.25, 0.62          # the dome's foot radius, the top of its upright foot (the band)
H = 1.25                     # the dome's rise above it
SLOT = (math.radians(18), math.radians(56), 0.78)   # the open quarter: from, to (round from the front towards +X), above
DOOR_W, DOOR_H = 1.05, 0.96   # the gate's frame
DOOR = (-math.asin(0.52 / R0), math.asin(0.52 / R0), DOOR_H + SL + 0.02)
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


def d(a):
    """Out from the axis at a round from the front (-Y) towards +X."""
    return Vector((math.sin(a), -math.cos(a), 0))


def wrap(a):
    return a - 2 * math.pi if a > math.pi else a


def profile(n=14):
    """The dome's outline, (radius, z), its foot up to its crown."""
    pts = [(R0, SL), (R0, ZB)]
    for i in range(1, n + 1):
        t = (math.pi / 2) * i / n
        pts.append((max(0.0, R0 * math.cos(t)), ZB + H * math.sin(t)))
    return pts


def mesh_object(bm, name, mat, smooth):
    import bmesh
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    return finish(o, mat, 0.0, smooth)


def shell(prof, mat, seg=48, scale=1.0, holes=(), smooth=True):
    """A surface of revolution through prof, without the faces whose middle falls in one of holes (from, to, z low,
    z high): the gate, the open quarter."""
    import bmesh
    bm = bmesh.new()
    rows = [[bm.verts.new(d(2 * math.pi * k / seg) * r * scale + Vector((0, 0, z))) for k in range(seg)] for r, z in prof]
    for j in range(len(rows) - 1):
        zm = (prof[j][1] + prof[j + 1][1]) / 2
        for k in range(seg):
            am = wrap(2 * math.pi * (k + 0.5) / seg)
            if any(a0 <= am <= a1 and lo <= zm <= hi for a0, a1, lo, hi in holes):
                continue
            k2 = (k + 1) % seg
            vs = [rows[j][k], rows[j][k2], rows[j + 1][k2], rows[j + 1][k]]
            if (vs[2].co - vs[3].co).length < 1e-6:
                vs = vs[:3]
            try:
                bm.faces.new(vs)
            except ValueError:
                pass
    return mesh_object(bm, "shell", mat, smooth)


def hazard(center, u, v, w, h, pitch=0.11, origin=None):
    """Yellow and black stripes at 45 degrees on a flat w by h patch (u across, v up), a hair proud of the surface;
    patches given the same origin share their stripes' phase, so they run on unbroken from one to the next."""
    import bmesh
    nrm = u.cross(v)
    box((w, h, 0.004), frame(center + nrm * 0.002, nrm, v), HAZBLK, 0.0)
    bm = bmesh.new()

    def clip(poly, keep):
        out = []
        for i, p in enumerate(poly):
            q = poly[(i + 1) % len(poly)]
            ip, iq = keep(p), keep(q)
            if ip:
                out.append(p)
            if ip != iq:  # the edge crosses the line: its crossing found by halving
                a, b = (p, q) if ip else (q, p)
                for _ in range(20):
                    m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
                    a, b = (m, b) if keep(m) else (a, m)
                out.append(a)
        return out
    half = pitch / 2
    s = -w / 2 - h
    if origin is not None:  # the stripe x - y = s + h/2 (local) a whole number of pitches from the origin's
        d = center - origin
        s = math.floor((s + h / 2 + d.dot(u) - d.dot(v)) / pitch) * pitch - h / 2 - d.dot(u) + d.dot(v)
    while s < w / 2:
        poly = [(s, -h / 2), (s + half, -h / 2), (s + half + h, h / 2), (s + h, h / 2)]
        for keep in (lambda p: p[0] >= -w / 2, lambda p: p[0] <= w / 2):
            poly = clip(poly, keep) if poly else poly
        if len(poly) >= 3:
            bm.faces.new([bm.verts.new(center + nrm * 0.0045 + u * x + v * y) for x, y in poly])
        s += pitch
    return mesh_object(bm, "hazard", YELLOW, False)


# the plinth: nine steel tiles, dark seams, cyan slits and hazard stripes on its sides, rivets along its rim
box((3.0, 3.0, SL), at(0, 0, SL / 2), SLABM, 0.025)
for c in (-0.5, 0.5):
    box((0.035, 3.0, 0.012), at(c, 0, SL + 0.004), DARK, 0.003)
    box((3.0, 0.035, 0.012), at(0, c, SL + 0.004), DARK, 0.003)
for a in range(4):
    r = Matrix.Rotation(a * math.pi / 2, 4, "Z")
    out = r @ Vector((0, -1, 0))
    side = r @ Vector((1, 0, 0))
    for x in (-1.0, 1.0):  # the corner tiles: a cyan slit; the middle one: hazard
        box((0.3, 0.035, 0.05), frame(r @ Vector((x * 0.62, -1.501, SL * 0.5)), out, Z), CYAN, 0.004)
    hazard(r @ Vector((0, -1.5, SL * 0.5)), side, Z, 0.42, SL * 0.55, 0.09)
    for x in (-1.5, -0.5, 0.5, 1.5):
        rivet(r @ Vector((x * 0.97, -1.45, SL)), Z, 0.018)

# the dome: its upright foot, then the rise to the crown; open at the gate and on its quarter
HOLES = [(DOOR[0], DOOR[1], 0.0, DOOR[2]), (SLOT[0], SLOT[1], SLOT[2], 9.0)]
shell(profile(), DOME, 48, 1.0, HOLES)
shell(profile(), INSIDE, 48, 0.965, [HOLES[0]], False)  # its dark inside, seen through the open quarter
# the band of team blue round its foot, proud of it, and its rivets
shell([(R0 + 0.012, SL + 0.08), (R0 + 0.012, ZB - 0.02)], BAND, 48, 1.0, [HOLES[0]], False)
for z in (SL + 0.08, ZB - 0.02):
    for k in range(40):
        a = wrap(2 * math.pi * (k + 0.5) / 40)
        if not DOOR[0] - 0.08 <= a <= DOOR[1] + 0.08:
            rivet(d(a) * (R0 + 0.016) + Vector((0, 0, z)), d(a), 0.014)
# plate seams: meridians and two rings, not across the openings
pr = profile(20)
for k in range(16):
    a = wrap(2 * math.pi * k / 16)
    for (r1, z1), (r2, z2) in zip(pr[1:], pr[2:]):
        zm = (z1 + z2) / 2
        if any(a0 - 0.04 <= a <= a1 + 0.04 and lo <= zm <= hi for a0, a1, lo, hi in HOLES):
            continue
        rod(d(a) * (r1 + 0.008) + Vector((0, 0, z1)), d(a) * (r2 + 0.008) + Vector((0, 0, z2)), 0.011, DARK, 6, 0.0)
for t in (0.42, 0.85):
    rr, zz = R0 * math.cos(t), ZB + H * math.sin(t)
    n = 64
    for k in range(n):
        a1, a2 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
        if SLOT[0] - 0.03 <= wrap((a1 + a2) / 2) <= SLOT[1] + 0.03:
            continue
        rod(d(a1) * (rr + 0.008) + Vector((0, 0, zz)), d(a2) * (rr + 0.008) + Vector((0, 0, zz)), 0.011, DARK, 6, 0.0)
CAP = riveted("calotte_k", STEEL_PLATES, (0.3, 0.27, 0.25), 0.6, metal=0.5, bare=BARE)  # darker than DARK, it read pale grey (user 20/12)
cyl(0.2, 0.06, at(0, 0, ZB + H - 0.01), CAP, 24, 0.01)                   # the crown's cap
rivet_ring(Vector((0, 0, ZB + H + 0.02)), Z, 0.16, 10, 0.014)

# the open quarter's edges: thick ribs down each side, and the shutters slid back over the dome on its left
for a in SLOT[:2]:
    for (r1, z1), (r2, z2) in zip(pr[1:], pr[2:]):
        if (z1 + z2) / 2 < SLOT[2]:
            continue
        rod(d(a) * (r1 + 0.01) + Vector((0, 0, z1)), d(a) * (r2 + 0.01) + Vector((0, 0, z2)), 0.035, DARK, 8, 0.0)
sh = [(r, z) for r, z in profile(20) if z >= SLOT[2] - 0.02]
for da, sc in ((0.0, 1.03), (0.1, 1.06)):
    a0 = SLOT[0] - 0.22 + da
    shell(sh, DOME, 160, sc, [(-9, a0, -9, 99), (a0 + 0.2, 9, -9, 99)])
    for (r1, z1), (r2, z2) in zip(sh, sh[1:]):
        for a in (a0, a0 + 0.2):
            rod(d(a) * (r1 * sc + 0.005) + Vector((0, 0, z1)), d(a) * (r2 * sc + 0.005) + Vector((0, 0, z2)), 0.014, DARK, 6, 0.0)
# ribs inside the open quarter, as the board's observatory frame
for f in (0.25, 0.5, 0.75):
    a = SLOT[0] + (SLOT[1] - SLOT[0]) * f
    for (r1, z1), (r2, z2) in zip(pr[1:], pr[2:]):
        if (z1 + z2) / 2 >= SLOT[2]:
            rod(d(a) * r1 * 0.95 + Vector((0, 0, z1)), d(a) * r2 * 0.95 + Vector((0, 0, z2)), 0.02, DARK, 6, 0.0)
for t in (0.5, 0.9):
    rr, zz = R0 * math.cos(t) * 0.95, ZB + H * math.sin(t)
    for k in range(6):
        a1 = SLOT[0] + (SLOT[1] - SLOT[0]) * k / 6
        a2 = SLOT[0] + (SLOT[1] - SLOT[0]) * (k + 1) / 6
        rod(d(a1) * rr + Vector((0, 0, zz)), d(a2) * rr + Vector((0, 0, zz)), 0.02, DARK, 6, 0.0)
# a floor inside the open quarter, round the arm's foot
shell([(0.0, ZB + 0.12), (R0 * 0.96, ZB + 0.12)], INSIDE, 48, 1.0, [], False)

# the gate: a frame jutting out of the dome, hazard on its front, a warm lit tunnel, a ramp
FY = -R0 - 0.12       # the frame's front
GATE0 = Vector((0, FY, SL))  # one stripe phase for the whole frame (user 20/12: « le motif jaune et noir n'est pas continu »)
for sx in (-1, 1):
    box((0.15, 0.42, DOOR_H), at(sx * (DOOR_W / 2 - 0.075), FY + 0.21, SL + DOOR_H / 2), DARK, 0.02)
    hazard(Vector((sx * (DOOR_W / 2 - 0.075), FY - 0.001, SL + (DOOR_H - 0.14) / 2 + 0.01)), X, Z, 0.13, DOOR_H - 0.16, 0.1, GATE0)
    box((0.02, 0.012, 0.22), at(sx * 0.348, FY + 0.05, SL + 0.4), CYAN, 0.003)   # cyan slits in the reveal
box((DOOR_W, 0.42, 0.18), at(0, FY + 0.21, SL + DOOR_H - 0.09), DARK, 0.02)
hazard(Vector((0, FY - 0.001, SL + DOOR_H - 0.09)), X, Z, DOOR_W - 0.02, 0.14, 0.1, GATE0)  # over the posts' tops
box((0.3, 0.02, 0.05), at(0, FY - 0.006, SL + DOOR_H - 0.09), CYAN, 0.004)       # the cyan light over the gate
for sx in (-1, 1):                                                                 # chamfered top corners
    box((0.2, 0.42, 0.2), at(sx * (DOOR_W / 2 - 0.04), FY + 0.21, SL + DOOR_H - 0.06) @ Matrix.Rotation(math.pi / 4, 4, "Y"), DARK, 0.015)
for sx in (-1, 1):
    for z in (SL + 0.1, SL + DOOR_H - 0.25):
        rivet(Vector((sx * (DOOR_W / 2 - 0.04), FY - 0.004, z)), -Y, 0.016)
# the tunnel: warm plates, two orange lights high on its walls, its back dark
TW, TD = 0.7, 0.95
for sx in (-1, 1):
    box((0.04, TD, DOOR_H - 0.2), at(sx * TW / 2, FY + TD / 2, SL + (DOOR_H - 0.2) / 2), WARM, 0.005)
    box((0.02, 0.18, 0.04), at(sx * (TW / 2 - 0.03), FY + 0.35, SL + DOOR_H - 0.3), ORANGE, 0.004)
box((TW, TD, 0.04), at(0, FY + TD / 2, SL + DOOR_H - 0.2), WARM, 0.005)
box((TW, 0.04, DOOR_H - 0.2), at(0, FY + TD, SL + (DOOR_H - 0.2) / 2), INSIDE, 0.005)
box((TW, TD, 0.01), at(0, FY + TD / 2, SL + 0.005), WARM, 0.002)
# the ramp down over the plinth's edge, its sides striped
ramp = at(0, FY - 0.115, SL - 0.07) @ Matrix.Rotation(-math.atan2(0.12, 0.22), 4, "X")  # down onto the plinth's rim
box((0.66, 0.25, 0.03), ramp, SLABM, 0.006)
for sx in (-1, 1):
    box((0.07, 0.25, 0.032), ramp @ Matrix.Translation((sx * 0.3, 0, 0.002)), YELLOW, 0.004)

# the red beacon over the gate: a dark base, the red glass, a cage round it
BX, BY, BZ = 0.0, FY + 0.22, SL + DOOR_H
K = 0.5  # half its first size (user 20/12: « lumière rouge beaucoup plus petite »)
cyl(0.17 * K, 0.08 * K, at(BX, BY, BZ + 0.04 * K), DARK, 20, 0.012 * K)
cyl(0.12 * K, 0.2 * K, at(BX, BY, BZ + 0.18 * K), GYRO, 20, 0.012 * K)
ball(0.12 * K, (BX, BY, BZ + 0.28 * K), GYRO, 20, (1, 1, 0.6))
for k in range(8):
    a = 2 * math.pi * k / 8
    p = Vector((BX + 0.15 * K * math.cos(a), BY + 0.15 * K * math.sin(a), 0))
    rod(p + Vector((0, 0, BZ + 0.08 * K)), p + Vector((0, 0, BZ + 0.34 * K)), 0.011 * K, DARK, 6, 0.0)
for z in (BZ + 0.17 * K, BZ + 0.34 * K):
    ring(0.15 * K, 0.012 * K, at(BX, BY, z), DARK, 28)
cyl(0.05 * K, 0.04 * K, at(BX, BY, BZ + 0.37 * K), DARK, 12, 0.006 * K)

# vents on the dome either side of the gate, orange lamps on the band
for a in (math.radians(-48), math.radians(72)):
    t = 0.32
    p = d(a) * (R0 * math.cos(t) + 0.02) + Vector((0, 0, ZB + H * math.sin(t)))
    n = (d(a) * math.cos(t) * H + Vector((0, 0, math.sin(t) * R0))).normalized()
    box((0.32, 0.26, 0.07), frame(p, n, Z), DARK, 0.012)
    for i in range(4):
        box((0.26, 0.03, 0.02), frame(p + n * 0.04 + Z * (-0.08 + i * 0.055), n, Z) @ Matrix.Rotation(0.5, 4, "X"), HAZBLK, 0.003)
for a in (math.radians(-33), math.radians(33)):
    p = d(a) * (R0 + 0.03) + Vector((0, 0, SL + 0.26))
    cyl(0.04, 0.04, frame(p, d(a)), DARK, 12, 0.005)
    ball(0.032, tuple(p + d(a) * 0.035), ORANGE, 12)

# the crane arm out of the open quarter: a striped foot, an upright boom, a forearm out to +X, a wrist and a claw
A = (SLOT[0] + SLOT[1]) / 2
foot = d(A) * 0.72 + Vector((0, 0, ZB + 0.12))
cyl(0.2, 0.12, at(*(foot + Z * 0.06)), DARK, 20, 0.015)
cyl(0.15, 0.18, at(*(foot + Z * 0.21)), HAZBLK, 24, 0.004)
for k in range(10):  # stripes slanting round the foot
    a = 2 * math.pi * k / 10
    q = Vector((foot.x + 0.152 * math.cos(a), foot.y + 0.152 * math.sin(a), foot.z + 0.21))
    box((0.05, 0.2, 0.004), frame(q, Vector((math.cos(a), math.sin(a), 0)), Z) @ Matrix.Rotation(0.6, 4, "Z"), YELLOW, 0.0)
p0 = foot + Z * 0.38
p1 = p0 + d(A) * 0.3 + Z * 1.35
out = (d(A) + X).normalized()
p2 = p1 + out * 0.8 + Z * 0.12
p3 = p2 + Z * -0.32


def boom(p, q, w):
    """A square riveted boom from p to q, a cyan strip along its top, dark collars at its ends."""
    m = frame((p + q) / 2, q - p)
    L = (q - p).length
    box((w, w, L), m, ARMM, 0.015)
    box((0.02, 0.012, L * 0.6), m @ Matrix.Translation((0, w / 2 + 0.004, 0)), CYAN, 0.003)
    for s in (-1, 1):
        box((w + 0.02, w + 0.02, 0.05), m @ Matrix.Translation((0, 0, s * (L / 2 - 0.08))), DARK, 0.008)


def joint(p, axis, r=0.11):
    cyl(r, 0.2, frame(p, axis), DARK, 20, 0.012)
    for s in (-1, 1):
        cyl(r * 0.45, 0.01, frame(p + axis.normalized() * s * 0.101, axis), CYAN, 16, 0.002)


hinge = Z.cross(out).normalized()
boom(p0, p1, 0.2)
joint(p0, Z.cross(d(A)).normalized(), 0.17)
joint(p1, hinge, 0.16)
boom(p1, p2, 0.17)
joint(p2, hinge, 0.13)
box((0.15, 0.15, 0.2), frame((p2 + p3) / 2, Z, out), ARMM, 0.012)
# the claw: a block, two jaws curling in
box((0.28, 0.15, 0.09), frame(p3, Z, out), DARK, 0.014)
for s in (-1, 1):
    a1 = p3 + hinge * s * 0.1 - Z * 0.03
    a2 = a1 + hinge * s * 0.11 - Z * 0.16
    a3 = a2 - hinge * s * 0.09 - Z * 0.13
    rod(a1, a2, 0.03, ARMM, 8, 0.005)
    rod(a2, a3, 0.025, ARMM, 8, 0.005, 0.01)

done()
