"""The rain forest at the bottom of the violet gardens' chasms (public/models/jungle.glb; the user, 25/12: « Pour les jardins
violets, faire du n-1 une forêt vierge tropicale »), painted and baked as the planets' plants are (plantes_base.py). No one
walks there: tall, but all of it under the ground units walk on (2.9 high at most, its floor 3.1 down, terrain.ts). In the
gardens' own colours (the user, 25/12: « des couleurs bleues, violettes, vert étrange cohérentes avec le reste »).
  jun_geant     a great tree over all the others, its crown an umbrella on bare limbs, creepers hanging from it
  jun_parasol   a great tree fern on a bare trunk, as tall
  jun_arbre     a broad tree, its crown in leafy domes, orchids in it
  jun_palmier   a palm, its fronds combed and hanging
  jun_bananier  great paddles, torn at their edges
  jun_fougere   a tree fern's low crown
  jun_monstera  broad heart leaves near the ground
blender -b -P tools/blender/jungle.py -- OUT.glb [PREVIEW.png]"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from plantes_base import *

out, *rest = sys.argv[sys.argv.index('--') + 1:]
UP = Vector((0, 0, 1))


def way(a, z=0.0):
    return Vector((math.cos(a), math.sin(a), z))


def frond(f, at, turn, long, wide, rise, droop, kind, teeth=7, fold=0.35):
    """A frond: its edge cut in teeth that sweep to its point, folded along its rib, hanging over."""
    d, side, at = way(turn), way(turn + math.pi / 2), Vector(at)
    rows, n = [], teeth * 2
    for i in range(n + 1):
        t = i / n
        c = at + d * long * (t - 0.12 * t * t) + UP * long * (rise * t - droop * t * t)
        w = wide * math.sin(math.pi * min(1, 0.12 + t * 0.9)) ** 0.7 * (1.0 if i % 2 else 0.42) + 0.004
        sweep = d * wide * (0.35 if i % 2 else -0.05)
        rows.append([c + side * w * s + sweep * abs(s) - UP * abs(s) * w * fold for s in (1, 0, -1)])
    f.grid(rows, kind)


def paddle(f, at, turn, high, long, wide, kind='paddle'):
    """A banana leaf: up its stalk, then over in one long arch, torn here and there."""
    d, side, at = way(turn), way(turn + math.pi / 2), Vector(at)
    top = at + d * long * 0.12 + UP * high
    f.tube([at, at + d * long * 0.03 + UP * high * 0.6, top], [wide * 0.2, wide * 0.13, wide * 0.08], 'stalk', 3)
    rows = []
    for i, w in enumerate((0.3, 0.9, 1.0, 0.75, 0.04)):
        t = i / 4
        c = top + d * long * (t * 0.95) + UP * long * (0.42 * t - 0.95 * t * t)
        rows.append([c + side * wide * w * s + UP * wide * w * 0.3 * abs(s) for s in (1, 0, -1)])
    f.grid(rows, kind)


def dome(f, at, r, tall, lean, kind='crown'):
    """A mass of leaves: an open bumpy cap, its hem drooping in lobes."""
    at, rows = Vector(at), []
    for i, (q, z) in enumerate(((0.86, -0.28), (1.0, 0.14), (0.66, 0.74), (0.03, 1.0))):
        rows.append([])
        for k in range(8):
            a = 6.283 * k / 8
            b = 1 + (R.uniform(-0.16, 0.16) if i < 3 else 0) + (0.13 if k % 2 else -0.10) * (i < 2)
            rows[-1].append(at + way(a) * r * q * b + UP * (tall * z * (1 + R.uniform(-0.12, 0.12)) - (0.10 * r if k % 2 and i == 0 else 0)) + lean * z * r)
    f.grid(rows, kind, True, laps=2)


def heart(f, at, turn, high, long, wide):
    """A broad leaf on its stalk, its tip hanging."""
    d, side, at = way(turn), way(turn + math.pi / 2), Vector(at)
    top = at + d * long * 0.5 + UP * high
    f.tube([at, at + d * long * 0.2 + UP * high * 0.7, top], [wide * 0.1, wide * 0.07, wide * 0.05], 'stalk', 3)
    rows = []
    for i, w in enumerate((0.55, 1.0, 0.78, 0.04)):
        t = i / 3
        c = top + d * long * (t - 0.25) + UP * high * (0.05 - 0.5 * t * t)
        rows.append([c + side * wide * w * s - d * long * 0.18 * abs(s) * (i == 0) - UP * wide * 0.3 * s * s * w for s in (1, 0, -1)])
    f.grid(rows, 'heart')


P, forms, F = {}, {}, lambda n: forms.setdefault(n, Form())
kinds(('canopy', 'crown', 'spray', 'frond', 'fern', 'paddle', 'heart', 'stalk', 'bark', 'orchid'))
g, h = rough(5, 16, 1), rough(8, 9, 5)
rib = step(0.05, 0.015, np.abs(U - 0.5))
side = np.abs(U - 0.5)
# The crown: hundreds of small leaves, each lit on its upper half, the hollows between them deep
leaves = np.random.default_rng(3)
crown, best = np.zeros(U.shape), np.full(U.shape, -1.0)
for _ in range(900):
    x, y, a, r, tone = leaves.uniform(-0.05, 1.05), leaves.uniform(-0.03, 1.03), leaves.uniform(-1.1, 1.1), leaves.uniform(0.035, 0.07), leaves.uniform(0, 1)
    p, q = (U - x), (V - y) * 1.6
    along, across = p * math.sin(a) + q * math.cos(a), p * math.cos(a) - q * math.sin(a)
    inside = 1 - (along / r) ** 2 - (across / (r * 0.46)) ** 2
    on = (inside > 0) & (tone > best)
    crown = np.where(on, 0.30 + 0.45 * tone + 0.22 * along / r - 0.22 * (np.abs(across) < r * 0.05) + 0.10 * np.sign(across), crown)
    best = np.where(on, tone, best)
P['crown'] = ramp(crown * (0.75 + 0.4 * V), (0.02, 0.008, 0.05), (0.09, 0.04, 0.21), (0.25, 0.13, 0.46), (0.48, 0.34, 0.72), (0.8, 0.7, 0.95))
comb = 0.5 + 0.5 * np.cos((V * 7 - side * 1.6) * 2 * math.pi * 2)
P['canopy'] = ramp(crown * (0.7 + 0.45 * V), (0.02, 0.015, 0.06), (0.10, 0.08, 0.24), (0.27, 0.24, 0.49), (0.52, 0.48, 0.76), (0.80, 0.80, 0.95))
P['spray'] = over(ramp(0.25 + 0.5 * V + 0.5 * (h - 0.5), (0.07, 0.03, 0.18), (0.24, 0.12, 0.46), (0.5, 0.34, 0.76), (0.84, 0.74, 0.98)), (0.72, 0.62, 0.95), 0.6 * rib)
P['frond'] = over(ramp(0.18 + 0.45 * V + 0.35 * comb + 0.3 * (h - 0.5), (0.01, 0.04, 0.1), (0.03, 0.15, 0.31), (0.12, 0.38, 0.56), (0.5, 0.76, 0.86)), (0.45, 0.78, 0.82), 0.8 * rib)
P['fern'] = over(ramp(0.22 + 0.45 * V + 0.38 * comb + 0.3 * (h - 0.5), (0.01, 0.08, 0.07), (0.04, 0.27, 0.22), (0.2, 0.58, 0.42), (0.66, 0.92, 0.64)), (0.20, 0.30, 0.45), 0.8 * rib)
ribbed = 0.5 + 0.5 * np.cos((V * 11 - side * 3) * 2 * math.pi)
P['paddle'] = over(ramp(0.30 + 0.35 * V + 0.18 * ribbed + 0.45 * (h - 0.5), (0.03, 0.04, 0.17), (0.08, 0.14, 0.42), (0.22, 0.36, 0.72), (0.62, 0.76, 0.97)), (0.62, 0.84, 0.95), 0.9 * rib)
P['paddle'] = over(P['paddle'], (0.42, 0.14, 0.48), 0.8 * step(0.44, 0.50, side + (g - 0.5) * 0.08))
vein = np.abs(((V * 5 + side * 4) % 1) - 0.5) * 2
P['heart'] = over(ramp(0.28 + 0.3 * V + 0.5 * (h - 0.5), (0.06, 0.01, 0.09), (0.2, 0.05, 0.25), (0.44, 0.17, 0.5), (0.78, 0.52, 0.84)), (0.86, 0.58, 0.90), np.maximum(0.7 * rib, 0.4 * step(0.8, 0.95, vein)))
P['stalk'] = ramp(0.3 + 0.4 * V + 0.5 * (g - 0.5), (0.05, 0.04, 0.12), (0.17, 0.16, 0.34), (0.44, 0.44, 0.64))
P['bark'] = ramp(0.35 + 0.35 * ribs(4, 7) + 0.5 * (g - 0.5) - 0.2, (0.03, 0.025, 0.05), (0.12, 0.1, 0.17), (0.31, 0.27, 0.4), (0.36, 0.46, 0.52))
P['orchid'] = ramp(0.2 + 0.8 * V + 0.3 * (h - 0.5), (0.04, 0.3, 0.34), (0.2, 0.72, 0.7), (0.7, 1.0, 0.9))

f = F('jun_arbre')
f.tube([Vector((0, 0, -0.05)), Vector((0.05, 0.02, 0.6)), Vector((0, 0, 1.0))], [0.17, 0.09, 0.07], 'bark', 4)
for k, (x, y, z, r, t) in enumerate(((0, 0, 1.10, 0.66, 0.60), (0.78, 0.20, 0.92, 0.50, 0.46), (-0.60, 0.50, 0.98, 0.52, 0.48), (0.20, -0.80, 0.90, 0.54, 0.46), (-0.70, -0.42, 0.80, 0.46, 0.42))):
    dome(f, (x, y, z), r, t, Vector((x, y, 0)) * 0.3)
    for j in range(4): # sprays of leaves break its outline
        a = 6.283 * (j + R.uniform(-0.3, 0.3)) / 4 + k
        frond(f, Vector((x, y, z + t * R.uniform(0.25, 0.75))) + way(a) * r * 0.75, a, r * R.uniform(0.7, 1.0), 0.16, 0.3, 0.7, 'spray', 1, 0.2)
for x, y, z in ((0.40, -0.42, 1.50), (0.92, -0.02, 1.32), (0.02, -1.06, 1.22)):
    for j in range(3):
        a = 2.09 * j + x * 5
        frond(f, (x, y, z), a, 0.20, 0.08, 0.7, 0.7, 'orchid', 1, 0)
f = F('jun_palmier')
f.tube([Vector((0, 0, -0.05)), Vector((0.12, 0.0, 0.8)), Vector((0.06, 0, 1.45))], [0.12, 0.07, 0.07], 'bark', 4)
for k in range(9):
    frond(f, (0.06, 0, 1.42), 6.283 * k / 9 + R.uniform(-0.2, 0.2), R.uniform(1.05, 1.3), 0.24, (0.55, 0.32)[k % 2], (0.85, 0.75)[k % 2], 'frond', 4)
f = F('jun_bananier')
f.tube([Vector((0, 0, -0.05)), Vector((0.02, 0, 0.35)), Vector((0, 0, 0.7))], [0.13, 0.10, 0.07], 'stalk', 4)
for k in range(7):
    paddle(f, (0, 0, 0.45), 6.283 * k / 7 + R.uniform(-0.25, 0.25), R.uniform(0.35, 0.75), R.uniform(0.85, 1.15), R.uniform(0.17, 0.23))
f = F('jun_fougere')
f.tube([Vector((0, 0, -0.05)), Vector((0, 0, 0.3))], [0.10, 0.08], 'bark', 4)
for k in range(8):
    frond(f, (0, 0, 0.28), 6.283 * k / 8 + R.uniform(-0.2, 0.2), R.uniform(0.80, 1.05), 0.22, (0.85, 0.5)[k % 2], 0.85, 'fern', 4)
f = F('jun_monstera')
for k in range(7):
    a = 6.283 * k / 7 + R.uniform(-0.3, 0.3)
    heart(f, way(a) * 0.05 - UP * 0.03, a, (0.62, 0.36)[k % 2] * R.uniform(0.85, 1.15), R.uniform(0.42, 0.56), R.uniform(0.21, 0.28))
f = F('jun_geant')
f.tube([Vector((0, 0, -0.05)), Vector((0.03, 0.02, 0.7)), Vector((-0.04, 0.03, 1.5)), Vector((0, 0, 2.0))], [0.27, 0.17, 0.14, 0.15], 'bark', 6)
for k in range(5): # its foot in planks
    a = 6.283 * k / 5 + 0.3
    f.grid([[way(a) * 0.62 - UP * 0.05, way(a) * 0.05 - UP * 0.05], [way(a) * 0.32 + UP * 0.22, way(a) * 0.05 + UP * 0.4], [way(a) * 0.14 + UP * 0.72, way(a) * 0.05 + UP * 0.8]], 'bark')
# Its crown: wide shelves of leaves at several heights, each broken at its hem, sprays all round
for k, (a, q, z, r, t) in enumerate(((0.2, 1.05, 2.02, 1.05, 0.42), (1.75, 1.25, 1.86, 0.80, 0.36), (2.9, 1.00, 2.16, 0.98, 0.40), (4.25, 1.35, 1.92, 0.88, 0.36), (5.3, 0.95, 2.10, 0.78, 0.38), (3.6, 0.15, 2.42, 1.00, 0.44))):
    c = way(a) * q + UP * z
    f.tube([UP * R.uniform(1.4, 1.7), way(a) * q * 0.5 + UP * (z - 0.15), c + UP * 0.1], [0.10, 0.07, 0.03], 'bark', 3)
    rows, lobes, turn = [], [R.uniform(0.72, 1.18) for _ in range(11)], R.uniform(0, 6)
    for i, (u, h) in enumerate(((0.9, -0.22), (1.0, 0.10), (0.72, 0.62), (0.36, 0.92), (0.02, 1.0))):
        rows.append([c + way(turn + 6.283 * n / 11) * r * u * (1 + (lobes[n] - 1) * (1, 1, 0.8, 0.5, 0)[i]) + UP * (t * h + (R.uniform(-0.07, 0.07) if i < 4 else 0)) for n in range(11)])
    f.grid(rows, 'canopy', True, laps=2)
    for n in range(7):
        b = turn + 6.283 * (n + R.uniform(-0.3, 0.3)) / 7
        frond(f, c + way(b) * r * R.uniform(0.55, 0.85) + UP * t * R.uniform(0.15, 0.7), b, r * R.uniform(0.5, 0.75), 0.17, 0.35, 0.75, 'spray' if n % 3 else 'frond', 1, 0.2)
    if k % 2: # a creeper
        o = way(a) * q * 1.6 + UP * (z - 0.05)
        f.grid([[o + way(a + 1.57) * w * e - UP * h for e in (1, -1)] for w, h in ((0.03, 0.0), (0.09, 0.45), (0.05, 0.9), (0.01, 1.25))], 'fern')
f = F('jun_parasol')
f.tube([Vector((0, 0, -0.05)), Vector((0.10, 0.03, 0.9)), Vector((0.02, 0.05, 1.7)), Vector((0.06, 0, 2.3))], [0.17, 0.10, 0.085, 0.10], 'bark', 5)
for k in range(13):
    low = k % 3 == 2
    frond(f, (0.06, 0, 2.28), 6.283 * k / 13 + R.uniform(-0.12, 0.12), R.uniform(1.55, 1.85) * (0.85 if low else 1), 0.27, 0.35 if low else 0.72, 0.95 if low else 0.80, 'fern', 5)
for k in P:
    P[k] = np.clip(P[k], 0, 1) ** (0.8 if k in ('crown', 'canopy', 'heart', 'orchid', 'bark') else 1.15)
objs = bake(P, forms, out, 'jungle', 1024, 1.1)

if rest: # a look from the game's camera, each beside a figure's height (a post 0.95 high)
    view = Vector((0.579, -0.579, 0.574))
    right = Vector((math.sqrt(0.5), math.sqrt(0.5), 0))
    for k, ob in enumerate(objs):
        ob.location = right * (k * 2.6)
    bpy.ops.mesh.primitive_plane_add(size=60)
    m = bpy.data.materials.new('g'); m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (0.03, 0.05, 0.03, 1)
    bpy.context.object.data.materials.append(m)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.12, depth=0.95, location=right * -1.6 + Vector((0, 0, 0.475)))
    s = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); s.data.energy = 3.2; s.rotation_euler = Vector((-22, 12, 40)).to_track_quat('Z', 'Y').to_euler(); sc.collection.objects.link(s)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.type = 'ORTHO'; cam.data.ortho_scale = 2.6 * len(objs) + 3
    cam.location = right * (2.6 * (len(objs) - 1) / 2 - 0.2) + view * 20 + UP * 0.6; cam.rotation_euler = view.to_track_quat('Z', 'Y').to_euler(); sc.collection.objects.link(cam); sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = 1700, 420; sc.cycles.samples = 24; sc.view_settings.view_transform = 'Standard'
    sc.render.filepath = os.path.abspath(rest[0]); bpy.ops.render.render(write_still=True)
