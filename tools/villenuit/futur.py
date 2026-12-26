"""The newer city's futuristic buildings (futur.json says where they stand): great battered buttresses, one silhouette
each, modelled here and rendered from the game's own angle. ville.py lays the picture into the city's painting.

  blender -b --factory-startup -P tools/villenuit/futur.py -- <drawn pieces dir> <out dir> [name]
writes <name>.png (its look), <name>-feu.png (what shines by itself) and <name>-haut.npy (the height of what each
pixel shows), 80 pixels per map tile, and <name>.json: where the picture's centre stands in painting space.
"""
import json, math, os, sys
import bpy, bmesh
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__)); PIECES, OUT, *ONE = sys.argv[sys.argv.index('--') + 1:]
R2, P = math.sqrt(2), math.radians(35); C, S = math.cos(P), math.sin(P)
FIT = [0, 0, 0, 1, 0]  # where a building stands (x, floor, z), its size against its drawing below, how far it is turned
def V(x, y, z):
    """From a building's own axes to Blender's: y up, z towards the camera, both as in the game."""
    ox, oy, oz, k, a = FIT; return Vector((ox + (x * math.cos(a) + z * math.sin(a)) * k, -(oz + (z * math.cos(a) - x * math.sin(a)) * k), oy + y * k))


def node(t, op, values):
    n = t.nodes.new('ShaderNodeMath'); n.operation = op
    for i, v in enumerate(values):
        if isinstance(v, (int, float)): n.inputs[i].default_value = v
        else: t.links.new(v, n.inputs[i])
    return n.outputs[0]


def material(name, colour, rough=.55, glow=0, panels=0, metal=.35):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; link = t.links.new
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Base Color'].default_value = (*colour, 1)
    if glow: b.inputs['Emission Color'].default_value = (*colour, 1); b.inputs['Emission Strength'].default_value = glow; return m
    # the city's own metal (mur-blocs.png) laid on every face, stains running down, joints between great panels
    geo, img, ramp, mix = t.nodes.new('ShaderNodeNewGeometry'), t.nodes.new('ShaderNodeTexImage'), t.nodes.new('ShaderNodeMapRange'), t.nodes.new('ShaderNodeMix')
    img.image = bpy.data.images.load(f'{PIECES}/../mistral-artefacts/mur-blocs.png', check_existing=True); img.projection = 'BOX'; img.projection_blend = .2
    scale = t.nodes.new('ShaderNodeVectorMath'); scale.operation = 'SCALE'; scale.inputs['Scale'].default_value = .3; link(geo.outputs['Position'], scale.inputs[0]); link(scale.outputs[0], img.inputs[0])
    noise = t.nodes.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 1; stretch = t.nodes.new('ShaderNodeVectorMath'); stretch.operation = 'MULTIPLY'; stretch.inputs[1].default_value = (7, 7, .5); link(geo.outputs['Position'], stretch.inputs[0]); link(stretch.outputs[0], noise.inputs['Vector']); noise.inputs['Detail'].default_value = 6
    link(noise.outputs[0], ramp.inputs[0]); ramp.inputs[1].default_value, ramp.inputs[2].default_value, ramp.inputs[3].default_value, ramp.inputs[4].default_value = .32, .68, .45, 1.3
    mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 1; mix.inputs['A'].default_value = (*colour, 1); link(ramp.outputs[0], mix.inputs['B']); last = mix.outputs['Result']
    # plates of uneven tone, half a storey high, on whichever way the wall runs
    split = t.nodes.new('ShaderNodeSeparateXYZ'); link(geo.outputs['Position'], split.inputs[0]); way = t.nodes.new('ShaderNodeSeparateXYZ'); link(geo.outputs['Normal'], way.inputs[0]); calc = lambda op, *v: node(t, op, v)
    along = calc('ADD', calc('MULTIPLY', split.outputs['X'], calc('MAXIMUM', calc('ABSOLUTE', way.outputs['Y']), calc('ABSOLUTE', way.outputs['Z']))), calc('MULTIPLY', split.outputs['Y'], calc('ABSOLUTE', way.outputs['X']))); up = calc('ADD', split.outputs['Z'], calc('MULTIPLY', split.outputs['Y'], calc('ABSOLUTE', way.outputs['Z'])))
    uv = t.nodes.new('ShaderNodeCombineXYZ'); link(along, uv.inputs[0]); link(up, uv.inputs[1]); brick = t.nodes.new('ShaderNodeTexBrick'); link(uv.outputs[0], brick.inputs['Vector'])
    for k, v in {'Color1': (.62, .62, .62, 1), 'Color2': (1.25, 1.25, 1.25, 1), 'Mortar': (.22, .22, .22, 1), 'Scale': 1, 'Mortar Size': .012, 'Brick Width': 1.15, 'Row Height': .478}.items(): brick.inputs[k].default_value = v
    p = t.nodes.new('ShaderNodeMix'); p.data_type = 'RGBA'; p.blend_type = 'MULTIPLY'; p.inputs['Factor'].default_value = .85; link(last, p.inputs['A']); link(brick.outputs['Color'], p.inputs['B']); last = p.outputs['Result']
    # riveted plates, what runs down from their joints, rust in it
    fold = lambda x, step: calc('MODULO', calc('ADD', x, 400), step); sq = lambda x: calc('MULTIPLY', x, x)
    rivet = calc('LESS_THAN', calc('ADD', sq(calc('SUBTRACT', fold(along, .23), .115)), sq(calc('SUBTRACT', fold(up, .478), .075))), .00075); rim = calc('LESS_THAN', fold(up, .478), .035)
    second = t.nodes.new('ShaderNodeTexBrick'); link(uv.outputs[0], second.inputs['Vector'])  # greater plates laid over the small ones, one in two proud of them
    for k, v in {'Color1': (.5, .5, .5, 1), 'Color2': (1.2, 1.2, 1.2, 1), 'Mortar': (.12, .12, .12, 1), 'Scale': 1, 'Mortar Size': .02, 'Brick Width': 1.9, 'Row Height': 1.434}.items(): second.inputs[k].default_value = v
    run = t.nodes.new('ShaderNodeTexNoise'); run.inputs['Scale'].default_value = 1; run.inputs['Detail'].default_value = 5; way2 = t.nodes.new('ShaderNodeCombineXYZ'); link(calc('MULTIPLY', along, 13), way2.inputs[0]); link(calc('MULTIPLY', up, .55), way2.inputs[1]); link(way2.outputs[0], run.inputs['Vector'])
    high = calc('DIVIDE', fold(up, 1.434), 1.434); streak = calc('MULTIPLY', calc('MULTIPLY', calc('SUBTRACT', run.outputs[0], .5), 5), high); streak = calc('MINIMUM', calc('MAXIMUM', streak, 0), 1)
    def lay(way_, fac, colour):
        m_ = t.nodes.new('ShaderNodeMix'); m_.data_type = 'RGBA'; m_.blend_type = way_; link(last, m_.inputs['A']); link(fac, m_.inputs['Factor']) if not isinstance(fac, float) else setattr(m_.inputs['Factor'], 'default_value', fac)
        link(colour, m_.inputs['B']) if not isinstance(colour, tuple) else setattr(m_.inputs['B'], 'default_value', colour); return m_.outputs['Result']
    last = lay('MULTIPLY', .8, second.outputs['Color']); last = lay('MIX', calc('MULTIPLY', streak, .75), (.022, .016, .013, 1)); last = lay('MIX', calc('MULTIPLY', calc('GREATER_THAN', streak, .8), .5), (.085, .036, .016, 1)); last = lay('MULTIPLY', 1.0, (.86, .88, .92, 1))
    last = lay('MIX', calc('MULTIPLY', rim, .3), (.20, .22, .25, 1)); last = lay('MIX', rivet, (.24, .27, .30, 1)); relief = calc('ADD', calc('MULTIPLY', rivet, 1.2), calc('ADD', calc('MULTIPLY', second.outputs['Color'], .5), calc('MULTIPLY', brick.outputs['Color'], .3)))
    if panels:
        wave = t.nodes.new('ShaderNodeMath'); wave.operation = 'PINGPONG'; wave.inputs[1].default_value = panels / 2; link(split.outputs['Z'], wave.inputs[0])
        cut = t.nodes.new('ShaderNodeMapRange'); link(wave.outputs[0], cut.inputs[0]); cut.inputs[1].default_value, cut.inputs[2].default_value, cut.inputs[3].default_value = .012, .035, .3
        j = t.nodes.new('ShaderNodeMix'); j.data_type = 'RGBA'; j.blend_type = 'MULTIPLY'; j.inputs['Factor'].default_value = 1; link(last, j.inputs['A']); link(cut.outputs[0], j.inputs['B']); last = j.outputs['Result']
    link(last, b.inputs['Base Color']); bump = t.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .35; bump.inputs['Distance'].default_value = .05; link(calc('ADD', img.outputs[0], relief), bump.inputs['Height']); link(bump.outputs[0], b.inputs['Normal'])
    return m


def solid(low, high, mat, bevel=.05):
    """What joins two outlines with as many corners, points (x, y, z)."""
    n = len(low); bm = bmesh.new(); a = [bm.verts.new(V(*p)) for p in low]; b = [bm.verts.new(V(*p)) for p in high]
    bm.faces.new(a); bm.faces.new(b); [bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])) for i in range(n)]; bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('p'); bm.to_mesh(me); bm.free(); me.materials.append(MAT[mat]); o = bpy.data.objects.new('p', me); bpy.context.scene.collection.objects.link(o)
    if bevel: k = o.modifiers.new('b', 'BEVEL'); k.width = bevel * FIT[3]; k.segments = 2; k.limit_method = 'ANGLE'
    return o


def block(x0, z0, x1, z1, y0, y1, mat, bevel=.05, dx=0, dz=0):
    """A box, its top smaller by dx and dz on each side."""
    q = lambda y, a, b: [(x0 + a, y, z0 + b), (x1 - a, y, z0 + b), (x1 - a, y, z1 - b), (x0 + a, y, z1 - b)]
    return solid(q(y0, 0, 0), q(y1, dx, dz), mat, bevel)


def ring(cx, cz, r, y, n=8, turn=.5): return [(cx + r * math.cos((i + turn) * 2 * math.pi / n), y, cz + r * math.sin((i + turn) * 2 * math.pi / n)) for i in range(n)]


def drum(cx, cz, r0, r1, y0, y1, mat, n=8, bevel=.05, turn=.5): return solid(ring(cx, cz, r0, y0, n, turn), ring(cx, cz, r1, y1, n, turn), mat, bevel)


def rib(cx, cz, angle, profile, w0, w1, mat, bevel=.07):
    """A buttress: its profile, points (out from the centre, y), from the foot up its outer face and down the inner
    one; w0 its width at the foot, w1 at the top."""
    a = math.radians(angle); d, q = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a)); lo, hi = min(y for _, y in profile), max(y for _, y in profile)
    side = lambda s: [(cx + d[0] * r + q[0] * s * (w0 + (w1 - w0) * (y - lo) / (hi - lo)) / 2, y, cz + d[1] * r + q[1] * s * (w0 + (w1 - w0) * (y - lo) / (hi - lo)) / 2) for r, y in profile]
    return solid(side(-1), side(1), mat, bevel)


def strip(cx, cz, angle, r0, y0, r1, y1, w, mat='braise', off=.03):
    """A thin line of light let into a buttress's outer face."""
    a = math.radians(angle); d, q = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a)); p = lambda r, y, s: (cx + d[0] * r + q[0] * s * w / 2, y, cz + d[1] * r + q[1] * s * w / 2)
    solid([p(r0 + off, y0, -1), p(r0 + off, y0, 1), p(r1 + off, y1, 1), p(r1 + off, y1, -1)], [p(r0 - .1, y0, -1), p(r0 - .1, y0, 1), p(r1 - .1, y1, 1), p(r1 - .1, y1, -1)], mat, 0)


# ---- the buildings ------------------------------------------------------------------------------------------------
def trone(p, y):
    """A tower held by eight converging buttresses that rise past its head."""
    cx, cz = (p[0][0] + p[1][0]) / 2, (p[0][1] + p[2][1]) / 2; block(*p[0], *p[2], y, y + .35, 'dalle')
    drum(cx, cz, 6.6, 6.3, y + .3, y + 1.1, 'pierre'); drum(cx, cz, 5.9, 5.6, y + 1.1, y + 1.8, 'acier')
    drum(cx, cz, 4.1, 2.1, y + 1.8, y + 13, 'verre', bevel=0)
    for k in range(9): r = 4.12 - 2 * k / 11.2 * 1.22; drum(cx, cz, r, r - .02, y + 1.95 + k * 1.22, y + 2.08 + k * 1.22, 'acier', bevel=.02)
    for i in range(8):
        a = i * 45; top = 15.4 if i % 2 else 14.2; rib(cx, cz, a, [(3, y + 1.6), (5.9, y + 1.6), (5.75, y + 3.2), (2.85, y + top - .8), (2.35, y + top), (1.7, y + top - .3), (1.9, y + 9)], 1.55, .85, 'pierre'); rib(cx, cz, a, [(3, y + 1.6), (6.25, y + 1.6), (6.15, y + 2.7), (5.2, y + 3.5), (3, y + 3.5)], 1.9, 1.7, 'acier')
    drum(cx, cz, 3.62, 3.3, y + 9.1, y + 9.9, 'acier'); drum(cx, cz, 1.9, 1.5, y + 13, y + 13.7, 'acier'); drum(cx, cz, 1.05, .85, y + 13.7, y + 13.8, 'braise', 16, 0); [block(cx - 1.1, cz + k * .42 - .11, cx + 1.1, cz + k * .42 + .11, y + 13.78, y + 13.95, 'acier', .02) for k in range(-2, 3)]
    strip(cx, cz, 45, 5.72, y + 3.7, 4.25, y + 9, .1)
    for a, h in ((22.5, 3.3), (22.5, 4.5), (67.5, 6.9), (67.5, 3.3)): r = (4.1 - 2 * (h + .5) / 11.2) * math.cos(math.pi / 8); strip(cx, cz, a, r + .02, y + h, r - .14, y + h + .75, 1.2, 'fenetre')

def nef(p, y):
    """A long hall under flying buttresses, a round window over its door."""
    x0, z0, x1, z1 = *p[0], *p[2]; block(x0, z0, x1, z1, y - .02, y + .4, 'dalle'); block(x0 + .6, z0, x1 - .6, z1 - 3.4, y, y + 6.6, 'acier'); block(x0 + 1.4, z0, x1 - 1.4, z1 - 4.6, y + 6.6, y + 10.4, 'pierre', dx=.2, dz=.9); block(x0 + 2.4, z0 + 1, x1 - 2.4, z1 - 6.2, y + 10.4, y + 12, 'acier', dx=.6, dz=.9)
    for i in range(7): x = x0 + 3.2 + i * (x1 - x0 - 6.4) / 6; block(x - .28, z0 + 1.5, x + .28, z1 - 6.9, y + 11.9, y + 12.35, 'pierre', dz=.4); block(x - .22, z1 - 7.0, x + .22, z1 - 5.7, y + 10.3, y + 11.7, 'pierre', dz=.45)
    for i in range(6): x = x0 + 3.2 + (i + .5) * (x1 - x0 - 6.4) / 6; block(x - .95, z0 + 2.3, x + .95, z0 + 5.1, y + 11.95, y + 12.2, 'acier'); [block(x - .8, z0 + 2.5 + k * .5, x + .8, z0 + 2.7 + k * .5, y + 12.2, y + 12.32, 'pierre', .02) for k in range(5)]
    for z in (z0 + 1.2, z0 + 5.2): block(x1 - .75, z - .75, x1 - .52, z + .75, y + 1.2, y + 5.8, 'verre', 0); [block(x1 - .75, z - .85, x1 - .4, z + .85, y + 1.2 + k * .92, y + 1.34 + k * .92, 'pierre', .02) for k in range(6)]
    block(x1 - .75, z0, x1 - .2, z1 - 3.6, y + 6.1, y + 6.75, 'pierre'); [block(x1 - .75, z0 + 4.65 + k * .42, x1 - .5, z0 + 4.85 + k * .42, y + 2.35, y + 2.98, 'fenetre', 0) for k in range(3)]
    f = z1 - 3.4; mid = (x0 + x1) / 2; at = [mid - 9.8, mid - 6.1, mid - 2.4, mid + 2.4, mid + 6.1, mid + 9.8]
    for i, x in enumerate(at):
        w = .95; h = 12.4 if i in (2, 3) else 10.6
        rib(x, f, 90, [(1.7, y), (3.35, y), (3.2, y + 2.2), (2.5, y + 5.8), (-.9, y + h), (-2, y + h + .2), (-2, y + h - 2.4), (1.15, y + 5.1)], w * 1.25, w * .85, 'pierre')
        rib(x, f, 90, [(1.4, y), (3.6, y), (3.5, y + 1.3), (2.9, y + 1.9), (1.4, y + 1.9)], w * 1.7, w * 1.5, 'acier'); block(x - .45, f - .1, x + .45, f + .35, y, y + 6.5, 'acier')
    for a, b in zip(at, at[1:]):  # what stands between two of them: a tall recess, a few lit rooms in it
        if b - a > 4: continue
        m = (a + b) / 2; block(m - 1.15, f - .1, m + 1.15, f + .06, y + 1, y + 5.9, 'verre', 0)
        for k in range(5): block(m - 1.25, f, m + 1.25, f + .14, y + 1 + k * 1.22, y + 1.1 + k * 1.22, 'acier', .02)
        for u in (-.4, .4): block(m + u - .05, f, m + u + .05, f + .12, y + 1, y + 5.9, 'acier', .02)
    for m, k, u in ((mid + 4.25, 1, -.75), (mid + 4.25, 1, 0), (mid - 7.95, 2, .75), (mid + 7.95, 0, .75)): block(m + u - .33, f + .05, m + u + .33, f + .08, y + 1.15 + k * 1.22, y + 2.15 + k * 1.22, 'fenetre', 0)
    block(mid - 1.6, f - .1, mid + 1.6, f + .5, y, y + 6.9, 'pierre'); block(mid - .95, f + .4, mid + .95, f + .56, y, y + 2.3, 'verre', 0); block(mid - .75, f + .5, mid + .75, f + .6, y + .1, y + 1.9, 'fenetre', 0); block(mid - .05, f + .55, mid + .05, f + .66, y, y + 2, 'acier', 0); block(mid - 1.4, f + .3, mid + 1.4, f + 1.25, y + 2.35, y + 2.6, 'acier')
    face = lambda r, z, n=24: [(mid + r * math.cos(i * 2 * math.pi / n), y + 4.75 + r * math.sin(i * 2 * math.pi / n), z) for i in range(n)]
    solid(face(1.4, f + .4), face(1.3, f + .85), 'acier', .04); solid(face(1.02, f + .8), face(1.02, f + .88), 'verre', 0); solid(face(.98, f + .85), face(.98, f + .9), 'vitrail', 0)
    for i in range(6): a = i * math.pi / 6; d, q = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a)); s = lambda r, w, z: (mid + d[0] * r + q[0] * w, y + 4.75 + d[1] * r + q[1] * w, z); solid([s(-1.1, -.04, f + .88), s(1.1, -.04, f + .88), s(1.1, .04, f + .88), s(-1.1, .04, f + .88)], [s(-1.1, -.04, f + .97), s(1.1, -.04, f + .97), s(1.1, .04, f + .97), s(-1.1, .04, f + .97)], 'acier', 0)
    for z in (z0 + 3.2, z0 + 7.2): rib(x1 - 1.4, z, 0, [(-.2, y), (1.35, y), (1.2, y + 2.6), (-.6, y + 9.6), (-1.4, y + 9.6), (-1.4, y + 6)], 1.2, .8, 'pierre')


def pylones(p, y):
    """Two leaning blades and what they hold between them."""
    x0, z0, x1, z1 = *p[0], *p[2]; block(x0, z0, x1, z1, y, y + .5, 'dalle'); block(x0 + .4, z0 + .4, x1 - .3, z1 - .4, y + .5, y + 1.5, 'acier', dx=.15, dz=.15); m = (z0 + z1) / 2
    for s, h in ((-1, 14.6), (1, 11.6)):
        a, b = (z0 + .7, m - 1.55) if s < 0 else (m + 1.55, z1 - .7); lean = .55 * s; q = lambda y_, k, d: [(x0 + .8 + k, y_, a + d + (k if s < 0 else 0) * .4), (x1 - .8 - k * 1.5, y_, a + d + (k if s < 0 else 0) * .4), (x1 - .8 - k * 1.5, y_, b + d - (k if s > 0 else 0) * .4), (x0 + .8 + k, y_, b + d - (k if s > 0 else 0) * .4)]
        solid(q(y + 1.4, 0, 0), q(y + h - 1.6, .7, -lean * .9), 'pierre', .09); solid(q(y + h - 1.6, .7, -lean * .9), q(y + h, 1.7, -lean), 'pierre', .09)
        zc = (a + b) / 2 - lean * .3
        rib(x1 - 2.2, zc, 0, [(.2, y + .5), (2.15, y + .5), (2.0, y + 2.6), (.95, y + h * .72), (.3, y + h * .72 + .3), (.1, y + h * .6)], 1.15, .7, 'acier'); strip(x1 - 2.2, zc, 0, 1.93, y + 3.1, 1.22, y + h * .55, .1) if s < 0 else None
        rib((x0 + x1) / 2, z0 + 1.2 if s < 0 else z1 - 1.2, 90 * s, [(0, y + .5), (1.05, y + .5), (.95, y + 2.4), (.1, y + h * .6), (-.6, y + h * .6)], 1.5, .9, 'acier')
    cx = (x0 + x1) / 2 + .3; drum(cx, m, 1.5, 1.35, y + 1.5, y + 2.6, 'acier', 16); drum(cx, m, .8, .8, y + 2.6, y + 8.8, 'coeur', 16, 0); drum(cx, m, 1.35, 1.1, y + 8.8, y + 9.7, 'acier', 16)
    for k in range(5): drum(cx, m, 1.12, 1.12, y + 2.95 + k * 1.2, y + 3.75 + k * 1.2, 'acier', 16, .03)
    block(x0 + 1.6, m - 1.8, x1 - 2.2, m + 1.8, y + 9.9, y + 10.5, 'acier')


SIZE = {'trone': (13.33, 13.33), 'nef': (22.67, 13.33), 'pylones': (6.75, 9.375)}  # tiles, at size 1


def render(name, kind, at, turn, size, floor, points, **_):
    global MAT
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
    MAT = {'pierre': material('pierre', (.185, .205, .235), panels=1.434), 'acier': material('acier', (.085, .098, .118), .45, metal=.6), 'dalle': material('dalle', (.075, .085, .095)), 'verre': material('verre', (.012, .016, .022), .25, metal=0),
           'fenetre': material('fenetre', (.80, .30, .07), glow=.75), 'braise': material('braise', (.95, .34, .08), glow=1.0), 'coeur': material('coeur', (.10, .46, .46), glow=.8), 'vitrail': material('vitrail', (.70, .30, .06), glow=.8)}
    w, d = SIZE[kind]; FIT[:] = at[0], floor, at[1], size, math.radians(turn); globals()[kind]([(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)], 0); FIT[:] = 0, 0, 0, 1, 0; y = floor; hi = 16.5 * size; far = [((x - z) / R2, h * C - (x + z) / R2 * S) for x, z in points for h in (y, y + hi)]
    u0, u1, v0, v1 = min(q[0] for q in far) - .6, max(q[0] for q in far) + .6, min(q[1] for q in far) - .6, max(q[1] for q in far) + .2; w, h = round((u1 - u0) * 40) * 2, round((v1 - v0) * 40) * 2; sx, sy = u0 + w / 160, v0 + h / 160
    sx, sy = round(sx * 80) / 80, round(sy * 80) / 80; a, b = sx * R2, -sy * R2 / S; at = Vector(((a + b) / 2, -(b - a) / 2, 0)); off = Vector((C / R2, -C / R2, S)) * 200
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(w, h) / 80; cam.data.clip_end = 900; cam.location = at + off; cam.rotation_euler = (-off).to_track_quat('-Z', 'Y').to_euler(); sc.camera = cam
    for way, power, colour, angle in (((-.75, 1.25, .95), 3.4, (.80, .90, 1), .06), ((1, .5, .2), .55, (1, .62, .42), .4)):
        sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy, sun.data.color, sun.data.angle = power, colour, angle; sun.rotation_euler = V(*way).to_track_quat('Z', 'Y').to_euler(); sc.collection.objects.link(sun)
    sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; bg = sc.world.node_tree.nodes['Background']; bg.inputs[0].default_value = (.10, .13, .18, 1); bg.inputs[1].default_value = .9
    r = sc.render; r.engine = 'CYCLES'; sc.cycles.samples = 48; sc.cycles.use_denoising = True; r.film_transparent = True; r.resolution_x, r.resolution_y, r.resolution_percentage = w, h, 100; sc.view_settings.view_transform = 'Standard'
    try: bpy.context.preferences.addons['cycles'].preferences.compute_device_type = 'METAL'; bpy.context.preferences.addons['cycles'].preferences.get_devices(); [setattr(d, 'use', True) for d in bpy.context.preferences.addons['cycles'].preferences.devices]; sc.cycles.device = 'GPU'
    except Exception as e: print('cpu', e)
    def shoot(tail, kind='PNG'): r.image_settings.file_format = kind; r.image_settings.color_mode = 'RGBA'; r.image_settings.color_depth = '8' if kind == 'PNG' else '32'; r.filepath = f'{OUT}/{name}{tail}'; bpy.ops.render.render(write_still=True)
    shoot('.png'); sc.cycles.samples = 1; sc.cycles.use_denoising = False; r.filter_size = .01; bg.inputs[1].default_value = 0; [bpy.data.objects.remove(o) for o in list(sc.objects) if o.type == 'LIGHT']
    lights = {k: m for k, m in MAT.items() if k in ('fenetre', 'braise', 'coeur', 'vitrail')}; flat = {}
    for k, m in MAT.items():
        t = m.node_tree; out = next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL'); e = t.nodes.new('ShaderNodeEmission'); flat[k] = (t, e); e.inputs[0].default_value = (*m.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value[:3], 1) if k in lights else (0, 0, 0, 1); t.links.new(e.outputs[0], out.inputs[0])
    sc.cycles.max_bounces = 0; shoot('-feu.png')
    for t, e in flat.values(): g, sp = t.nodes.new('ShaderNodeNewGeometry'), t.nodes.new('ShaderNodeSeparateXYZ'); t.links.new(g.outputs['Position'], sp.inputs[0]); t.links.new(sp.outputs['Z'], e.inputs[0])
    sc.view_settings.view_transform = 'Raw'; shoot('-haut.exr', 'OPEN_EXR'); im = bpy.data.images.load(f'{OUT}/{name}-haut.exr'); im.colorspace_settings.name = 'Non-Color'
    import numpy as np
    q = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(q); np.save(f'{OUT}/{name}-haut.npy', q.reshape(h, w, 4)[::-1, :, 0].astype(np.float16)); os.remove(f'{OUT}/{name}-haut.exr'); json.dump({'at': [sx, sy]}, open(f'{OUT}/{name}.json', 'w'))


for site in json.load(open(f'{HERE}/futur.json'))['sites']:
    if not ONE or site['name'] in ONE: render(**site)
