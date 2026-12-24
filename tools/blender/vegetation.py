"""The planets' low plants, a set each (public/models/vegetation-<set>.glb), painted and baked as the strange world's are
(plantes_base.py). The user, 24/12: a study of a great strategy game's vegetation, then our own brought up to it; and « Inspiration
pour des fleurs étranges (monde étrange, jardin violet) », a giant pitcher plant under broad drooping leaves.
  desert  a thorn bush of crooked bare wood, a tuft of dry grass, an agave
  volcan  dark blisters sunk in the ground, a few of their cracks alight, a crown of black blades with embers for edges
  glace   a tuft of frosted blades, a cluster of frozen cups
  etrange, violet  the pitcher plant, whole, and a young one: each planet its colours
blender -b -P tools/blender/vegetation.py -- <set> OUT.glb [PREVIEW.png]"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from plantes_base import *

SET, out, *rest = sys.argv[sys.argv.index('--') + 1:]
UP = Vector((0, 0, 1))


def way(a, z=0.0):
    return Vector((math.cos(a), math.sin(a), z))


def blade(f, at, turn, long, wide, rise, droop, kind, rows=4, fold=0.25, cols=3):
    """A leaf from its foot out along `turn`: up by `rise`, over by `droop`, folded along its middle, its point at the end."""
    d, side, at = way(turn), way(turn + math.pi / 2), Vector(at)
    lines = []
    for i in range(rows + 1):
        t = i / rows
        c = at + d * long * t * (1 - 0.25 * rise) + UP * long * (rise * t - droop * t * t)
        w = wide * (0.55 + 1.1 * t) * (1 - t) ** 0.75 + 0.004
        lines.append([c + side * w * s + UP * abs(s) * w * fold for s in ([-1, 0, 1] if cols == 3 else [-1, 1])])
    f.grid(lines, kind)


def twig(f, p, d, long, r, depth, kind, sides=4):
    """Crooked bare wood, forking `depth` times more."""
    pts, d = [Vector(p)], d.normalized()
    for i in range(3 if depth else 2):
        d = (d + Vector((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-0.55, 0.75))) * 0.55).normalized()
        pts.append(pts[-1] + d * long / 3)
    n = len(pts) - 1
    f.tube(pts, [r * (1 - 0.55 * i / n) if depth or i < n else 0.002 for i in range(n + 1)], kind, sides if depth else 3)
    if depth:
        for k in range(2):
            a = R.uniform(0, 6.28)
            twig(f, pts[-1] - d * r * 0.4, d + way(a, 0.25) * 0.85, long * R.uniform(0.6, 0.8), r * 0.45, depth - 1, kind)


def broad(f, at, turn, high, long, wide, wave):
    """A great leaf on its stalk: a heart, veined and wavy, hanging over past its middle."""
    d, side, at = way(turn), way(turn + math.pi / 2), Vector(at)
    top = at + d * long * 0.35 + UP * high
    f.tube([at, at + d * long * 0.05 + UP * high * 0.45, at + d * long * 0.17 + UP * high * 0.82, top], [wide * x for x in (0.13, 0.09, 0.07, 0.05)], 'stalk', 5)
    lines = []
    for i, w in enumerate((0.42, 0.86, 1.0, 0.88, 0.58, 0.03)):
        t = i / 5
        c = top + d * long * (t * 0.92 - 0.2) + UP * high * (0.10 * math.sin(t * 2.6) - 0.62 * t ** 2.2)
        row = []
        for k in range(7):
            s = k / 3 - 1
            back = d * long * -0.16 * abs(s) * (i == 0) # the heart's two lobes, behind the stalk
            row.append(c + back + side * wide * w * s + UP * wide * (-0.42 * s * s * w + 0.13 * wave * math.sin(s * 5 + i * 1.9 + turn * 3) * abs(s)))
        lines.append(row)
    f.grid(lines, 'leaf')


def urn(f, at, turn, tall, r, lean, teeth=13):
    """A pitcher: a narrow ribbed foot, a belly, a thick rolled lip tipped towards the eye, hairs across its dark mouth."""
    at, d, n = Vector(at), way(turn), 6
    line = [at + d * lean * (i / n) ** 1.8 + UP * tall * i / n for i in range(n + 1)]
    f.tube(line, [r * x for x in (0.52, 0.62, 0.74, 0.82, 0.84, 0.88, 1.02)], 'urn', 11)
    axis = (d * (0.35 + lean / tall) + UP).normalized()
    x = axis.cross(Vector((0.3, 1, 0.1))).normalized()
    y, top, m = axis.cross(x), line[-1], 13
    ring = lambda q, z: [top + axis * z + (x * math.cos(a) + y * math.sin(a)) * q for a in (2 * math.pi * k / m for k in range(m))]
    f.grid([ring(r * 1.00, -r * 0.10), ring(r * 1.20, r * 0.02), ring(r * 1.14, r * 0.16), ring(r * 0.92, r * 0.10)], 'lip', True, laps=2)
    f.grid([ring(r * 0.05, -r * 0.95), ring(r * 0.62, -r * 0.62), ring(r * 0.93, r * 0.11)], 'hole', True)
    for k in range(teeth):
        a = 2 * math.pi * (k + 0.5) / teeth
        q = x * math.cos(a) + y * math.sin(a)
        foot = top + axis * r * 0.13 + q * r * 0.98
        f.tube([foot, foot - q * r * 0.24 + axis * r * 0.10, foot - q * r * 0.50 - axis * r * 0.10], [r * 0.045, r * 0.03, 0.001], 'tooth', 3)


def plant_urns(f, urns, leaves, floor):
    for turn, high, long, wide in leaves:
        broad(f, way(turn) * 0.05 - UP * 0.03, turn, high, long, wide, 1.0)
    for x, y, turn, tall, r in urns:
        urn(f, (x, y, -0.03), turn, tall, r, tall * 0.18)
    for k in range(floor): # small leaves at their feet
        a = 6.283 * (k + R.uniform(-0.3, 0.3)) / floor
        blade(f, way(a) * R.uniform(0.10, 0.28), a, R.uniform(0.26, 0.40), 0.07, 0.75, 0.75, 'leaf', 3)


P, forms, F = {}, {}, lambda n: forms.setdefault(n, Form())
g, h = rough(5, 16, 1), rough(8, 9, 5)
gain = 1.3
if SET == 'desert':
    kinds(('wood', 'straw', 'agave', 'spine'))
    P['wood'] = ramp(0.45 + 0.75 * (rough(7, 5, 3) - 0.5) + 0.35 * ribs(5, 7, 0.05) - 0.15, (0.05, 0.03, 0.02), (0.20, 0.12, 0.07), (0.42, 0.29, 0.18), (0.72, 0.58, 0.40))
    P['straw'] = ramp(0.12 + 0.8 * V + 0.45 * (g - 0.5), (0.10, 0.07, 0.02), (0.34, 0.25, 0.08), (0.66, 0.54, 0.24), (0.93, 0.83, 0.52))
    P['agave'] = ramp(0.15 + 0.6 * V + 0.4 * (h - 0.5), (0.05, 0.09, 0.06), (0.17, 0.26, 0.17), (0.38, 0.47, 0.32), (0.70, 0.72, 0.50))
    P['agave'] = over(P['agave'], (0.80, 0.72, 0.44), 0.85 * step(0.36, 0.46, np.abs(U - 0.5)))
    P['agave'] = over(P['agave'], (0.32, 0.08, 0.05), step(0.86, 0.95, V))
    P['spine'] = ramp(V, (0.4, 0.3, 0.2), (0.9, 0.8, 0.6))
    f = F('des_epineux')
    f.roots((0, 0, 0), 0.05, 0.20, 'wood', 4)
    for k in range(6):
        a = 6.283 * k / 6 + R.uniform(-0.3, 0.3)
        twig(f, (0, 0, -0.02), way(a, R.uniform(0.55, 1.3)), 0.34, 0.036, 2 if k % 2 else 1, 'wood')
    f = F('des_herbe')
    for k in range(44):
        a, q = R.uniform(0, 6.283), R.uniform(0.0, 0.13)
        blade(f, way(R.uniform(0, 6.283)) * q - UP * 0.02, a, R.uniform(0.26, 0.52), 0.014, R.uniform(0.8, 1.5), R.uniform(0.3, 0.8), 'straw', 3, 0, 2)
    f = F('des_agave')
    for ring, (n, long, rise) in enumerate(((9, 0.42, 0.42), (7, 0.38, 0.95), (4, 0.30, 1.7))):
        for k in range(n):
            blade(f, UP * (0.01 + 0.03 * ring), 6.283 * (k + 0.5 * ring) / n + R.uniform(-0.12, 0.12), long * R.uniform(0.85, 1.1), 0.062, rise, 0.22, 'agave', 3, 0.55)
if SET == 'volcan':
    kinds(('hide', 'blister', 'black'))
    P['hide'] = ramp(0.2 + 0.7 * (g - 0.35) + 0.3 * ribs(6, 9, 0.04), (0.02, 0.012, 0.012), (0.10, 0.055, 0.045), (0.24, 0.14, 0.11), (0.42, 0.29, 0.23))
    # A skin of plates, molten light in the seams between them at the top (the paint runs there and back: no edge to match)
    seeds = np.random.default_rng(13).random((34, 2))
    near = np.sort(np.stack([np.hypot(U - a, (V - b) * 1.7) for a, b in seeds * (1, 1.05)]), 0)
    seam = step(0.022, 0.004, near[1] - near[0] + (g - 0.5) * 0.02)
    # alight in a few of them only: those between some pairs of plates
    two = np.argsort(np.stack([np.hypot(U - a, (V - b) * 1.7) for a, b in seeds * (1, 1.05)]), 0)[:2]
    seam = seam * ((two[0] * two[1] + two[0] + two[1]) % 7 < 2)
    # (red, never gold: the minerals are gold)
    lava = ramp(0.25 + 0.7 * V + 0.5 * (h - 0.5), (0.25, 0.01, 0.0), (0.70, 0.06, 0.0), (0.95, 0.17, 0.01), (1.0, 0.32, 0.04))
    P['blister'] = ramp(0.35 + 0.8 * (h - 0.5) + 0.35 * (g - 0.5) + 0.25 * step(0.02, 0.10, near[1] - near[0]), (0.006, 0.004, 0.004), (0.022, 0.015, 0.015), (0.06, 0.044, 0.042), (0.15, 0.12, 0.11))
    P['blister'] = over(P['blister'], (0.004, 0.003, 0.003), 0.8 * step(0.03, 0.005, near[1] - near[0]))
    P['blister'] = P['blister'] * (1 - (seam * step(0.2, 0.6, V))[..., None]) + lava * (seam * step(0.2, 0.6, V))[..., None]
    P['black'] = ramp(0.15 + 0.35 * V + 0.6 * (g - 0.5), (0.02, 0.014, 0.016), (0.07, 0.045, 0.045), (0.17, 0.11, 0.10), (0.32, 0.22, 0.19))
    ember = step(0.33, 0.46, np.abs(U - 0.5) + (g - 0.5) * 0.12) * step(0.15, 0.55, V)
    P['black'] = P['black'] * (1 - ember[..., None]) + lava * ember[..., None]
    f = F('vol_cloques')
    f.roots((0, 0, 0), 0.10, 0.30, 'hide', 4)
    # one great one, its young of every size round it, sunk in the ground
    for x, y, r, t, ln in ((0, 0.02, 0.25, 0.40, 0.1), (0.31, 0.05, 0.13, 0.19, 0.3), (-0.25, -0.13, 0.17, 0.28, 0.3), (0.07, -0.31, 0.075, 0.12, 0.3), (-0.12, 0.29, 0.09, 0.15, 0.3), (0.27, -0.19, 0.05, 0.08, 0.3), (-0.37, 0.11, 0.055, 0.09, 0.3)):
        a = math.atan2(y, x + 0.001)
        f.ball((x, y, -0.07), r, t + 0.02, 'blister', UP + way(a) * ln, 8 if r > 0.2 else 7 if r > 0.1 else 5, 5 if r > 0.2 else 4 if r > 0.1 else 3, 1.15)
    f = F('vol_lames')
    for ring, (n, long, rise) in enumerate(((7, 0.46, 0.5), (6, 0.48, 1.1), (4, 0.42, 2.0))):
        for k in range(n):
            blade(f, UP * (0.02 * ring - 0.02), 6.283 * (k + 0.5 * ring) / n + R.uniform(-0.2, 0.2), long * R.uniform(0.8, 1.15), 0.058, rise, R.uniform(0.35, 0.6), 'black', 3, 0.5)
if SET == 'glace':
    kinds(('frost', 'cup', 'core', 'stem'))
    P['frost'] = ramp(0.05 + 0.95 * V + 0.4 * (g - 0.5), (0.10, 0.17, 0.22), (0.26, 0.42, 0.50), (0.62, 0.78, 0.86), (0.98, 1.0, 1.0))
    P['cup'] = ramp(0.15 + 0.7 * V + 0.3 * ribs(6, 5, 0.02) - 0.15 + 0.3 * (h - 0.5), (0.05, 0.13, 0.30), (0.12, 0.34, 0.58), (0.42, 0.72, 0.90), (0.95, 1.0, 1.0))
    P['core'] = ramp(V, (0.05, 0.2, 0.45), (0.2, 0.75, 1.0), (0.8, 1.0, 1.0))
    P['stem'] = ramp(0.3 + 0.5 * V + 0.5 * (g - 0.5), (0.08, 0.10, 0.14), (0.22, 0.29, 0.36), (0.55, 0.66, 0.74), (0.95, 0.98, 1.0))
    f = F('gla_lames')
    for k in range(30):
        a = R.uniform(0, 6.283)
        blade(f, way(R.uniform(0, 6.283)) * R.uniform(0, 0.14) - UP * 0.02, a, R.uniform(0.24, 0.46), 0.018, R.uniform(0.9, 1.7), R.uniform(0.3, 0.7), 'frost', 3, 0, 2)
    f = F('gla_corolle')
    for x, y, tall, r in ((0, 0, 0.42, 0.13), (0.19, 0.05, 0.27, 0.10), (-0.15, 0.10, 0.30, 0.10), (-0.05, -0.19, 0.20, 0.09), (0.16, -0.15, 0.14, 0.07)):
        a = math.atan2(y, x + 0.01)
        top = Vector((x, y, 0)) + way(a) * 0.06 + UP * tall
        f.tube([Vector((x, y, -0.03)), Vector((x, y, tall * 0.5)) + way(a) * 0.05, top], [r * 0.26, r * 0.16, r * 0.2], 'stem', 5)
        for k in range(6):
            blade(f, top - UP * 0.01, 6.283 * k / 6 + a, r * 1.55, r * 0.46, 1.15, 0.5, 'cup', 3, 0.5)
        f.ball(top, r * 0.28, r * 0.9, 'core', UP, 5, 3)
if SET in ('etrange', 'violet'):
    kinds(('leaf', 'stalk', 'urn', 'lip', 'hole', 'tooth'))
    vein = np.abs(((V * 7 + np.abs(U - 0.5) * 5 + h * 0.5) % 1) - 0.5) * 2 # side veins, sweeping to the point
    rib = step(0.035, 0.012, np.abs(U - 0.5))
    if SET == 'etrange': # dark sea-green leaves, wine underneath; the pitchers a mottled garnet, their lip pale
        LEAF = (0.02, 0.09, 0.09), (0.07, 0.28, 0.22), (0.22, 0.52, 0.34), (0.62, 0.86, 0.50)
        URN = (0.07, 0.01, 0.05), (0.25, 0.04, 0.13), (0.50, 0.14, 0.24), (0.80, 0.48, 0.44)
        LIP, SPOT = ((0.30, 0.06, 0.13), (0.62, 0.22, 0.28), (0.95, 0.74, 0.56)), (0.34, 0.50, 0.36)
    else: # the gardens' violet: leaves of plum with lilac veins, the pitchers pale lilac
        LEAF = (0.12, 0.07, 0.22), (0.32, 0.18, 0.55), (0.60, 0.42, 0.86), (0.93, 0.84, 1.0)
        URN = (0.13, 0.08, 0.20), (0.34, 0.24, 0.46), (0.62, 0.50, 0.74), (0.93, 0.86, 0.98)
        LIP, SPOT = ((0.28, 0.08, 0.42), (0.62, 0.28, 0.85), (0.95, 0.80, 1.0)), (0.36, 0.12, 0.52)
    P['leaf'] = ramp(0.30 + 0.35 * V + 0.55 * (h - 0.5) - 0.16 * step(0.75, 0.97, vein), *LEAF)
    P['leaf'] = over(P['leaf'], LEAF[3], 0.45 * step(0.60, 0.72, vein) * step(0.80, 0.72, vein))
    P['leaf'] = over(P['leaf'], LEAF[3], 0.8 * rib * step(1.0, 0.6, V))
    P['leaf'] = over(P['leaf'], URN[1], 0.7 * step(0.44, 0.49, np.abs(U - 0.5)))
    P['stalk'] = ramp(0.35 + 0.4 * V + 0.5 * (g - 0.5), LEAF[0], URN[1], LEAF[2])
    P['urn'] = ramp(0.10 + 0.55 * V + 0.35 * ribs(7, 15, 0.03) * step(0.9, 0.3, V) + 0.5 * (h - 0.5), *URN)
    P['urn'] = over(P['urn'], SPOT, 0.75 * step(0.0, 0.35, spots(30, 0.03, 0.075, 21, 1.8, 0.35, 0.97)))
    P['lip'] = ramp(0.2 + 0.75 * V * (0.6 + 0.4 * ribs(9, 23, 0.01)) + 0.25 * (h - 0.5), *LIP)
    P['hole'] = ramp(V ** 2.2 * 0.9, (0.004, 0.002, 0.008), (0.05, 0.01, 0.05), URN[1])
    P['tooth'] = ramp(0.4 + 0.6 * V, LIP[1], (1.0, 0.93, 0.80))
    n = SET[:3]
    plant_urns(F(n + '_urne'), ((0.33, -0.25, -0.6, 0.56, 0.185), (-0.16, -0.40, -1.5, 0.34, 0.12), (0.44, 0.17, 0.2, 0.27, 0.095), (0.10, -0.52, -1.2, 0.16, 0.07)), ((1.0, 1.02, 0.78, 0.30), (2.35, 0.94, 0.80, 0.30), (3.6, 0.74, 0.74, 0.27), (0.1, 0.66, 0.60, 0.20), (3.0, 0.42, 0.50, 0.17)), 11)
    plant_urns(F(n + '_urnette'), ((0.02, 0.0, -0.8, 0.42, 0.135), (0.24, 0.08, 0.2, 0.24, 0.085), (-0.17, -0.15, -2.0, 0.18, 0.07)), ((2.3, 0.50, 0.46, 0.17), (3.7, 0.36, 0.40, 0.14), (1.0, 0.34, 0.36, 0.12)), 8)
# As the game shows them: its light darkens the deep tones to black.
for k in P:
    P[k] = np.clip(P[k], 0, 1) ** {'leaf': 0.60, 'stalk': 0.7, 'agave': 0.5, 'straw': 0.62, 'wood': 0.72, 'frost': 0.6, 'cup': 0.6, 'urn': 0.75}.get(k, 0.85 if k != 'hole' else 1.0)
objs = bake(P, forms, out, 'vegetation-' + SET, 1024 if SET in ('etrange', 'violet') else 512, gain)

if rest: # a look from the game's camera, each beside a figure's height (a post 0.95 high)
    view = Vector((0.579, -0.579, 0.574))
    right = Vector((math.sqrt(0.5), math.sqrt(0.5), 0))
    for k, ob in enumerate(objs):
        ob.location = right * (k * 1.7)
    bpy.ops.mesh.primitive_plane_add(size=30)
    m = bpy.data.materials.new('g'); m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs[0].default_value = {'desert': (0.55, 0.33, 0.12, 1), 'volcan': (0.07, 0.05, 0.04, 1), 'glace': (0.55, 0.65, 0.75, 1), 'etrange': (0.12, 0.12, 0.24, 1), 'violet': (0.16, 0.13, 0.20, 1)}[SET]
    bpy.context.object.data.materials.append(m)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.12, depth=0.95, location=right * -1.0 + Vector((0, 0, 0.475)))
    s = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); s.data.energy = 3.2; s.rotation_euler = Vector((-22, 12, 40)).to_track_quat('Z', 'Y').to_euler(); sc.collection.objects.link(s)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.type = 'ORTHO'; cam.data.ortho_scale = 1.7 * len(objs) + 1.2
    cam.location = right * (1.7 * (len(objs) - 1) / 2 - 0.4) + view * 20 + UP * 0.3; cam.rotation_euler = view.to_track_quat('Z', 'Y').to_euler(); sc.collection.objects.link(cam); sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = 1500, 700; sc.cycles.samples = 24; sc.view_settings.view_transform = 'Standard'
    sc.render.filepath = os.path.abspath(rest[0]); bpy.ops.render.render(write_still=True)
