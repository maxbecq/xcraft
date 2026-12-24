"""Frigg's Artefacterie, piste A0 « Le rocher ceint de feu » (backlog 539, the user 23/12): basalt columns in steps, cleft
in front, a bronze anvil on its block in the hollow, two banners, a round kerb of carved stone and its trough of embers, a pale
entrance slab. 3 x 3 tiles, 2.9 high as the board draws it (its caption said 3.65). Its columns stand where the board (4-rocher.png) has them. Front faces -Y.

  blender -b --factory-startup -P tools/blender/dieux/artefacterie_rocher.py -- <out dir> <view,view...> [samples] [px] [height] [folder of basalte-*.png]
Saves <out dir>/artefacterie-rocher.blend and one <view>.png each. Views: planche, trois-quarts, profil, dos, jeu, cote, and close up pierre, socle, proche.
The flames are a stand-in for these renders (collection « repere_feu »), never exported: the game draws its own.
"""
import bmesh
import bpy
import math
import os
import random
import sys
import numpy as np
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
from artefacterie_relief import BEAST, PLATE, carved, crooked, frieze, weather  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
OUT, VIEWS = os.path.abspath(args[0]), [v for v in args[1].split(',') if v]
SAMPLES, PX = int(args[2]) if len(args) > 2 else 64, int(args[3]) if len(args) > 3 else 1024
HIGH = float(args[4]) if len(args) > 4 else 2.9  # its crest (tiles)
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
rng = random.Random(539)
TURN = math.radians(-11)  # the board looks at it 11 degrees off its front


SHEETS = os.path.abspath(args[5]) if len(args) > 5 else os.path.dirname(os.path.abspath(__file__))  # where artefacterie_matiere.py wrote the stone


def lin(h):
    return [((int(h[i:i + 2], 16) / 255) ** 2.2) for i in (0, 2, 4)] + [1]


# --- materials: procedural, to be baked into one texture ---
class Nodes:
    def __init__(self, name, rough=0.85, metal=0.0):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.b = next(n for n in self.t.nodes if n.type == 'BSDF_PRINCIPLED')
        self.b.inputs['Roughness'].default_value = rough
        self.b.inputs['Metallic'].default_value = metal

    def add(self, kind, **kw):
        n = self.t.nodes.new(kind)
        for k, v in kw.items():
            if hasattr(n, k):
                setattr(n, k, v)
            else:
                n.inputs[k].default_value = v
        return n

    def link(self, a, b):
        self.t.links.new(a, b)

    def ramp(self, src, *stops):
        r = self.add('ShaderNodeValToRGB')
        e = r.color_ramp.elements
        while len(e) < len(stops):
            e.new(0.5)
        for el, (p, c) in zip(e, stops):
            el.position, el.color = p, (c if isinstance(c, (list, tuple)) else [c, c, c, 1])
        self.link(src, r.inputs[0])
        return r.outputs[0]

    def mix(self, fac, a, b, how='MIX'):
        n = self.add('ShaderNodeMix', data_type='RGBA', blend_type=how)
        for sock, v in zip((n.inputs[0], n.inputs[6], n.inputs[7]), (fac, a, b)):
            if hasattr(v, 'links'):
                self.link(v, sock)
            else:
                sock.default_value = v
        return n.outputs[2]

    def noise(self, scale, detail=4, dist=0.0, stretch=None):
        c = self.add('ShaderNodeTexCoord').outputs['Object']
        if stretch:
            mp = self.add('ShaderNodeMapping')
            mp.inputs['Scale'].default_value = stretch
            self.link(c, mp.inputs[0])
            c = mp.outputs[0]
        n = self.add('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value, n.inputs['Detail'].default_value, n.inputs['Distortion'].default_value = scale, detail, dist
        self.link(c, n.inputs['Vector'])
        return n.outputs[0]

    def wear(self, radius=0.02):
        """1 on the edges, 0 on the flats."""
        bv = self.add('ShaderNodeBevel', samples=6)
        bv.inputs['Radius'].default_value = radius
        g = self.add('ShaderNodeNewGeometry')
        d = self.add('ShaderNodeVectorMath', operation='DOT_PRODUCT')
        self.link(bv.outputs[0], d.inputs[0])
        self.link(g.outputs['Normal'], d.inputs[1])
        return self.ramp(d.outputs['Value'], (0.80, 1.0), (0.985, 0.0))

    def done(self, col, height=None, strength=0.35, dist=0.02, lit=True):
        if lit:  # the drawing's light, painted into the colour itself (paint_light)
            col = self.mix(1.0, col, self.add('ShaderNodeAttribute', attribute_name='peint').outputs['Color'], 'MULTIPLY')
            col = self.mix(1.0, col, self.add('ShaderNodeAttribute', attribute_type='VIEW_LAYER', attribute_name='gain').outputs['Color'], 'MULTIPLY')
        self.link(col, self.b.inputs['Base Color'])
        if height is not None:
            b = self.add('ShaderNodeBump')
            b.inputs['Strength'].default_value, b.inputs['Distance'].default_value = strength, dist
            self.link(height, b.inputs['Height'])
            self.link(b.outputs[0], self.b.inputs['Normal'])
        return self.m


STONE, STONE_TOP = lin('726C69'), lin('7F7F81')  # its mean shades


def basalt():
    """The drawing's own stone (artefacterie_matiere.py), laid round each column and over its top, each from its own spot."""
    n = Nodes('basalte', 0.82)
    n.b.inputs['Specular IOR Level'].default_value = 0.3
    fac = lambda name: n.add('ShaderNodeAttribute', attribute_name=name).outputs['Fac']
    by = lambda c, m: n.mix(1.0, c, m, 'MULTIPLY')

    def sheet(name, at, wide, tall):
        mp = n.add('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = (1 / wide, 1 / tall, 1)
        n.link(n.add('ShaderNodeAttribute', attribute_name=at).outputs['Vector'], mp.inputs[0])
        t = n.add('ShaderNodeTexImage', interpolation='Cubic')
        t.image = bpy.data.images.load(os.path.join(SHEETS, name))
        t.image.colorspace_settings.name = 'Non-Color'
        n.link(mp.outputs[0], t.inputs[0])
        return t.outputs[0]

    top = fac('haut')
    grain = n.mix(top, sheet('basalte-faces.png', 'face', 2.4, 4.4), sheet('basalte-sommets.png', 'dessus', 1.4, 1.4))
    col = by(n.mix(top, STONE, STONE_TOP), n.ramp(fac('ton'), (0, [.70, .74, .82, 1]), (1, [1.24, 1.17, 1.07, 1])))
    marks = n.ramp(n.noise(6.5, 5, .4), (.36, .35), (.62, 1.0))  # its speckle dense here, worn away there
    col = by(col, n.mix(marks, [1, 1, 1, 1], n.mix(1.0, grain, grain, 'ADD')))
    col = by(col, n.ramp(n.noise(3.2, 4, .5), (.36, [.74, .77, .83, 1]), (.52, [1, 1, 1, 1]), (.68, [1.16, 1.12, 1.06, 1])))
    worn = n.ramp(grain, (.30, 0.3), (.50, .95))
    worn = by(worn, n.ramp(n.noise(11, 4), (.38, .15), (.58, 1.0)))  # the light catches an edge here and there
    col = n.mix(by(n.mix(1.0, n.wear(0.014), fac('arete'), 'ADD'), worn), col, lin('CFC6BB'))
    col = n.mix(by(fac('levre'), worn), col, lin('A0988F'))
    col = n.mix(n.ramp(fac('creux'), (.15, 0.0), (.6, 1.0)), col, lin('1E1916'))
    return n.done(col, grain, 0.35, 0.006)


def bronze(name, base, dark, pale, rough=0.42):
    n = Nodes(name, rough, 0.75)
    col = n.ramp(n.noise(6, 6), (0.32, lin(dark)), (0.55, lin(base)))
    col = n.mix(n.wear(0.012), col, lin(pale))
    return n.done(col, n.noise(24, 5), 0.22, 0.01)


def stone(name, a, b, dark, rough=0.85, carved=False):
    """`carved`: the shade of its own relief painted in (the attribute `trait`, 1 at .5)."""
    n = Nodes(name, rough)
    col = n.ramp(n.noise(5, 7), (0.33, lin(a)), (0.62, lin(b)))
    grit = n.noise(60, 5)
    col = n.mix(n.ramp(n.noise(4, 8, 0.8), (0.36, 0.6), (0.52, 0.0)), col, lin(dark))
    col = n.mix(n.ramp(grit, (0.30, 0.6), (0.40, 0.0)), col, lin(dark))
    col = n.mix(n.wear(0.012), col, lin('DDD3C2'))
    if carved:
        t = n.add('ShaderNodeAttribute', attribute_name='trait').outputs['Color']
        col = n.mix(1.0, col, n.mix(1.0, t, t, 'ADD'), 'MULTIPLY')
    return n.done(col, n.mix(0.5, grit, n.noise(9, 6)), 0.4, 0.015)


def cloth():
    n = Nodes('toile', 1.0)
    n.b.inputs['Specular IOR Level'].default_value = 0.05
    weave = n.noise(90, 2)
    return n.done(n.ramp(weave, (0.3, lin('2238A2')), (0.7, lin('2A44B4'))), weave, 0.12, 0.003)


def gravel():
    n = Nodes('gravier', 0.95)
    v = n.add('ShaderNodeTexVoronoi')
    v.inputs['Scale'].default_value = 85  # fine: small stones of every shade, no scales
    n.link(n.add('ShaderNodeTexCoord').outputs['Object'], v.inputs['Vector'])
    each = n.add('ShaderNodeSeparateXYZ')
    n.link(v.outputs['Color'], each.inputs[0])
    col = n.ramp(each.outputs[0], (0.0, lin('2C221D')), (0.55, lin('5B483E')), (0.9, lin('80695C')), (1.0, lin('A8917F')))
    col = n.mix(1.0, col, n.ramp(n.noise(9, 6), (.35, [.6, .58, .56, 1]), (.65, [1.15, 1.1, 1.05, 1])), 'MULTIPLY')
    return n.done(col, n.ramp(v.outputs['Distance'], (0.0, 1.0), (0.7, 0.0)), 0.8, 0.012)


def embers():
    n = Nodes('artefacterie_braises_lueur', 0.9)
    v = n.add('ShaderNodeTexVoronoi')
    v.inputs['Scale'].default_value = 24
    n.link(n.add('ShaderNodeTexCoord').outputs['Object'], v.inputs['Vector'])
    col = n.ramp(v.outputs['Distance'], (0.0, lin('FFB23C')), (0.35, lin('F0650F')), (0.7, lin('5A1503')))
    n.link(col, n.b.inputs['Emission Color'])
    n.b.inputs['Emission Strength'].default_value = 1.8
    return n.done(col, lit=False)


SOCLE = ('867366', 'AE9988', '4C3B33')  # its carved ring: a stone between the basalt and the pale kerb
M = dict(basalt=basalt(), frise=stone('socle_grave', *SOCLE, carved=True), socle=stone('socle', *SOCLE), gold=bronze('bronze_clair', '9A772B', '5C4417', 'E2BF68', 0.38),
         kerb=stone('margelle', '9A7F72', 'B79C8C', '5C463C'), pale=stone('dalle', '9C8779', 'B7A394', '55433A'), cloth=cloth(), gravel=gravel(), embers=embers())


# --- shapes ---
def finish(bm, name, m, bevel=0.0, coll=None):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    (coll or sc.collection).objects.link(o)
    me.materials.append(m)
    if bevel:
        b = o.modifiers.new('b', 'BEVEL')
        b.width, b.segments, b.limit_method, b.angle_limit = bevel, 1, 'ANGLE', math.radians(35)
    return o


def loft(rings, cap=True):
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in r] for r in rings]
    bm.verts.index_update()
    k = len(rings[0])
    for a, b in zip(vs, vs[1:]):
        for i in range(k):
            bm.faces.new((a[i], a[(i + 1) % k], b[(i + 1) % k], b[i]))
    if cap:
        bm.faces.new(vs[0][::-1])
        bm.faces.new(vs[-1])
    return bm


def box(name, m, c, size, yaw=0.0, bevel=0.012, jit=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2])) + Vector([rng.uniform(-jit, jit) for _ in range(3)])
        v.co = Matrix.Rotation(yaw, 3, 'Z') @ v.co + Vector(c)
    return finish(bm, name, m, bevel)


def ring(name, m, prof, n, a0=0.0, a1=2 * math.pi, bevel=0.0):
    """A profile (r, z) turned round the axis, a closed loop of it."""
    full = a1 - a0 > 6.28
    bm = bmesh.new()
    rows = [[bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for r, z in prof] for a in (a0 + (a1 - a0) * i / n for i in range(n if full else n + 1))]
    k = len(prof)
    for i in range(n):
        p, q = rows[i], rows[(i + 1) % len(rows)]
        for j in range(k):
            bm.faces.new((p[j], q[j], q[(j + 1) % k], p[(j + 1) % k]))
    if not full:
        bm.faces.new(rows[0])
        bm.faces.new(rows[-1][::-1])
    return finish(bm, name, m, bevel)


FINE = 0.0045  # the detailed columns' mesh
R = 0.163  # a column's radius: neighbours just touch
# (x, y, height) in the board's own frame: x to its right, y away from the eye
COLS = [
    (-.76, -.62, 1.92), (-.49, -.71, 1.97),                                        # front left, the banner's pair
    (-.96, -.22, 1.90), (-.74, -.30, 2.18), (-.50, -.42, 2.05),
    (-.90, .07, 2.14), (-.62, -.01, 2.42), (-.34, -.12, 2.36), (-.68, .30, 2.24), (-.45, .22, 2.40),
    (.46, -.53, 2.13), (.72, -.42, 2.09),                                          # front right
    (.38, -.20, 2.42), (.64, -.12, 2.64), (.89, -.13, 2.40),
    (-.21, .13, 3.20), (.07, .10, 3.16), (.34, .09, 3.10),                         # the crest's front
    (-.36, .42, 3.14), (-.09, .36, 3.65), (.20, .35, 3.58), (.10, .60, 3.52), (.48, .37, 2.86), (.44, .64, 3.02), (.74, .20, 2.52),
    (-.16, .68, 3.02), (-.45, .72, 2.36), (.72, .50, 2.22), (.30, .90, 2.36), (.02, .93, 2.18), (-.70, .58, 1.80), (-.26, .96, 1.62),
    (.58, .80, 1.78), (.95, .16, 1.86), (-.95, .34, 1.66),
]


LEAN, YAWS = {}, {}
# broken columns: (which way the corner lies, how steep the break, how far in from the rim)
BROKEN = {17: [(-60, 62, .15), (20, 74, .07)], 13: [(-20, 66, .11)], 5: [(-110, 58, .17), (170, 72, .08)], 2: [(-130, 64, .10)],
          15: [(-150, 70, .09)], 20: [(-35, 72, .08)], 10: [(-100, 74, .07)], 8: [(-80, 60, .18)], 27: [(60, 58, .16)], 30: [(110, 62, .12)], 22: [(10, 60, .13)], 4: [(-20, 72, .08)]}


def column(i, x, y, h):
    r = random.Random(1000 + i)
    yaw = YAWS[i] = math.radians(8) + r.uniform(-.07, .07)
    rad = [R * r.uniform(.93, 1.05) for _ in range(6)]
    lean = Vector((r.uniform(-.018, .018), r.uniform(-.018, .018)))
    LEAN[i] = lean
    zs = [.08] + sorted(h * k + r.uniform(-.05, .05) for k in (.3, .56, .8)) + [h]
    tilt = Vector((r.uniform(-.16, .16), r.uniform(-.2, .05)))
    chip = r.randrange(6) if r.random() < .55 else -1
    rows = []
    for j, z in enumerate(zs):
        row = []
        for k in range(6):
            a = yaw + k * math.pi / 3
            q = rad[k] * (1 + r.uniform(-.008, .008)) * (1 - .05 * z / 3.65)
            p = Vector((q * math.cos(a), q * math.sin(a)))
            zz = z + (p.dot(tilt) if z == h else 0)
            if z == h and k == chip:
                zz -= r.uniform(.03, .06)
                p *= .9
            row.append((x + p.x + lean.x * z, y + p.y + lean.y * z, zz))
        rows.append(row)
    bm = loft(rows, cap=False)
    rim = sorted(bm.verts, key=lambda v: v.index)[-6:]
    z0 = sum(v.co.z for v in rim) / 6
    top = [bm.verts.new((x + (v.co.x - x) * .5, y + (v.co.y - y) * .5, z0 + (v.co.z - z0) * .45 + r.uniform(-.008, .012))) for v in rim]  # broken, not sawn
    for k in range(6):
        bm.faces.new((rim[k], rim[(k + 1) % 6], top[(k + 1) % 6], top[k]))
    bm.faces.new(top)
    for way, dip, bite in BROKEN.get(i, ()):  # a corner gone: cut off slantwise, `bite` in from the rim, `dip` steep
        w = Vector((math.cos(math.radians(way)), math.sin(math.radians(way)), 0))
        n = (w * math.sin(math.radians(dip)) + Vector((0, 0, math.cos(math.radians(dip))))).normalized()
        q = Vector((x + lean.x * h, y + lean.y * h, z0)) + w * (R - bite)
        geo = bm.verts[:] + bm.edges[:] + bm.faces[:]
        cut = bmesh.ops.bisect_plane(bm, geom=geo, plane_co=q, plane_no=n, clear_outer=True)['geom_cut']
        bmesh.ops.contextual_create(bm, geom=[g for g in cut if isinstance(g, bmesh.types.BMEdge)])
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)  # closed, or it cannot be remeshed
    return finish(bm, f'colonne{i:02d}', M['basalt'], 0.004)


COLS = [(x, y, h * HIGH / 3.65) for x, y, h in COLS]
FLAT = HIGH / 3.65
COLS.append((.07, -.55, .82))  # the drop hammer: one more of its columns, hung over the anvil
ROCK = [column(i, *c) for i, c in enumerate(COLS)]


# its cracks: column, face (4 to the front, 3 to its left, 5 to its right), from (across the face -.5 to .5, share of its height) to
CRACKS = [(15, 4, (.15, 1), (.30, .80)), (5, 4, (-.2, 1), (.1, .70)), (13, 4, (.25, 1), (-.05, .74)), (8, 3, (.1, 1), (-.2, .66)), (22, 5, (0, 1), (.2, .6)),
          (2, 3, (-.35, .78), (1.4, .50)), (6, 4, (-.4, .62), (.95, .76)), (11, 4, (-.3, .86), (.9, .68)), (24, 5, (-.45, .8), (.6, .62)), (18, 3, (.0, .97), (1.15, .82)),
          (0, 4, (.28, .72), (-.30, .36)), (10, 3, (.25, .66), (-.05, .40)), (14, 4, (-.2, .60), (.2, .36)), (16, 4, (-.25, .72), (.05, .50)), (4, 4, (.2, .94), (-.55, .70)),
          (29, 1, (.1, 1), (-.2, .5)), (27, 0, (-.3, .8), (1.2, .55)), (32, 1, (.2, .7), (-.2, .3)), (30, 2, (0, 1), (.2, .55)), (34, 2, (-.3, .8), (.8, .5))]


def worn(i):
    """The column in full detail, for the renders and the bake: remeshed fine, then chipped, cracked, its top slated."""
    o, (x, y, h) = ROCK[i], COLS[i]
    b = o.modifiers.new('fin', 'REMESH')
    b.mode, b.voxel_size = 'VOXEL', FINE
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    o.modifiers.clear()
    p = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', p)
    r = np.random.default_rng(700 + i)
    lines = [crooked(r, ((f + a[0]) * R, a[1] * h), ((f + b[0]) * R, b[1] * h), .017) for c, f, a, b in CRACKS if c == i]
    nrm = np.empty(len(p), np.float32)
    me.vertex_normals.foreach_get('vector', nrm)
    nrm = nrm.reshape(-1, 3).astype(float)
    q, face, over, deep, lip, rib = weather(p.reshape(-1, 3).astype(float), nrm, 40 + i, lines, R, YAWS[i], x, y, LEAN[i], h)
    me.vertices.foreach_set('co', q.astype(np.float32).ravel())
    for name, v in (('creux', deep), ('levre', lip), ('arete', rib), ('haut', nrm[:, 2] > .2), ('ton', np.full(len(q), r.random()))):
        me.attributes.new(name, 'FLOAT', 'POINT').data.foreach_set('value', v.astype(np.float32))
    for name, v in (('face', face), ('dessus', over)):
        me.attributes.new(name, 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', v.astype(np.float32).ravel())
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    me.materials.clear()
    me.materials.append(M['basalt'])
    me.update()
    o.data = me


f = Nodes('fissure', 1.0)
f.b.inputs['Base Color'].default_value = lin('171412')
M['fissure'] = f.m

# the ground of the hollow, rough gravel
bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=34, y_segments=34, size=1.2)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.length > 1.2], context='VERTS')
for v in bm.verts:
    v.co.z = .135 + .03 * noise.noise(v.co * 5) + .02 * noise.noise(v.co * 14)
finish(bm, 'sol', M['gravel'])

# the kerb: pale stones round the hollow, the trough of embers, the carved ring
N = 30
for i in range(N):
    a = 2 * math.pi * i / N
    g = rng.uniform(.006, .012)
    h = .235 + rng.uniform(-.008, .008)
    ring('margelle', M['kerb'], [(1.12, .02), (1.245, .02), (1.245, h), (1.12, h)], 2, a + g / 2, a + 2 * math.pi / N - g / 2, .01)
ring('braises', M['embers'], [(1.235, .10), (1.38, .10), (1.38, .165), (1.235, .165)], 72)
ring('fond', M['fissure'], [(.2, .0), (1.40, .0), (1.40, .04), (.2, .04)], 48)
JOINTS = [math.radians(-74.5 + 45 * i + s * 45 * PLATE / 2 / (BEAST + PLATE)) for i in range(8) for s in (-1, 1)]
for a, b in zip(JOINTS, JOINTS[1:] + [JOINTS[0] + 2 * math.pi]):  # a block to a rune, a long one to a beast
    ring('bande', M['socle'], [(1.375, 0), (1.46, 0), (1.46, .026), (1.436, .032), (1.436, .218), (1.462, .226), (1.462, .25), (1.375, .25)], max(2, round((b - a) * 11)), a + .003, b - .003, bevel=.008)
nu, nv = 4200, 84  # its frieze: eight ribbon beasts and the runes, the entrance slab over a plate and a tail, never a head
turn, high = (g.ravel() for g in np.meshgrid(np.arange(nu) / nu, np.linspace(-.5, .5, nv)))
up, trait = carved(frieze(turn, high * 1.03).reshape(nv, nu))
a, rr = turn * 2 * math.pi + math.radians(-74.5), 1.434 + .016 * up.ravel()
for b in JOINTS:
    trait = trait * (1 - .8 * np.exp(-(((a.reshape(nv, nu) - b + math.pi) % (2 * math.pi) - math.pi) / .0035) ** 2))
me = bpy.data.meshes.new('frise')
k = (np.arange(nv - 1)[:, None] * nu + np.arange(nu)).ravel()
j = (np.arange(nv - 1)[:, None] * nu + (np.arange(nu) + 1) % nu).ravel()
me.from_pydata(np.stack([rr * np.cos(a), rr * np.sin(a), .125 + .186 * high], 1), [], np.stack([k, j, j + nu, k + nu], 1))
me.attributes.new('trait', 'FLOAT', 'POINT').data.foreach_set('value', (trait.ravel() / 2).astype(np.float32))
me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
me.materials.append(M['frise'])
FRISE = bpy.data.objects.new('frise', me)
sc.collection.objects.link(FRISE)

# the entrance slab, over the trough, along its own way in
A = math.radians(-79)
d = Vector((math.cos(A), math.sin(A), 0))
box('dalle', M['pale'], d * 1.27 + Vector((0, 0, .15)), (.40, .46, .30), A + math.pi / 2, .016, .006)

# the anvil on its block
C = Vector((.07, -.55, 0))
YAW = math.radians(6)
box('bloc', M['pale'], C + Vector((0, 0, .27)), (.50, .36, .36), YAW, .016, .008)
prof = [(-.17, .13, .0), (-.17, .13, .045), (-.105, .08, .075), (-.095, .07, .115), (-.20, .10, .175), (-.235, .115, .20), (-.235, .115, .285)]  # half length, half width, z
rows = [[(-a, -b, z), (a, -b, z), (a, b, z), (-a, b, z)] for a, b, z in prof]
anvil = [finish(loft(rows), 'enclume', M['gold'], .009)]
horn = [[(-.22 - .19 * t, .10 * (1 - t) ** .7 * math.cos(q) + 0, .235 + .022 * t + (.045 * (1 - t) ** .7 + .004) * math.sin(q)) for q in (2 * math.pi * k / 8 for k in range(8))] for t in (0, .25, .5, .75, .93, 1)]
anvil.append(finish(loft(horn), 'corne', M['gold']))
for o in anvil:
    o.matrix_world = Matrix.Translation(C + Vector((0, 0, .45))) @ Matrix.Rotation(YAW, 4, 'Z')

# the drop hammer (the user, 24/12): that column shod in bronze, held up at rest, running in a collar the columns on
# either side carry; the game drops it on the anvil and lifts it again (unitfx.ts artefactFx), STROKE down
STROKE, FACE = .50, .45 + .285
hexa = lambda k, z: [(C.x + k * math.cos(a), C.y + k * math.sin(a), z) for a in (math.radians(8) + j * math.pi / 3 for j in range(6))]
ram = ROCK[-1]
shoe = finish(loft([hexa(.150, .0), hexa(.178, .03), hexa(.178, .11), hexa(.166, .13), hexa(.166, .165)]), 'pilon_sabot', M['gold'], .008)
ram.name = 'pilon'
for o in (ram, shoe):
    o.location.z = FACE + STROKE
bm = bmesh.new()
rows = [[bm.verts.new(p) for p in hexa(k, z)] for k, z in ((.180, 1.41), (.232, 1.41), (.232, 1.485), (.180, 1.485))]
for a, b in zip(rows, rows[1:] + rows[:1]):
    for j in range(6):
        bm.faces.new((a[j], a[(j + 1) % 6], b[(j + 1) % 6], b[j]))
finish(bm, 'collier', M['gold'], .008)
for x0, x1 in ((-.44, C.x - .20), (C.x + .20, .46)):
    box('traverse', M['gold'], ((x0 + x1) / 2, C.y, 1.448), (x1 - x0, .07, .055), 0, .010)


def banner(x, y, z0, z1, w, yaw, seed):
    bm, nx, nz = bmesh.new(), 8, 7
    g = []
    for t in (0, .012):
        for j in range(nz + 1):
            for i in range(nx + 1):
                u, v = i / nx - .5, j / nz
                wave = .011 * math.sin(u * 10 + seed) * v + .010 * math.sin(v * 6 + seed * 2 + u * 3)
                g.append(bm.verts.new((u * w * (1 - .03 * math.sin(v * 3)), wave + t, z1 + (z0 - z1) * v + .003 * v * math.sin(u * 5 + seed))))
    k = (nx + 1) * (nz + 1)
    for s in (0, k):
        for j in range(nz):
            for i in range(nx):
                q = s + j * (nx + 1) + i
                bm.faces.new((g[q], g[q + 1], g[q + nx + 2], g[q + nx + 1]))
    edge = [i for i in range(nx)] + [j * (nx + 1) + nx for j in range(nz)] + [nz * (nx + 1) + i for i in range(nx, 0, -1)] + [j * (nx + 1) for j in range(nz, 0, -1)]
    for a, b in zip(edge, edge[1:] + edge[:1]):
        bm.faces.new((g[a], g[b], g[b + k], g[a + k]))
    o = finish(bm, 'banniere', M['cloth'])
    for p in o.data.polygons:
        p.use_smooth = True
    at = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(yaw, 4, 'Z')
    o.matrix_world = at
    b = box('barre', M['gold'], (0, .005, z1 + .02), (w + .09, .055, .055), 0, .010)
    b.matrix_world = at


banner(-.53, -.905, 1.50 * FLAT - .8, 1.50 * FLAT, .32, math.radians(4), 1)
banner(.70, -.665, 1.55 * FLAT - .83, 1.55 * FLAT, .32, math.radians(9), 2.4)

root = bpy.data.objects.new('artefacterie', None)
sc.collection.objects.link(root)
for o in list(sc.collection.objects):
    if o != root:
        o.parent = root
root.rotation_euler.z = TURN
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
pts, tris = [], 0
for o in sc.collection.objects:
    if o.type == 'MESH' and o != FRISE:  # the frieze will be baked on the plain band
        me = o.evaluated_get(dg).to_mesh()
        me.calc_loop_triangles()
        tris += len(me.loop_triangles)
        pts += [o.matrix_world @ v.co for v in me.vertices]
print('TAILLE', *(round(max(p[i] for p in pts) - min(p[i] for p in pts), 2) for i in range(3)), 'haut', round(max(p.z for p in pts), 2), 'triangles', tris)

# --- the stand-in fire, for the renders only ---
fire = bpy.data.collections.new('repere_feu')
sc.collection.children.link(fire)
fm = Nodes('flamme')
lw = fm.add('ShaderNodeSeparateXYZ')
fm.link(fm.add('ShaderNodeTexCoord').outputs['Generated'], lw.inputs[0])
em = fm.add('ShaderNodeEmission')
fm.link(fm.ramp(lw.outputs[2], (0, lin('FFD76A')), (.45, lin('FF9A20')), (1, lin('F0500A'))), em.inputs[0])
em.inputs[1].default_value = 2.2
fm.link(em.outputs[0], next(n for n in fm.t.nodes if n.type == 'OUTPUT_MATERIAL').inputs[0])
fr = random.Random(7)
for i in range(74):
    a = 2 * math.pi * i / 74 + fr.uniform(-.03, .03)
    if abs((a - math.radians(281) + math.pi) % (2 * math.pi) - math.pi) < .2:
        continue
    r, h, w = 1.31 + fr.uniform(-.03, .03), fr.choice((.12, .2, .26, .36, .48)) * fr.uniform(.8, 1.15), fr.uniform(.024, .038)
    ph = fr.uniform(0, 6)
    rows = []
    for t in (0, .15, .35, .6, .82, 1):
        q = w * (1 - t) ** .8 * (1 + 1.1 * t) + .001
        sway = .035 * math.sin(ph + 4 * t) * t
        rows.append([(r * math.cos(a) + sway + q * math.cos(b), r * math.sin(a) + q * math.sin(b), .15 + h * t) for b in (2 * math.pi * k / 7 for k in range(7))])
    o = finish(loft(rows), 'flamme', fm.m, coll=fire)
    for p in o.data.polygons:
        p.use_smooth = True
    o.matrix_world = Matrix.Rotation(TURN, 4, 'Z')
# --- renders ---
stage = bpy.data.collections.new('plateau')
sc.collection.children.link(stage)
g = Nodes('sol_rendu', 0.9)
g.b.inputs['Base Color'].default_value = lin('8F8F92')
bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=40)
finish(bm, 'plateau', g.m, coll=stage)
sun = bpy.data.lights.new('soleil', 'SUN')
sun.energy, sun.angle, sun.color = 3.2, .06, lin('FFE2B8')[:3]  # the game's own (biome.ts), behind to the left: it only takes the tops
so = bpy.data.objects.new('soleil', sun)
stage.objects.link(so)
sc.world = bpy.data.worlds.new('w')
sc.world.use_nodes = True
bg = next(n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs[0].default_value = (1, 1, 1, 1)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
stage.objects.link(cam)
sc.camera = cam
sc.render.engine = 'CYCLES'
sc.cycles.samples, sc.cycles.use_denoising = SAMPLES, False  # it would wipe the stone's speckle
sc.cycles.filter_width = 1.0
try:
    pr = bpy.context.preferences.addons['cycles'].preferences
    pr.compute_device_type = 'METAL'
    pr.get_devices()
    for dv in pr.devices:
        dv.use = True
    sc.cycles.device = 'GPU'
except Exception as e:
    print('CPU', e)
sc.view_settings.view_transform = 'Standard'
sc.render.image_settings.file_format = 'PNG'
bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/artefacterie-rocher.blend')  # its columns still plain: the fine ones weigh 200 MB
for i in range(len(COLS)):
    worn(i)


def brush(o):
    """By hand over the baked light, as the drawing has it: each column one blue-grey pale face and its neighbours brown
    and dark, the fire's orange up its lower third, the gaps deep and warm; the cloth warmed toward its foot."""
    me, n = o.data, len(o.data.vertices)
    c, p, v = np.empty(n * 4, np.float32), np.empty(n * 3, np.float32), np.empty(n * 3, np.float32)
    me.attributes['peint'].data.foreach_get('color', c)
    me.vertices.foreach_get('co', p)
    me.vertex_normals.foreach_get('vector', v)
    c, p, v = c.reshape(-1, 4), p.reshape(-1, 3), v.reshape(-1, 3)
    L = c[:, :3]
    if o in ROCK:
        i = ROCK.index(o)
        t = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
        shade = np.maximum(L.mean(1, keepdims=True), 1e-4)
        L = L * np.clip(shade / .55, .02, 1.5) ** .45  # deeper gaps, clearer lights
        front = YAWS[i] - math.pi / 2
        off = np.abs((np.arctan2(v[:, 1], v[:, 0]) - front + math.pi) % (2 * math.pi) - math.pi)
        side = (t(math.radians(24), math.radians(36), off) * t(.75, .5, np.abs(v[:, 2])))[:, None]
        L = L * ((1 - side) * np.array([1.03, 1.06, 1.11]) * (1 - .14 * np.clip(v[:, 2:3], 0, 1)) + side * np.array([.74, .60, .49]))
        # A0's dark stone once in the game, whose sun falls on the tops: they come down further than the faces
        L = L * np.array([.30, .355, .42]) * (1.3 - .6 * side) * (1 - .40 * np.clip(v[:, 2:3], 0, 1))
        z = p[:, 2:3] + o.location.z
        out = np.clip((v[:, :1] * p[:, :1] + v[:, 1:2] * p[:, 1:2]) / np.maximum(np.hypot(p[:, :1], p[:, 1:2]), .1), 0, 1)
        far = t(.35, 1.05, np.hypot(p[:, :1], p[:, 1:2]))  # the ring is near the outer ones
        open_ = np.clip(shade / .35, .12, 1)
        glow = np.exp(-(np.maximum(z - .12, 0) / .72) ** 1.3) * (.35 + .65 * out) * (.35 + .65 * far) * open_
        low = 1 - .30 * np.exp(-(z / .45) ** 2)  # its foot smoked darker
        L = L * low + glow * np.array([1.25, .38, .09]) * 3.6
    elif me.materials and o.name.startswith('banniere'):
        k = 1 - (p[:, 2:3] - p[:, 2].min()) / max(1e-6, np.ptp(p[:, 2]))
        L = L * (1 + k ** 1.5 * np.array([3.2, .7, -.08])) * .8
    elif o == FRISE:
        L = L * 1.15  # upright, it takes little of the sun: its figures must read from above
    else:
        L = L * .8  # in the game's own light, no more toning down there
    c[:, :3] = L
    me.attributes['peint'].data.foreach_set('color', c.ravel())


def paint_light(samples=48):
    """The drawing's light, baked in the attribute `peint` every material multiplies its colour by: a warm sun from the
    front right with its shadows, a cool sky, the ring of fire's glow climbing from the foot. The game then needs none."""
    things = [o for o in sc.collection.objects if o.type == 'MESH']
    for o in things:
        if o in ROCK or o == FRISE:
            continue
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        o.modifiers.clear()
        bm = bmesh.new()
        bm.from_mesh(me)
        for _ in range(6):  # fine enough to hold a shadow's edge
            long = [e for e in bm.edges if e.calc_length() > .022]
            if not long:
                break
            bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=True)
        if (sum(f.normal.z for f in bm.faces) if o.name.startswith('sol') else bm.calc_volume(signed=True)) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)  # inside out, it would take no light
        bm.to_mesh(me)
        bm.free()
        o.data = me
    lights = bpy.data.collections.new('peinture')
    sc.collection.children.link(lights)

    def light(kind, energy, colour, at, soft):
        li = bpy.data.lights.new('peinture', kind)
        li.energy, li.color = energy, colour
        setattr(li, 'angle' if kind == 'SUN' else 'shadow_soft_size', soft)
        o = bpy.data.objects.new('peinture', li)
        o.location = at
        lights.objects.link(o)
        return o

    az, el = math.radians(-38), math.radians(44)
    to = Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el)))
    light('SUN', 4.7, (1, .96, .92), (0, 0, 5), .05).rotation_euler = to.to_track_quat('Z', 'Y').to_euler()
    for i in range(16):
        a = 2 * math.pi * i / 16
        for r, z, e in ((1.33, .36, 2.8), (1.42, .80, 4.0)):  # the flames, and the glow above them
            light('POINT', e, (1, .40, .07), (r * math.cos(a), r * math.sin(a), z), .15)
    hidden = [o for c in (fire, stage) for o in c.objects if o != cam]
    for o in hidden:
        o.hide_render = True
    bg.inputs[0].default_value, bg.inputs[1].default_value = (.60, .66, .78, 1), .36
    grey = bpy.data.materials.new('gris')
    grey.use_nodes = True
    next(n for n in grey.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = (.3, .27, .25, 1)
    kept = {}
    for o in things:
        kept[o] = list(o.data.materials)
        o.data.attributes.new('peint', 'FLOAT_COLOR', 'POINT')
        o.data.color_attributes.active_color = o.data.color_attributes['peint']
        for k in range(len(kept[o])):
            o.data.materials[k] = grey
    n, sc.cycles.samples = sc.cycles.samples, samples
    for o in things:
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='VERTEX_COLORS')
    sc.cycles.samples = n
    for o in things:
        brush(o)
        for k, m in enumerate(kept[o]):
            o.data.materials[k] = m
    for o in hidden:
        o.hide_render = False
    for o in list(lights.objects):
        bpy.data.objects.remove(o)


paint_light()


def flat(on):
    """Colour alone, no light at all (on), or lit again."""
    for m in bpy.data.materials:
        t = m.node_tree
        b = t and next((x for x in t.nodes if x.type == 'BSDF_PRINCIPLED'), None)
        if not b or m.name.endswith('_lueur') or m.name == 'flamme':
            continue
        out = next(x for x in t.nodes if x.type == 'OUTPUT_MATERIAL')
        if on:
            e = t.nodes.new('ShaderNodeEmission')
            src = b.inputs['Base Color']
            if src.links:
                t.links.new(src.links[0].from_socket, e.inputs[0])
            else:
                e.inputs[0].default_value = src.default_value
            t.links.new(e.outputs[0], out.inputs[0])
        else:
            t.links.new(b.outputs[0], out.inputs[0])


# yaw of the eye from the front (degrees to its left), pitch, distance (0: orthographic), what it frames, its height
V = {'couleur': (11, 40, 9.5, 3.85 + 1.1 * (HIGH - 2.9), 1.12 + .42 * (HIGH - 2.9)), 'planche': (11, 40, 9.5, 3.85 + 1.1 * (HIGH - 2.9), 1.12 + .42 * (HIGH - 2.9)), 'trois-quarts': (50, 35, 11, 4.0, 1.2), 'profil': (90, 12, 11, 4.0, 1.4), 'dos': (190, 35, 11, 4.0, 1.2), 'pierre': (20, 30, 9.5, 1.5, 1.75), 'socle': (28, 22, 9.5, 1.35, .22), 'proche': (22, 30, 9.5, 2.0, .75), 'jeu': (45, 35, 0, 16, 1.0), 'cote': (45, 35, 0, 8.4, 1.05)}
AIM = {'pierre': (-.25, -.2), 'socle': (-.62, -1.2), 'proche': (-.75, -.85)}
for name in VIEWS:
    yaw, pitch, dist, span, look = V[name]
    a, p = math.radians(-90 - yaw), math.radians(pitch)
    e = Vector((math.cos(a) * math.cos(p), math.sin(a) * math.cos(p), math.sin(p)))
    cam.data.type = 'PERSP' if dist else 'ORTHO'
    cam.data.ortho_scale = span
    if dist:
        cam.data.angle = 2 * math.atan(span / 2 / dist)
    aim = Vector((*AIM.get(name, (0, 0)), look))
    cam.location = aim + e * (dist or 30)
    cam.rotation_euler = (-e).to_track_quat('-Z', 'Y').to_euler()
    game = name in ('jeu', 'cote')  # the game's light (its sun, its sky, its room of soft light), else a plain white dome
    so.hide_render = not game
    back = Matrix.Rotation(a + math.pi / 2, 3, 'Z') @ Vector((-.16, .56, .93))
    so.rotation_euler = back.to_track_quat('Z', 'Y').to_euler()
    bg.inputs[0].default_value, bg.inputs[1].default_value = ((.80, .86, 1, 1), .62) if game else ((1, 1, 1, 1), 1.0)
    flat(name == 'couleur')
    sc['gain'] = [1.6] * 3 if game else [1.0] * 3  # the game's shade is dim: its texture baked that much brighter
    if name == 'cote':  # the one in the game today beside it, same scale (last view asked: it stays in the scene)
        right = Vector((-math.sin(a), math.cos(a), 0))
        root.location, fire_at = right * -1.9, right * -1.9
        for o in fire.objects:
            o.location += fire_at
        had = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../public/models/artefacterie-meshy.glb'))
        for o in set(bpy.data.objects) - had:
            if not o.parent:
                o.location += right * 1.9
    sc.render.resolution_x = PX
    sc.render.resolution_y = PX // 2 if name == 'cote' else PX
    sc.render.filepath = f'{OUT}/{name}.png'
    bpy.ops.render.render(write_still=True)
