"""Frigg's Artefacterie, piste A0 « Le rocher ceint de feu » (backlog 539, the user 23/12): basalt columns in steps, cleft
in front, a bronze anvil on its block in the hollow, two banners, a round bronze kerb and its trough of embers, a pale
entrance slab. 3 x 3 tiles, 2.9 high as the board draws it (its caption said 3.65). Its columns stand where the board (4-rocher.png) has them. Front faces -Y.

  blender -b --factory-startup -P tools/blender/dieux/artefacterie_rocher.py -- <out dir> <view,view...> [samples] [px] [height]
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
from artefacterie_relief import crooked, frieze, weather  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
OUT, VIEWS = os.path.abspath(args[0]), [v for v in args[1].split(',') if v]
SAMPLES, PX = int(args[2]) if len(args) > 2 else 64, int(args[3]) if len(args) > 3 else 1024
HIGH = float(args[4]) if len(args) > 4 else 2.9  # its crest (tiles)
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
rng = random.Random(539)
TURN = math.radians(-11)  # the board looks at it 11 degrees off its front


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

    def done(self, col, height=None, strength=0.35, dist=0.02):
        self.link(col, self.b.inputs['Base Color'])
        if height is not None:
            b = self.add('ShaderNodeBump')
            b.inputs['Strength'].default_value, b.inputs['Distance'].default_value = strength, dist
            self.link(height, b.inputs['Height'])
            self.link(b.outputs[0], self.b.inputs['Normal'])
        return self.m


def basalt():
    """Each column has its own: `ton` shifts its shade, and `grain` carries its texture off to a place of its own."""
    n = Nodes('basalte', 0.8)
    n.b.inputs['Specular IOR Level'].default_value = 0.35
    at = n.add('ShaderNodeVectorMath', operation='ADD')
    n.link(n.add('ShaderNodeTexCoord').outputs['Object'], at.inputs[0])
    n.link(n.add('ShaderNodeAttribute', attribute_name='grain').outputs['Vector'], at.inputs[1])
    fac = lambda name: n.add('ShaderNodeAttribute', attribute_name=name).outputs['Fac']

    def tex(scale, detail=4, stretch=None, dist=0.0):
        c = at.outputs[0]
        if stretch:
            mp = n.add('ShaderNodeMapping')
            mp.inputs['Scale'].default_value, mp.inputs['Rotation'].default_value = stretch, (.25, .3, 0)
            n.link(c, mp.inputs[0])
            c = mp.outputs[0]
        t = n.add('ShaderNodeTexNoise', Scale=scale, Detail=detail, Distortion=dist)
        n.link(c, t.inputs['Vector'])
        return t.outputs[0]

    by = lambda c, m: n.mix(1.0, c, m, 'MULTIPLY')
    grey = lambda v: [v, v, v, 1]
    grit, dust = tex(230, 4), tex(300, 3)
    rough = n.ramp(tex(4.2, 5, (1, 1, .4), .5), (.42, 0.0), (.58, 1.0))  # where its skin is grainy; smooth elsewhere
    col = n.ramp(n.mix(rough, grey(.5), grit), (.34, lin('303133')), (.50, lin('4A4A4B')), (.66, lin('6C6B6A')))
    col = by(col, n.ramp(fac('ton'), (0, grey(.74)), (1, [1.24, 1.23, 1.21, 1])))
    col = by(col, n.ramp(tex(2.6, 4, (1, 1, .38), .4), (.34, grey(.52)), (.50, grey(1)), (.64, grey(1.55))))  # broad shades along its length
    veins = tex(9, 5, (3, 3, .16), .3)
    col = by(col, n.ramp(veins, (.34, grey(.62)), (.46, grey(1)), (.60, grey(1)), (.70, grey(1.45))))  # upright veins
    pits = by(n.ramp(dust, (.37, 1.0), (.42, 0.0)), n.ramp(tex(8, 3), (.54, 0.0), (.62, .85)))  # pits, in clusters
    col = n.mix(pits, col, lin('101011'))
    col = n.mix(by(n.ramp(dust, (.62, 0.0), (.68, .6)), rough), col, lin('8E8D8B'))  # a few pale glints
    g = n.add('ShaderNodeNewGeometry')
    sep = n.add('ShaderNodeSeparateXYZ')
    n.link(g.outputs['Normal'], sep.inputs[0])
    fresh = by(by(col, grey(1.45)), n.ramp(tex(20, 12, (1, .5, 1), .3), (.36, grey(.55)), (.49, grey(1)), (.64, grey(1.5))))
    col = n.mix(n.ramp(sep.outputs[2], (0.55, 0.0), (0.85, 1.0)), col, fresh)  # its tops: the same stone, freshly broken
    ao = n.add('ShaderNodeAmbientOcclusion', samples=8, Distance=.42)
    col = n.mix(1.0, col, n.ramp(ao.outputs['AO'], (.12, [.14, .14, .14, 1]), (.55, [.78, .78, .78, 1]), (.85, [1, 1, 1, 1])), 'MULTIPLY')
    pos = n.add('ShaderNodeSeparateXYZ')
    n.link(g.outputs['Position'], pos.inputs[0])
    col = n.mix(1.0, col, n.ramp(pos.outputs[2], (.10, [.55, .53, .52, 1]), (.55, [.88, .87, .86, 1]), (.99, [1, 1, 1, 1])), 'MULTIPLY')  # sooted at its foot
    edge = n.mix(1.0, n.mix(1.0, n.wear(0.016), fac('arete'), 'ADD'), n.ramp(tex(17, 5), (0.42, 0.0), (0.58, .75)), 'MULTIPLY')
    col = n.mix(edge, col, lin('7C7A78'))
    lip = n.mix(1.0, fac('levre'), n.ramp(grit, (.42, 0.0), (.56, .7)), 'MULTIPLY')
    col = n.mix(lip, col, lin('828080'))
    col = n.mix(n.ramp(fac('creux'), (.15, 0.0), (.6, 1.0)), col, lin('0B0908'))
    return n.done(col, n.mix(.35, n.mix(rough, grey(.5), grit), veins), 0.45, 0.005)


def bronze(name, base, dark, pale, rough=0.42):
    n = Nodes(name, rough, 0.75)
    col = n.ramp(n.noise(6, 6), (0.32, lin(dark)), (0.55, lin(base)))
    col = n.mix(n.wear(0.012), col, lin(pale))
    return n.done(col, n.noise(24, 5), 0.22, 0.01)


def stone(name, a, b, dark, rough=0.85):
    n = Nodes(name, rough)
    col = n.ramp(n.noise(5, 7), (0.33, lin(a)), (0.62, lin(b)))
    grit = n.noise(60, 5)
    col = n.mix(n.ramp(n.noise(4, 8, 0.8), (0.36, 0.6), (0.52, 0.0)), col, lin(dark))
    col = n.mix(n.ramp(grit, (0.30, 0.6), (0.40, 0.0)), col, lin(dark))
    col = n.mix(n.wear(0.012), col, lin('DDD3C2'))
    return n.done(col, n.mix(0.5, grit, n.noise(9, 6)), 0.4, 0.015)


def cloth():
    n = Nodes('toile', 1.0)
    n.b.inputs['Specular IOR Level'].default_value = 0.05
    weave = n.noise(90, 2)
    return n.done(n.ramp(weave, (0.3, lin('2238A2')), (0.7, lin('2A44B4'))), weave, 0.12, 0.003)


def gravel():
    n = Nodes('gravier', 0.95)
    v = n.add('ShaderNodeTexVoronoi')
    v.inputs['Scale'].default_value = 26
    n.link(n.add('ShaderNodeTexCoord').outputs['Object'], v.inputs['Vector'])
    col = n.ramp(v.outputs['Distance'], (0.0, lin('7A6458')), (0.55, lin('3A2E29')), (0.8, lin('1E1815')))
    return n.done(col, n.ramp(v.outputs['Distance'], (0.0, 1.0), (0.7, 0.0)), 0.8, 0.03)


def embers():
    n = Nodes('artefacterie_braises_lueur', 0.9)
    v = n.add('ShaderNodeTexVoronoi')
    v.inputs['Scale'].default_value = 24
    n.link(n.add('ShaderNodeTexCoord').outputs['Object'], v.inputs['Vector'])
    col = n.ramp(v.outputs['Distance'], (0.0, lin('FFB23C')), (0.35, lin('F0650F')), (0.7, lin('5A1503')))
    n.link(col, n.b.inputs['Emission Color'])
    n.b.inputs['Emission Strength'].default_value = 1.8
    return n.done(col)


def frise():
    """Old gilt bronze: worn bright where it stands proud (`creux` 1), black-brown with verdigris in its ground."""
    n = Nodes('bronze_grave', 0.5, 0.75)
    h = n.add('ShaderNodeAttribute', attribute_name='creux').outputs['Fac']
    col = n.ramp(h, (.05, lin('1D150B')), (.35, lin('4A3714')), (.62, lin('A07C2E')), (.95, lin('E0BD66')))
    col = n.mix(n.ramp(n.noise(11, 6), (.40, .55), (.58, 0.0)), col, lin('4F3C1A'))
    green = n.mix(1.0, n.ramp(h, (.02, .5), (.25, 0.0)), n.ramp(n.noise(7, 5), (.5, 0.0), (.62, 1.0)), 'MULTIPLY')
    col = n.mix(green, col, lin('3E5A48'))
    n.link(n.ramp(h, (.1, .85), (.8, .36)), n.b.inputs['Roughness'])
    n.link(n.ramp(h, (.1, .2), (.6, .8)), n.b.inputs['Metallic'])
    return n.done(col, n.noise(60, 5), 0.15, 0.004)


M = dict(basalt=basalt(), frise=frise(), bronze=bronze('bronze', '8A7030', '4A3D1C', 'CDAE5A'), gold=bronze('bronze_clair', '9A772B', '5C4417', 'E2BF68', 0.38),
         kerb=stone('margelle', '9A7F72', 'B79C8C', '5C463C'), pale=stone('dalle', 'BDB2A3', 'D6CCBD', '8A7D6E'), cloth=cloth(), gravel=gravel(), embers=embers())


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
    q, deep, lip, rib = weather(p.reshape(-1, 3).astype(float), 40 + i, lines, R, YAWS[i], x, y, LEAN[i], h)
    me.vertices.foreach_set('co', q.astype(np.float32).ravel())
    for name, v in (('creux', deep), ('levre', lip), ('arete', rib), ('ton', np.full(len(q), r.random()))):
        me.attributes.new(name, 'FLOAT', 'POINT').data.foreach_set('value', v.astype(np.float32))
    me.attributes.new('grain', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.tile(r.uniform(-60, 60, 3), len(q)).astype(np.float32))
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

# the kerb: pale stones round the hollow, the trough of embers, the bronze band
N = 30
for i in range(N):
    a = 2 * math.pi * i / N
    g = rng.uniform(.006, .012)
    h = .235 + rng.uniform(-.008, .008)
    ring('margelle', M['kerb'], [(1.12, .02), (1.245, .02), (1.245, h), (1.12, h)], 2, a + g / 2, a + 2 * math.pi / N - g / 2, .01)
ring('braises', M['embers'], [(1.235, .10), (1.38, .10), (1.38, .165), (1.235, .165)], 72)
ring('fond', M['fissure'], [(.2, .0), (1.40, .0), (1.40, .04), (.2, .04)], 48)
ring('bande', M['bronze'], [(1.375, 0), (1.455, 0), (1.455, .040), (1.425, .045), (1.425, .213), (1.46, .218), (1.46, .25), (1.375, .25)], 72, bevel=.006)
nu, nv = 4200, 84  # its frieze: eight ribbon beasts and the runes, the entrance slab over a plate and a tail, never a head
turn, high = (g.ravel() for g in np.meshgrid(np.arange(nu) / nu, np.linspace(-.5, .5, nv)))
up = frieze(turn, high * 1.03)
a, rr = turn * 2 * math.pi + math.radians(-74.5), 1.428 + .024 * up
me = bpy.data.meshes.new('frise')
k = (np.arange(nv - 1)[:, None] * nu + np.arange(nu)).ravel()
j = (np.arange(nv - 1)[:, None] * nu + (np.arange(nu) + 1) % nu).ravel()
me.from_pydata(np.stack([rr * np.cos(a), rr * np.sin(a), .129 + .168 * high], 1), [], np.stack([k, j, j + nu, k + nu], 1))
me.attributes.new('creux', 'FLOAT', 'POINT').data.foreach_set('value', up.astype(np.float32))
me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
me.materials.append(M['frise'])
FRISE = bpy.data.objects.new('frise', me)
sc.collection.objects.link(FRISE)
RIVETS = 24
for i in range(RIVETS):
    b = math.radians(-79) + 2 * math.pi * (i + 1) / RIVETS
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=.019, radius2=.012, depth=.016)
    for v in bm.verts:
        v.co += Vector((1.418 * math.cos(b), 1.418 * math.sin(b), .256))
    finish(bm, 'rivet', M['gold'])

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
for i in range(14):
    a = 2 * math.pi * i / 14
    li = bpy.data.lights.new('lueur', 'POINT')
    li.energy, li.color, li.shadow_soft_size = 7.5, (1, .42, .12), .12
    o = bpy.data.objects.new('lueur', li)
    o.location = (1.33 * math.cos(a), 1.33 * math.sin(a), .34)
    fire.objects.link(o)

# --- renders ---
stage = bpy.data.collections.new('plateau')
sc.collection.children.link(stage)
g = Nodes('sol_rendu', 0.9)
g.b.inputs['Base Color'].default_value = lin('8F8F92')
bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=40)
finish(bm, 'plateau', g.m, coll=stage)
sun = bpy.data.lights.new('soleil', 'SUN')
sun.energy, sun.angle, sun.color = 2.6, .06, (1, .97, .93)
so = bpy.data.objects.new('soleil', sun)
stage.objects.link(so)
sc.world = bpy.data.worlds.new('w')
sc.world.use_nodes = True
bg = next(n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs[0].default_value, bg.inputs[1].default_value = (.62, .65, .72, 1), .55
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
stage.objects.link(cam)
sc.camera = cam
sc.render.engine = 'CYCLES'
sc.cycles.samples, sc.cycles.use_denoising = SAMPLES, True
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
# yaw of the eye from the front (degrees to its left), pitch, distance (0: orthographic), what it frames, its height
V = {'planche': (11, 40, 9.5, 3.85 + 1.1 * (HIGH - 2.9), 1.12 + .42 * (HIGH - 2.9)), 'trois-quarts': (50, 35, 11, 4.0, 1.2), 'profil': (90, 12, 11, 4.0, 1.4), 'dos': (190, 35, 11, 4.0, 1.2), 'pierre': (20, 30, 9.5, 1.5, 1.75), 'socle': (28, 22, 9.5, 1.35, .22), 'proche': (22, 30, 9.5, 2.0, .75), 'jeu': (45, 35, 0, 16, 1.0), 'cote': (45, 35, 0, 8.4, 1.05)}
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
    so.rotation_euler = (Matrix.Rotation(a + math.pi / 2, 3, 'Z') @ Vector((-.75, .35, -1.1))).to_track_quat('-Z', 'Y').to_euler()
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
