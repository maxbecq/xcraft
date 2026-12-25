"""The Z Espion built by hand in Blender (backlog 170, the user 25/12: « soit on les fait tous, soit on les enlève du
backlog »), the same as the TRELLIS model it takes the place of: its outline and its pose, measured on that
model's front, side and top views (its sketch: Xcraft/sources-3d/2d/zespion-meshy/espion-1.jpg). An egg of orange and
steel plates, one red eye in a dark ring, two aerials with a cyan lamp, three orange fins (left, right, ahead), a dark
machinery belly with four pods, a tapered steel tail. The old model was cut in two by an open slit: here a joint.
For the game (game=<dir>, then the same with low=1): the full model with its own paints (<dir>/zespion-plein.blend), and a
lean one those paints are baked onto (tools/blender/z_espion.sh). One mesh, one material: its lamps are painted.
Usage: Blender -b --factory-startup -P tools/blender/z_espion.py -- <texture dir> <out dir> [game=<dir> [low=1]] [sombre=1]
Its plates and fins are in the rust of the other Z flyers and its two side panels in the player's colour (the user, 25/12:
« Ok pour la couleur joueur. Est-ce possible d'avoir une couleur rouille cohérente avec les autres unités aériennes Z ? »);
sombre=1: the dark panels of the old model.
"""
import math
import os
import sys

MODEL, BUDGET = "zespion", 200000
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())
HALO, GRADE, PBR = False, None, (0.0, 0.0, 0.85)
TEAM = "sombre=1" not in sys.argv
PI = math.pi
random.seed(11)


def lin(*c):
    return tuple(v / 255 / 12.92 if v <= 10 else ((v / 255 + 0.055) / 1.055) ** 2.4 for v in c)


def paint(name, base, spot, share=0.62, edge=(150, 147, 143), wear=0.8, tone=0.28, crease=0.75, shine=0.0, dirt=1.0):
    """Painted metal at the scale of this small unit: a broad uneven tone, ragged worn patches of `spot`, fine dirt, bare
    metal along the edges, darker creases. Colours as the texture shows them (0-255). dirt=0, share=1, wear=0: clean to its edges."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    p, co = N["Principled BSDF"], N.new("ShaderNodeTexCoord")

    def noise(scale, detail, lo, hi, a=0.0, b=1.0, stretch=(1, 1, 1)):
        mp, n, r = N.new("ShaderNodeMapping"), N.new("ShaderNodeTexNoise"), N.new("ShaderNodeMapRange")
        mp.inputs["Scale"].default_value = stretch
        L.new(co.outputs["Object"], mp.inputs["Vector"])
        L.new(mp.outputs["Vector"], n.inputs["Vector"])
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Roughness"].default_value = scale, detail, 0.68
        for k, v in zip(("From Min", "From Max", "To Min", "To Max"), (lo, hi, a, b)):
            r.inputs[k].default_value = v
        L.new(n.outputs["Fac"], r.inputs["Value"])
        return r.outputs["Result"]

    def mix(col, fac, other, kind="MIX"):
        x = N.new("ShaderNodeMix")
        x.data_type, x.blend_type = "RGBA", kind
        if hasattr(fac, "links"):
            L.new(fac, x.inputs["Factor"])
        else:
            x.inputs["Factor"].default_value = fac
        for i, v in ((6, col), (7, other)):
            if hasattr(v, "links"):
                L.new(v, x.inputs[i])
            else:
                x.inputs[i].default_value = (*v, 1)
        return x.outputs[2]
    c = mix(lin(*base), 1.0, noise(16, 4, 0.3, 0.7, 1 - tone, 1 + tone), "MULTIPLY")
    c = mix(c, noise(22, 10, share - 0.05, share + 0.05), lin(*spot))
    c = mix(c, noise(60, 6, 0.62, 0.74, 0, 0.7 * dirt, (1, 1, 0.16)), tuple(v * 0.35 for v in lin(*spot)))   # runs of dirt
    c = mix(c, noise(230, 4, 0.6, 0.75, 0, 0.45 * dirt), tuple(v * 0.3 for v in lin(*base)))                   # fine pits
    bev, geo, dot, ed = (N.new(t) for t in ("ShaderNodeBevel", "ShaderNodeNewGeometry", "ShaderNodeVectorMath", "ShaderNodeMapRange"))
    bev.samples, bev.inputs["Radius"].default_value = 6, 0.0022
    dot.operation = "DOT_PRODUCT"
    L.new(bev.outputs["Normal"], dot.inputs[0])
    L.new(geo.outputs["Normal"], dot.inputs[1])
    for k, v in zip(("From Min", "From Max", "To Min", "To Max"), (0.93, 0.99, wear, 0.0)):
        ed.inputs[k].default_value = v
    L.new(dot.outputs["Value"], ed.inputs["Value"])
    wide, wd, wr = N.new("ShaderNodeBevel"), N.new("ShaderNodeVectorMath"), N.new("ShaderNodeMapRange")   # grime along the plates' edges
    wide.samples, wide.inputs["Radius"].default_value, wd.operation = 6, 0.008, "DOT_PRODUCT"
    L.new(wide.outputs["Normal"], wd.inputs[0])
    L.new(geo.outputs["Normal"], wd.inputs[1])
    for k, v in zip(("From Min", "From Max", "To Min", "To Max"), (0.88, 0.995, 1 - 0.58 * dirt, 1.0)):
        wr.inputs[k].default_value = v
    L.new(wd.outputs["Value"], wr.inputs["Value"])
    c = mix(c, 1.0, wr.outputs["Result"], "MULTIPLY")
    c = mix(c, ed.outputs["Result"], lin(*edge))
    xyz, sky = N.new("ShaderNodeSeparateXYZ"), N.new("ShaderNodeMapRange")                                # light from above, painted
    L.new(geo.outputs["Normal"], xyz.inputs[0])
    for k, v in zip(("From Min", "From Max", "To Min", "To Max"), (-1, 1, 0.55, 1.08 if shine else 1.25)):
        sky.inputs[k].default_value = v
    L.new(xyz.outputs["Z"], sky.inputs["Value"])
    c = mix(c, 1.0, sky.outputs["Result"], "MULTIPLY")
    ao, ar = N.new("ShaderNodeAmbientOcclusion"), N.new("ShaderNodeMapRange")
    ao.samples, ao.inputs["Distance"].default_value = 8, 0.02
    for k, v in zip(("From Min", "From Max", "To Min", "To Max"), (0.25, 0.9, 1 - crease, 1.0)):
        ar.inputs[k].default_value = v
    L.new(ao.outputs["AO"], ar.inputs["Value"])
    c = mix(c, 1.0, ar.outputs["Result"], "MULTIPLY")
    if shine:                                           # glints painted in: where the skin turns to the sky, in broken streaks
        ax, vec, up_, pw = N.new("ShaderNodeMath"), N.new("ShaderNodeCombineXYZ"), N.new("ShaderNodeVectorMath"), N.new("ShaderNodeMapRange")
        ax.operation, up_.operation = "ABSOLUTE", "DOT_PRODUCT"
        L.new(xyz.outputs["X"], ax.inputs[0])
        for src, k in ((ax.outputs[0], "X"), (xyz.outputs["Y"], "Y"), (xyz.outputs["Z"], "Z")):
            L.new(src, vec.inputs[k])
        L.new(vec.outputs[0], up_.inputs[0])
        up_.inputs[1].default_value = (0.42, -0.30, 0.857)
        for k, v in zip(("From Min", "From Max", "To Min", "To Max"), (0.84, 0.99, 0.0, shine)):
            pw.inputs[k].default_value = v
        L.new(up_.outputs["Value"], pw.inputs["Value"])
        both = N.new("ShaderNodeMath")
        both.operation = "MULTIPLY"
        L.new(pw.outputs["Result"], both.inputs[0])
        L.new(noise(26, 5, 0.42, 0.62, 0, 1, (1, 0.3, 1)), both.inputs[1])
        c = mix(c, both.outputs[0], tuple(min(1, v * 2.1 + 0.02) for v in lin(*base)))
    L.new(c, p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = 0.7
    return m


# the rust measured on the Barge, the Drone de combat and the Coléoptère: hue 16-22, saturation 0.25, value 0.40-0.46
RUST = paint("rouille_espion", (126, 101, 90), (84, 68, 60), 0.56, (158, 138, 124), 0.7, 0.34, 0.75, 0.55)
STEEL_P = paint("acier_espion", (120, 119, 119), (74, 69, 66), 0.58, (156, 155, 154), 0.7, shine=0.5)
MID = paint("moyen_espion", (72, 71, 73), (46, 43, 42), 0.58, (126, 125, 125), 0.6)
DARK_P = paint("sombre_espion", (43, 42, 44), (32, 30, 30), 0.6, (92, 91, 91), 0.6)
# the player's panels, their dark frame and the brow's grille clean and straight (the user 25/12: « Le panneau couleur
# joueur a des bords hésitants », « Rendre plus nette la texture de cette grille d'aération »)
FRAME = paint("cadre_espion", (50, 49, 52), (46, 43, 42), 1.0, wear=0.0, tone=0.12, dirt=0.25)
PANEL = paint("panneau_espion", (30, 70, 205), (20, 48, 150), 1.0, wear=0.0, tone=0.06, crease=0.0, dirt=0.0) if TEAM else \
    paint("panneau_espion", (40, 36, 47), (26, 22, 34), 0.58, (82, 80, 86))
SLATS = paint("lames_espion", (128, 126, 140), (70, 68, 82), 1.0, wear=0.0, tone=0.06, crease=0.0, dirt=0.0)
HOLE = plain("noir_espion", lin(14, 13, 14), rough=0.9)
CYAN_P = plain("cyan_espion", lin(48, 98, 103), rough=0.4)


def lens(name, c, n, r, stops, crisp=False):
    """A painted round lens: colour by the distance to its axis, over r, with one bright glint up and to a side.
    crisp: a small glint with a clean edge."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    g = N.new("ShaderNodeNewGeometry")

    def far(q, reach):
        d, x = N.new("ShaderNodeVectorMath"), N.new("ShaderNodeMath")
        d.operation, x.operation = "DISTANCE", "DIVIDE"
        L.new(g.outputs["Position"], d.inputs[0])
        d.inputs[1].default_value = q
        L.new(d.outputs["Value"], x.inputs[0])
        x.inputs[1].default_value = reach
        return x.outputs[0]
    ramp, shine, mx = N.new("ShaderNodeValToRGB"), N.new("ShaderNodeValToRGB"), N.new("ShaderNodeMix")
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = stops[0][0], (*lin(*stops[0][1]), 1)
    e[1].position, e[1].color = stops[-1][0], (*lin(*stops[-1][1]), 1)
    for at, col in stops[1:-1]:
        e.new(at).color = (*lin(*col), 1)
    L.new(far(c, r), ramp.inputs[0])
    up = n.cross(Vector((1, 0, 0))).normalized()
    up = up if up.z > 0 else -up
    L.new(far(c + up * r * 0.45 - Vector((r * 0.38, 0, 0)), r * (0.2 if crisp else 0.42)), shine.inputs[0])
    if crisp:
        shine.color_ramp.elements[0].position = 0.8
    shine.color_ramp.elements[0].color, shine.color_ramp.elements[1].color = (0.8, 0.8, 0.8, 1), (0, 0, 0, 1)
    mx.data_type = "RGBA"
    L.new(shine.outputs[0], mx.inputs["Factor"])
    L.new(ramp.outputs[0], mx.inputs[6])
    mx.inputs[7].default_value = (*lin(*stops[0][2]), 1)
    L.new(mx.outputs[2], N["Principled BSDF"].inputs["Base Color"])
    N["Principled BSDF"].inputs["Roughness"].default_value = 0.3
    return m


def few(n):
    """Sides of a round: fewer on the lean model."""
    return max(6, round(n * 0.4)) if LOW else n


# ---------------------------------------------------------------- the egg: a half ring at each y, (y, half width, top)
EGG = [(-0.1315, 0.012, 0.178), (-0.127, 0.040, 0.203), (-0.115, 0.062, 0.220), (-0.095, 0.080, 0.240), (-0.070, 0.099, 0.260),
       (-0.046, 0.113, 0.273), (-0.020, 0.122, 0.281), (0.006, 0.126, 0.286), (0.035, 0.127, 0.290), (0.067, 0.125, 0.289),
       (0.095, 0.120, 0.277), (0.1235, 0.113, 0.256), (0.145, 0.100, 0.228), (0.158, 0.084, 0.205)]
ZC = 0.160


def at(tab, y):
    """The egg's half width and top at y, eased between its rings."""
    y = min(max(y, tab[0][0]), tab[-1][0])
    i = next(i for i in range(len(tab) - 1) if y <= tab[i + 1][0])
    a, b = tab[i], tab[i + 1]
    z, d = tab[max(i - 1, 0)], tab[min(i + 2, len(tab) - 1)]
    k, h = (y - a[0]) / (b[0] - a[0]), b[0] - a[0]
    out = []
    for c in (1, 2):
        ma = (b[c] - z[c]) / (b[0] - z[0]) * h
        mb = (d[c] - a[c]) / (d[0] - a[0]) * h
        out.append((2 * k**3 - 3 * k**2 + 1) * a[c] + (k**3 - 2 * k**2 + k) * ma + (3 * k**2 - 2 * k**3) * b[c] + (k**3 - k**2) * mb)
    return out


def egg(a, y, out=0.0):
    """The point of the egg at angle a (degrees from +X, 90 its top) and y; out: pushed outwards."""
    w, t = at(EGG, y)
    a = math.radians(a)
    c, s = math.cos(a), math.sin(a)
    h = (t - ZC) if s >= 0 else 0.075
    p = Vector((w * c, y, ZC + h * s))
    n = Vector((c / max(w, 0.02), 0, s / max(h, 0.02))).normalized()
    if out:
        e = 0.004
        (w1, t1), (w2, t2) = at(EGG, y - e), at(EGG, y + e)
        slope = ((w2 - w1) * abs(c) + (t2 - t1) * max(s, 0)) / (2 * e)
        n = Vector((n.x, -slope, n.z)).normalized()
    return p + n * out


def sheet(pts, mat, t=0.0, bevel=0.0, smooth=True, name="tole", closed=False):
    """A skin over a grid of points (rows of points), thickened t inwards."""
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in row] for row in pts]
    n = len(vs[0])
    for r0, r1 in zip(vs, vs[1:]):
        for j in range(n if closed else n - 1):
            bm.faces.new((r0[j], r0[(j + 1) % n], r1[(j + 1) % n], r1[j]))
    if closed:
        bm.faces.new(vs[0][::-1])
        bm.faces.new(vs[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    if not closed:                                      # an open skin: its out side is not known
        mid = sum((v.co for v in me.vertices), Vector()) / len(me.vertices)
        if sum((f.center - Vector((0, 0.01, 0.14))).dot(f.normal) for f in me.polygons) < 0:
            me.flip_normals()
    if t:
        s = o.modifiers.new("s", "SOLIDIFY")
        s.thickness, s.offset = t, -1.0
    return finish(o, mat, bevel, smooth)


def plaque(a0, a1, y0, y1, mat, out=0.006, both=True):
    """An armour plate of the egg between two angles and two y; both: its twin on the other side."""
    na, ny = max(3, round(abs(a1 - a0) / 6)), max(3, round(abs(y1 - y0) / 0.007))
    for sg in ((1, -1) if both else (1,)):
        g = [[egg(a0 + (a1 - a0) * j / na, y0 + (y1 - y0) * i / ny, out) for j in range(na + 1)] for i in range(ny + 1)]
        g = [[Vector((p.x * sg, p.y, p.z)) for p in r] for r in g]
        sheet(g, mat, 0.006, 0.0009)
        if (abs(a1 - a0) > 12) and abs(y1 - y0) > 0.03:                                       # its rivets
            for fa in (0.12, 0.88):
                k = max(2, round(abs(y1 - y0) / 0.026))
                for i in range(k):
                    p = egg(a0 + (a1 - a0) * fa, y0 + (y1 - y0) * (i + 0.5) / k, out)
                    ball(0.0021, (p.x * sg, p.y, p.z), mat, 8)


if LOW:
    ys = [-0.1315, -0.115, -0.085, -0.046, 0.0, 0.045, 0.09, 0.125, 0.158]
    hull = [[egg(a, y, 0.006) for a in range(-40, 221, 20)] for y in ys]
    sheet(hull, STEEL_P, closed=True)
    # skins of their own over the player's panels and the grille: z_espion.sh gives them more texels, so their edges are
    # straight. Clear of the hull, their rim sloping gently into it (no sky seen under it) well outside the panel's frame:
    # nearer, or steeper, the slope's own texels caught the blue
    def lame(a0, a1, y0, y1, sg=1):
        ks = (0, 0.1, 0.35, 0.65, 0.9, 1)
        g = [[egg(a0 + (a1 - a0) * j, y0 + (y1 - y0) * i, 0.004 if {i, j} & {0, 1} else 0.009) for j in ks] for i in ks]
        sheet([[Vector((p.x * sg, p.y, p.z)) for p in r] for r in g], MID)
    for sg in (1, -1):
        lame(3, 50, -0.063, 0.005, sg)
    lame(76, 104, -0.083, -0.005)
else:
    sheet([[egg(a, y, 0.0005) for a in range(-40, 221, 10)] for y in (-0.13, -0.11, -0.08, -0.05, -0.02, 0.0, 0.03, 0.06, 0.09, 0.12, 0.145, 0.156)], DARK_P, closed=True)
    # ahead of the joint
    plaque(72, 108, -0.100, -0.003, STEEL_P, 0.0075, False)
    plaque(80, 100, -0.076, -0.010, HOLE, 0.0078, False)
    for k in range(7):                                  # the grille on the brow: straight slats over the dark
        y = -0.0735 + k * 0.0089
        plaque(81, 99, y, y + 0.0054, SLATS, 0.0095, False)
    for x in (79, 101):
        plaque(x - 1, x + 1, -0.078, -0.008, FRAME, 0.0105, False)
    plaque(47, 70, -0.088, -0.003, RUST)
    plaque(-34, 45, -0.124, -0.057, RUST)
    plaque(47, 88, -0.124, -0.102, RUST, 0.005)
    plaque(-34, 6, -0.055, -0.003, MID)

    def ahead(x, z, out):                                    # the egg's skin ahead at x, z, pushed out as the plates are
        y = -0.1315
        while y < 0:
            w, t = at(EGG, y)
            if (x / w) ** 2 + ((z - ZC) / (t - ZC if z > ZC else 0.075)) ** 2 <= 1:
                break
            y += 0.0005
        return Vector((x, y - out, z))
    sheet([[ahead(w * (i / 8 - 1), z, o) for i in range(17)] for z, w, o in ((0.108, 0.032, 0.002), (0.114, 0.040, 0.006), (0.122, 0.046, 0.0075), (0.130, 0.050, 0.0075), (0.138, 0.050, 0.0075), (0.148, 0.050, 0.0075), (0.160, 0.050, 0.0075))], RUST, 0.006, 0.0009)
    # the player's panel and its dark frame: one plate, its faces of two paints, so no joint or step frays the blue's edges
    for sg in (1, -1):
        g = [[egg(a, y, 0.006) for a in (8, 12, 18, 24, 30, 36, 41, 45)] for y in (-0.055, -0.049, -0.041, -0.033, -0.025, -0.017, -0.009, -0.003)]
        o = sheet([[Vector((p.x * sg, p.y, p.z)) for p in r] for r in g], FRAME, 0.006)
        o.data.materials.append(PANEL)
        for f in o.data.polygons:
            y = f.center.y
            if -0.049 < y < -0.009 and egg(12, y, 0.006).z < f.center.z < egg(41, y, 0.006).z:
                f.material_index = 1
    # behind it
    plaque(70, 110, 0.003, 0.152, MID, 0.0075, False)
    for y0, y1, m_ in ((0.012, 0.045, DARK_P), (0.052, 0.082, STEEL_P), (0.090, 0.108, DARK_P), (0.114, 0.146, STEEL_P)):
        plaque(80, 100, y0, y1, m_, 0.0105, False)
    plaque(46, 68, 0.003, 0.050, MID)
    plaque(46, 68, 0.052, 0.110, STEEL_P)
    plaque(46, 68, 0.112, 0.152, RUST)
    plaque(-6, 44, 0.003, 0.024, MID)
    plaque(-6, 44, 0.026, 0.152, RUST)
    plaque(-34, -8, 0.003, 0.150, DARK_P)

# ---------------------------------------------------------------- the eye
EYE_N = Vector((0, -1, 0.10)).normalized()
EYE = Vector((0, -0.119, 0.193))


def disc(c, n, r0, r1, depth, mat, seg=32, bevel=0.001):
    """A round boss along n, its base at c, r0 to r1 wide."""
    return cyl(r0, depth, frame(c + n * depth / 2, n), mat, few(seg), 0.0 if LOW else bevel, True, r1)


disc(EYE - EYE_N * 0.03, EYE_N, 0.050, 0.046, 0.042, DARK_P, 40)
if not LOW:
    ring(0.0445, 0.0045, frame(EYE + EYE_N * 0.012, EYE_N), DARK_P)
    ring(0.0375, 0.0042, frame(EYE + EYE_N * 0.014, EYE_N), STEEL_P)
    for k in range(10):
        a = 2 * PI * k / 10
        m_ = frame(EYE + EYE_N * 0.0125, EYE_N)
        ball(0.0024, m_ @ Vector((0.0445 * math.cos(a), 0.0445 * math.sin(a), 0.003)), STEEL_P, 8)
    disc(EYE + EYE_N * 0.004, EYE_N, 0.035, 0.035, 0.009, HOLE, 40, 0)
RED_C = EYE + EYE_N * 0.0135
# a dark pupil, a lit iris, a thin ring round it, each with a clean edge (the user 25/12: « Rendre plus net l'oeil »)
RED_P = lens("oeil_espion", RED_C, EYE_N, 0.034, [(0.0, (30, 8, 10), (236, 178, 172)), (0.23, (34, 9, 11)), (0.25, (182, 40, 44)), (0.42, (158, 32, 38)),
                                                  (0.62, (112, 22, 28)), (0.64, (26, 9, 11)), (0.72, (26, 9, 11)), (0.74, (140, 30, 36)), (0.81, (120, 26, 32)),
                                                  (0.83, (24, 9, 11)), (1.0, (20, 9, 10))], crisp=True)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.034, segments=few(32), ring_count=6 if LOW else 14)
o_ = bpy.context.object
o_.scale = (1, 1, 0.26)
bpy.ops.object.transform_apply(scale=True)
finish(place(o_, frame(EYE + EYE_N * 0.010, EYE_N)), RED_P, 0, True)

# ---------------------------------------------------------------- the belly
def loft(rings, mat, bevel=0.0015, smooth=False, name="caisson"):
    return sheet(rings, mat, 0, 0 if LOW else bevel, smooth, name, True)


def oval(w, d0, d1, z, n=16, e=2.6):
    """A rounded rectangle at height z: half width w, from y d0 to d1."""
    def f(v):
        return math.copysign(abs(v) ** (2 / e), v)
    n = 10 if LOW else n
    return [Vector((w * f(math.cos(2 * PI * k / n)), (d0 + d1) / 2 + (d1 - d0) / 2 * f(math.sin(2 * PI * k / n)), z)) for k in range(n)]


loft([oval(0.072, -0.060, 0.120, 0.043), oval(0.088, -0.078, 0.140, 0.062), oval(0.108, -0.098, 0.152, 0.100), oval(0.116, -0.112, 0.156, 0.135)], DARK_P)
if not LOW:
    for k in range(5):                                  # ribs and conduits on its flanks
        y = -0.03 + k * 0.034
        for sg in (-1, 1):
            rod((sg * 0.114, y, 0.128), (sg * 0.100, y, 0.066), 0.0055, MID, 10, 0.001)
            box((0.016, 0.018, 0.012), Matrix.Translation((sg * 0.110, y + 0.016, 0.112)), DARK_P, 0.0015)
    for sg in (-1, 1):
        rod((sg * 0.118, -0.045, 0.096), (sg * 0.112, 0.13, 0.092), 0.005, MID, 10, 0.001)
    for k in range(4):
        box((0.10, 0.014, 0.006), Matrix.Translation((0, -0.03 + k * 0.036, 0.042)), MID, 0.0012)
for sg in (-1, 1):
    # the drum each side of the chin, facing ahead
    d_ = Vector((sg * 0.35, -1, 0.05)).normalized()
    c_ = Vector((sg * 0.083, -0.078, 0.117))
    disc(c_ - d_ * 0.02, d_, 0.030, 0.028, 0.034, DARK_P, 24)
    if not LOW:
        ring(0.021, 0.0035, frame(c_ + d_ * 0.014, d_), STEEL_P, 28)
        ring(0.012, 0.0025, frame(c_ + d_ * 0.015, d_), MID, 20)
        disc(c_ + d_ * 0.013, d_, 0.0065, 0.005, 0.006, MID, 14)
    # the four pods, dark: no light in them
    for y_, zb, lean in ((-0.047, 0.037, -0.10), (0.099, 0.036, 0.06)):
        n_ = Vector((sg * 0.16, lean, -1)).normalized()
        b_ = Vector((sg * 0.083, y_, 0.104))
        disc(b_, n_, 0.024, 0.029, 0.034, DARK_P, 24)
        disc(b_ + n_ * 0.034, n_, 0.0305, 0.026, zb and (0.104 - zb) - 0.034, MID, 24)
        if not LOW:
            ring(0.029, 0.0026, frame(b_ + n_ * 0.036, n_), STEEL_P, 28)
            disc(b_ + n_ * (0.104 - zb - 0.002), n_, 0.021, 0.019, 0.003, HOLE, 24, 0)
    # the machinery behind, round the tail's foot
    box((0.034, 0.044, 0.040), Matrix.Translation((sg * 0.100, 0.138, 0.128)) @ Matrix.Rotation(sg * 0.35, 4, "Z"), DARK_P, 0 if LOW else 0.004)
    rod((sg * 0.124, 0.075, 0.140), (sg * 0.118, 0.110, 0.095), 0.010, DARK_P, few(14), 0 if LOW else 0.0015)
    rod((sg * 0.118, 0.110, 0.095), (sg * 0.096, 0.148, 0.112), 0.009, MID, few(14), 0 if LOW else 0.0015)
box((0.076, 0.052, 0.050), Matrix.Translation((0, 0.150, 0.075)), DARK_P, 0 if LOW else 0.006)
if not LOW:
    for k in (-1, 0, 1):
        rod((k * 0.022, 0.172, 0.094), (k * 0.022, 0.172, 0.056), 0.006, MID, 12, 0.001)
box((0.070, 0.062, 0.034), Matrix.Translation((0, -0.052, 0.035)), DARK_P, 0 if LOW else 0.005)              # under the chin
if not LOW:
    box((0.050, 0.044, 0.006), Matrix.Translation((0, -0.052, 0.0175)), MID, 0.0015)
box((0.022, 0.018, 0.024), Matrix.Translation((0, 0.093, 0.047)), DARK_P, 0 if LOW else 0.002)               # the hook's eye
if LOW:
    lathe_pts = [[Vector((x, 0.093 + r * math.cos(2 * PI * k / 8), 0.0225 + r * math.sin(2 * PI * k / 8))) for k in range(9)]
                 for x, r in ((-0.024, 0.0215), (0.024, 0.0215), (0.024, 0.011), (-0.024, 0.011), (-0.024, 0.0215))]
    sheet(lathe_pts, DARK_P, smooth=False)
    for o in [bpy.context.collection.objects[-1]]:      # its rows run out then in: closed as a tube
        bm = bmesh.new()
        bm.from_mesh(o.data)
        loops = [[v for v in bm.verts if abs(v.co.x - x) < 1e-5] for x in (-0.024, 0.024)]
        bmesh.ops.contextual_create(bm, geom=[e for e in bm.edges if e.is_boundary])
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.to_mesh(o.data)
        bm.free()
else:
    for x in (-0.018, 0.0, 0.018):
        ring(0.0163, 0.0052, frame(Vector((x, 0.093, 0.0225)), X), DARK_P if x else MID, 24)


# ---------------------------------------------------------------- the tail
def slab(y, w, z0, z1, n=12, e=4.0):
    def f(v):
        return math.copysign(abs(v) ** (2 / e), v)
    n = 8 if LOW else n
    return [Vector((w * f(math.cos(2 * PI * (k + 0.5) / n)), y, (z0 + z1) / 2 + (z1 - z0) / 2 * f(math.sin(2 * PI * (k + 0.5) / n)))) for k in range(n)]


loft([slab(0.140, 0.068, 0.116, 0.212), slab(0.166, 0.062, 0.118, 0.206), slab(0.196, 0.052, 0.125, 0.197), slab(0.226, 0.041, 0.133, 0.186)], MID, 0.003)
if not LOW:
    for y, w, a, b, m_ in ((0.163, 0.0655, 0.1145, 0.2095, STEEL_P), (0.190, 0.0565, 0.121, 0.2015, STEEL_P), (0.2235, 0.0445, 0.1295, 0.1895, STEEL_P)):
        loft([slab(y - 0.0045, w + 0.001, a, b, 20), slab(y + 0.0045, w - 0.001, a + 0.001, b - 0.001, 20)], m_, 0.001)
    loft([slab(0.2262, 0.030, 0.143, 0.176, 20), slab(0.2272, 0.030, 0.143, 0.176, 20)], HOLE, 0)
    for k in (-1, 0, 1):
        box((0.004, 0.003, 0.030), Matrix.Translation((k * 0.014, 0.2275, 0.1595)), DARK_P, 0.0008)
    box((0.040, 0.026, 0.006), Matrix.Translation((0, 0.177, 0.2045)) @ Matrix.Rotation(-0.30, 4, "X"), DARK_P, 0.0015)
for sg in (-1, 1):
    solid([(sg * x, y, z) for x, y, z in ((0.044, 0.214, 0.186), (0.022, 0.214, 0.189), (0.044, 0.214, 0.150), (0.024, 0.214, 0.150), (0.033, 0.2435, 0.158))], DARK_P, 0 if LOW else 0.001, "corne")


# ---------------------------------------------------------------- the fins
def fin(rim, thick, plate, strip=None, sg=1):
    """A flat blade: its outline (points in order, their thickness), an orange plate inset on its top, a cyan line."""
    rim = [Vector((p[0] * sg, p[1], p[2])) for p in rim]
    up = Vector((0, 0, 1))
    solid([p + up * t * s for p, t in zip(rim, thick) for s in (0.5, -0.5)], MID, 0 if LOW else 0.0015, "aile")
    if LOW:
        return
    c = sum(rim, Vector()) / len(rim)
    top = [p + up * t * 0.5 for p, t in zip(rim, thick)]
    inset = [Vector((p[0] * sg, p[1], p[2])) for p in plate]
    for m_, k, h in ((DARK_P, 1.0, 0.0008), (RUST, 0.955, 0.0022)):
        cc = sum(inset, Vector()) / len(inset)
        solid([cc + (p - cc) * k + up * s for p in inset for s in (h, h - 0.004)], m_, 0.0006, "tole")
    cc = sum(inset, Vector()) / len(inset)
    for p in inset:
        q = cc + (p - cc) * 0.86
        ball(0.0017, q + up * 0.0026, STEEL_P, 8)
    if strip:
        a, b, d = (Vector((v[0] * sg, v[1], v[2])) for v in strip)
        solid([a, b, a + d, b + d, a + up * 0.0065, b + up * 0.0045, a + d + up * 0.0065, b + d + up * 0.0045], CYAN_P, 0.0004, "filet")


for sg in (-1, 1):
    fin([(0.350, -0.082, 0.103), (0.314, -0.101, 0.101), (0.132, -0.060, 0.107), (0.118, -0.004, 0.130), (0.181, 0.000, 0.127)],
        (0.004, 0.006, 0.020, 0.022, 0.014),
        [(0.326, -0.080, 0.1070), (0.309, -0.0915, 0.1062), (0.162, -0.0575, 0.1200), (0.160, -0.016, 0.1385), (0.184, -0.010, 0.1355)],
        ((0.178, -0.0725, 0.1005), (0.262, -0.0905, 0.0995), (0.0, -0.0012, 0.0)), sg)
    solid([(sg * x, y, z) for x, y, z in ((0.110, -0.030, 0.142), (0.110, -0.030, 0.086), (0.110, 0.052, 0.140), (0.110, 0.052, 0.090),
                                          (0.142, -0.036, 0.128), (0.142, -0.036, 0.094), (0.168, 0.020, 0.124), (0.168, 0.020, 0.116))], DARK_P, 0 if LOW else 0.002, "attache")
    if not LOW:
        cyl(0.012, 0.034, frame(Vector((sg * 0.140, -0.030, 0.113)), Vector((0.2 * sg, 1, 0.1))), MID, 18, 0.0015)
fin([(-0.012, -0.2435, 0.031), (0.012, -0.2435, 0.031), (0.041, -0.124, 0.083), (0.036, -0.092, 0.092), (-0.036, -0.092, 0.092), (-0.041, -0.124, 0.083)],
    (0.004, 0.004, 0.016, 0.022, 0.022, 0.016),
    [(-0.0085, -0.223, 0.0425), (0.0085, -0.223, 0.0425), (0.031, -0.132, 0.0880), (-0.031, -0.132, 0.0880)])
if not LOW:
    for sg in (-1, 1):
        a_, b_ = Vector((sg * 0.0165, -0.2235, 0.0335)), Vector((sg * 0.030, -0.166, 0.0585))
        solid([v + d for v in (a_, b_) for d in (Vector(), Vector((sg * 0.0012, 0, 0)), Vector((0, 0, 0.0055)), Vector((sg * 0.0012, 0, 0.0055)))], CYAN_P, 0.0003, "filet")
box((0.056, 0.030, 0.034), Matrix.Translation((0, -0.100, 0.094)), DARK_P, 0 if LOW else 0.004)

# ---------------------------------------------------------------- the aerials
for sg in (-1, 1):
    A, Bq, C, H = (Vector((sg * x, y, z)) for x, y, z in ((0.069, 0.079, 0.250), (0.089, 0.088, 0.330), (0.150, 0.0965, 0.3455), (0.163, 0.098, 0.3505)))
    root = (A - Vector((0, 0.03, 0.16))).normalized()
    disc(A - root * 0.006, root, 0.021, 0.015, 0.016, DARK_P, 20)
    rod(A, Bq, 0.0088, MID, few(16), 0 if LOW else 0.001, 0.0072)
    rod(Bq, C, 0.0072, STEEL_P, few(16), 0 if LOW else 0.001, 0.0066)
    ball(0.0082, Bq, DARK_P, 8 if LOW else 16)
    if not LOW:
        for p, q, k in ((A, Bq, 0.22), (A, Bq, 0.62), (Bq, C, 0.45), (Bq, C, 0.92)):
            d_ = (q - p).normalized()
            cyl(0.0098, 0.007, frame(p + (q - p) * k, d_), DARK_P if k < 0.5 else STEEL_P, 18, 0.001)
        rod(A + (Bq - A) * 0.30, A + (Bq - A) * 0.56, 0.0095, RUST, 16, 0.001)
    # the lamp's housing: six faces round the axis ahead, a point outwards
    N_ = Vector((sg * 0.10, -1, 0.04)).normalized()
    fr = frame(H, N_, Vector((0, 0, 1)))
    side = Vector((sg, 0, 0))
    rim = [Vector((0.0215 * math.cos(2 * PI * k / 6), 0, 0.0215 * math.sin(2 * PI * k / 6))) for k in range(6)]
    solid([H + v * s + N_ * d for s, d in ((0.74, 0.0205), (1.0, 0.008), (1.0, -0.010), (0.62, -0.021)) for v in rim], STEEL_P, 0 if LOW else 0.0012, "tete")
    CY_C = H + N_ * 0.0215
    m_ = lens("lampe_espion_" + "gd"[sg > 0], CY_C, N_, 0.0125, [(0.0, (112, 164, 167), (200, 220, 221)), (0.4, (76, 130, 134)), (0.8, (44, 86, 89)), (1.0, (24, 44, 46))])
    if not LOW:
        ring(0.0132, 0.0022, frame(H + N_ * 0.0205, N_), DARK_P, 24)
    disc(H + N_ * 0.017, N_, 0.0125, 0.0105, 0.006, m_, 20, 0.0008)

if GAME and not LOW:           # kept with its own paints: tools/meshy/rebake.py bakes them straight onto the lean model
    o = join([o for o in bpy.data.objects if o.type == "MESH"], "corps")
    for o in list(bpy.data.objects):
        if o.name != "corps":
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(GAME, f"{MODEL}-plein.blend"))
else:
    done()
