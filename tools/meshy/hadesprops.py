"""Hadès's crown and bident, modelled apart from the Meshy body (méthode Thor: thin, spiky or hand-held pieces are
remade by hand) after his sheet « fiche v3 » (xcraft-revues/dieux/hades/chatgpt-fiche-intermediaire/hades-face-v3.png,
1024 x 1536: skull top y 200, sole y 1482, so H = 1282 px) and the isolated views in hades/3d-1512/accessoires/.

Faceted low-poly, matte, painted: each face gets one colour from a gold or night-blue ramp lit from the upper left, as on
the sheet, written into its own small texture (one image per piece, material named after the piece).
Units: the body from skull top to sole is 1.0; the assembly script scales them with the body.
Crown origin: centre of the bottom of its band. Bident origin: the middle of the grip (fist at sheet y 810).

blender -b --factory-startup -P tools/meshy/hadesprops.py -- <out-dir>
"""
import bpy, bmesh, math, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index('--') + 1]
H = 1282.0
px = lambda v: v / H

GOLD = [(0.30, 0.17, 0.05), (0.55, 0.35, 0.10), (0.80, 0.55, 0.18), (0.92, 0.70, 0.30), (0.98, 0.86, 0.56)]
NIGHT = [(0.012, 0.02, 0.05), (0.03, 0.05, 0.11), (0.06, 0.09, 0.19), (0.10, 0.14, 0.27), (0.16, 0.22, 0.38)]
LIGHT = Vector((-0.55, -0.55, 0.62)).normalized()  # upper left of the figure, from the front (-y faces the camera)


def ramp(cols, t):
    t = max(0.0, min(1.0, t)) * (len(cols) - 1)
    i = min(int(t), len(cols) - 2)
    f = t - i
    return tuple(cols[i][k] * (1 - f) + cols[i + 1][k] * f for k in range(3))


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def obj_from_bm(bm, name):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def spike(bm, base_c, base_w, base_d, tip, sides=4, rot=0.0, tan=Vector((1, 0, 0))):
    """A faceted pyramid from a diamond base (half sizes base_w along tan, base_d across) centred at base_c to tip."""
    tan = Vector(tan).normalized()
    across = Vector((0, 0, 1)).cross(tan)
    vs = []
    for i in range(sides):
        a = rot + 2 * math.pi * i / sides
        vs.append(bm.verts.new(base_c + tan * (math.cos(a) * base_w) + across * (math.sin(a) * base_d)))
    t = bm.verts.new(tip)
    for i in range(sides):
        bm.faces.new((vs[i], vs[(i + 1) % sides], t))
    bm.faces.new(list(reversed(vs)))


def prism(bm, z0, z1, r0, r1, sides=8, rot=0.0, cx=0.0, cy=0.0):
    a = [bm.verts.new((cx + math.cos(rot + 2 * math.pi * i / sides) * r0, cy + math.sin(rot + 2 * math.pi * i / sides) * r0, z0)) for i in range(sides)]
    b = [bm.verts.new((cx + math.cos(rot + 2 * math.pi * i / sides) * r1, cy + math.sin(rot + 2 * math.pi * i / sides) * r1, z1)) for i in range(sides)]
    for i in range(sides):
        j = (i + 1) % sides
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(list(reversed(a)))
    bm.faces.new(b)


def crown():
    bm = bmesh.new()
    r = px(88)            # band half width on the sheet
    band = px(30)
    n = 10
    ring_lo = [bm.verts.new((math.cos(2 * math.pi * i / n) * r, math.sin(2 * math.pi * i / n) * r * 0.92, 0)) for i in range(n)]
    ring_hi = [bm.verts.new((math.cos(2 * math.pi * i / n) * r * 1.04, math.sin(2 * math.pi * i / n) * r * 0.96, band)) for i in range(n)]
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((ring_lo[i], ring_lo[j], ring_hi[j], ring_hi[i]))
    # spikes around the band, tallest at the front centre (-y), irregular as on the sheet
    heights = {0: 148, 1: 104, -1: 98, 2: 78, -2: 84, 3: 56, -3: 60, 4: 46, -4: 48, 5: 42}
    widths = {0: 34, 1: 26, -1: 26, 2: 22, -2: 22}
    for k, hgt in heights.items():
        a = -math.pi / 2 + 2 * math.pi * k / n
        c = Vector((math.cos(a) * r * 1.02, math.sin(a) * r * 0.94, band * 0.5))
        w = px(widths.get(k, 20))
        tip = c + Vector((0, 0, px(hgt)))
        tan = Vector((-math.sin(a), math.cos(a), 0))
        lean = Vector((math.cos(a), math.sin(a), 0)) * px(10) + tan * (math.copysign(px(16), k) if k else 0)
        spike(bm, c, w, px(14), tip + lean, sides=4, tan=tan)
    bm.normal_update()
    return obj_from_bm(bm, 'couronne')


def bident():
    bm = bmesh.new()
    top, grip, bottom = 55, 810, 1465
    z = lambda y: px(grip - y)  # sheet y to height above the grip
    r = px(11)
    prism(bm, z(bottom), z(500), r, r, sides=6)                     # night-blue shaft
    prism(bm, z(500), z(470), r * 1.5, r * 1.9, sides=6)             # gold knob
    prism(bm, z(470), z(445), r * 1.9, r * 1.1, sides=6)
    prism(bm, z(445), z(420), r * 1.1, r * 1.6, sides=6)
    prism(bm, z(420), z(395), r * 1.6, r * 2.4, sides=4, rot=math.pi / 4)  # collar under the fork
    # fork: a bar from x 106 to 175 around the shaft at x 140, then two prongs
    cx = 140
    for side in (-1, 1):
        x = px((cx + side * 26) - cx)
        base = Vector((x, 0, z(380)))
        spike(bm, Vector((x * 0.4, 0, z(395))), px(10), px(7), base + Vector((0, 0, px(2))), sides=4)  # arm to the prong
        prism(bm, z(395), z(250), px(9), px(8), sides=4, rot=math.pi / 4, cx=x, cy=0)
        spike(bm, Vector((x, 0, z(250))), px(8) * 1.41, px(8) * 1.41, Vector((x, 0, z(top))), sides=4, rot=math.pi / 4)
    bm.normal_update()
    return obj_from_bm(bm, 'bident')


def paint(ob, size=256, night_below=None):
    """UV each face onto its own cell and fill it with one painted colour (méthode Thor: one texel colour per face)."""
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    uv = bm.loops.layers.uv.new('UVMap')
    faces = list(bm.faces)
    cells = math.ceil(math.sqrt(len(faces)))
    img = bpy.data.images.new(ob.name, size, size)
    pix = [0.0] * (size * size * 4)
    cs = size / cells
    zmin = min(v.co.z for v in bm.verts)
    zmax = max(v.co.z for v in bm.verts)
    for i, f in enumerate(faces):
        cx, cy = i % cells, i // cells
        n = f.normal
        lit = 0.5 + 0.5 * n.dot(LIGHT)
        hz = (f.calc_center_median().z - zmin) / max(1e-6, zmax - zmin)
        night = night_below is not None and f.calc_center_median().z < night_below
        col = ramp(NIGHT if night else GOLD, lit * 0.85 + hz * 0.15)
        for y in range(int(cy * cs), int((cy + 1) * cs)):
            for x in range(int(cx * cs), int((cx + 1) * cs)):
                k = (y * size + x) * 4
                pix[k:k + 4] = [col[0], col[1], col[2], 1.0]
        u0, v0 = (cx + 0.5) / cells, (cy + 0.5) / cells
        for l in f.loops:
            l[uv].uv = (u0, v0)
    img.pixels = pix
    img.file_format = 'PNG'
    bm.to_mesh(me)
    mat = bpy.data.materials.new(ob.name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Metallic'].default_value = 0.0
    bsdf.inputs['Roughness'].default_value = 1.0
    tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
    tex.image = img
    tex.interpolation = 'Closest'
    mat.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    me.materials.append(mat)
    img.pack()


def export(ob, path):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB', export_yup=True)


clear()
c = crown()
paint(c)
export(c, f'{OUT}/hades-couronne.glb')
b = bident()
paint(b, night_below=px(810 - 500) + 1e-4)
export(b, f'{OUT}/hades-bident.glb')
bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/hades-accessoires.blend')
print('PROPS OK', OUT)
