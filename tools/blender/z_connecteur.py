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
YELLOW = plain("jaune_c", (0.9, 0.42, 0.0), metal=0.0, rough=0.7)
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


def hammered(name, base, rust, cells=60.0, patches=0.45, metal=0.6, rough=0.42, edge=0.8, bump=0.6):
    """The 2D's hammered steel: small dented cells (Voronoi domes), rust settled in the cracks between them and in
    patches, the worn edges rust-orange too (the Bevel normal against the true one, as riveted())."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    bsdf = N["Principled BSDF"]
    co = N.new("ShaderNodeTexCoord")
    vo = N.new("ShaderNodeTexVoronoi")
    vo.feature = "DISTANCE_TO_EDGE"
    vo.inputs["Scale"].default_value = cells
    L.new(co.outputs["Object"], vo.inputs["Vector"])
    crack = N.new("ShaderNodeMapRange")
    crack.inputs["From Min"].default_value, crack.inputs["From Max"].default_value = 0.0, 0.014
    crack.inputs["To Min"].default_value, crack.inputs["To Max"].default_value = 1.0, 0.0
    L.new(vo.outputs["Distance"], crack.inputs["Value"])
    nz = N.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value, nz.inputs["Detail"].default_value = 110.0, 3.0
    L.new(co.outputs["Object"], nz.inputs["Vector"])
    patch = N.new("ShaderNodeMapRange")
    patch.inputs["From Min"].default_value, patch.inputs["From Max"].default_value = 0.52, 0.64
    patch.inputs["To Min"].default_value, patch.inputs["To Max"].default_value = 0.0, patches
    L.new(nz.outputs["Fac"], patch.inputs["Value"])
    crackn = N.new("ShaderNodeMath")
    crackn.operation = "MULTIPLY"
    L.new(crack.outputs["Result"], crackn.inputs[0])
    L.new(nz.outputs["Fac"], crackn.inputs[1])
    crackn.use_clamp = True
    crack2 = N.new("ShaderNodeMath")
    crack2.operation, crack2.use_clamp = "MULTIPLY", True
    L.new(crackn.outputs[0], crack2.inputs[0])
    crack2.inputs[1].default_value = 1.4
    # the cells domed: F1 distance of a second Voronoi at the same scale
    vd = N.new("ShaderNodeTexVoronoi")
    vd.inputs["Scale"].default_value = cells
    L.new(co.outputs["Object"], vd.inputs["Vector"])
    bp = N.new("ShaderNodeBump")
    bp.invert = True
    bp.inputs["Strength"].default_value, bp.inputs["Distance"].default_value = bump * 0.4, 0.0015
    L.new(vd.outputs["Distance"], bp.inputs["Height"])
    bev = N.new("ShaderNodeBevel")
    bev.inputs["Radius"].default_value = 0.006
    L.new(bp.outputs["Normal"], bev.inputs["Normal"])
    geo = N.new("ShaderNodeNewGeometry")
    bev0 = N.new("ShaderNodeBevel")              # the edge mask from the bevel alone, not the dents' bump
    bev0.inputs["Radius"].default_value = 0.006
    dot = N.new("ShaderNodeVectorMath")
    dot.operation = "DOT_PRODUCT"
    L.new(bev0.outputs["Normal"], dot.inputs[0])
    L.new(geo.outputs["Normal"], dot.inputs[1])
    ed = N.new("ShaderNodeMapRange")
    ed.inputs["From Min"].default_value, ed.inputs["From Max"].default_value = 0.9, 0.99
    ed.inputs["To Min"].default_value, ed.inputs["To Max"].default_value = edge, 0.0
    L.new(dot.outputs["Value"], ed.inputs["Value"])
    mx1 = N.new("ShaderNodeMath")
    mx1.operation = "MAXIMUM"
    L.new(crack2.outputs[0], mx1.inputs[0])
    L.new(patch.outputs["Result"], mx1.inputs[1])
    mx2 = N.new("ShaderNodeMath")
    mx2.operation, mx2.use_clamp = "MAXIMUM", True
    L.new(mx1.outputs[0], mx2.inputs[0])
    L.new(ed.outputs["Result"], mx2.inputs[1])
    col = N.new("ShaderNodeMix")
    col.data_type = "RGBA"
    L.new(mx2.outputs[0], col.inputs["Factor"])
    col.inputs[6].default_value = (*base, 1)
    col.inputs[7].default_value = (*rust, 1)
    L.new(col.outputs[2], bsdf.inputs["Base Color"])
    L.new(bev.outputs["Normal"], bsdf.inputs["Normal"])
    mt = N.new("ShaderNodeMapRange")
    mt.inputs["To Min"].default_value, mt.inputs["To Max"].default_value = metal, 0.15
    L.new(mx2.outputs[0], mt.inputs["Value"])
    L.new(mt.outputs["Result"], bsdf.inputs["Metallic"])
    rg = N.new("ShaderNodeMapRange")
    rg.inputs["To Min"].default_value, rg.inputs["To Max"].default_value = rough, 0.75
    L.new(mx2.outputs[0], rg.inputs["Value"])
    L.new(rg.outputs["Result"], bsdf.inputs["Roughness"])
    return m


RUSTC = (0.95, 0.3, 0.02)
STEELH = hammered("acier_c", (0.42, 0.42, 0.43), RUSTC, patches=0.3, metal=0.8, rough=0.4)          # the housing, the lever
PLATEH = hammered("plaque_c", (0.4, 0.39, 0.39), RUSTC, patches=1.0, metal=0.8, rough=0.42)         # the back plate, more rusted
COPPERH = hammered("cuivre_c", (1.0, 0.3, 0.03), (0.6, 0.16, 0.01), cells=60.0, patches=0.0, metal=0.8, rough=0.32, edge=0.0, bump=0.4)
RUBBER = hammered("gaine_c", (0.22, 0.22, 0.23), (0.12, 0.11, 0.1), cells=70.0, patches=0.0, metal=0.7,
                  rough=0.38, edge=0.0, bump=0.3)
RUST, PLATE, COPPER = STEELH, PLATEH, COPPERH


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


def hull(layers, mat, bevel=0.01, name="hull"):
    """The convex hull of outlines [(y, [(x, z), ...]), ...] in plate widths: a solid with slanted, faceted sides."""
    bm = bmesh.new()
    for y, poly in layers:
        for x, z in poly:
            bm.verts.new(P(x, y, z))
    bmesh.ops.convex_hull(bm, input=bm.verts[:])
    bmesh.ops.dissolve_limit(bm, angle_limit=0.01, verts=bm.verts[:], edges=bm.edges[:])
    o = mesh_object(bm, name, mat, False)
    if bevel:
        mod = o.modifiers.new("b", "BEVEL")
        mod.width, mod.segments, mod.limit_method = bevel, 3, "ANGLE"
    return o


def beam(a, b, w, h, mat, bevel=0.012):
    """A square bar from a to b (points in plate widths), w across (horizontal), h high."""
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    side = d.cross(Z).normalized() if abs(d.z) < 0.99 else X
    up = side.cross(d).normalized()
    bm = bmesh.new()
    for e in (a, b):
        for sx in (-1, 1):
            for sz in (-1, 1):
                bm.verts.new((e + side * sx * w / 2 + up * sz * h / 2) * S)
    bmesh.ops.convex_hull(bm, input=bm.verts[:])
    o = mesh_object(bm, "beam", mat, False)
    mod = o.modifiers.new("b", "BEVEL")
    mod.width, mod.segments, mod.limit_method = bevel, 3, "ANGLE"
    return o


def chamfered(w, h, c, cx=0.0, cz=0.0):
    x0, x1, z0, z1 = cx - w / 2, cx + w / 2, cz - h / 2, cz + h / 2
    return [(x0 + c, z0), (x1 - c, z0), (x1, z0 + c), (x1, z1 - c), (x1 - c, z1), (x0 + c, z1), (x0, z1 - c), (x0, z0 + c)]


def hexbolt(x, z, y, r=0.045, mat=None, axis=None):
    n = axis or -Y
    o = P(x, y, z)
    cyl(r * S * 1.3, 0.014 * S, frame(o + n * 0.007 * S, n), mat or RUST, 24, 0.002)            # its washer
    cyl(r * S, 0.06 * S, frame(o + n * 0.04 * S, n, X if abs(n.x) < 0.5 else Z), mat or RUST, 6, 0.006, False)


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


ZC = 0.4                                     # the plate's middle
FRONT = -0.12                                # the plate's front face

# the back plate: thick, its corners cut, a big hex bolt in each corner
hull([(0.0, chamfered(1.0, 0.8, 0.13, 0, ZC)), (FRONT + 0.03, chamfered(1.0, 0.8, 0.13, 0, ZC)),
      (FRONT, chamfered(0.96, 0.76, 0.12, 0, ZC))], PLATE, 0.012, "plaque")
for x, z in ((-0.4, ZC + 0.3), (0.4, ZC + 0.3), (-0.4, ZC - 0.3), (0.4, ZC - 0.3)):
    hexbolt(x, z, FRONT, 0.055, PLATE)

# the collar on the plate, under the housing: a flat octagonal flange with a bolt each side
hull([(FRONT, chamfered(0.7, 0.42, 0.12, 0, ZC - 0.12)), (FRONT - 0.05, chamfered(0.68, 0.4, 0.11, 0, ZC - 0.12))],
     RUST, 0.008, "collerette")
for x in (-0.3, 0.3):
    hexbolt(x, ZC - 0.2, FRONT - 0.05, 0.035)

# the housing's upper block, faceted: a flat top, a slope down to its front, its corners cut
hull([(FRONT, chamfered(0.66, 0.3, 0.09, 0, ZC + 0.16)), (-0.2, chamfered(0.66, 0.3, 0.09, 0, ZC + 0.16)),
      (-0.37, chamfered(0.6, 0.2, 0.06, 0, ZC + 0.11))], RUST, 0.012, "bloc_haut")
TOPZ = ZC + 0.31
# the cyan lamp on its top, a rounded steel frame with four screws
box((0.26 * S, 0.075 * S, 0.03 * S), Matrix.Translation(P(0.04, -0.16, TOPZ + 0.012)), RUST, 0.008)
box((0.2 * S, 0.035 * S, 0.03 * S), Matrix.Translation(P(0.04, -0.16, TOPZ + 0.018)), CYAN, 0.006)
for dx in (-0.11, 0.11):
    for dy in (-0.025, 0.025):
        rivet(P(0.04 + dx, -0.16 + dy, TOPZ + 0.028), Z, 0.006 * S / 0.4)
# the band: a strip on the slope, just under the lamp
SL = Vector((0, 0.17, 0.11)).normalized()
hazard(P(0, -0.285, ZC + 0.255), X, SL, 0.52 * S, 0.11 * S, 0.11 * S)

# the housing's middle block, octagonal, the gland coming out of it
hull([(FRONT - 0.05, chamfered(0.54, 0.42, 0.12, -0.02, ZC - 0.13)), (-0.4, chamfered(0.54, 0.42, 0.12, -0.02, ZC - 0.13)),
      (-0.46, chamfered(0.48, 0.36, 0.1, -0.02, ZC - 0.13))], RUST, 0.012, "bloc_milieu")

# the locking lever, thick and bent: a hinge low on the right (its pin along X, three knuckles, a bolt at its end), an
# arm rising from it and across the front under the band, striped on top, to a square clasp hooked over the band
HX, HY, HZ = 0.3, -0.47, ZC - 0.04
for i, (x0, x1) in enumerate(((0.21, 0.265), (0.27, 0.325), (0.33, 0.385))):
    cyl(0.1 * S, (x1 - x0) * S, frame(P((x0 + x1) / 2, HY, HZ), X), RUST, 28, 0.006)
hexbolt(0.385, HZ, HY, 0.05, RUST, X)
ARMZ, ARMY = ZC + 0.15, -0.445
beam((0.29, ARMY, HZ), (0.18, ARMY, ARMZ), 0.15, 0.13, RUST)
beam((0.22, ARMY, ARMZ), (-0.04, ARMY, ARMZ), 0.14, 0.11, RUST)
hazard(P(0.1, ARMY, ARMZ + 0.0555), X, Y, 0.18 * S, 0.12 * S, 0.11 * S)
hull([(-0.33, [(-0.13, ARMZ - 0.08), (0.02, ARMZ - 0.08), (0.02, ARMZ + 0.12), (-0.13, ARMZ + 0.12)]),
      (-0.535, [(-0.13, ARMZ - 0.08), (0.02, ARMZ - 0.08), (0.02, ARMZ + 0.08), (-0.13, ARMZ + 0.08)])], RUST, 0.012, "clip")

# the copper gland: a washer, the big hex nut (flat on top), then the boot's three thick rings and the cable
GX, GZ = -0.04, ZC - 0.19
cyl(0.2 * S, 0.04 * S, frame(P(GX, -0.475, GZ), -Y), RUST, 32, 0.004)
cyl(0.25 * S, 0.17 * S, frame(P(GX, -0.58, GZ), -Y), COPPER, 6, 0.018, False)
y = -0.665
for r in (0.2, 0.187, 0.174):
    cyl(r * S, 0.08 * S, frame(P(GX, y - 0.04, GZ), -Y), RUBBER, 48, 0.005)
    cyl((r - 0.05) * S, 0.03 * S, frame(P(GX, y - 0.095, GZ), -Y), RUBBER, 48, 0.0)
    y -= 0.11
path = []
for i in range(17):
    ang = i / 16 * 0.62
    path.append(P(GX, y + 0.01 - 0.6 * math.sin(ang), GZ - 0.6 * (1 - math.cos(ang))))
sweep(path, 0.13 * S, RUBBER)

done()
