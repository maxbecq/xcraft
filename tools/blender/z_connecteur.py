"""The Z wire's connector, built by hand after its chosen 2D (the user 20/12: « A », then « génération 3D la plus fidèle
possible en blender »; xcraft-revues/z/blender-1912/retouches-1912/connecteur/maquettes/connecteur-A-fond-blanc.png):
a rusted steel back plate with chamfered corners and four hex bolts, a housing on it with a cyan lamp on its top and a
hazard band, a hinged locking lever striped yellow and black, a copper hex gland, a ribbed rubber boot and a stub of
cable. Wall-mounted: the plate against the wall (y 0), front -Y, its foot on the ground. Not wired into the game.
Usage: Blender -b --factory-startup -P tools/blender/z_connecteur.py -- <texture dir> <out dir> [game=<dir>]
"""
import os

MODEL, BUDGET = "connecteur", 200000  # no cut here: tools/blender/z_cut.sh takes it down, its relief baked back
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


def hammered(name, base, rust, cells=150.0, speck=0.5, metal=0.55, rough=0.6, edge=0.85, facet=0.22):
    """The 2D's hammered steel: small flat facets (each Voronoi cell tilts the normal its own way, no lines between
    them), a fine tight speckle of rust thicker in places, and rust on the worn edges (the Bevel normal against the
    true one, as riveted())."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    bsdf = N["Principled BSDF"]
    co = N.new("ShaderNodeTexCoord")
    geo = N.new("ShaderNodeNewGeometry")
    # the facets: a random tilt per cell added to the true normal
    vo = N.new("ShaderNodeTexVoronoi")
    vo.inputs["Scale"].default_value = cells
    L.new(co.outputs["Object"], vo.inputs["Vector"])
    tilt = N.new("ShaderNodeVectorMath")
    tilt.operation = "SUBTRACT"
    L.new(vo.outputs["Color"], tilt.inputs[0])
    tilt.inputs[1].default_value = (0.5, 0.5, 0.5)
    sc = N.new("ShaderNodeVectorMath")
    sc.operation = "SCALE"
    L.new(tilt.outputs[0], sc.inputs[0])
    sc.inputs["Scale"].default_value = facet
    add = N.new("ShaderNodeVectorMath")
    add.operation = "ADD"
    L.new(geo.outputs["Normal"], add.inputs[0])
    L.new(sc.outputs[0], add.inputs[1])
    nrm = N.new("ShaderNodeVectorMath")
    nrm.operation = "NORMALIZE"
    L.new(add.outputs[0], nrm.inputs[0])
    bev = N.new("ShaderNodeBevel")
    bev.inputs["Radius"].default_value = 0.004
    L.new(nrm.outputs[0], bev.inputs["Normal"])
    # the rust: a fine speckle, denser where a slow noise is high, and the worn edges
    fine = N.new("ShaderNodeTexNoise")
    fine.inputs["Scale"].default_value, fine.inputs["Detail"].default_value = 420.0, 2.0
    L.new(co.outputs["Object"], fine.inputs["Vector"])
    slow = N.new("ShaderNodeTexNoise")
    slow.inputs["Scale"].default_value, slow.inputs["Detail"].default_value = 14.0, 3.0
    L.new(co.outputs["Object"], slow.inputs["Vector"])
    thr = N.new("ShaderNodeMapRange")                 # the speckle's threshold falls where the slow noise is high
    thr.inputs["From Min"].default_value, thr.inputs["From Max"].default_value = 0.35, 0.7
    thr.inputs["To Min"].default_value, thr.inputs["To Max"].default_value = 0.72 - 0.1 * speck, 0.62 - 0.12 * speck
    L.new(slow.outputs["Fac"], thr.inputs["Value"])
    d = N.new("ShaderNodeMath")
    d.operation = "SUBTRACT"
    L.new(fine.outputs["Fac"], d.inputs[0])
    L.new(thr.outputs["Result"], d.inputs[1])
    sp = N.new("ShaderNodeMath")
    sp.operation, sp.use_clamp = "MULTIPLY", True
    L.new(d.outputs[0], sp.inputs[0])
    sp.inputs[1].default_value = 25.0 * min(1.0, speck * 2)
    ed = N.new("ShaderNodeMapRange")             # the worn edges: the mesh's convex bevels (Cycles' pointiness)
    ed.inputs["From Min"].default_value, ed.inputs["From Max"].default_value = 0.55, 0.64
    ed.inputs["To Min"].default_value, ed.inputs["To Max"].default_value = 0.0, edge
    L.new(geo.outputs["Pointiness"], ed.inputs["Value"])
    edn = N.new("ShaderNodeMath")                    # the edges' rust broken by the fine noise
    edn.operation, edn.use_clamp = "MULTIPLY", True
    L.new(ed.outputs["Result"], edn.inputs[0])
    edn.inputs[1].default_value = 1.0
    mx = N.new("ShaderNodeMath")
    mx.operation, mx.use_clamp = "MAXIMUM", True
    L.new(sp.outputs[0], mx.inputs[0])
    L.new(edn.outputs[0], mx.inputs[1])
    # the steel itself mottled a little by the slow noise
    tone = N.new("ShaderNodeMix")
    tone.data_type = "RGBA"
    L.new(slow.outputs["Fac"], tone.inputs["Factor"])
    tone.inputs[6].default_value = (*[c * 0.8 for c in base], 1)
    tone.inputs[7].default_value = (*[c * 1.15 for c in base], 1)
    col = N.new("ShaderNodeMix")
    col.data_type = "RGBA"
    L.new(mx.outputs[0], col.inputs["Factor"])
    L.new(tone.outputs[2], col.inputs[6])
    col.inputs[7].default_value = (*rust, 1)
    L.new(col.outputs[2], bsdf.inputs["Base Color"])
    L.new(bev.outputs["Normal"], bsdf.inputs["Normal"])
    mt = N.new("ShaderNodeMapRange")
    mt.inputs["To Min"].default_value, mt.inputs["To Max"].default_value = metal, 0.2
    L.new(mx.outputs[0], mt.inputs["Value"])
    L.new(mt.outputs["Result"], bsdf.inputs["Metallic"])
    rg = N.new("ShaderNodeMapRange")
    rg.inputs["To Min"].default_value, rg.inputs["To Max"].default_value = rough, 0.8
    L.new(mx.outputs[0], rg.inputs["Value"])
    L.new(rg.outputs["Result"], bsdf.inputs["Roughness"])
    return m


RUSTC = (0.85, 0.27, 0.03)
STEELH = hammered("acier_c", (0.25, 0.235, 0.225), RUSTC, speck=0.45)          # the housing, the lever
PLATEH = hammered("plaque_c", (0.3, 0.22, 0.17), RUSTC, speck=1.0)         # the back plate, more rusted
COPPERH = hammered("cuivre_c", (1.0, 0.24, 0.015), (0.6, 0.15, 0.01), speck=0.0, metal=0.8, rough=0.3, edge=0.0,
                   facet=0.18)
RUBBER = hammered("gaine_c", (0.2, 0.195, 0.19), RUSTC, speck=0.08, metal=0.6, rough=0.45, edge=0.25, facet=0.14)  # steel too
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


def stripes(name, pitch):
    """Yellow and black stripes at 45 degrees in the mesh's UV (metres), so they run unbroken round folds."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    bsdf = N["Principled BSDF"]
    co = N.new("ShaderNodeUVMap")             # its own UV, kept apart from the one the bake lays out
    co.uv_map = "bande"
    sep = N.new("ShaderNodeSeparateXYZ")
    L.new(co.outputs["UV"], sep.inputs[0])
    a = N.new("ShaderNodeMath")
    a.operation = "ADD"
    L.new(sep.outputs[0], a.inputs[0])
    L.new(sep.outputs[1], a.inputs[1])
    d = N.new("ShaderNodeMath")
    d.operation = "DIVIDE"
    L.new(a.outputs[0], d.inputs[0])
    d.inputs[1].default_value = pitch
    f = N.new("ShaderNodeMath")
    f.operation = "FRACT"
    L.new(d.outputs[0], f.inputs[0])
    lt = N.new("ShaderNodeMath")
    lt.operation = "LESS_THAN"
    L.new(f.outputs[0], lt.inputs[0])
    lt.inputs[1].default_value = 0.5
    col = N.new("ShaderNodeMix")
    col.data_type = "RGBA"
    L.new(lt.outputs[0], col.inputs["Factor"])
    col.inputs[6].default_value = (0.02, 0.02, 0.02, 1)
    col.inputs[7].default_value = (0.95, 0.42, 0.0, 1)
    L.new(col.outputs[2], bsdf.inputs["Base Color"])
    bsdf.inputs["Metallic"].default_value, bsdf.inputs["Roughness"].default_value = 0.1, 0.72
    return m


BAND = stripes("bande_c", 0.045)


def band(lo, hi, out=Vector((0, -1, 1))):
    """A painted strip between two polylines lo and hi (points in plate widths), a hair proud of the surface, its UV
    in metres (u along lo, v across) for the stripes."""
    lo, hi = [P(*p) for p in lo], [P(*p) for p in hi]
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("bande")
    vs, us = [], [0.0]
    for k in range(1, len(lo)):
        us.append(us[-1] + (lo[k] - lo[k - 1]).length)
    for k in range(len(lo)):
        n = Vector((0, 0, 0))
        for j in (k - 1, k):
            if 0 <= j < len(lo) - 1:
                f = (lo[j + 1] - lo[j]).cross(hi[j] - lo[j]).normalized()
                n += f if f.dot(out) > 0 else -f
        n.normalize()
        vs.append((bm.verts.new(lo[k] + n * 0.0018), bm.verts.new(hi[k] + n * 0.0018), (hi[k] - lo[k]).length))
    for k in range(len(lo) - 1):
        (a, b, wa), (c, d, wc) = vs[k], vs[k + 1]
        face = bm.faces.new([a, c, d, b])
        for loop, (u, v) in zip(face.loops, ((us[k], 0), (us[k + 1], 0), (us[k + 1], wc), (us[k], wa))):
            loop[uv].uv = (u, v)
    o = mesh_object(bm, "bande", BAND, False)
    o.data.uv_layers.new(name="UVMap")         # the one the bake lays out, active
    o.data.uv_layers.active = o.data.uv_layers["UVMap"]
    o.data.uv_layers["UVMap"].active_render = True
    return o


ZC = 0.48                                    # the housing's axis height (the plate runs 0.08 lower than it is high)
FRONT = -0.12                                # the plate's front face

# the back plate: thick, its corners cut, a big hex bolt in each corner
# (user 20/12 on v3: « de profil… le tuyau arrive en débordant vers le bas : il faut agrandir la boîte de connection
# vers le bas »: the plate, the collar and the middle block run down past the nut)
hull([(0.0, chamfered(1.0, 0.88, 0.13, 0, ZC - 0.04)), (FRONT + 0.03, chamfered(1.0, 0.88, 0.13, 0, ZC - 0.04)),
      (FRONT, chamfered(0.96, 0.84, 0.12, 0, ZC - 0.04))], PLATE, 0.012, "plaque")
for x, z in ((-0.4, ZC + 0.3), (0.4, ZC + 0.3), (-0.4, ZC - 0.38), (0.4, ZC - 0.38)):
    hexbolt(x, z, FRONT, 0.055, PLATE)

# the collar on the plate, under the housing: a flat octagonal flange with a bolt each side
hull([(FRONT, chamfered(0.7, 0.57, 0.12, 0, ZC - 0.195)), (FRONT - 0.05, chamfered(0.68, 0.55, 0.11, 0, ZC - 0.195))],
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
# the band: a strip across the slope under the lamp, running on round both cut corners
L2 = [(-0.33, -0.2, ZC + 0.22), (-0.24, -0.2, ZC + 0.31), (0.24, -0.2, ZC + 0.31), (0.33, -0.2, ZC + 0.22)]
L3 = [(-0.3, -0.37, ZC + 0.15), (-0.24, -0.37, ZC + 0.21), (0.24, -0.37, ZC + 0.21), (0.3, -0.37, ZC + 0.15)]


def lerp3(p, q, t):
    return tuple(p[i] + (q[i] - p[i]) * t for i in range(3))


band([lerp3(p, q, 0.82) for p, q in zip(L2, L3)], [lerp3(p, q, 0.32) for p, q in zip(L2, L3)])
CYAN.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 14.0  # the stills only

# the housing's middle block, octagonal, the gland coming out of it
hull([(FRONT - 0.05, chamfered(0.54, 0.55, 0.12, -0.02, ZC - 0.195)), (-0.4, chamfered(0.54, 0.55, 0.12, -0.02, ZC - 0.195)),
      (-0.46, chamfered(0.48, 0.49, 0.1, -0.02, ZC - 0.195))], RUST, 0.012, "bloc_milieu")

# the locking lever, thick and bent: a hinge low on the right (its pin along X, three knuckles, a bolt at its end), an
# arm rising from it and across the front under the band, striped on top, to a square clasp hooked over the band
HX, HY, HZ = 0.29, -0.445, ZC - 0.04
cyl(0.1 * S, 0.15 * S, frame(P(HX, HY, HZ), X), RUST, 32, 0.01)                          # the round eye, flush
cyl(0.065 * S, 0.014 * S, frame(P(HX + 0.075 + 0.007, HY, HZ), X), RUST, 28, 0.003)      # its washer
cyl(0.045 * S, 0.028 * S, frame(P(HX + 0.075 + 0.028, HY, HZ), X, Z), RUST, 6, 0.004, False)  # its bolt head
ARMZ, ARMY = ZC + 0.15, -0.445
beam((HX, ARMY, HZ), (0.18, ARMY, ARMZ), 0.15, 0.13, RUST)
beam((0.22, ARMY, ARMZ), (-0.04, ARMY, ARMZ), 0.14, 0.11, RUST)
band([(0.2, ARMY - 0.06, ARMZ + 0.055), (0.02, ARMY - 0.06, ARMZ + 0.055)], [(0.2, ARMY + 0.06, ARMZ + 0.055), (0.02, ARMY + 0.06, ARMZ + 0.055)], Z)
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
if GAME:  # in the game the wire's own tube carries on from the boot: only a short straight stub, slid into it
    path = [P(GX, y + 0.01 - 0.12 * i / 4, GZ) for i in range(5)]
sweep(path, 0.13 * S, RUBBER)

done()
