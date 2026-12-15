"""Osiris C's held and worn pieces, made apart from his body (méthode Thor, 15/12): the crook (crosse), the flail (fleau,
four strands) and the djed bars behind his head (djed), from their sheets in xcraft-revues/dieux/osiris/methode-thor/
(accessoire-*.png). Sizes in game units, from the C board (1 px = 0.00215: crown tip to sole 1528 px for 3.29).
Faceted like the board; painted, not lit: each face takes its colour from a palette strip by how it faces the board's
light (from above, the front and his right), so the shading is in the texture and the material is matte.
blender -b --factory-startup -P osiris_accessoires.py -- out.glb render_prefix"""
import bpy, bmesh, sys, math
from mathutils import Vector, Matrix

a = sys.argv[sys.argv.index('--') + 1:]
OUT, REN = a[0], a[1]
bpy.ops.wm.read_factory_settings(use_empty=True)

# palette: one row per paint, dark to light along u
ROWS = {
    # warmer and more vivid than v4, sampled on the sheets (the user found v4 a little dull)
    'or': [(0.38, 0.22, 0.06), (0.64, 0.42, 0.13), (0.86, 0.61, 0.21), (0.98, 0.77, 0.32), (1.0, 0.90, 0.52)],
    'turquoise': [(0.06, 0.38, 0.32), (0.14, 0.62, 0.52), (0.30, 0.82, 0.68), (0.55, 0.95, 0.84)],
    'cyan': [(0.02, 0.78, 0.84), (0.15, 0.96, 0.98), (0.55, 1.0, 1.0)],
}
W, RH = 256, 8
img = bpy.data.images.new('osiris_accessoires', W, RH * len(ROWS))
px = []
for name, cols in ROWS.items():
    row = []
    for i in range(W):
        t = i / (W - 1) * (len(cols) - 1); k = min(int(t), len(cols) - 2); f = t - k
        c = [cols[k][j] * (1 - f) + cols[k + 1][j] * f for j in range(3)]
        row += [*c, 1.0]
    px += row * RH
img.pixels = px
img.pack()
mat = bpy.data.materials.new('osiris_accessoires')
mat.use_nodes = True
nt = mat.node_tree; bsdf = nt.nodes['Principled BSDF']
tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img; tex.interpolation = 'Closest'
nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
bsdf.inputs['Metallic'].default_value = 0.0; bsdf.inputs['Roughness'].default_value = 1.0
ROWV = {n: (i * RH + RH / 2) / (RH * len(ROWS)) for i, n in enumerate(ROWS)}
LIGHT = Vector((-0.4, -0.6, 0.8)).normalized()  # from above, the front (-y) and his right (-x)

def paint(bm, paints):
    """paints: face -> paint name; u from how the face meets the light (painted shading, flat per facet)."""
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        d = f.normal.dot(LIGHT); u = min(0.99, max(0.01, 0.18 + 0.75 * (d * 0.5 + 0.5) ** 1.4))
        for l in f.loops: l[uv].uv = (u, ROWV[paints.get(f, 'or')])

def prism(bm, p0, p1, r, n=8, r1=None, cap=True):
    """n-sided tube from p0 to p1 (radius r, r1 at p1); returns its faces."""
    p0, p1 = Vector(p0), Vector(p1); ax = (p1 - p0).normalized()
    u = ax.orthogonal().normalized(); v = ax.cross(u)
    r1 = r if r1 is None else r1
    ring = lambda p, rr: [bm.verts.new(p + (u * math.cos(2 * math.pi * (i + 0.5) / n) + v * math.sin(2 * math.pi * (i + 0.5) / n)) * rr) for i in range(n)]
    A, B = ring(p0, r), ring(p1, r1); fs = []
    for i in range(n):
        j = (i + 1) % n
        fs.append(bm.faces.new((A[i], A[j], B[j], B[i])))
    if cap:
        fs.append(bm.faces.new(list(reversed(A)))); fs.append(bm.faces.new(B))
    return fs

def tube(bm, pts, r, n=8):
    """a faceted tube along a polyline, rings oriented by the local tangent (parallel transport)."""
    vs_prev = None; fs = []; u_prev = None
    for k, p in enumerate(pts):
        p = Vector(p)
        t = (Vector(pts[min(k + 1, len(pts) - 1)]) - Vector(pts[max(k - 1, 0)])).normalized()
        u = (u_prev - t * u_prev.dot(t)).normalized() if u_prev else t.orthogonal().normalized()
        v = t.cross(u); u_prev = u
        ring = [bm.verts.new(p + (u * math.cos(2 * math.pi * (i + 0.5) / n) + v * math.sin(2 * math.pi * (i + 0.5) / n)) * r) for i in range(n)]
        if vs_prev:
            for i in range(n):
                j = (i + 1) % n; fs.append(bm.faces.new((vs_prev[i], vs_prev[j], ring[j], ring[i])))
        else:
            fs.append(bm.faces.new(list(reversed(ring))))
        vs_prev = ring
    fs.append(bm.faces.new(vs_prev))
    return fs

def bar(bm, c, L, h, d, bev, tip=None):
    """a faceted bar along x centred on c: long box, its long edges chamfered by bev, its ends pointed over tip."""
    c = Vector(c); x, z, y = L / 2, h / 2, d / 2; tip = bev if tip is None else tip
    # cross-section: octagon (chamfered rectangle) in y-z, ends pointed in x by bev
    sec = [(-y + bev, -z), (y - bev, -z), (y, -z + bev), (y, z - bev), (y - bev, z), (-y + bev, z), (-y, z - bev), (-y, -z + bev)]
    A = [bm.verts.new(c + Vector((-x + tip, sy, sz))) for sy, sz in sec]
    B = [bm.verts.new(c + Vector((x - tip, sy, sz))) for sy, sz in sec]
    tipA = bm.verts.new(c + Vector((-x, 0, 0))); tipB = bm.verts.new(c + Vector((x, 0, 0)))
    fs = []
    for i in range(8):
        j = (i + 1) % 8
        fs.append(bm.faces.new((A[i], A[j], B[j], B[i])))
        fs.append(bm.faces.new((A[j], A[i], tipA))); fs.append(bm.faces.new((B[i], B[j], tipB)))
    return fs

def finish(name, bm, paints):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    paint(bm, paints)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = False
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o

# --- crosse: sheet front view, 900 px from hook top to foot = 1.07 (the C board's crook, ~500 px at 0.00215)
s = 1.07 / 900
P = lambda x, y: ((x - 385) * s, (970 - y) * s)  # sheet px -> (x, z), foot at 0
bm = bmesh.new(); paints = {}
R = 0.024
prism(bm, (0, 0, 0.035), (0, 0, P(0, 280)[1]), R)
prism(bm, (0, 0, 0), (0, 0, 0.035), R * 1.35, r1=R * 1.2)  # pommel
for y in (283, 432, 578, 720):  # ring bands
    z = P(0, y)[1]; prism(bm, (0, 0, z - 0.009), (0, 0, z + 0.009), R * 1.3)
cx, cz = P(410, 115); Rc = 84 * s  # the sheet's hook, a fifth wider than first drawn
start = math.radians(250); end = math.radians(-35)
arc = [(cx + Rc * math.cos(start + (end - start) * k / 28), 0, cz + Rc * math.sin(start + (end - start) * k / 28)) for k in range(29)]
neck = [(0, 0, P(0, 280)[1] - 0.01), (arc[0][0] * 0.6, 0, (P(0, 280)[1] + arc[0][2]) / 2)]
tube(bm, neck + arc, R * 1.05)
crosse = finish('crosse', bm, paints)

# --- fleau: sheet front view, 965 px knob tip to foot = 1.07
s = 1.07 / 965
P = lambda x, y: ((x - 385) * s, (985 - y) * s)
bm = bmesh.new(); paints = {}
R = 0.021
prism(bm, (0, 0, 0), (0, 0, P(0, 190)[1]), R)
prism(bm, (0, 0, 0), (0, 0, 0.03), R * 1.25)  # foot cap
prism(bm, (0, 0, P(0, 705)[1] - 0.012), (0, 0, P(0, 705)[1] + 0.012), R * 1.3)  # lower band
prism(bm, (0, 0, P(0, 190)[1]), (0, 0, P(0, 128)[1]), R * 1.75)  # collar, gold
for f in prism(bm, (0, 0, P(0, 172)[1]), (0, 0, P(0, 146)[1]), R * 1.82): paints[f] = 'turquoise'
prism(bm, (0, 0, P(0, 128)[1]), (0, 0, P(0, 100)[1]), R * 1.45, r1=R * 1.1)
prism(bm, (0, 0, P(0, 100)[1]), (0, 0, P(0, 62)[1]), R * 1.1, r1=R * 1.7, n=6)  # knob, faceted
prism(bm, (0, 0, P(0, 62)[1]), (0, 0, P(0, 20)[1]), R * 1.7, r1=0.002, n=6)
rs = 0.0075
for k, x in enumerate((347, 320, 293, 265)):  # four strands, outermost curls widest
    x0, z0 = P(368, 188); xe, ze = P(x, 265)
    bend = [(x0 + (xe - x0) * math.sin(t * math.pi / 2), 0, z0 + (ze - z0) * (1 - math.cos(t * math.pi / 2))) for t in [i / 8 for i in range(9)]]
    xb, zb = P(x, 470)
    tube(bm, bend + [(xb, 0, zb)], rs, n=6)
    for y in (268, 340, 418):
        z = P(0, y)[1]
        for f in prism(bm, (xb, 0, z - 0.006), (xb, 0, z + 0.006), rs * 1.9, n=6): paints[f] = 'turquoise'
    prism(bm, (xb, 0, zb + 0.004), (xb, 0, zb - 0.025), rs * 1.5, r1=rs * 2.2, n=6)  # tip, pointed
    prism(bm, (xb, 0, zb - 0.025), (xb, 0, P(0, 512)[1]), rs * 2.2, r1=0.001, n=6)
fleau = finish('fleau', bm, paints)

# --- djed: redone from the sheet's front view (accessoire-djed.png), bar by bar: the lower bars longer and closer
# to the spine, the spine taller than the bars and pointed. 1 sheet px = 0.00144 (lowest bar's outer end as in v4).
k = 0.00144
Z = lambda y: (582 - y) * k  # lowest bar's centre at 0
bm = bmesh.new(); paints = {}
D = 0.085  # bars' depth: in the sheet's side view they stand out behind the spine, a little deeper than high
YS = -D / 2 + 0.012  # the spine's centre, at the bars' front (towards his head)
for gi, go, y, h in ((122, 350, 285, 54), (120, 360, 381, 54), (108, 374, 480, 60), (98, 396, 582, 60)):  # sheet px
    Li, z, hh = (go - gi) * k, Z(y), h * k
    for sx in (-1, 1):
        cx = sx * (gi + go) / 2 * k
        bar(bm, (cx, 0, z), Li, hh, D, 0.016, tip=30 * k)
        for yy in (-D / 2 - 0.002, D / 2 + 0.002):  # cyan inlay, front and back, as long as the frame less its points
            for f in bar(bm, (cx, yy, z), Li - 64 * k, 26 * k, 0.008, 0.003, tip=15 * k): paints[f] = 'cyan'
        prism(bm, (sx * 20 * k, YS, z), (sx * gi * k, YS, z), 0.006, n=6)  # rod to the spine
f0 = len(bm.faces)
bar(bm, (0, 0, 0), (732 - 150) * k, 44 * k, 30 * k, 0.01, tip=22 * k)  # spine, built along x then stood up
sp = list(set(v for f in list(bm.faces)[f0:] for v in f.verts))
bmesh.ops.rotate(bm, verts=sp, cent=Vector((0, 0, 0)), matrix=Matrix.Rotation(math.radians(90), 3, 'Y'))
bmesh.ops.translate(bm, verts=sp, vec=Vector((0, YS, Z((732 + 150) / 2))))
djed = finish('djed', bm, paints)

# side by side for the renders; exported at the origin each (bound later on his body)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True)
print('EXPORT', OUT)

# renders: each piece alone, front / 3-4 / side, ortho, flat texture colour on mid grey
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'
sc.view_settings.view_transform = 'Standard'  # the palette's colours as painted
sh = sc.display.shading; sh.light = 'FLAT'; sh.color_type = 'TEXTURE'
sc.world = bpy.data.worlds.new('w'); sc.world.color = (0.12, 0.12, 0.12)
sh.background_type = 'WORLD'
sc.render.resolution_x, sc.render.resolution_y = 1536, 1024
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'
for o in (crosse, fleau, djed):
    for p in (crosse, fleau, djed): p.hide_render = p is not o
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    mid = sum(bb, Vector()) / 8; size = max((max(v[i] for v in bb) - min(v[i] for v in bb)) for i in range(3))
    cam.data.ortho_scale = size * 1.25 * 1.5
    for tag, ang in (('face', 0), ('34', 45), ('profil', 90)):
        r = math.radians(ang); d = Vector((math.sin(r), -math.cos(r), 0))
        cam.location = mid + d * 5; cam.rotation_euler = (math.radians(90), 0, r)
        sc.render.filepath = f'{REN}-{o.name}-{tag}.png'; bpy.ops.render.render(write_still=True)
