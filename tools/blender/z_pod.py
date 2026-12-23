"""The Z Pod, built by hand after its game model (Meshy, backlog 170): a rust dome on a dark steel belt, a cyan band
over it from side to side, a blue screen front and back, a big lens ringed in cyan in front between four orange
portholes, a capsule ringed in cyan on each side, the whole set on a low eight-sided plinth (no legs: the Pod never moves, the
user 19/12, concept 2), and on top a turntable
with a two-part crane arm ending in a three-fingered claw. 1.75 across, 1.7 high, as the model it replaces.
Usage: Blender -b --factory-startup -P tools/blender/z_pod.py -- <texture dir> <out dir> [game=<dir>]
"""
import os

MODEL, BUDGET = "pod", 70000
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

R, CZ, SQ = 0.72, 0.56, 0.74  # dome radius, centre height, vertical squash
TOPZ = CZ + R * SQ
# concept 2 (the user 19/12): riveted rust-brown plates, glowing orange portholes and a lit blue screen
HALO = True
GRADE = (0.8, 1.3, 1.2)  # the baked colour: saturation under v8's, contrast, local detail (the user 19/12, v9 « trop saturé… on perd toute la finesse »)
HULL = riveted("coque_pod", HULL_IMG, (0.46, 0.41, 0.37), 0.6)  # brown rust, as the 2D
LAMP = plain("hublot", (1.0, 0.22, 0.0), glow=1.1)
ORANGE_NAMES = {LAMP.name}
PAINTED = "/Users/keub/Documents/INFORMATIQUE/Xcraft/revues/z/peinture-1912/pod/"  # tools/blender/z_pod_paint.py
CYAN.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 1.6  # lit rings, as the concept


PLINTH = riveted("socle_pod", STEEL_PLATES, (0.62, 0.5, 0.42), 0.8, metal=0.5)  # warmer, rusty, as the 2D's
FRAME = riveted("cadre_pod", STEEL_PLATES, (1.0, 0.95, 0.9), 1.0, metal=0.6, rough=0.45)
HAZARD = plain("danger_pod", (0.75, 0.5, 0.05), rough=0.7)


def on_dome(az, el, out=0.0):
    """A point on the dome (azimuth from +X, elevation from its equator) and its outward normal."""
    a, e = math.radians(az), math.radians(el)
    n = Vector((math.cos(e) * math.cos(a) * SQ, math.cos(e) * math.sin(a) * SQ, math.sin(e))).normalized()
    p = Vector((R * math.cos(e) * math.cos(a), R * math.cos(e) * math.sin(a), CZ + R * SQ * math.sin(e)))
    return p + n * out, n


def upper(o, z=CZ):
    """Keep what lies above height z (a band over the top only)."""
    import bmesh
    bpy.context.view_layer.update()
    me = o.data
    bm = bmesh.new()
    bm.from_mesh(me)
    mw = o.matrix_world
    inv = mw.inverted()
    co = inv @ Vector((0, 0, z))
    no = (inv.to_3x3() @ Vector((0, 0, 1))).normalized()
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, clear_inner=True)
    bm.to_mesh(me)
    bm.free()
    return o


# the dome: rust plates between dark steel straps, a dark belly under it
ball(R, (0, 0, CZ), HULL, 48, (1, 1, SQ))
cyl(R * 0.86, 0.2, at(0, 0, CZ - R * SQ * 0.72), DARK, 24, 0.012)
ring(R + 0.004, 0.035, at(0, 0, CZ - 0.02), DARK, 64)                       # belt
rivet_ring((0, 0, CZ - 0.02), (0, 0, 1), R + 0.04, 28, 0.012)

# screens front and back, high on the dome, as concept 2's window (the user 19/12: « mieux détailler cette fenêtre
# d'après le modèle 2D »): a heavy bright-steel frame with rounded corners, a raised inner lip stepping down to the
# recess, rivets all round, a hood over it (the chin plate's grille removed, the user 19/12). Its glass is the 2D's own (the user 19/12: « c'était
# moins pour le tour de la fenêtre que pour la texture du hublot lui-même »): its window cut out and set straight
for az in (-90, 90):
    p, n = on_dome(az, 30, 0.0)
    m = frame(p, n)
    box((0.42, 0.36, 0.08), m, STEEL, 0.06)
    box((0.34, 0.28, 0.1), m @ Matrix.Translation((0, 0.005, 0.012)), FRAME, 0.035)      # the inner lip
    box((0.29, 0.23, 0.1), m @ Matrix.Translation((0, 0.005, 0.02)), DARK, 0.02)        # the recess
    decal(PAINTED + "ecran-2d.png", 0.255, 0.199, m @ Matrix.Translation((0, 0.005, 0.071)), glow=0.15)  # lit softly: at
    # 0.6 the 2D's bright pane burnt to flat cyan (v10, « encore complètement saturé »)
    for k in range(18):  # rivets round the frame
        t = 2 * math.pi * k / 18
        cx, cy = math.cos(t), math.sin(t)
        q = max(abs(cx) / 0.19, abs(cy) / 0.16)  # on a rounded rectangle
        rivet(m @ Vector((cx / q, cy / q, 0.042)), n, 0.01)
    box((0.3, 0.05, 0.07), m @ Matrix.Translation((0, 0.2, 0.01)), STEEL, 0.02)          # the hood

# a broad band of team blue over the back of the dome, parallel to the cyan band (concept 2)
def strip(o, n, c, half):
    """Keep the part of o between the two planes at c +- half along n (a band of a shell)."""
    import bmesh
    bpy.context.view_layer.update()
    bm = bmesh.new()
    bm.from_mesh(o.data)
    inv = o.matrix_world.inverted()
    nl = (inv.to_3x3() @ n).normalized()
    for s in (1, -1):
        g = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=g, plane_co=inv @ (c + n * half * s), plane_no=nl * s, clear_outer=True)
    bm.to_mesh(o.data)
    bm.free()
    return o


n_b = Vector((0, math.cos(math.radians(32)), math.sin(math.radians(32))))  # tilted back
o = ball(R + 0.006, (0, 0, CZ), BLUE, 48, (1, 1, SQ))
strip(o, n_b, Vector((0, 0, CZ)) + n_b * 0.3, 0.08)
upper(o, CZ + 0.05)


def grille(p, n, w, h):
    """A dark vent with steel slats, set into the dome at p facing n."""
    box((w, h, 0.05), frame(p, n), DARK, 0.006)
    for j in range(4):
        box((w * 0.86, 0.012, 0.02), frame(p + n * 0.026, n) @ Matrix.Translation((0, (j - 1.5) * h / 4.5, 0)), STEEL, 0.002)


for az, el in ((-125, -24), (-55, -24), (-18, 34), (162, 34)):  # vents low between the lenses, two high on the flanks
    p, n = on_dome(az, el, -0.01)
    grille(p, n, 0.16, 0.09)

# three cables down the left flank, from the turntable to the belt
for k, az in enumerate((172, 182, 192)):
    pts = [on_dome(az, el, 0.025 + 0.012 * k)[0] for el in (78, 62, 42, 22, 4)]
    pts[0] = Vector((0.1 * math.cos(math.radians(az)), 0.1 * math.sin(math.radians(az)), TOPZ + 0.06))
    for p, q in zip(pts, pts[1:]):
        rod(p, q, 0.014, DARK, 8)
        ball(0.016, q, DARK, 8)

# plates: seams along three latitudes and eight meridians over the top, rivets along the seams
for el in (30,):
    p, _ = on_dome(0, el)
    rr = math.hypot(p.x, p.y)
    ring(rr + 0.002, 0.014, at(0, 0, p.z), FRAME, 64)
    rivet_ring((0, 0, p.z), (0, 0, 1), rr + 0.016, 40, 0.009)
for az in (-30, -150, 60, 120):
    pts = [on_dome(az, el, 0.002)[0] for el in range(2, 78, 6)]
    for p, q in zip(pts, pts[1:]):
        rod(p, q, 0.009, FRAME, 6, 0.0)
        rivet(p, (p - Vector((0, 0, CZ))).normalized(), 0.009)
p, _ = on_dome(0, -30)
ring(math.hypot(p.x, p.y) + 0.004, 0.012, at(0, 0, p.z), FRAME, 64)

# the dome's lower belt: dark steel between the plinth and the lenses, vents all round it
o = ball(R + 0.004, (0, 0, CZ), FRAME, 48, (1, 1, SQ))
z0, z1 = 0.25, on_dome(0, -13)[0].z
strip(o, Vector((0, 0, 1)), Vector((0, 0, (z0 + z1) / 2)), (z1 - z0) / 2)
for az in range(-170, 190, 30):
    if az in (-80, 10, 190):
        continue
    p, n = on_dome(az, -22, 0.0)
    grille(p, n, 0.12, 0.06)

# a hazard stripe under the right lens
for j in range(5):
    p, n = on_dome(-22 + j * 4.2, -24, 0.004)
    box((0.03, 0.06, 0.01), frame(p, n) @ Matrix.Rotation(0.5, 4, "Z"), HAZARD if j % 2 == 0 else DARK, 0.002)

# lenses ringed in cyan, in front and on each side; two orange portholes each side of the front one
for az in (-90, 0, 180):
    p, n = on_dome(az, -4, -0.02)
    cyl(0.16, 0.12, frame(p, n), DARK, 32, 0.012)
    ring(0.13, 0.024, frame(p + n * 0.06, n), CYAN, 40)
    cyl(0.1, 0.02, frame(p + n * 0.055, n), STEEL, 32, 0.004)
    for rr in (0.085, 0.055):  # the lens's mechanism, concentric rings
        ring(rr, 0.008, frame(p + n * 0.068, n), DARK, 32)
    cyl(0.03, 0.03, frame(p + n * 0.07, n), FRAME, 16, 0.004)
for az in (-137, -116, -64, -43):  # orange portholes (the user 19/12: « des hublots, pas des protubérances »): flat glass
    p, n = on_dome(az, 6, 0.0)                                   # sunk in a riveted steel ring flush with the hull
    cyl(0.088, 0.06, frame(p - n * 0.012, n), DARK, 28, 0.006)
    ring(0.074, 0.016, frame(p + n * 0.02, n), FRAME, 32)
    decal(PAINTED + "hublot.png", 0.13, 0.13, frame(p + n * 0.024, n), circle=True)  # its painted glass
    for k in range(8):
        t = 2 * math.pi * k / 8
        u = n.orthogonal().normalized()
        v = n.cross(u)
        rivet(p + n * 0.026 + (u * math.cos(t) + v * math.sin(t)) * 0.074, n, 0.007)


# the plinth (the user 19/12: « plus fidèlement, un peu en biseau »): eight faces leaning in a little, steel bands
# along their foot and top, a narrow steel rim round the dome; on the front, back and side faces a vent under an
# orange light, on the corner faces a broad panel of team blue; steel ribs up the corners, bolted
PH8 = -math.pi / 2 + math.pi / 8
S8 = 0.96
C8, T8 = math.cos(math.pi / 8), math.tan(math.pi / 8)
R0, R1, H = 0.97, 0.9, 0.22  # the faces lean from R0 at the foot to R1 at the top
lathe([(0.0, 0.0), (R0, 0.0), (R1, H), (0.66, H + 0.03), (0.0, H + 0.03)], PLINTH, 8, 0.0, False, (S8, S8), PH8)
for r0, z0, z1 in ((R0 + 0.004, 0.0, 0.035), (R1 + 0.012, H - 0.03, H)):  # steel bands along the foot and the top
    r1 = r0 - (R0 - R1) * (z1 - z0) / H
    lathe([(r0 - 0.03, z0), (r0 + 0.012, z0), (r1 + 0.012, z1), (r1 - 0.03, z1)], FRAME, 8, 0.0, False, (S8, S8), PH8)
lathe([(R1 + 0.01, H - 0.002), (R1 - 0.01, H + 0.025), (0.66, H + 0.045), (0.64, H + 0.03), (0.64, H)], FRAME, 8, 0.0, False, (S8, S8), PH8)
A0, A1 = R0 * S8 * C8, R1 * S8 * C8
for k in range(8):
    a = math.radians(-90 + 45 * k)
    d = Vector((math.cos(a), math.sin(a), 0))
    side = Vector((-d.y, d.x, 0))
    nf = (d * H + Vector((0, 0, A0 - A1))).normalized()       # the face's normal, leaning up
    up = (d * (A1 - A0) + Vector((0, 0, H))).normalized()

    def on_face(t, h, out=0.004):
        """A point on the face: t across (-1..1 of its half width at that height), h up (0..1)."""
        ap = A0 + (A1 - A0) * h
        return d * ap + side * ap * T8 * t + Vector((0, 0, H * h)) + nf * out

    m = lambda t, h, out=0.004: frame(on_face(t, h, out), nf, up)
    if k % 2 == 0:  # a vent under an orange light, framed
        box((0.34, 0.075, 0.01), m(0, 0.4, 0.002), FRAME, 0.003)
        box((0.3, 0.055, 0.016), m(0, 0.4), DARK, 0.004)
        for j in range(3):
            box((0.27, 0.009, 0.016), m(0, 0.4, 0.01) @ Matrix.Translation((0, -0.018 + j * 0.018, 0)), STEEL, 0.002)
        box((0.18, 0.045, 0.01), m(0, 0.72, 0.002), FRAME, 0.003)
        box((0.14, 0.028, 0.016), m(0, 0.72), LAMP, 0.004)
    else:  # a broad panel of team blue in a steel frame
        box((0.46, 0.13, 0.01), m(0, 0.52, 0.002), FRAME, 0.003)
        box((0.42, 0.11, 0.014), m(0, 0.52), BLUE, 0.003)
    for sx in (-1, 1):
        c0, c1 = on_face(sx * 1.0, 0.0, 0.0), on_face(sx * 1.0, 1.0, 0.0)
        rod(c0, c1, 0.024, FRAME, 6)
        for h in (0.25, 0.75):
            rivet(on_face(sx * 0.86, h, 0.006), nf, 0.009)

# on top: a turntable and the crane arm with its claw, traced on concept 2 (the user 19/12: « pince à refaire, en
# suivant précisément l'image 2D dans la structure et les petits détails »). Every point below is a pixel of
# pod-sans-pieds-2.png (1536x1024), cast on the arm's upright plane through the turntable at the framing of the
# board's 3/4 view (ortho 3.125, azimuth -58°, elevation 28°), the 2D shifted to sit its turntable on this one.
_C, _SC, _N, _OFF = Vector((0.0812, 0, 0.8429)), 3.125, 1536, 316
_a, _e = math.radians(-58), math.radians(28)
_F = -Vector((math.cos(_e) * math.cos(_a), math.cos(_e) * math.sin(_a), math.sin(_e)))
_RT = _F.cross(Vector((0, 0, 1))).normalized()
_UP = _RT.cross(_F)
ARM_AZ = math.radians(25)                                        # the arm reaches back and right, as in the 2D
NA = Vector((-math.sin(ARM_AZ), math.cos(ARM_AZ), 0))            # the plane's normal (pivot axes lie along it)
NEAR = NA if NA.dot(_F) < 0 else -NA                             # its side towards the viewer
SHIFT = (10.8, -76.4)                                            # 2D turntable minus this one, in pixels


def T(x, y, dep=0.0):
    """The point drawn at pixel (x, y) of the 2D, on the arm plane moved dep towards the viewer."""
    x, y = x - SHIFT[0], y - SHIFT[1]
    p0 = _C + _RT * ((x / _N - 0.5) * _SC) + _UP * ((0.5 - (y + _OFF) / _N) * _SC)
    o = NEAR * dep
    return p0 + _F * ((o - p0).dot(NA) / _F.dot(NA))


ASTEEL = riveted("acier_bras", STEEL_PLATES, (0.3, 0.27, 0.25), 0.8, metal=0.55, rough=0.45, bare=(0.2, 0.17, 0.14))   # the arm's hardware,
ADARK = riveted("acier_sombre_bras", STEEL_PLATES, (0.22, 0.2, 0.19), 0.6, metal=0.5, bare=(0.16, 0.13, 0.11))       # darker than the pod's
ARM = riveted("bras_pod", STEEL_PLATES, (0.3, 0.16, 0.08), 0.8, metal=0.6, rough=0.45, bare=(0.22, 0.14, 0.09))  # v9's copper-brown, darker (the user: « assombrir encore le bras »)
JAW = riveted("griffe_pod", STEEL_PLATES, (0.4, 0.24, 0.13), 0.8, metal=0.6, rough=0.4, bare=(0.26, 0.17, 0.1))  # lit from behind: a little lighter
ARM_RIVETS = len(RIVETS)  # the arm's rivets take its own dark steel, not the pod's pale one (v12)
CHROME = plain("decal_chrome_pod", (0.9, 0.9, 0.92), metal=1.0, rough=0.15)  # the rods: exported apart, truly chrome


def nut(p, n, r):
    """A hex nut proud of a face, its bolt end in it."""
    cyl(r, r * 0.9, frame(p + n * r * 0.45, n), ASTEEL, 6, 0.002)
    cyl(r * 0.45, r * 1.3, frame(p + n * r * 0.65, n), ADARK, 8, 0.001)


def disc(c, r, depth, mat=ARM, bolts=6, stack=True):
    """A round joint across the arm, as the 2D's: a drum with a raised lip, a dark ring, a stepped steel hub, a big
    hex nut, a ring of nuts on its near face (and the same, plainer, on its far face)."""
    cyl(r, depth, frame(c, NA), mat, 28, 0.012)
    for s in (-1, 1):
        f = NEAR * s
        cyl(r * 1.04, 0.014, frame(c + f * (depth / 2 - 0.005), NA), ADARK, 28, 0.003)  # the lip
        cyl(r * 0.74, 0.02, frame(c + f * (depth / 2 + 0.006), NA), ADARK, 24, 0.004)
        cyl(r * 0.52, 0.02, frame(c + f * (depth / 2 + 0.016), NA), ASTEEL, 24, 0.004)
        if stack:
            cyl(r * 0.36, 0.016, frame(c + f * (depth / 2 + 0.03), NA), ARM, 20, 0.003)
        nut(c + f * (depth / 2 + (0.038 if stack else 0.026)), f, r * 0.2)
        for k in range(bolts):
            a = 2 * math.pi * k / bolts
            u = NA.cross(Vector((0, 0, 1))).normalized()
            d = u * math.cos(a) + Vector((0, 0, 1)) * math.sin(a)
            nut(c + d * r * 0.63 + f * (depth / 2 + 0.016), f, r * 0.075)


def sweep(pts, w, dep, mat, w2=None, dep2=None, sub=4, bevel=0.01, sides=4):
    """A beam along a smooth curve through pts (in the arm plane), tapering to w2 x dep2: of rectangular section
    (sides=4) or round (an ellipse of w by dep)."""
    import bmesh
    w2, dep2 = w if w2 is None else w2, dep if dep2 is None else dep2
    P = [pts[0] * 2 - pts[1]] + list(pts) + [pts[-1] * 2 - pts[-2]]
    curve = []
    for i in range(1, len(P) - 2):  # Catmull-Rom through the traced points
        p0, p1, p2, p3 = P[i - 1:i + 3]
        for j in range(sub + (1 if i == len(P) - 3 else 0)):
            t = j / sub
            curve.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                                + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    corners = ([(-1, -1), (1, -1), (1, 1), (-1, 1)] if sides == 4 else
               [(math.cos(2 * math.pi * j / sides), math.sin(2 * math.pi * j / sides)) for j in range(sides)])
    bm = bmesh.new()
    rings = []
    for k, c in enumerate(curve):
        t = (curve[min(k + 1, len(curve) - 1)] - curve[max(k - 1, 0)]).normalized()
        side = NA.cross(t).normalized()
        f = k / (len(curve) - 1)
        ww, dd = w + (w2 - w) * f, dep + (dep2 - dep) * f
        rings.append([bm.verts.new(c + side * (u * ww / 2) + NA * (v * dd / 2)) for u, v in corners])
    n = len(corners)
    for r0, r1 in zip(rings, rings[1:]):
        for j in range(n):
            bm.faces.new((r0[j], r0[(j + 1) % n], r1[(j + 1) % n], r1[j]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    me = bpy.data.meshes.new("sweep")
    bm.normal_update()
    bm.to_mesh(me)
    o = bpy.data.objects.new("sweep", me)
    bpy.context.collection.objects.link(o)
    return finish(o, mat, bevel if sides == 4 else 0, smooth=True), curve  # smooth: flat facets read as worn edges


def band(p, d, r, w=0.022, mat=ADARK, rivets=0):  # plain collars (« il y en a trop »)
    """A collar round a tube, riveted."""
    cyl(r, w, frame(p, d), mat, 24, 0.004)
    if rivets:
        rivet_ring(p, d, r, rivets, 0.0055)


def tube(p, q, r, mat=ARM, bands=(0.0, 1.0), r2=None):
    """A round arm tube from p to q, collared at the given fractions, a riveted plate strapped along its top."""
    rod(p, q, r, mat, 24, 0.0, r2)
    d = q - p
    rr = r if r2 is None else (r + r2) / 2
    for t in bands:
        band(p + d * t, d, (r if r2 is None else r + (r2 - r) * t) * 1.16)
    top = (NEAR.cross(d).normalized()) * (1 if NEAR.cross(d).z > 0 else -1)
    for s in (top, NEAR, -top):  # plates strapped on, flush: over its top and down its near side
        box((rr * 0.95, 0.012, d.length * 0.62), frame((p + q) / 2 + s * rr * 0.98, d, s), mat, 0.004)
    for t in (0.25, 0.75):  # a rivet at each end of the near plate only
        rivet(p + d * t + NEAR * rr * 1.04, NEAR, 0.0045)


def hose(pts, r=0.016, sub=3):
    """A ribbed hose along a smooth curve through the traced points."""
    _, c = sweep(pts, r * 2, r * 2, ADARK, sub=sub, sides=10)
    L = 0.0
    for p, q in zip(c, c[1:]):
        d = q - p
        while L < d.length:
            cyl(r * 1.18, 0.007, frame(p + d * (L / d.length), d), ADARK, 10, 0.0015)
            L += 0.022
        L -= d.length


def ram(p, q, r, split=0.45):
    """A hydraulic ram from p to q: a dark barrel, a gland, a long chrome rod, an eye on a pin at each end."""
    m = p + (q - p) * split
    rod(p, m, r, ADARK, 16, 0.003)
    band(p + (m - p) * 0.15, q - p, r * 1.15, 0.012, ARM, 0)
    cyl(r * 1.2, 0.02, frame(m, q - p), ASTEEL, 16, 0.003)  # the gland
    rod(m, q, r * 0.62, CHROME, 16, 0.002)
    for e in (p, q):
        cyl(r * 0.95, r * 2.2, frame(e, NA), ARM, 14, 0.003)
        cyl(r * 0.35, r * 2.8, frame(e, NA), ASTEEL, 8, 0.001)


# the turntable: a riveted flange on the dome, tiers stepping in, a housing turning on top
cyl(0.2, 0.08, at(0, 0, TOPZ - 0.01), ARM, 32, 0.012)
rivet_ring((0, 0, TOPZ + 0.031), (0, 0, 1), 0.185, 8, 0.01)
cyl(0.17, 0.05, at(0, 0, TOPZ + 0.055), ADARK, 32, 0.008)
cyl(0.175, 0.012, at(0, 0, TOPZ + 0.034), ASTEEL, 32, 0.003)
cyl(0.15, 0.04, at(0, 0, TOPZ + 0.095), ARM, 32, 0.008)
cyl(0.12, 0.03, at(0, 0, TOPZ + 0.125), ADARK, 28, 0.006)
# the shoulder: a round tube rising from the housing and bending over into the upper arm, sheathed in curved
# riveted plates between collars, its big stacked joint on the side
box((0.17, 0.15, 0.05), frame(T(752, 210), Vector((0, 0, 1)), _RT), ARM, 0.02)
SHP = [T(729, 214), T(729, 172), T(737, 138), T(760, 123), T(792, 120)]
_, sc = sweep(SHP, 0.1, 0.13, ARM, sub=6, sides=20)
_, _ = sweep(SHP[1:4], 0.112, 0.142, ARM, sub=6, sides=20)  # the curved sheath over the bend
for k in (0, 6, 12, 18, len(sc) - 1):  # collars between the sheath's plates
    t = sc[min(k + 1, len(sc) - 1)] - sc[max(k - 1, 0)]
    cyl(0.064, 0.016, frame(sc[k], t, NEAR), ADARK, 24, 0.003)
for k in (9, 15):  # a few rivets down the sheath's near face
    rivet(sc[k] + NEAR * 0.072, NEAR, 0.006)
SH = T(769, 179)
disc(SH, 0.064, 0.17)
# the upper arm: a round tube to a collar, then a bulkier tube with straps; the long chrome ram under it
tube(T(790, 121), T(943, 98), 0.052, bands=(0.05, 0.5, 0.97))
cyl(0.08, 0.03, frame(T(943, 97), T(943, 98) - T(790, 121)), ADARK, 24, 0.006)
tube(T(944, 96), T(1050, 85), 0.064, bands=(0.03, 0.33, 0.66, 0.97))
ram(T(800, 162, 0.055), T(938, 128, 0.055), 0.026, 0.42)
# the elbow, high: a big stacked joint; the forearm plunging down, a round tube then a narrower ribbed one
EL = T(1072, 82)
disc(EL, 0.076, 0.16, bolts=8)
tube(T(1083, 102), T(1133, 181), 0.06, bands=(0.04, 0.4, 0.97))
tube(T(1133, 181), T(1146, 207), 0.048, bands=(0.2, 0.5, 0.8), r2=0.042)
ram(T(1092, 112, 0.05), T(1137, 190, 0.05), 0.014, 0.5)  # a small ram along the forearm
# the wrist: a stacked joint, then the palm in stepped plates, small rams out to the jaws
WR = T(1149, 220)
disc(WR, 0.04, 0.12, ASTEEL, 0)  # the claw plainer (« enlever des boulons sur la pince »)
# the claw symmetric (the user 19/12: « rend la pince symétrique »): its right half traced on the 2D (the bigger,
# more hooked jaw), the left its mirror across the palm's upright axis in the arm plane
CL = T(1150, 250)
HZ = Vector((math.cos(ARM_AZ), math.sin(ARM_AZ), 0))  # the arm plane's horizontal


def mirror(p):
    return p - HZ * (2 * (p - CL).dot(HZ))


for (x, y), (a, b, c) in (((1150, 238), (0.1, 0.1, 0.03)), ((1150, 250), (0.13, 0.115, 0.035)),
                          ((1150, 264), (0.11, 0.125, 0.03)), ((1150, 276), (0.06, 0.13, 0.025))):
    q = T(x, y)
    box((a, b, c), frame(q - HZ * (q - CL).dot(HZ), Vector((0, 0, 1)), NA), ARM if b < 0.12 else ADARK, 0.006)
for f in (lambda p: p, mirror):  # each half: a cheek plate with nuts, a small ram out to the jaw, a short hose
    box((0.035, 0.12, 0.06), frame(f(CL + HZ * 0.053 + Vector((0, 0, -0.008))), Vector((0, 0, 1)), NA), ARM, 0.006)
    ram(f(T(1167, 238, 0.04)), f(T(1182, 280, 0.04)), 0.011, 0.5)
    hose([f(T(1163, 228, -0.04)), f(T(1180, 252, -0.04)), f(T(1180, 274, -0.03))], 0.009)
# the jaws: broad hooked blades curling down and in towards each other, a stacked pivot at the top, grooves and
# rivets down their plates, sharp points
RIGHT = [T(x, y) for x, y in ((1178, 274), (1205, 287), (1222, 312), (1225, 342), (1210, 370), (1186, 389), (1160, 397))]
for pts in (RIGHT, [mirror(p) for p in RIGHT]):
    w0 = 0.066
    _, curve = sweep(pts, w0, 0.07, JAW, 0.008, 0.035, 5, 0.006)
    disc(pts[0], 0.034, 0.11, JAW, 0, False)
    for k in range(2, len(curve) - 6, 5):
        t = curve[k + 2] - curve[k + 1]
        f = (k + 2) / len(curve)
        box((w0 * (1 - 0.8 * f) * 1.06, 0.074 - 0.03 * f, 0.006), frame(curve[k + 2], t, NEAR), ADARK, 0.001)
# hoses, ribbed, as the 2D's: from the turntable up over the shoulder; along the top of the arm, over the elbow and
# down the back of the forearm to the wrist; a second one under the arm to the forearm; slack pairs under the
# upper arm (and short ones from the wrist to each jaw, above)
hose([T(677, 214, -0.06), T(688, 160, -0.06), T(703, 124, -0.05), T(740, 98, -0.04), T(778, 106, -0.03)])
hose([T(1010, 62, -0.02), T(1040, 48, -0.03), T(1075, 34, -0.04),
      T(1104, 44, -0.045), T(1120, 70, -0.05), T(1146, 130, -0.05), T(1160, 172, -0.045), T(1158, 214, -0.035)])
hose([T(800, 190, 0.03), T(830, 206, 0.03), T(865, 203, 0.03), T(898, 170, 0.03), T(912, 150, 0.03)], 0.01)
hose([T(812, 186, -0.02), T(848, 200, -0.02), T(882, 188, -0.02), T(905, 156, -0.02)], 0.01)
for o in RIVETS[ARM_RIVETS:]:
    finish(o, ASTEEL, 0, True)
del RIVETS[ARM_RIVETS:]
# the bake's occlusion felt from close only: at its default reach the dome greyed the whole arm (v6)
if bpy.context.scene.world is None:
    bpy.context.scene.world = bpy.data.worlds.new("monde")
bpy.context.scene.world.light_settings.distance = 0.12

done()
