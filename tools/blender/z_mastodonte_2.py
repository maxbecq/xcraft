"""The Z Mastodonte after its board « plaques » (point 545, the user 23/12: « J'aime vraiment bien la 1. »,
Xcraft/revues/z/recherches-2312/v8-545/545-v8-1-plaques.png): an insect of flat, flush plates, rust and grey, one band of
the player's blue, a cyan canopy lit from within, a steel snout with two guns under it, two raised spurs behind, four legs with long
curved claws, two feelers. Its parts are placed off the board itself: U() turns a pixel of the board (2000 wide) and a
distance from the middle into a place on the model, through the camera the board was read with (VIEW).
Usage: Blender -b --factory-startup -P tools/blender/z_mastodonte_2.py -- <texture dir> <out dir> [game=<dir>] [low=1] [forme=1]
forme=1: flat paints only, to judge the shape.
The game's model (public/models/mastodonte-meshy.glb), <out> the game= folder:
  this script with game=<out>, then again with low=1 (its lean shape, in <out>/low/)
  node tools/meshy/plainglb.mjs on both: full-plain.glb, low-plain.glb
  Blender -b -P tools/meshy/rebake.py -- full-plain.glb low-plain.glb body.glb 4096
  magick body-couleur.png -gamma 0.82 -modulate 100,92 body-couleur.png (the game's light is brighter than the render's)
  SIZE=2048 node tools/meshy/swapbody.mjs low-plain.glb body.glb mastodonte-meshy.glb
"""
import math
import os
import random
import sys

MODEL, BUDGET = "mastodonte", 200000
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())
import bmesh

FORM = "forme=1" in sys.argv
HALO, GRADE, PBR = True, None, (0.0, 0.3, 0.55)

# ---------------------------------------------------------------- the board's camera
A, E, P = (math.radians(v) for v in (38, 18, 14))        # turned from the profile, seen from above, nose down
K = 1 / 720                                              # tiles per pixel of the board
O = (1040, 580)                                          # the board's pixel of the model's middle (the band's centre)
HX, HY = -math.cos(A), -math.sin(A) * math.sin(E)        # forward along the ground, on the screen (x right, y up)
FX, FY = HX * math.cos(P), HY * math.cos(P) - math.sin(P) * math.cos(E)
UX, UY = HX * math.sin(P), HY * math.sin(P) + math.cos(P) * math.cos(E)
LX, LY = math.sin(A), -math.cos(A) * math.sin(E)
Z0 = 0.84                                                # the band's centre above the ground plane of the file


def U(px, py, l=0.0):
    """The place shown at this pixel of the board, l pixels left of the model's middle (the side seen)."""
    sx, sy = px - O[0] - l * LX, O[1] - py - l * LY
    d = FX * UY - FY * UX
    f, u = (sx * UY - sy * UX) / d, (FX * sy - FY * sx) / d
    return Vector((l * K, -f * K, u * K + Z0))


# ---------------------------------------------------------------- paints
PT = "../../unites-2012/octopode/texture-peinte/"
BRONZE, COQUE_IMG = PT + "peint-manchon-bronze.png", PT + "peint-net-coque-gris-rouille.png"
GRIS = "../../unites-2012/mastodonte/texture-peinte/finale-metal-gris.png"


def ground_paints(dirt):
    """The ground units' own paints (the user 23/12: « textures plus salies, en reprenant celles générées pour les unités
    au sol »): quadri_paints() with its tiles and its grime, tinted to the board's brick red and neutral grey; a plate is
    one patch of its tile, not cells within it; the metal shines a little where the grime leaves it bare."""
    out = quadri_paints(0, "masto")
    #          tile, tint, chips, roughness from grime to bare paint, metal
    look = ((BRONZE, (1.55, 0.72, 0.95), (0.05, 0.04, 0.035), (0.9, 0.42), 0.15), (COQUE_IMG, (1.15, 1.2, 1.3), (0.2, 0.075, 0.03), (0.9, 0.34), 0.35),
            (GRIS, (0.75, 0.73, 0.72), (0.2, 0.075, 0.03), (0.9, 0.4), 0.35), (GRIS, (2.3, 2.3, 2.4), (0.2, 0.075, 0.03), (0.85, 0.42), 0.4),
            (GRIS, (1.35, 1.6, 2.3), (0.2, 0.075, 0.03), (0.85, 0.25), 0.55), (GRIS, (0.12, 1.0, 8.0), (0.2, 0.075, 0.03), (0.85, 0.4), 0.15))
    for m, (img, tint, chip, rough, metal) in zip(out, look):
        N, L = m.node_tree.nodes, m.node_tree.links
        for n in N:                                               # warm()'s cells: false plates inside ours
            if n.type == "MAP_RANGE" and abs(n.inputs["To Min"].default_value - 0.7) < 1e-4 and abs(n.inputs["To Max"].default_value - 1.3) < 1e-4:
                n.inputs["To Min"].default_value = n.inputs["To Max"].default_value = 1.0
        repaint(m, img, tint)
        dirty(m, dirt, chip)
        b = N["Principled BSDF"]
        bw, r = N.new("ShaderNodeRGBToBW"), N.new("ShaderNodeMapRange")
        L.new(b.inputs["Base Color"].links[0].from_socket, bw.inputs[0])
        L.new(bw.outputs[0], r.inputs["Value"])
        r.inputs["From Min"].default_value, r.inputs["From Max"].default_value = 0.02, 0.14
        r.inputs["To Min"].default_value, r.inputs["To Max"].default_value = rough
        L.new(r.outputs[0], b.inputs["Roughness"])
        b.inputs["Metallic"].default_value, b.inputs["Specular IOR Level"].default_value = metal, 0.5
    return out


if FORM:
    RUST, HULLG, DARK, STEELC, GUN, BLUEP = (plain(n, c, rough=0.85) for n, c in (
        ("rouille", (0.36, 0.075, 0.035)), ("gris", (0.115, 0.108, 0.095)), ("sombre", (0.05, 0.05, 0.055)),
        ("acier", (0.2, 0.2, 0.2)), ("canon", (0.09, 0.1, 0.13)), ("bleu", (0.01, 0.035, 0.42))))
else:
    RUST, HULLG, DARK, STEELC, GUN, BLUEP = ground_paints(1.4 if DIRT is None else DIRT)
NOIR = plain("noir_masto", (0.012, 0.011, 0.01), rough=0.9)
CANOPY = (332 * K, 172 * K, 116 * K)                     # its middle forward of the band, half its length, half its width


def cockpit(name="decal_cockpit", n=512):
    """Cyan glass lit from within (the user 23/12: « cyan, avec une lueur diffuse venant de l'intérieur »): a glow spread
    round the cabin's heart and lost towards the rim, the seat and the panels dark and blurred before it. One picture laid
    from above, so nothing of it depends on the eye: the game shows the same one, kept whole by the kit (decal_); the glass'
    shine is the only thing on top."""
    import numpy as np
    f0, a, b = CANOPY
    y, x = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1               # x to the left side, y forward, 1 at the rim
    x = x / (1 - 0.16 * y)
    r = np.hypot(x, y)
    step = lambda d, soft: 1 / (1 + np.exp(np.clip(d / soft, -40, 40)))   # 1 inside, 0 outside, blurred between
    box = lambda cx, cy, w, h, k: np.hypot(np.maximum(np.abs(x - cx) - w + k, 0), np.maximum(np.abs(y - cy) - h + k, 0)) - k
    cloud = sum(np.sin(x * p + y * q + s) for p, q, s in ((5, 3, 0.4), (-4, 7, 2.1), (9, -5, 4.0), (3, 11, 1.2))) / 4
    glow = np.exp(-(np.hypot(x * 1.05, y - 0.06) / 0.52) ** 2) * (1 + 0.1 * cloud)
    glow = glow * step(r - 0.9, 0.06) + 0.03
    # the farther from the glass, the softer and the paler: floor consoles, then the seat, then the panel under the windscreen
    dark = 1 - 0.55 * step(np.minimum(box(-0.66, 0.0, 0.11, 0.42, 0.06), box(0.66, 0.0, 0.11, 0.42, 0.06)), 0.03)
    dark *= 1 - 0.6 * step(box(0, -0.2, 0.2, 0.17, 0.08), 0.028)
    dark *= 1 - 0.92 * step(np.minimum(box(0, -0.52, 0.27, 0.2, 0.11), box(0, -0.75, 0.12, 0.09, 0.06)), 0.02)
    dash = np.maximum(np.abs(np.hypot(x * 0.9, y + 0.35) - 0.92) - 0.085, np.abs(x) - 0.52)
    dark *= 1 - 0.9 * step(dash, 0.018)
    screens = sum(step(box(cx, cy, w, 0.022, 0.01), 0.008) for cx, cy, w in ((0, 0.56, 0.1), (-0.27, 0.52, 0.06), (0.27, 0.52, 0.06)))
    screens = screens + sum(step(box(sx * 0.66, cy, 0.03, 0.05, 0.01), 0.01) for sx in (-1, 1) for cy in (-0.18, 0.02, 0.2))
    lit = glow * dark + 0.28 * np.clip(screens, 0, 1)
    t = np.clip(lit, 0, 1)[..., None]
    deep, cyan, pale = (np.array(c) for c in ((0.0, 0.07, 0.12), (0.0, 0.55, 0.74), (0.14, 0.88, 1.0)))
    rgb = np.where(t < 0.55, deep + (cyan - deep) * t / 0.55, cyan + (pale - cyan) * (t - 0.55) / 0.45) * (0.25 + 0.75 * t ** 0.7)
    rgb = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * np.maximum(rgb, 1e-9) ** (1 / 2.4) - 0.055)
    img = bpy.data.images.new(name, n, n, alpha=False)
    img.pixels.foreach_set(np.dstack((rgb, np.ones((n, n)))).astype(np.float32).ravel())
    img.pack()
    m = plain(name, (0.0, 0.012, 0.018), rough=0.33)
    N, L, p = m.node_tree.nodes, m.node_tree.links, m.node_tree.nodes["Principled BSDF"]
    tex = N.new("ShaderNodeTexImage")
    tex.image, tex.extension = img, "EXTEND"
    L.new(tex.outputs["Color"], p.inputs["Emission Color"])
    p.inputs["Emission Strength"].default_value = 0.9
    p.inputs["Specular IOR Level"].default_value = 0.3        # a soft sheen of glass, no white blot
    return m


GLASS = cockpit()
CY = plain("cyan_masto", (0.0, 0.05, 0.08), glow=0.9)
CY.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (0.05, 0.85, 1.0, 1)
AMBER = plain("lampe_masto", (0.4, 0.16, 0.01), glow=0.7)
AMBER.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (1.0, 0.5, 0.05, 1)
OWN_GLOWS = {CY: ((0.0, 0.9, 1.0), 0.9), AMBER: ((1.0, 0.5, 0.05), 0.9)}
GUN2 = GUN.copy()                                        # the next segment of a claw: the same steel, a joint between
JOINT = 0.0032                                           # half a joint between two plates
RIG = []
if LOW:                                                  # a rim as the game draws it: 96 triangles, not 320
    def ring(R, r, m, mat, seg=12, scale=(1, 1, 1)):
        bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=12, minor_segments=4)
        return finish(place(bpy.context.object, m), mat, 0, True)
rnd = random.Random(545)


# ---------------------------------------------------------------- flat plates
def add(bm, mats, name):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return o


def plated(rings, paint, name, cuts=None, caps=True):
    """A closed skin over rings of points, each of its faces a flush plate: a hairline joint sunk round it. paint(i, j)
    gives a plate's paint (i along, j round); cuts(i, j) where more joints cross a face (0 to 1 along it)."""
    mats = [NOIR]
    bm = bmesh.new()
    quads = []
    n = len(rings[0])
    for i in range(len(rings) - 1):
        mid = sum((Vector(p) for r in rings[i:i + 2] for p in r), Vector()) / (2 * n)
        for j in range(n):
            k = (j + 1) % n
            a, b, c, d = (Vector(p) for p in (rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j]))
            at_ = [0.0, *(cuts(i, j) if cuts else ()), 1.0]
            for s, (t0, t1) in enumerate(zip(at_, at_[1:])):
                m = paint(i, j, s)
                # one plate goes on over the next ring where its paint does: long runs, no chequer
                shut = (s > 0 or i == 0 or paint(i - 1, j, 0) is not m, True, s < len(at_) - 2 or i == len(rings) - 2 or paint(i + 1, j, 0) is not m, True)
                quads.append(([a.lerp(d, t0), b.lerp(c, t0), b.lerp(c, t1), a.lerp(d, t1)], m, mid, shut))
    if caps:
        for end, near, j in ((0, 1, -1), (-1, -2, -2)):
            quads.append(([Vector(p) for p in rings[end]], paint(0 if j == -1 else len(rings) - 2, j, 0), sum((Vector(p) for p in rings[near]), Vector()) / n, (True,) * n))
    for pts, mat, mid, shut in quads:
        keep = [i for i, p in enumerate(pts) if (p - pts[i - 1]).length > 1e-5]
        q, shut = [pts[i] for i in keep], [shut[i] for i in keep]
        if len(q) < 3:
            continue
        if mat not in mats:
            mats.append(mat)
        lay(bm, q, mats.index(mat), mid, shut)
    return add(bm, mats, name)


def lay(bm, q, slot, mid, shut=None):
    """One plate: its face pulled in by a joint's half width, and the joint's floor round it, just below. shut[i]: a joint along
    the side from q[i] to the next (all of them by default)."""
    shut = list(shut or [True] * len(q))
    c = sum(q, Vector()) / len(q)
    nrm = Vector()
    for i, p in enumerate(q):
        nrm += (p - c).cross(q[(i + 1) % len(q)] - c)
    if nrm.dot(c - mid) < 0:                              # facing out
        q = q[::-1]
        shut = shut[::-1][1:] + shut[::-1][:1]
    own = bm.loops.layers.float_color.get("piece") or bm.loops.layers.float_color.new("piece")
    tint = (rnd.random(), rnd.random(), rnd.random(), 1.0)
    if LOW:
        bm.faces.new([bm.verts.new(p) for p in q]).material_index = slot
        return
    inn = []
    for i, p in enumerate(q):
        u, v = (q[i - 1] - p), (q[(i + 1) % len(q)] - p)
        lu, lv = u.length, v.length
        u, v = u.normalized(), v.normalized()
        s = max(0.25, u.cross(v).length)
        g = min(JOINT / s, 0.3 * min(lu, lv))
        inn.append(bm.verts.new(p + u * (g if shut[i] else 0.0) + v * (g if shut[i - 1] else 0.0)))
    out = [bm.verts.new(p) for p in q]
    f = bm.faces.new(inn)
    f.material_index = slot
    for c_ in f.loops:
        c_[own] = tint
    for i in range(len(q)):
        j = (i + 1) % len(q)
        if shut[i]:
            bm.faces.new((out[i], out[j], inn[j], inn[i])).material_index = 0


def oval(c, w, h, f, n=12, e=2.3, tilt=0.0, phase=0.5):
    """n points round the middle line at f (tiles forward): half width w, half height h about the height c."""
    pts = []
    for k in range(n):
        a = 2 * math.pi * (k + phase) / n
        s, t = math.sin(a), math.cos(a)
        x, z = (math.copysign(abs(v) ** (2 / e), v) for v in (s, t))
        pts.append(Vector((x * w, -f + tilt * z * h, c + z * h)))
    return pts


def twin(objs):
    """The same parts on the other side of the model."""
    out = []
    for o in objs:
        c = o.copy()
        c.data = o.data.copy()
        bpy.context.collection.objects.link(c)
        c.data.transform(o.matrix_world)
        c.matrix_world = Matrix.Identity(4)
        c.data.transform(Matrix.Scale(-1, 4, Xp))
        c.data.flip_normals()
        out.append(c)
    return out


def flip(p):
    return Vector((-p.x, p.y, p.z))


def tube(points, radii, mat, n=8, name="tube"):
    """A tube along points, one radius each; both ends shut."""
    rings = []
    for i, p in enumerate(points):
        d = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        side = d.cross(Zp if abs(d.z) < 0.9 else Xp).normalized()
        up = side.cross(d)
        rings.append([p + (side * math.cos(a) + up * math.sin(a)) * radii[i] for a in (2 * math.pi * k / n for k in range(n))])
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in r] for r in rings]
    for a, b in zip(vs, vs[1:]):
        for k in range(n):
            bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k])).smooth = True
    bm.faces.new(vs[0])
    bm.faces.new(vs[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    o = add(bm, [mat], name)
    o.data.set_sharp_from_angle(angle=0.7)
    return o


def slabs(outline, l0, l1, paint, name, split, chamfer=0.16, lean=0.0):
    """A leg's plated block: its side outline (pixels of the board) at l1, thinner in at l0; split: the plates of its
    face, as lists of outline points (numbers) and inner points (pixels). Its edges chamfered all round."""
    c = [sum(p[k] for p in outline) / len(outline) for k in (0, 1)]
    def shrink(p):
        return (p[0] + (c[0] - p[0]) * chamfer, p[1] + (c[1] - p[1]) * chamfer)
    def at_(p, l):
        # the pixel is the outer face's: at another depth, the same place of the side view
        off = lean * (p[1] - min(o[1] for o in outline))  # further out the lower it is on the board
        q = U(p[0], p[1], l1 + off)
        return Vector(((l + off) * K, q.y, q.z))
    mid_ = l0 + (l1 - l0) * 0.72
    bm, mats = bmesh.new(), [NOIR]
    n = len(outline)
    faces = []
    pt = lambda v: outline[v] if isinstance(v, int) else v
    for i, face_ in enumerate(split):
        poly = [shrink(pt(v)) for v in face_]
        faces.append(([at_(p, l1) for p in poly], paint(i)))
        faces.append(([at_(p, l0) for p in poly], paint(i + 1)))
    for i in range(n):
        j = (i + 1) % n
        a, b = outline[i], outline[j]
        m = paint(i + 2)
        faces.append(([at_(shrink(a), l1), at_(shrink(b), l1), at_(b, mid_), at_(a, mid_)], m))
        faces.append(([at_(a, mid_), at_(b, mid_), at_(shrink(b), l0), at_(shrink(a), l0)], paint(i + 3)))
    mid = sum((p for q, _ in faces for p in q), Vector()) / sum(len(q) for q, _ in faces)
    for q, m in faces:
        if m not in mats:
            mats.append(m)
        lay(bm, q, mats.index(m), mid)
    return add(bm, mats, name)


def claw(pix, l, name):
    """A long curved blade: (x, y, half height) along the board, its back thick, its edge thin; three segments."""
    rings = []
    for k, (x, y, h) in enumerate(pix):
        p = U(x, y, l + 12 * k)                          # opening outwards a little
        t = h * K
        rings.append([p + Vector(v) * t for v in ((0, 0, 1), (0.62, 0, 0.35), (0.5, 0, -0.45), (0, 0, -1), (-0.5, 0, -0.45), (-0.62, 0, 0.35))])
    return plated(rings, lambda i, j, s=0: (GUN, GUN2)[i % 2], name)


# ---------------------------------------------------------------- the hull
def station(f, c, w, h, g=1.0):
    return oval(Z0 + c * K, w * K * g, h * K * g, f * K)


R_, G_ = RUST, HULLG
FRONT = [(588, 50, 72, 70), (485, 38, 166, 139), (335, 18, 236, 190), (170, 5, 263, 208), (34, 0, 270, 214)]
#         strip:  top  1st  2nd  side 4th  5th  belly          (the board's, its long rust runs kept: no chequer)
FRONT_PAINT = [[G_, R_, G_, R_, G_, DARK, DARK], [R_, R_, R_, G_, R_, G_, DARK], [G_, R_, R_, R_, R_, G_, DARK], [G_, G_, R_, G_, R_, R_, DARK]]


def strip(j):
    return 0 if j == 11 else 1 + min(j, 10 - j)


def hull_paint(table):
    return lambda i, j, s=0: DARK if j < 0 else table[i][strip(j)]


front = [station(*r) for r in FRONT]
plated(front, hull_paint(FRONT_PAINT), "coque", lambda i, j: {(1, 2): (0.6,), (3, 1): (0.35,), (2, 3): (0.3,), (2, 4): (0.75,)}.get((i, strip(j)), ()))
REAR = [(-34, 0, 266, 211), (-120, 0, 246, 192), (-215, 4, 196, 148), (-285, 10, 120, 92)]
REAR_PAINT = [[G_, G_, R_, R_, G_, R_, DARK], [R_, G_, G_, R_, R_, DARK, DARK], [G_, DARK, DARK, DARK, DARK, DARK, DARK]]
rear = [station(*r) for r in REAR]
plated(rear, hull_paint(REAR_PAINT), "arriere")
plated([station(40, 0, 270, 214, 1.0), station(34, 0, 270, 214, 1.03), station(-34, 0, 266, 211, 1.03), station(-40, 0, 266, 211, 1.0)],
       lambda i, j, s=0: BLUEP, "bande_bleue", caps=False)

VIEW = Vector((LX, -FX, UX)).cross(Vector((LY, -FY, UY))).normalized()       # towards who looks at the board


def onto(*objs):
    """hit(px, py): the place and the facing of the first of objs shown at this pixel of the board."""
    from mathutils.bvhtree import BVHTree
    vs, fs = [], []
    for o in objs:
        fs += [[i + len(vs) for i in f.vertices] for f in o.data.polygons]
        vs += [v.co.copy() for v in o.data.vertices]
    tree = BVHTree.FromPolygons(vs, fs)

    def hit(px, py):
        q, n, *_ = tree.ray_cast(U(px, py) + VIEW * 4, -VIEW)
        assert q is not None, (px, py)
        return q, n
    return hit


COQUE, ARRIERE = bpy.data.objects["coque"], bpy.data.objects["arriere"]


def slit(hit, a, b, w=0.0045):
    """A thin cyan line between two pixels of the board, flush in a dark groove."""
    (p, n), (q, _) = hit(*a), hit(*b)
    n = n.normalized()
    d = q - p
    m = frame((p + q) / 2 + n * 0.0005, n, d)
    out = []
    for size, mat, z in ((w * 2.1, NOIR, 0.0), (w, CY, 0.001)):
        if LOW and mat is NOIR:
            continue
        o = box((size, d.length + size - w, 0.004), m @ Matrix.Translation((0, 0, z)), mat, 0.0)
        out.append(o)
    return out


# ---------------------------------------------------------------- the canopy
def canopy():
    """The glass laid in the hull: its rim follows the plates, a steel frame round it, narrower at the front."""
    from mathutils.bvhtree import BVHTree
    me = COQUE.data
    tree = BVHTree.FromPolygons([v.co.copy() for v in me.vertices], [list(f.vertices) for f in me.polygons])
    n, rows, (f0, a, b) = 24, 4, CANOPY

    def on(t, g=1.0):
        x, f = b * g * math.sin(t) * (1 - 0.16 * math.cos(t)), f0 + a * g * math.cos(t)
        q = tree.ray_cast(Vector((x, -f, 3)), -Zp)[0]
        return Vector((x, -f, q.z if q else Z0))

    ts = [2 * math.pi * k / n for k in range(n)]
    rim = [on(t) for t in ts]
    rim = [Vector((p.x, p.y, (rim[k - 1].z + 2 * p.z + rim[(k + 1) % n].z) / 4)) for k, p in enumerate(rim)]
    top = tree.ray_cast(Vector((0, -f0, 3)), -Zp)[0] + Zp * 34 * K
    bm = bmesh.new()
    vs = []
    for r in range(rows):
        g = 1 - r / rows
        vs.append([bm.verts.new(Vector((p.x * g, top.y + (p.y - top.y) * g, p.z + 0.004 + (top.z - p.z) * (1 - g * g)))) for p in rim])
    c = bm.verts.new(top)
    for x, y in zip(vs, vs[1:]):
        for k in range(n):
            bm.faces.new((x[k], x[(k + 1) % n], y[(k + 1) % n], y[k])).smooth = True
    for k in range(n):
        bm.faces.new((vs[-1][k], vs[-1][(k + 1) % n], c)).smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for lp in f.loops:
            lp[uv].uv = (0.5 + lp.vert.co.x / b / 2, 0.5 + (-lp.vert.co.y - f0) / a / 2)
    add(bm, [GLASS], "verriere")
    bm = bmesh.new()
    rs = []
    for g, z in ((0.965, 0.002), (0.985, 0.021), (1.07, 0.021), (1.12, 0.004), (1.14, -0.05)):
        rs.append([bm.verts.new(Vector((p.x * g, top.y + (p.y - top.y) * g, min(p.z, on(t, g).z + 0.012) + z))) for p, t in zip(rim, ts)])
    for x, y in zip(rs, rs[1:]):
        for k in range(n):
            bm.faces.new((x[k], x[(k + 1) % n], y[(k + 1) % n], y[k])).smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    add(bm, [STEELC], "cadre").data.set_sharp_from_angle(angle=0.5)


canopy()

# ---------------------------------------------------------------- the snout: a steel ball, its hole, the keel behind it
def turned_f(c, prof, mat, n=16, name="tour"):
    """A turned part about the way forward through c: prof [(forward, radius), ...] in pixels."""
    bm = bmesh.new()
    vs = [[bm.verts.new(c + Vector((r * K * math.cos(a), -f * K, r * K * math.sin(a)))) for a in (2 * math.pi * k / n for k in range(n))] for f, r in prof]
    for x, y in zip(vs, vs[1:]):
        for k in range(n):
            bm.faces.new((x[k], x[(k + 1) % n], y[(k + 1) % n], y[k]))
    bm.faces.new(vs[-1])
    bm.faces.new(vs[0])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return add(bm, [mat], name)


SN = Vector((0, 0, Z0 + 16 * K))
turned_f(SN, [(520, 70), (560, 88), (600, 86), (636, 66), (662, 36), (664, 24), (640, 22)], STEELC, 14, "museau")
turned_f(SN, [(641, 21), (642, 21.5)], NOIR, 14, "bouche")
plated([oval(Z0 + c * K, w * K, h * K, f * K, 8) for f, c, w, h in ((560, -20, 60, 50), (430, -90, 95, 55), (250, -150, 110, 62), (60, -178, 100, 52), (-120, -150, 70, 50))],
       lambda i, j, s=0: DARK if i % 2 else STEELC, "quille")

# ---------------------------------------------------------------- eyes, slits, lamps
hull = onto(COQUE)


def eye():
    p, n = hull(785, 717)
    n = (n + Vector((0.15, -0.25, 0))).normalized()
    out = [cyl(0.068, 0.05, frame(p, n), DARK, 16, 0.0), ring(0.06, 0.011, frame(p + n * 0.025, n), STEELC, 16)]
    m = frame(p + n * 0.028, n, Vector((0, 0.25, 1)))
    return out + [cyl(0.019, 0.014, m @ Matrix.Translation((0, k * 0.034, 0)), mat, 12, 0.0) for k, mat in ((-1, GUN), (0, CY), (1, GUN))]


side = eye()
for a, b in (((930, 630), (998, 603)), ((938, 649), (976, 634)), ((1073, 717), (1119, 699)), ((813, 812), (866, 794))):
    side += slit(hull, a, b)


# ---------------------------------------------------------------- the spurs: each half of the back drawn out and up to a point
def spur():
    path = [(1155, 604, 150, 172, 119), (1240, 584, 160, 134, 106), (1345, 524, 172, 100, 82), (1465, 448, 190, 80, 62), (1590, 344, 203, 44, 36), (1742, 229, 210, 2, 2)]
    pts = [U(x, y, l) for x, y, l, _, _ in path]
    rings = []
    for i, (p, (_, _, _, h, w)) in enumerate(zip(pts, path)):
        d = (pts[min(i + 1, 5)] - pts[max(i - 1, 0)]).normalized()
        up = Xp.cross(d).normalized()
        up = up if up.z > 0 else -up
        out = d.cross(up).normalized()
        out = out if out.x > 0 else -out
        rings.append([p + (out * math.copysign(abs(math.sin(a)) ** 0.85, math.sin(a)) * w + up * math.cos(a) * h) * K for a in (2 * math.pi * (k + 0.5) / 8 for k in range(8))])
    #       faces, from the top round by the outside: 0 top-out, 1 out-high, 2 out-low, 3 low, 4 low-in, 5 in, 6 in-high, 7 top
    table = [[G_, G_, R_, R_, DARK, DARK, R_, G_], [R_, R_, R_, G_, G_, R_, R_, R_], [R_, G_, G_, R_, R_, R_, G_, R_], [G_, R_, R_, R_, R_, G_, R_, R_], [R_, G_, R_, R_, G_, R_, R_, G_]]
    o = plated(rings, lambda i, j, s=0: DARK if j < 0 else table[i][j], "eperon",
               lambda i, j: {(1, 1): (0.3,), (2, 3): (0.6,), (3, 7): (0.45,), (3, 2): (0.7,), (2, 6): (0.5,)}.get((i, j), ()))
    hit = onto(o)
    out = [o]
    for a, b in (((1303, 583), (1345, 559)), ((1394, 506), (1427, 485))):
        out += slit(hit, a, b)
    p, n = hit(1357, 440)
    m = frame(p + n * 0.004, (n + Zp).normalized())
    out += [cyl(0.036, 0.03, m, DARK, 14, 0.0), ring(0.03, 0.008, m @ Matrix.Translation((0, 0, 0.014)), STEELC, 14), cyl(0.017, 0.02, m @ Matrix.Translation((0, 0, 0.012)), AMBER, 10, 0.0)]
    return out


side += spur()


# ---------------------------------------------------------------- the engines, between the spurs: dark, no light in them
def engine():
    c = Vector((78 * K, 230 * K, Z0 - 12 * K))
    return [turned_f(c, [(60, 52), (0, 60), (-70, 56), (-110, 66), (-128, 62), (-120, 50), (-70, 40)], DARK, 14, "tuyere"),
            turned_f(c, [(-82, 41), (-83, 43)], NOIR, 14, "gorge"),
            turned_f(c, [(-10, 63), (-16, 67), (-34, 67), (-40, 62)], STEELC, 14, "collier")]


side += engine()
twin(side)


# ---------------------------------------------------------------- the legs
def joint(px, py, l, r, w):
    p = U(px, py, l)
    out = [cyl(r, w * K, frame(p, Xp), GUN, 16, 0.0)]
    for k in (1, -1):
        q = p + Xp * k * w * K / 2
        out += [ring(r * 0.72, r * 0.2, frame(q, Xp * k), STEELC, 16), cyl(r * 0.3, 0.012, frame(q, Xp * k), DARK, 10, 0.0)]
    return out


def bolt(px, py, l, r):
    m = frame(U(px, py, l), Xp)
    return [cyl(r, 0.016, m, DARK, 16, 0.0), ring(r * 0.72, r * 0.16, m @ Matrix.Translation((0, 0, 0.008)), STEELC, 14), cyl(r * 0.36, 0.02, m, STEELC, 12, 0.0)]


def pick(*names):
    return lambda i: names[i % len(names)]


def rig(name, pivot, parent, objs):
    RIG.append((name + "_l", tuple(pivot), parent and parent + "_l", objs))
    RIG.append((name + "_r", tuple(flip(pivot)), parent and parent + "_r", twin(objs)))


# the back leg: a great flat pod, its shin, its claw
POD = [(908, 935), (918, 862), (1012, 810), (1268, 746), (1350, 738), (1412, 748), (1330, 868), (1238, 962), (1118, 1028), (1012, 1040), (962, 1012)]
T1, T2, T3, T4 = (1125, 884), (1172, 772), (1240, 838), (984, 915)
pod = [slabs(POD, 232, 335, pick(R_, G_, R_, R_, G_, R_, G_), "cuisse_ar",
             [[0, 1, 2, T4], [2, T2, T1, T4], [T2, 3, T3, T1], [3, 4, 5, 6, T3], [T3, 6, 7], [T1, T3, 7, 8], [0, T4, T1, 8, 9, 10]], 0.17)]
pod += bolt(983, 947, 335, 0.047) + bolt(1322, 800, 336, 0.034)
face_ = onto(pod[0])
pod += slit(face_, (1141, 842), (1187, 825))
pod.append(tube([Vector((110 * K, U(1130, 860, 190).y, Z0 - 60 * K)), U(1130, 860, 240)], [0.1, 0.075], DARK, 12, 'hanche'))      # its hip, in the hull
rig("zleg_1", U(1130, 860, 190), None, pod)
SHIN = [(1170, 945), (1225, 868), (1300, 895), (1400, 945), (1432, 985), (1408, 1012), (1322, 1013)]
S1, S2 = (1345, 928), (1322, 968)
shin = [slabs(SHIN, 252, 312, pick(R_, G_, G_, R_, DARK, R_), "tibia_ar", [[1, 2, S1, S2], [2, 3, S1], [0, 1, S2, 6], [S1, 3, 4, S2], [S2, 4, 5, 6]], 0.12)]
shin += joint(1426, 988, 282, 0.042, 74)
shin.append(claw([(1426, 988, 40), (1535, 925, 33), (1625, 855, 25), (1685, 790, 14), (1722, 728, 1)], 282, "griffe_ar"))
rig("zshin_1", U(1255, 960, 282), "zleg_1", shin)

# the front leg: a bent thigh of plates down to its claw
LEG = [(748, 945), (758, 912), (806, 900), (890, 940), (966, 1022), (1014, 1102), (1040, 1160), (1000, 1185), (968, 1165), (862, 1100), (788, 1026)]
V1, V2, V3, V4 = (832, 986), (862, 988), (934, 1062), (820, 1000)
leg = [slabs(LEG, 172, 238, pick(G_, R_, G_, R_, G_, R_, DARK), "cuisse_av",
             [[1, 2, 3, V2, 0], [0, V2, 10], [V2, 3, 4, V3], [10, V2, V3, 9], [V3, 4, 5], [9, V3, 5, 8], [8, 5, 6, 7]], 0.14, 0.2)]
face_ = onto(leg[0])
leg += slit(face_, (838, 1048), (859, 1071))
leg.append(tube([Vector((90 * K, U(812, 938, 170).y, Z0 - 70 * K)), U(812, 938, 185)], [0.085, 0.06], DARK, 12, 'hanche'))
rig("zleg_0", U(812, 938, 170), None, leg)
cl = joint(1032, 1165, 258, 0.042, 74)
cl.append(claw([(1032, 1165, 42), (1140, 1172, 36), (1275, 1160, 29), (1390, 1125, 17), (1490, 1075, 1)], 258, "griffe_av"))
rig("zshin_0", U(1032, 1165, 258), "zleg_0", cl)

# ---------------------------------------------------------------- the two guns under the snout
g0, g1 = U(745, 915, 75), U(410, 1012, 75)
def along(t):
    return g0.lerp(g1, t)
gun = [tube([along(t) for t in (0, 0.42, 0.44, 0.58, 0.6)], [r * K for r in (27, 27, 23, 23, 15)], STEELC, 10, "berceau"),
       tube([along(t) for t in (0.55, 0.8)], [15 * K] * 2, GUN, 10, "canon"),
       tube([along(t) for t in (0.79, 0.81, 0.99, 1.0)], [r * K for r in (20, 27, 27, 24)], GUN, 12, "bouche_canon"),
       tube([along(1.0), along(1.003)], [15 * K] * 2, NOIR, 12, "ame")]
rig("zcanon", g0, None, gun)


# ---------------------------------------------------------------- the feelers
def feeler(name):
    """At rest the two are alike: the board's raised one, on both sides."""
    from mathutils.bvhtree import BVHTree
    p = [flip(U(*a)) for a in RAISED]
    root = BVHTree.FromPolygons([v.co.copy() for v in COQUE.data.vertices], [list(f.vertices) for f in COQUE.data.polygons]).find_nearest(p[0])[0]
    out = [tube([root.lerp(p[0], -0.3), p[0]], [0.036, 0.03], STEELC, 10, "pied"), tube([p[0], p[1]], [0.03, 0.024], STEELC, 10, "embase"), tube([p[1], p[2]], [0.026, 0.026], RUST, 10, "manchon"),
           tube([p[2], p[3]], [0.018, 0.012], GUN, 8, "antenne"), tube([p[3], p[4]], [0.012, 0.011], GUN, 8, "antenne"),
           tube([p[4], p[4].lerp(p[5], 0.25)], [0.016, 0.014], GUN, 8, "bague"), tube([p[4].lerp(p[5], 0.2), p[5], p[6]], [0.009, 0.008, 0.007], GUN, 6, "fouet"),
           cyl(0.02, 0.05, frame(p[3], Xp), STEELC, 10, 0.0),
           tube([p[6], p[6].lerp(p[7], 0.12), p[6].lerp(p[7], 0.88), p[7]], [0.008, 0.014, 0.014, 0.006], CY, 8, "bout")]
    rig(name, p[0], None, out)


RAISED = [(530, 672, -128), (505, 650, -134), (458, 575, -146), (376, 453, -165), (288, 424, -190), (205, 408, -215), (118, 409, -235), (74, 406, -245)]
feeler("zantenne")

piece_colours()                                          # the parts that are not plates: one patch each
if GAME:
    # its weapon module takes the two guns' place, as on the other flyers (the user 22/12; render/units.ts NOSE_MOUNTS);
    # nothing of it moves yet: one body, one draw
    for o in [o for node, _, _, objs in RIG if node.startswith("zcanon") for o in objs]:
        bpy.data.objects.remove(o, do_unlink=True)
    RIG.clear()
done()
