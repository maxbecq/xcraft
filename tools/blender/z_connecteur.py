"""The Z wire's connector, built by hand after its chosen 2D (the user 20/12: « A », then « génération 3D la plus fidèle
possible en blender »; xcraft-revues/z/blender-1912/retouches-1912/connecteur/maquettes/connecteur-A-fond-blanc.png):
a rusted steel back plate with chamfered corners and four hex bolts, a housing on it with a cyan lamp on its top and a
hazard band, a hinged locking lever striped yellow and black, a copper hex gland, a ribbed rubber boot and a stub of
cable. Wall-mounted: the plate against the wall (y 0), front -Y, its foot on the ground. Not wired into the game.
Usage: Blender -b --factory-startup -P tools/blender/z_connecteur.py -- <texture dir> <out dir> [game=<dir>]
"""
import os

MODEL, BUDGET = "connecteur", 6000
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())
import bmesh

HALO = False
YELLOW = plain("jaune_c", (0.42, 0.17, 0.0), metal=0.0, rough=0.85)
HAZBLK = plain("noir_c", (0.012, 0.012, 0.012), metal=0.2, rough=0.6)
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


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




S = 0.4  # the plate's width in metres; every size below is in plate widths
RUST = riveted("acier_c", STEEL_PLATES, (1.45, 1.3, 1.2), 0.5, metal=0.55, rough=0.5, wear=0.9, bare=(0.75, 0.28, 0.06))
PLATE = riveted("plaque_c", STEEL_PLATES, (1.6, 1.08, 0.8), 0.45, metal=0.55, rough=0.5, wear=1.0, bare=(0.85, 0.35, 0.08))
COPPER = riveted("cuivre_c", COPPER_IMG, (2.0, 0.78, 0.25), 2.0, metal=0.7, rough=0.4, wear=0.5, bare=(0.95, 0.5, 0.22))
RUBBER = plain("gaine_c", (0.16, 0.16, 0.17), metal=0.6, rough=0.42)
LENS = plain("vitre_c", (0.2, 0.22, 0.24), metal=0.6, rough=0.35)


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


def P(x, y, z):
    return Vector((x, y, z)) * S


def prism(poly, y0, y1, mat, bevel=0.006):
    """poly (x, z) in plate widths, extruded from y0 to y1."""
    bm = bmesh.new()
    a = [bm.verts.new(P(x, y0, z)) for x, z in poly]
    b = [bm.verts.new(P(x, y1, z)) for x, z in poly]
    bm.faces.new(a)
    bm.faces.new(b[::-1])
    for i in range(len(poly)):
        j = (i + 1) % len(poly)
        bm.faces.new([a[i], a[j], b[j], b[i]])
    o = mesh_object(bm, "prism", mat, False)
    if bevel:
        mod = o.modifiers.new("b", "BEVEL")
        mod.width, mod.segments, mod.limit_method = bevel, 2, "ANGLE"
    return o


def side(poly, x0, x1, mat, bevel=0.006):
    """poly (y, z) in plate widths, extruded along X from x0 to x1."""
    bm = bmesh.new()
    a = [bm.verts.new(P(x0, y, z)) for y, z in poly]
    b = [bm.verts.new(P(x1, y, z)) for y, z in poly]
    bm.faces.new(a)
    bm.faces.new(b[::-1])
    for i in range(len(poly)):
        j = (i + 1) % len(poly)
        bm.faces.new([a[i], a[j], b[j], b[i]])
    o = mesh_object(bm, "side", mat, False)
    if bevel:
        mod = o.modifiers.new("b", "BEVEL")
        mod.width, mod.segments, mod.limit_method = bevel, 2, "ANGLE"
    return o


def chamfered(w, h, c, cx=0.0, cz=0.0):
    x0, x1, z0, z1 = cx - w / 2, cx + w / 2, cz - h / 2, cz + h / 2
    return [(x0 + c, z0), (x1 - c, z0), (x1, z0 + c), (x1, z1 - c), (x1 - c, z1), (x0 + c, z1), (x0, z1 - c), (x0, z0 + c)]


def hexbolt(x, z, y, r=0.045, mat=None):
    cyl(r * S * 1.25, 0.012 * S, frame(P(x, y - 0.006, z), -Y), mat or RUST, 16, 0.002)       # its washer
    cyl(r * S, 0.06 * S, frame(P(x, y - 0.036, z), -Y), mat or RUST, 6, 0.006, False)          # its hex head


ZC = 0.375                                   # the plate's middle
FRONT = -0.1                                 # the plate's front face
# the back plate, chamfered, rusted, with a bolt in each corner
prism(chamfered(1.0, 0.75, 0.09, 0, ZC), 0.0, FRONT, PLATE, 0.02)
for x in (-0.4, 0.4):
    for z in (ZC - 0.25, ZC + 0.25):
        hexbolt(x, z, FRONT, 0.06, mat=PLATE)

# the housing's upper block: a flat top, then a long slope down to the front carrying the hazard band
TOP, BAND0 = ZC + 0.22, ZC + 0.07
side([(FRONT, TOP), (-0.22, TOP), (-0.38, BAND0), (-0.38, BAND0 - 0.08), (FRONT, BAND0 - 0.08)], -0.32, 0.32, RUST, 0.012)
# the cyan lamp on its top, in a steel frame
box((0.26 * S, 0.075 * S, 0.02 * S), Matrix.Translation(P(0.03, -0.13, TOP + 0.01)), RUST, 0.003)
box((0.2 * S, 0.035 * S, 0.02 * S), Matrix.Translation(P(0.03, -0.13, TOP + 0.016)), CYAN, 0.006)
for x in (-0.085, 0.145):
    rivet(P(x, -0.13, TOP + 0.02), Z, 0.007 * S / 0.4)
# the hazard band on the slope
SL = Vector((0, -0.16, BAND0 - TOP)) * S
hazard(P(0, -0.30, (TOP + BAND0) / 2), X, -SL.normalized(), 0.62 * S, SL.length * 0.75, 0.07 * S)

# the housing's lower block, octagonal seen from the front, the gland coming out of it
LOW = chamfered(0.6, 0.48, 0.12, 0, ZC - 0.17)
prism(LOW, FRONT, -0.4, RUST, 0.012)
for x in (-0.33, 0.33):                       # two small bolts on its flanges
    hexbolt(x, ZC - 0.32, FRONT, 0.032)

# the locking lever: a hinge on the lower block's right, an arm up and across the front, striped on top, to a clasp
# that rises over the band
PX, PZ = 0.33, ZC - 0.13
cyl(0.085 * S, 0.1 * S, frame(P(PX + 0.02, -0.4, PZ), X), RUST, 24, 0.008)
cyl(0.05 * S, 0.12 * S, frame(P(PX + 0.03, -0.4, PZ), X), RUST, 6, 0.004, False)      # the hinge's bolt
ARMZ = BAND0 - 0.02
side([(-0.33, PZ - 0.06), (-0.47, PZ - 0.06), (-0.47, ARMZ + 0.05), (-0.33, ARMZ + 0.05)], PX - 0.05, PX + 0.05, RUST, 0.012)
side([(-0.34, ARMZ - 0.06), (-0.48, ARMZ - 0.06), (-0.48, ARMZ + 0.05), (-0.34, ARMZ + 0.05)], -0.1, PX + 0.05, RUST, 0.012)
hazard(P((PX - 0.05) / 2, -0.41, ARMZ + 0.0505), X, Y, (PX + 0.08) * S, 0.12 * S, 0.06 * S)
side([(-0.36, ARMZ - 0.07), (-0.5, ARMZ - 0.07), (-0.5, ARMZ + 0.12), (-0.4, ARMZ + 0.16), (-0.36, ARMZ + 0.16)],
     -0.2, -0.08, RUST, 0.012)   # the clasp

def sweep(path, r, mat, seg=28):
    """A tube of radius r along path (points in metres), its far end capped flat."""
    bm = bmesh.new()
    rings = []
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        a = t.cross(X).normalized()
        b = t.cross(a)
        rings.append([bm.verts.new(p + (a * math.cos(k * 2 * math.pi / seg) + b * math.sin(k * 2 * math.pi / seg)) * r)
                      for k in range(seg)])
    for u, v in zip(rings, rings[1:]):
        for k in range(seg):
            bm.faces.new([u[k], u[(k + 1) % seg], v[(k + 1) % seg], v[k]])
    bm.faces.new(rings[-1][::-1])
    bm.faces.new(rings[0])
    o = mesh_object(bm, "cable", mat, True)
    return o


# the copper gland: a hex nut on a collar, then the stepped rubber boot and the cable
GX, GZ = -0.02, ZC - 0.2
cyl(0.15 * S, 0.06 * S, frame(P(GX, -0.43, GZ), -Y), RUST, 28, 0.004)
cyl(0.2 * S, 0.15 * S, frame(P(GX, -0.535, GZ), -Y), COPPER, 6, 0.012, False)
y = -0.61
for r in (0.155, 0.14, 0.125):                  # the boot's three steps, each a disc and a thin neck
    cyl(r * S, 0.06 * S, frame(P(GX, y - 0.03, GZ), -Y), RUBBER, 32, 0.008)
    cyl((r - 0.025) * S, 0.02 * S, frame(P(GX, y - 0.07, GZ), -Y), RUBBER, 32, 0.002)
    y -= 0.08
# the cable's stub, bending gently down
path = []
for i in range(13):
    t = i / 12
    ang = t * 0.6
    rr = 0.55
    path.append(P(GX, y - rr * math.sin(ang), GZ - rr * (1 - math.cos(ang))))
sweep(path, 0.1 * S, RUBBER)

done()
