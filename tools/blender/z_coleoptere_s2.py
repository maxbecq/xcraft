"""The Z Coléoptère S2, « la guêpe à verrière » (point 544, the user 23/12: « Go sur S2 »), after its 2D board
(Xcraft/revues/z/recherches-2312/v10-544/544-v10-S2-guepe-a-verriere.png): a mechanical wasp of rust brown and dirty steel
plates; its whole face a round amber glass in a steel cage, lit from inside; two long clawed arms, two aerials; four wings
of overlapping metal petals on ball joints, a team blue band across each; a tail of nine segments arched over its back,
its gun at the end. No engine.
Drawn in the board's own units (x ahead, y its left, z up: B()), so that a camera at the board's angle lies over it.
Its wings (zaile_<0 front, 1 back>_<l|r>) each turn about their ball joint; its gun is left out of the game's model, the
weapon modules take its place.
Usage: Blender -b --factory-startup -P tools/blender/z_coleoptere_s2.py -- <texture dir> <out dir> [game=<dir>]
"""
import math
import os

_here = os.path.dirname(os.path.abspath(__file__))
_c = open(os.path.join(_here, "z_coleoptere.py")).read()
exec(_c[_c.index("import math"):_c.index("UP = Vector((0, 0, 1))")])  # its kit, its paints and its team blue
MODEL = "coleoptere_s2"
S = 0.25  # game units per unit of the board
PI = math.pi

# the board's brown rust, less red than the hull it comes from, and its darker, dirtier steel
repaint(PAINT, PM + "finale-metal-gris.png", (2.15, 1.28, 0.80), scale=2.2)
repaint(GREYP, PM + "finale-metal-gris.png", (1.30, 1.22, 1.08), scale=2.2)
repaint(DARK, PM + "finale-metal-gris.png", (0.72, 0.68, 0.62), scale=1.6)
repaint(STEELC, PM + "finale-metal-gris.png", (3.3, 3.15, 2.9), scale=1.6)


BLUE.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.022, 0.125, 0.60, 1)   # the board's cobalt


def mottle(m, dark=(0.42, 0.40, 0.38), pale=(1.35, 1.3, 1.22), scale=9.0):
    """The board's dirty sheet metal: broad stains, darker and paler, streaked along the pieces."""
    N, L = m.node_tree.nodes, m.node_tree.links
    p = N["Principled BSDF"]
    src = p.inputs["Base Color"].links[0].from_socket
    co = N.new("ShaderNodeTexCoord")
    nz = N.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value, nz.inputs["Detail"].default_value, nz.inputs["Roughness"].default_value = scale, 7.0, 0.68
    L.new(co.outputs["Object"], nz.inputs["Vector"])
    r = N.new("ShaderNodeValToRGB")
    e = r.color_ramp.elements
    e[0].position, e[0].color = 0.36, (*dark, 1)
    e[1].position, e[1].color = 0.66, (*pale, 1)
    k = e.new(0.5); k.color = (0.95, 0.94, 0.92, 1)
    L.new(nz.outputs["Fac"], r.inputs[0])
    mx = N.new("ShaderNodeMix"); mx.data_type, mx.blend_type = "RGBA", "MULTIPLY"
    mx.inputs["Factor"].default_value = 1.0
    L.new(src, mx.inputs[6]); L.new(r.outputs["Color"], mx.inputs[7]); L.new(mx.outputs[2], p.inputs["Base Color"])


def rusted(m, share=0.60, col=(0.17, 0.068, 0.024), bare=(0.40, 0.36, 0.31)):
    """Real wear on that sheet metal: rust coming through in ragged patches, fine pits, the paint gone to
    pale steel along the edges."""
    N, L = m.node_tree.nodes, m.node_tree.links
    p = N["Principled BSDF"]
    for n in N:                                       # riveted()'s bare edge, made dirty grey by z_coleoptere.py
        if n.type == "MIX" and n.inputs["Factor"].links:
            f = n.inputs["Factor"].links[0].from_node
            if f.type == "MAP_RANGE" and f.inputs["Value"].links and f.inputs["Value"].links[0].from_node.type == "VECT_MATH":
                n.inputs[7].default_value = (*bare, 1)
    co = N.new("ShaderNodeTexCoord")

    def noise(scale, detail, a, b, stretch=(1, 1, 1)):
        mp, nz, mr = N.new("ShaderNodeMapping"), N.new("ShaderNodeTexNoise"), N.new("ShaderNodeMapRange")
        mp.inputs["Scale"].default_value = stretch
        L.new(co.outputs["Object"], mp.inputs["Vector"]); L.new(mp.outputs["Vector"], nz.inputs["Vector"])
        nz.inputs["Scale"].default_value, nz.inputs["Detail"].default_value, nz.inputs["Roughness"].default_value = scale, detail, 0.72
        mr.inputs["From Min"].default_value, mr.inputs["From Max"].default_value = a, b
        L.new(nz.outputs["Fac"], mr.inputs["Value"])
        return mr.outputs["Result"]

    def mix(fac, colour, kind="MIX"):
        mx = N.new("ShaderNodeMix"); mx.data_type, mx.blend_type = "RGBA", kind
        L.new(fac, mx.inputs["Factor"]); L.new(p.inputs["Base Color"].links[0].from_socket, mx.inputs[6])
        mx.inputs[7].default_value = (*colour, 1)
        L.new(mx.outputs[2], p.inputs["Base Color"])
    mix(noise(13, 8, share - 0.05, share + 0.05), col)
    mix(noise(70, 5, 0.58, 0.72), (0.35, 0.33, 0.31), "MULTIPLY")


for m_ in (PAINT, GREYP, DARK, STEELC):
    mottle(m_)
for m_, sh, c_ in ((PAINT, 0.58, (0.17, 0.075, 0.032)), (GREYP, 0.63, (0.115, 0.055, 0.026)), (DARK, 0.66, (0.09, 0.042, 0.02)), (STEELC, 0.70, (0.14, 0.07, 0.035))):
    rusted(m_, sh, c_)

_n, _l = BLUE.node_tree.nodes, BLUE.node_tree.links     # clean, but painted metal, not plastic: its tone barely shifts
_t, _r = _n.new("ShaderNodeTexNoise"), _n.new("ShaderNodeValToRGB")
_c = _n.new("ShaderNodeTexCoord")
_t.inputs["Scale"].default_value, _t.inputs["Detail"].default_value = 7.0, 6.0
_l.new(_c.outputs["Object"], _t.inputs["Vector"])
_r.color_ramp.elements[0].position, _r.color_ramp.elements[0].color = 0.36, (0.014, 0.083, 0.42, 1)
_r.color_ramp.elements[1].position, _r.color_ramp.elements[1].color = 0.62, (0.028, 0.150, 0.68, 1)
_l.new(_t.outputs["Fac"], _r.inputs[0])
_l.new(_r.outputs["Color"], _n["Principled BSDF"].inputs["Base Color"])


def amber():
    """The lit glass: a hot heart, coils of filament round it, dark towards its rim (a plain light, no reflection of its own)."""
    m = bpy.data.materials.new("verriere_coleo")
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    p = N["Principled BSDF"]
    p.inputs["Base Color"].default_value = (0.05, 0.015, 0.003, 1)
    p.inputs["Roughness"].default_value = 0.12
    co, mp = N.new("ShaderNodeTexCoord"), N.new("ShaderNodeMapping")
    c = B(1.52, 0.12, 0.26)
    mp.inputs["Location"].default_value = (-c.x / S, -c.y / S, -c.z / S)
    mp.inputs["Scale"].default_value = (1 / S,) * 3
    L.new(co.outputs["Object"], mp.inputs["Vector"])
    ln = N.new("ShaderNodeVectorMath"); ln.operation = "LENGTH"
    L.new(mp.outputs["Vector"], ln.inputs[0])
    wv = N.new("ShaderNodeTexWave")
    wv.wave_type, wv.rings_direction = "RINGS", "SPHERICAL"
    wv.inputs["Scale"].default_value, wv.inputs["Distortion"].default_value = 3.6, 4.5
    wv.inputs["Detail"].default_value, wv.inputs["Detail Scale"].default_value = 1.2, 0.9
    L.new(mp.outputs["Vector"], wv.inputs["Vector"])
    r = N.new("ShaderNodeValToRGB")
    e = r.color_ramp.elements
    e[0].position, e[0].color = 0.16, (1.0, 0.62, 0.17, 1)
    e[1].position, e[1].color = 0.80, (0.02, 0.005, 0.001, 1)
    for pos, col in ((0.36, (0.85, 0.27, 0.035, 1)), (0.58, (0.28, 0.065, 0.008, 1))):
        k = e.new(pos); k.color = col
    L.new(ln.outputs["Value"], r.inputs[0])
    mr = N.new("ShaderNodeMapRange")
    mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = 0.42, 1.10
    L.new(wv.outputs["Fac"], mr.inputs["Value"])
    L.new(r.outputs["Color"], p.inputs["Emission Color"])
    mu = N.new("ShaderNodeMath"); mu.operation = "MULTIPLY"; mu.inputs[1].default_value = 1.6
    # what stands behind the glass, dark against the light: broad shapes, no two alike
    nz, sh = N.new("ShaderNodeTexNoise"), N.new("ShaderNodeMapRange")
    nz.inputs["Scale"].default_value, nz.inputs["Detail"].default_value = 3.2, 1.5
    L.new(mp.outputs["Vector"], nz.inputs["Vector"])
    sh.inputs["From Min"].default_value, sh.inputs["From Max"].default_value = 0.40, 0.56
    sh.inputs["To Min"].default_value, sh.inputs["To Max"].default_value = 0.28, 1.0
    L.new(nz.outputs["Fac"], sh.inputs["Value"])
    mz = N.new("ShaderNodeMath"); mz.operation = "MULTIPLY"
    L.new(mr.outputs["Result"], mz.inputs[0]); L.new(sh.outputs["Result"], mz.inputs[1])
    L.new(mz.outputs[0], mu.inputs[0])
    L.new(mu.outputs[0], p.inputs["Emission Strength"])
    return m


def B(x, y, z):
    """A point of the board, in the game's axes (its front towards -Y)."""
    return Vector((y * S, -x * S, (z + 1.2) * S))


def V3(p):
    return Vector(p)


def smooth(K, n):
    """n + 1 points of the smooth curve through K."""
    K = [Vector(p) if hasattr(p, "__len__") else Vector((p, 0, 0)) for p in K]
    out = []
    for q in range(n + 1):
        t = q / n * (len(K) - 1)
        i = min(int(t), len(K) - 2)
        f = t - i
        a, b, c, d = K[max(i - 1, 0)], K[i], K[i + 1], K[min(i + 2, len(K) - 1)]
        out.append((2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3) * 0.5)
    return out


def mesh(vs, fs, mat, name, bevel=0.0, smooth_=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(B(*v)) for v in vs], [], fs)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    return finish(o, mat, bevel, smooth_)


def tube(rings, mat, name, ends=True):
    """A closed skin over rings of as many points each."""
    n = len(rings[0])
    fs = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(len(rings) - 1) for j in range(n)]
    if ends:
        fs += [tuple(range(n)), tuple(range((len(rings) - 1) * n, len(rings) * n))]
    return mesh([p for r in rings for p in r], fs, mat, name)


def plate(G, C, mat, name, deep=0.90, bevel=0.0016):
    """An armour plate: the patch G of a hull (a grid of points), as thick as down to `deep` of the way from the axis
    points C (one per row), its edges softened; its neighbours touch it, a hair's groove between them."""
    a, b = len(G), len(G[0])
    vs = [p for r in G for p in r] + [C[i] + (p - C[i]) * deep for i, r in enumerate(G) for p in r]
    q, k = a * b, lambda i, j: i * b + j
    fs = [(k(i, j), k(i, j + 1), k(i + 1, j + 1), k(i + 1, j)) for i in range(a - 1) for j in range(b - 1)]
    fs += [tuple(v + q for v in reversed(f)) for f in fs]
    rim = [k(0, j) for j in range(b)] + [k(i, b - 1) for i in range(1, a)] + [k(a - 1, j) for j in range(b - 2, -1, -1)] + [k(i, 0) for i in range(a - 2, 0, -1)]
    fs += [(u, u + q, v + q, v) for u, v in zip(rim, rim[1:] + rim[:1])]
    return mesh(vs, fs, mat, name, bevel)


def cylr(p, q, r, mat, r2=None, n=20, bevel=0.002):
    """A round bar between two points of the board, radii in the board's units."""
    return rod(B(*p), B(*q), r * S, mat, n, bevel, None if r2 is None else r2 * S)


def sph(p, r, mat, scale=(1, 1, 1), seg=24):
    return ball(r * S, B(*p), mat, seg, (scale[1], scale[0], scale[2]))


def bar(K, r0, r1, mat, n=24, m=10, name="tige"):
    """A round bar along the curve K, tapering from r0 to r1."""
    K = smooth(K, n)
    rings = []
    for i, p in enumerate(K):
        d = (K[min(i + 1, n)] - K[max(i - 1, 0)]).normalized()
        u = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))).normalized()
        v = d.cross(u)
        r = r0 + (r1 - r0) * i / n
        rings.append([p + (u * math.cos(2 * PI * j / m) + v * math.sin(2 * PI * j / m)) * r for j in range(m)])
    tube(rings, mat, name)
    return K


def loop(c, ax, r, w, mat, n=48, m=10, ry=1.0):
    """A hoop of tube radius w and radius r about the axis ax."""
    ax = Vector(ax).normalized()
    u = ax.cross(Vector((0, 1, 0))).normalized()
    v = ax.cross(u)
    c = Vector(c)
    vs, fs = [], []
    for i in range(n):
        d = u * math.cos(2 * PI * i / n) + v * math.sin(2 * PI * i / n)
        for j in range(m):
            t = 2 * PI * j / m
            vs.append(c + d * (r + w * math.cos(t)) + ax * w * math.sin(t))
            fs.append((i * m + j, ((i + 1) % n) * m + j, ((i + 1) % n) * m + (j + 1) % m, i * m + (j + 1) % m))
    return mesh(vs, fs, mat, "cerceau")


MARK = []


def mark():
    """The pieces made since the last mark()."""
    new = [o for o in bpy.data.objects if o not in MARK]
    MARK.extend(new)
    return new


mark()
VERRE = amber()
OWN_GLOWS = {VERRE: ((1.0, 0.45, 0.08), 1.0)}
AMBRE = plain("feux_coleo", (0.3, 0.06, 0.0), glow=2.5)
AMBRE.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (1.0, 0.28, 0.04, 1)
OWN_GLOWS[AMBRE] = ((1.0, 0.28, 0.04), 1.0)

# ---------------------------------------------------------------- the thorax: a barrel of flush plates, its back blue
SECS = ((-0.80, 0.30, -0.20, 0.36), (-0.40, 0.54, -0.36, 0.70), (0.10, 0.66, -0.44, 0.84), (0.60, 0.70, -0.52, 0.86), (1.00, 0.68, -0.52, 0.82))


def body_at(x):
    K = smooth(SECS, 80)
    i = min(range(80), key=lambda k: abs((K4[k][0] + K4[k + 1][0]) / 2 - x))
    a, b = K4[i], K4[i + 1]
    f = max(0.0, min(1.0, (x - a[0]) / (b[0] - a[0])))
    return tuple(u + (v - u) * f for u, v in zip(a, b))


def smooth4(K, n):
    A_ = smooth([k[:3] for k in K], n)
    Z_ = smooth([k[3] for k in K], n)
    return [(p.x, p.y, p.z, q.x) for p, q in zip(A_, Z_)]


K4 = smooth4(SECS, 80)
EXP = 0.88


def on_body(x, a, grow=1.0):
    """The hull at x, a the angle from its top (positive on its left)."""
    _, w, b, t = body_at(x)
    s, c = math.sin(a), math.cos(a)
    return Vector((x, w * grow * math.copysign(abs(s) ** EXP, s), (b + t) / 2 + (t - b) / 2 * grow * math.copysign(abs(c) ** EXP, c)))


def axis(x):
    _, _, b, t = body_at(x)
    return Vector((x, 0, (b + t) / 2))


tube([[on_body(-0.8 + 1.8 * i / 40, 2 * PI * j / 48, 0.955) for j in range(48)] for i in range(41)], DARK, "coque")
RINGS = (-0.80, -0.40, 0.02, 0.42, 0.80)
CUTS = (0.0, 0.50, 1.02, 1.66, 2.40, PI)
GX, GA = 0.003, 0.0045
for i, (x0, x1) in enumerate(zip(RINGS, RINGS[1:])):
    for k, (a0, a1) in enumerate(zip(CUTS, CUTS[1:])):
        mat = (PAINT if (i + k) % 3 == 0 else GREYP if (i + k) % 3 == 1 else PAINT if k == 2 else GREYP)
        if i in (1, 2) and k < 2:
            mat = BLUE
        for sg in (1, -1):
            xs = [x0 + GX + (x1 - x0 - 2 * GX) * u / 8 for u in range(9)]
            bow = [1.0 + 0.012 * math.sin(PI * u / 8) for u in range(9)]
            plate([[on_body(x, sg * (a0 + GA + (a1 - a0 - 2 * GA) * v / 6), g) for v in range(7)] for x, g in zip(xs, bow)], [axis(x) for x in xs], mat, "tole_corps")

# the collar the cage is bolted to: a broad steel ring, a rust one behind it
HX = 1.0
HC = Vector((1.02, 0, 0.14))
R = 0.66


def hoop(x0, x1, r0, r1, mat, n=56, parts=1, name="collier"):
    """A ring of metal about the head's axis, r0 inside, r1 outside, in `parts` pieces."""
    for q in range(parts):
        a0, a1 = 2 * PI * q / parts + (0.012 if parts > 1 else 0), 2 * PI * (q + 1) / parts - (0.012 if parts > 1 else 0)
        k = max(4, n // parts)
        G = []
        for x, r in ((x0, r0), (x0, r1), (x1, r1), (x1, r0)):
            G.append([Vector((x, r * math.sin(a0 + (a1 - a0) * j / k), HC.z + 0.0 + 1.02 * r * math.cos(a0 + (a1 - a0) * j / k))) for j in range(k + 1)])
        m = k + 1
        vs = [p for r_ in G for p in r_]
        fs = [(a * m + j, a * m + j + 1, ((a + 1) % 4) * m + j + 1, ((a + 1) % 4) * m + j) for a in range(4) for j in range(k)]
        if parts > 1:
            fs += [(0, m, 2 * m, 3 * m), (k, m + k, 2 * m + k, 3 * m + k)]
        mesh(vs, fs, mat, name, 0.0035)


hoop(0.80, 1.00, 0.60, 0.745, GREYP, parts=6)
hoop(0.70, 0.80, 0.60, 0.725, PAINT, parts=6)
hoop(1.00, 1.09, 0.60, 0.715, DARK)
for q in range(12):
    a = 2 * PI * (q + 0.5) / 12
    sph((0.90, 0.748 * math.sin(a), HC.z + 0.763 * math.cos(a)), 0.024, STEELC, seg=10)

# ---------------------------------------------------------------- the glass and its cage: a hoop round its middle, six ribs, a hub ring
sph(HC, R * 0.975, VERRE, (0.95, 1.0, 1.02), 48)


def on_glass(u, v, k=1.0):
    """The glass, u from its axis, v round it."""
    return HC + Vector((0.95 * math.cos(u), math.sin(u) * math.sin(v), 1.02 * math.sin(u) * math.cos(v))) * R * k


def strap(K, C, w, t, mat, name="membrure"):
    """A flat bar along K, its broad side facing out of C: w half across, t half deep."""
    rings = []
    for i, p in enumerate(K):
        d = (K[min(i + 1, len(K) - 1)] - K[max(i - 1, 0)]).normalized()
        o = (p - C).normalized()
        s = d.cross(o).normalized()
        rings.append([p + s * a * w + o * b * t for a, b in ((-1, -1), (-1, 0.5), (-0.6, 1), (0.6, 1), (1, 0.5), (1, -1))])
    return tube(rings, mat, name)


for q in range(6):
    v = 2 * PI * (q + 0.5) / 6
    strap([on_glass(0.36 + (1.50 - 0.36) * i / 16, v, 1.02) for i in range(17)], HC, 0.032, 0.026, DARK)
for u, w in ((0.36, 0.036), (1.02, 0.030)):
    K = [on_glass(u, 2 * PI * i / 60, 1.02) for i in range(61)]
    strap(K, HC, w, 0.030, DARK)
for q in range(6):
    sph(on_glass(1.02, 2 * PI * (q + 0.5) / 6, 1.05), 0.036, STEELC, seg=12)

# ---------------------------------------------------------------- the shoulders: a blue hump and its ball joint at each front wing's root, a rust one behind
WINGS = {}
for sg, sd in ((1, "l"), (-1, "r")):
    for k, (c, r, sc, mat) in enumerate((((0.35, sg * 0.46, 0.60), 0.27, (1.35, 0.95, 0.9), BLUE), ((-0.32, sg * 0.42, 0.50), 0.21, (1.35, 0.95, 0.9), PAINT))):
        sph(c, r, mat, sc, 32)
        out = Vector((0, sg * 0.86, 0.12)).normalized()
        root = Vector(((0.30, sg * 0.74, 0.62), (-0.38, sg * 0.62, 0.47))[k])
        j = Vector(c)
        d = (root - j).normalized()
        cylr(j + d * r * 0.62, j + d * r * 1.02, r * 0.66, GREYP, r * 0.60, 28, 0.004)
        cylr(j + d * r * 1.02, j + d * r * 1.10, r * 0.70, DARK, r * 0.66, 28, 0.003)

mark()
# ---------------------------------------------------------------- the wings: petals of sheet metal, stacked, one ball joint for each wing


def petal(K, W, X, cols, name, deep=0.022, n=30):
    """One petal along K (half widths W, its width along X): a thin curved sheet, a raised rib down its middle and two
    lesser ones, its colours in bands (cols: (from, to, paint) along it)."""
    K, W, X = smooth(K, n), [p.x for p in smooth(W, n)], smooth(X, n)
    m = 14
    F_ = []
    for i in range(n + 1):
        d = (K[min(i + 1, n)] - K[max(i - 1, 0)]).normalized()
        x = (X[i] - d * X[i].dot(d)).normalized()
        z = x.cross(d).normalized()
        if z.z < 0:
            z = -z
        F_.append((K[i], x, z, max(W[i], 0.03), d))

    def ring(i, over=0.0):
        p, x, z, w, d = F_[i]
        slant = 0.10 * w * max(0, (i / n - 0.9) / 0.1)   # its tip cut askew, one corner past the other
        top, low = [], []
        for j in range(m + 1):
            s = -1 + 2 * j / m
            bow = 0.10 * w * (1 - s * s)                 # sheet metal pressed into a slight curve
            q = p + x * w * s + z * (bow + over) + d * slant * s * 2.2
            top.append(q + z * deep * (1 - 0.55 * abs(s) ** 4))
            low.append(q - z * deep * 0.6)
        return top + low[::-1]
    for f0, f1, mat in cols:
        i0, i1 = round(f0 * n), round(f1 * n)
        tube([ring(i) for i in range(i0, i1 + 1)], mat, name)
    for s, r, f1 in ((0.0, 0.030, 0.97), (0.48, 0.016, 0.90), (-0.48, 0.016, 0.90)):   # the ribs
        i1 = round(f1 * n)
        K2 = [F_[i][0] + F_[i][1] * F_[i][3] * s + F_[i][2] * (0.10 * F_[i][3] * (1 - s * s) + deep) for i in range(1, i1 + 1)]
        rings = []
        for i, p in enumerate(K2):
            _, x, z, w, d = F_[i + 1]
            q = r * (1 - 0.45 * i / len(K2))
            rings.append([p + x * q * 1.5 * math.cos(2 * PI * j / 8) + z * q * 0.8 * math.sin(2 * PI * j / 8) for j in range(8)])
        band_ = [mat for f0, f2, mat in cols]
        for (f0, f2, mat) in cols:
            a, b = max(0, round(f0 * n) - 1), min(len(rings) - 1, round(f2 * n) - 1)
            if b > a:
                tube(rings[a:b + 1], mat, name + "_nervure")
    for f, s in ((0.93, 0.35),):                         # its bolt, near the tip
        p, x, z, w, d = F_[round(f * n)]
        q = p + x * w * s + z * (0.10 * w * (1 - s * s) + deep)
        cylr(q - z * 0.01, q + z * 0.02, 0.04, STEELC, 0.034, 10, 0.001)


def wing(k, sg, sd, root, L_, n, a0, a1, rz, w, cols):
    root = Vector(root)
    sph(root, 0.15 if k == 0 else 0.13, STEELC, seg=28)
    for q in range(n):
        t = q / (n - 1)
        a = a0 + (a1 - a0) * t
        l = L_ * (1 - 0.13 * t - 0.10 * t * t) * (1 - 0.22 * t)
        u = Vector((-math.sin(a), sg * math.cos(a), 0))
        r = root - Vector((0, 0, 0.075 * q))
        petal([r + u * 0.05, r + u * l * 0.35 + Vector((0, 0, rz * 0.55 - 0.03 * q)), r + u * l * 0.7 + Vector((-0.04 * l, 0, rz * 0.9 - 0.05 * q)),
               r + u * l + Vector((-0.16 * l, 0, rz * 0.85 - 0.07 * q))], (0.06, w, w * 0.96, w * 0.62), [Vector((math.cos(a), sg * math.sin(a), 0.12))] * 4, cols[q], "petale")
    e = Vector((-math.sin(a0), sg * math.cos(a0), 0))
    cylr(root + e * 0.06, root + e * 0.34 + Vector((0, 0, 0.05)), 0.085, GREYP, 0.05, 20, 0.003)   # the arm the petals are bolted to
    WINGS[f"zaile_{k}_{sd}"] = (B(*root), mark())


for sg, sd in ((1, "l"), (-1, "r")):
    RB, GG, RG = [(0, 0.30, PAINT), (0.30, 0.66, BLUE), (0.66, 1, GREYP)], [(0, 1, GREYP)], [(0, 1, PAINT)]
    wing(0, sg, sd, (0.30, sg * 0.76, 0.64), 2.75, 3, 0.0, 0.40, 0.55, 0.36, [RB, GG, RG])
    wing(1, sg, sd, (-0.38, sg * 0.64, 0.48), 1.75, 2, 0.52, 0.86, 0.30, 0.29, [RB, GG])

# ---------------------------------------------------------------- the arms and the aerials
for sg in (1, -1):
    h, k, m, p = Vector((0.80, sg * 0.50, -0.36)), Vector((1.10, sg * 0.86, -0.72)), Vector((1.78, sg * 0.76, -0.76)), Vector((2.22, sg * 0.44, -1.10))
    sph(h, 0.15, DARK)
    cylr(h, k, 0.085, PAINT, 0.075)
    cylr(h + (k - h) * 0.12, h + (k - h) * 0.30, 0.11, STEELC, 0.10)
    sph(k, 0.125, STEELC)
    cylr(k + Vector((0, 0, -0.13)), k + Vector((0, 0, 0.13)), 0.06, DARK)
    cylr(k, m, 0.095, PAINT, 0.085)
    cylr(k + (m - k) * 0.80, k + (m - k) * 0.97, 0.115, GREYP, 0.11)
    cylr(k + (m - k) * 0.40 + Vector((0, 0, 0.07)), k + (m - k) * 0.40 + Vector((0, 0, 0.13)), 0.045, STEELC)
    cylr(k + (m - k) * 0.15 + Vector((0, 0, 0.12)), k + (m - k) * 0.75 + Vector((0, 0, 0.12)), 0.022, STEELC)
    sph(m, 0.095, DARK)
    K = smooth([m, (m + p) / 2 + Vector((0.13, sg * 0.03, 0.05)), p], 14)   # the claw: a blade, its edge under it
    rings = []
    for i, q in enumerate(K):
        d = (K[min(i + 1, 14)] - K[max(i - 1, 0)]).normalized()
        s = d.cross(Vector((0, 0, 1))).normalized()
        o = s.cross(d)
        w = 0.105 * (1 - (i / 14) ** 1.6) + 0.004
        rings.append([q + o * w, q + s * w * 0.55 + o * w * 0.2, q - o * w * 1.1, q - s * w * 0.55 + o * w * 0.2])
    tube(rings, STEELC, "griffe")
    K = bar([(1.0, sg * 0.34, 0.66), (1.3, sg * 0.68, 1.02), (1.8, sg * 1.0, 1.14), (2.35, sg * 1.22, 0.97)], 0.045, 0.024, DARK, 28)
    cylr((0.97, sg * 0.31, 0.62), (1.06, sg * 0.42, 0.76), 0.085, GREYP, 0.06)
    sph(K[15], 0.044, STEELC, seg=12)
    cylr(K[-2], K[-1], 0.05, STEELC, 0.055)
    sph(K[-1] + (K[-1] - K[-2]) * 0.4, 0.045, AMBRE, seg=14)

# ---------------------------------------------------------------- the tail: nine bulging segments over the back, plates flush round each
PATH = [(-0.6, 0, 0.12), (-1.4, 0, 0.14), (-2.1, 0, 0.6), (-2.3, 0, 1.4), (-1.9, 0, 2.15), (-1.05, 0, 2.55), (-0.15, 0, 2.5), (0.5, 0, 2.25)]
RAD = (0.42, 0.42, 0.40, 0.37, 0.34, 0.31, 0.29, 0.27)
NT, NS = 9, 12
TK, TR = smooth(PATH, NT * NS), [p.x for p in smooth(RAD, NT * NS)]


def tail(i, a, k=1.0):
    n = NT * NS
    d = (TK[min(i + 1, n)] - TK[max(i - 1, 0)]).normalized()
    u = Vector((0, 1, 0))
    v = u.cross(d)          # out of the arch on its back... either way: the sections are round
    return TK[i] + (u * math.sin(a) + v * math.cos(a)) * TR[i] * k


tube([[tail(i, 2 * PI * j / 32, 0.86) for j in range(32)] for i in range(NT * NS + 1)], DARK, "queue_ame")
for s in range(NT):
    mat = BLUE if s in (2, 6) else (GREYP if s in (0, 1, 4, 8) else PAINT)
    ids = list(range(s * NS, (s + 1) * NS + 1))
    for q in range(6):
        a0, a1 = 2 * PI * q / 6 + 0.012, 2 * PI * (q + 1) / 6 - 0.012
        m2 = mat if mat is BLUE else (GREYP if (s * 5 + q * 7) % 11 < 4 else mat)
        G, C = [], []
        for e, i in enumerate(ids):
            f = e / NS
            g = 0.93 + 0.12 * math.sin(PI * min(1, max(0, 0.04 + 0.92 * f))) ** 0.6
            c = TK[i]
            if e == 0:
                i_, sh = i, 0.03
            G.append([tail(i, a0 + (a1 - a0) * j / 6, g) for j in range(7)])
            C.append(c)
        for row, c, nb, dirn in ((0, 0, 1, 1), (NS, NS, NS - 1, -1)):   # a hair short of its neighbours
            G[row] = [p + (p2 - p) * 0.03 for p, p2 in zip(G[row], G[nb])]
            C[row] = C[row] + (C[nb] - C[row]) * 0.03
        plate(G, C, m2, "tole_queue", 0.88, 0.0016)

# ---------------------------------------------------------------- the gun at its end: a collar and a ball joint, six barrels and their muzzle plate (left out of the game's model)
E_ = Vector(PATH[-1])
D_ = (TK[-1] - TK[-4]).normalized()
A_ = Vector((1, 0, -0.06)).normalized()
cylr(E_ - D_ * 0.10, E_ + D_ * 0.10, 0.325, GREYP, 0.325, 36, 0.004)
sph(E_ + D_ * 0.09, 0.265, DARK, seg=36)   # the ball the gun turns on: no gap, whichever way it points
mark()
G0 = E_ + D_ * 0.12
cylr(G0, G0 + A_ * 0.42, 0.205, GREYP, 0.20, 32, 0.004)
cylr(G0 + A_ * 0.28, G0 + A_ * 0.47, 0.25, PAINT, 0.25, 32, 0.004)
cylr(G0 + A_ * 0.47, G0 + A_ * 0.51, 0.235, DARK, 0.215, 32, 0.003)
side, upg = Vector((0, 1, 0)), A_.cross(Vector((0, 1, 0)))
for q in range(6):
    a = PI * q / 3
    o = (side * math.sin(a) + upg * math.cos(a)) * 0.125
    cylr(G0 + A_ * 0.45 + o, G0 + A_ * 1.36 + o, 0.052, STEELC, 0.052, 16, 0.001)
    cylr(G0 + A_ * 1.36 + o, G0 + A_ * 1.375 + o, 0.036, NOIR, 0.036, 12, 0.0)
cylr(G0 + A_ * 0.45, G0 + A_ * 1.2, 0.05, DARK)
cylr(G0 + A_ * 0.86, G0 + A_ * 0.92, 0.195, GREYP, 0.195, 28, 0.003)
cylr(G0 + A_ * 1.22, G0 + A_ * 1.34, 0.20, GREYP, 0.20, 28, 0.003)
GUN = mark()

RIG = [(n, piv, None, objs) for n, (piv, objs) in WINGS.items()]
piece_colours(3)
if GAME:  # its weapon modules stand at the tail's end (render/units.ts)
    for o in GUN:
        bpy.data.objects.remove(o, do_unlink=True)
done()
