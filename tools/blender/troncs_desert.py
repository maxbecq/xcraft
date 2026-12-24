"""The desert trees' gnarled trunks (src/render/desert-trees.ts, fern-trees.ts): three families, each with three palms' and three fern trees' wood.

blender -b -P troncs_desert.py -- <a|b|c|volcan|glace> <out dir> [preview]
  a  twisted old wood: fluted, elbowed, a few stubs of dead boughs
  b  braided: strands wound round each other, each going on into a bough
  c  swollen: a bottle of a trunk, creased, its boughs thin and crooked
  volcan, glace  the bare trees of two other planets (decor.ts), twisted as a: charred, embers in its cracks; frosted, snow on its boughs
Writes (those two: arbres-<f>.glb alone, its bark in it) troncs-<f>.glb (one node a tree, its boughs' tips in the node's extras), troncs-<f>.jpg (bark, light painted in) and
troncs-<f>-lueur.jpg (the molten fissures). Modelled as the fixed camera sees it: x to its right, -y towards it, z up.
"""
import bpy, sys, os, json, math, random
import numpy as np
from mathutils import noise
from mathutils.kdtree import KDTree

FAM, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
PREVIEW = sys.argv[-1] == 'preview'
BARE = FAM in ('volcan', 'glace')
SIZE = 512 if BARE else 1024
R = random.Random({'a': 5, 'b': 11, 'c': 23, 'volcan': 31, 'glace': 47}[FAM])
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def spline(P, n):
    """Catmull-Rom through P (rows x, y, z, r), n+1 rows evenly spread by length."""
    P = np.array(P, float)
    Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(Q) - 2):
        for t in np.linspace(0, 1, 24, endpoint=False):
            a, b, c, d = Q[i - 1:i + 3]
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out = np.array(out + [P[-1]])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(out[:, :3], axis=0), axis=1))]
    u = np.linspace(0, s[-1], n + 1)
    return np.c_[[np.interp(u, s, out[:, k]) for k in range(4)]].T, s[-1]


def crook(P, amp):
    """The same way with elbows: between every two points one more, thrown aside."""
    out = [P[0]]
    for a, b in zip(P, P[1:]):
        a, b = np.array(a, float), np.array(b, float)
        L = np.linalg.norm(b[:3] - a[:3])
        d = np.array([R.uniform(-1, 1), R.uniform(-.6, .6), R.uniform(-.5, .5)])
        m = a + (b - a) * R.uniform(.4, .6)
        m[:3] += d / np.linalg.norm(d) * L * amp
        m[3] *= 1.12  # wood thickens at an elbow
        out += [m, b]
    return out


def limb(P, lobes=0, deep=0.0, twist=0.0, grain=.05, knots=2, cap=.6):
    """A limb as a closed fine mesh: flutes winding round it, knots, a ridged bark."""
    C, L = spline(P, max(24, int(260 * np.sum(np.linalg.norm(np.diff(np.array(P)[:, :3], axis=0), axis=1)) / 1.2)))
    n, m = len(C), 72
    T = np.gradient(C[:, :3], axis=0)
    T /= np.linalg.norm(T, axis=1)[:, None]
    N = np.zeros_like(T)
    N[0] = np.cross(T[0], [0, 1, 0] if abs(T[0][1]) < .9 else [1, 0, 0])
    N[0] /= np.linalg.norm(N[0])
    for i in range(1, n):
        N[i] = N[i - 1] - T[i] * (N[i - 1] @ T[i])
        N[i] /= np.linalg.norm(N[i])
    B = np.cross(T, N)
    kn = [(R.uniform(.12, .9), R.uniform(0, 6.28), R.uniform(.16, .34)) for _ in range(knots)]
    ph, seed = R.uniform(0, 6), R.uniform(0, 90)
    V, A = [], []
    for i in range(n):
        t, r = i / (n - 1), C[i, 3]
        s = t * L
        for j in range(m):
            a = j / m * 2 * math.pi
            k = 1.0
            if lobes:
                w = a * lobes + twist * s + ph + 1.2 * noise.noise((seed, s * 3, 0))
                k += deep * (abs(math.cos(w / 2)) * 2 - 1.25)
            for kt, ka, kh in kn:
                da = math.atan2(math.sin(a - ka), math.cos(a - ka))
                q = ((t - kt) * L / (1.1 * r + .02)) ** 2 + (da / .6) ** 2
                k += kh * (math.exp(-q) - .75 * math.exp(-q * 9))  # a knot's ring, hollow at its heart
            # bark: long plates, their edges winding with the wood
            b = a + twist * s / max(lobes, 3)
            w = max(1.0, r / .05)
            f = noise.noise((math.cos(b) * 1.05 * w + seed, math.sin(b) * 1.05 * w, s * 2.6))
            g = noise.noise((math.cos(b) * 2.6 * w, math.sin(b) * 2.6 * w + seed, s * 6))
            crack = max(math.exp(-(f / .06) ** 2), .6 * math.exp(-(g / .07) ** 2))
            k += grain * (.7 * g - 1.6 * crack)
            A.append((crack, .5 + .5 * noise.noise((math.cos(b) * 9 * w + seed, math.sin(b) * 9 * w, s * 4))))
            V.append(C[i, :3] + (N[i] * math.cos(a) + B[i] * math.sin(a)) * r * k)
    F = [(i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j) for i in range(n - 1) for j in range(m)]
    V += [C[0, :3], C[-1, :3] + T[-1] * C[-1, 3] * cap]
    F += [((j + 1) % m, j, n * m) for j in range(m)] + [((n - 1) * m + j, (n - 1) * m + (j + 1) % m, n * m + 1) for j in range(m)]
    return V, F, A + [(0, .5), (.5, .3)]


def roots(foot, r, n, reach, limbs, turn=0.0):
    """Roots off the foot as buttresses, winding out unevenly, up and down through the sand."""
    f = np.array(foot, float)
    for i in range(n):
        a = turn + (i + R.uniform(-.3, .3)) / n * 2 * math.pi
        d, q = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0]) * R.choice([-1, 1])
        L, k = reach * R.choice([.55, .8, 1.0, 1.35]), R.uniform(.7, 1.15)
        at = lambda out, side, z, w: [*(f + d * (r * .75 + L * out) + q * L * side + [0, 0, z]), w * r * k]
        limbs.append(limb([[*(f + d * r * .2 + [0, 0, r * 2.0]), r * .42], at(.0, .0, r * .75, .42), at(.3, .1, r * .16, .32), at(.62, -.08, r * .1, .24), at(.95, .2, -r * .16, .17), at(1.25, .16, -.1, .1)], 0, 0, 0, .09, 2))


def stub(at, d, r, L, limbs):
    """What is left of a dead bough, broken off."""
    d = np.array(d, float) / np.linalg.norm(d)
    at = np.array(at, float)
    limbs.append(limb([[*at, r], [*(at + d * L * .55 + [0, 0, .02]), r * .8], [*(at + d * L), r * .5]], 0, 0, 0, .1, 0, .2))


def tree(foot, tips, k, kind):
    """A tree at `foot`, its boughs going to `tips` (x, y, z, from the foot, before `k`). `kind`: palm or fern."""
    limbs, F0 = [], np.array([*foot, 0.0])
    fern = kind == 'fern'
    P = lambda x, y, z, r: [*(F0 + np.array([x, y, z]) * k), r * k]
    s = R.choice([-1, 1])
    end = .02 if fern else .036
    if FAM == 'a' or BARE:
        r = .1 if fern else .125
        fk = (R.uniform(.04, .15) * s, .02, R.uniform(.5, .66))
        b = R.uniform(-.13, .03) * s
        way = [P(0, 0, -.12, r * 1.25), P(-.03 * s, 0, .08, r * 1.02), P(b, -.02, fk[2] * .55, r * .72), P(*fk, r * .66)]
        limbs.append(limb(way, 5, .2, 9 * s, .07, 3))
        roots(F0, r * .95 * k, 5, .34 * k, limbs, R.uniform(0, 1))
        stub(F0 + np.array([b - .03 * s, -.04, fk[2] * .62]) * k, (-s, -.3, .75), .036 * k, .22 * k, limbs)
        for x, y, z in tips:
            a = np.array([x, y, z]); f = np.array(fk)
            mid = f + (a - f) * [.62, .8, .3]  # out first, then up: an elbow
            limbs.append(limb(crook([P(*(f - [.02 * s, 0, .09]), r * .58), P(*mid, r * .38), P(*(mid + (a - mid) * [.55, .5, .45]), r * .29), P(*a, end)], .13), 3, .15, 7 * s, .07, 3))
    elif FAM == 'b':
        r = .075 if fern else .098
        n = max(3, len(tips))
        for i in range(n):
            a0 = i / n * 6.283 + .4
            way = [P(math.cos(a0) * .36, math.sin(a0) * .3, -.09, r * .35), P(math.cos(a0) * .2, math.sin(a0) * .17, .03, r * .85)]
            for j in range(5):
                q = j / 4
                a = a0 + s * (.5 + q * 3.4)
                w = .098 * (1 - .28 * math.sin(q * 3.1))
                way.append(P(math.cos(a) * w + .05 * s * math.sin(q * 3), math.sin(a) * w, .12 + q * .4, r * (.92 - .2 * q)))
            if i < len(tips):
                x, y, z = tips[i]
                e = np.array(way[-1][:3])
                g = np.array(P(x, y, z, 0)[:3])
                m = e + (g - e) * [.6, .7, .32]
                way += crook([way[-1], [*m, r * .52 * k], [*g, end * k]], .12)[1:]
            else:
                way.append(P(.12 * -s, -.06, .66, r * .3))
            limbs.append(limb(way, 2, .12, 6 * s, .07, 4))
        roots(F0, r * 1.2 * k, 4, .22 * k, limbs, .9)
    else:
        r = .15 if fern else .195
        fk = (-.04 * s, 0, .5)
        way = [P(0, 0, -.12, r * .95), P(0, 0, .03, r * 1.08), P(.035 * s, 0, .2, r * 1.0), P(.02 * s, 0, .36, r * .68), P(*fk, r * .5)]
        limbs.append(limb(way, 7, .13, 3.5 * s, .06, 4))
        roots(F0, r * .85 * k, 6, .2 * k, limbs, R.uniform(0, 1))
        for x, y, z in tips:
            a = np.array([x, y, z]); f = np.array(fk)
            mid = f + (a - f) * [.5, .8, .45]
            limbs.append(limb(crook([P(*(f - [0, 0, .08]), r * .4), P(*mid, r * .3), P(*(mid + (a - mid) * [.75, .5, .35]), r * .24), P(*a, end)], .2), 2, .12, 8, .08, 4))
    if fern:  # each bough's own twigs, a crosier at the end of each
        out = []
        for x, y, z in tips:
            g = np.array([x, y, z])
            m = R.choice([-1, 1])
            for dx, dz in ((-.17, .08), (-.03, .22), (.13, .17)):
                e = g + [dx * m + R.uniform(-.05, .05), R.uniform(-.1, .1), dz + R.uniform(-.05, .05)]
                limbs.append(limb(crook([P(*(g - [0, 0, .015]), .021), P(*((g + e) / 2 + [dx * m * .25, 0, -.015]), .017), P(*e, .011)], .1), 0, 0, 0, .05, 1))
                out.append(P(*e, 0)[:3])
        return limbs, out
    if BARE:  # crooked twigs at the boughs' ends and along them, nothing on them
        for x, y, z in tips:
            g = np.array([x, y, z])
            for dx, dz in ((-.26, .12), (.05, .34), (.24, .10)):
                e = g + [dx + R.uniform(-.08, .08), R.uniform(-.18, .18), dz + R.uniform(-.08, .08)]
                limbs.append(limb(crook(crook([P(*(g - [0, 0, .02]), .030), P(*((g + e) / 2), .021), P(*e, .009)], .16), .1), 0, 0, 0, .05, 1))
    return limbs, [P(*t, 0)[:3] for t in tips]


# What each kind is made of: trees (foot, size, boughs' tips)
KINDS = {
    'palm0': ('palm', [((0, 0), 1.15, [(-.6, .05, 1.12), (.62, 0, 1.22)]), ((1.12, .4), .9, [(-.55, 0, 1.18), (.58, .05, 1.08)])]),
    'palm1': ('palm', [((0, 0), 1.15, [(-.72, 0, 1.06), (.66, .05, 1.18), (.04, .2, 1.42)]), ((-1.12, .4), .9, [(-.55, 0, 1.08), (.55, 0, 1.2)])]),
    'palm2': ('palm', [((0, 0), 1.2, [(-.7, .05, 1.16), (.72, 0, 1.06), (-.02, .2, 1.44)])]),
    'fern0': ('fern', [((.2, -.08), 1.0, [(-.36, 0, .92), (.36, .04, .84), (.05, .1, 1.12)]), ((-.36, .2), .78, [(-.3, 0, .9), (.24, 0, 1.0)])]),
    'fern1': ('fern', [((.12, -.1), 1.05, [(-.4, 0, .82), (.3, .05, 1.0)]), ((-.42, .2), .85, [(-.3, 0, .84), (.18, .05, 1.08), (.4, 0, .74)])]),
    'fern2': ('fern', [((0, 0), 1.15, [(-.42, 0, .84), (.42, 0, .92), (-.05, .1, 1.1)])]),
}
if BARE:
    p = FAM[:3] + '_arbre'
    KINDS = {
        p + '0': ('bare', [((0, 0), 1.35, [(-.62, .1, 1.0), (.55, -.1, 1.12), (.02, .3, 1.36)])]),
        p + '1': ('bare', [((0, 0), 1.15, [(-.5, -.1, 1.2), (.66, .1, .86)])]),
        p + '2': ('bare', [((0, 0), .95, [(.42, .05, .92)]), ((-.5, .25), .6, [(-.35, 0, .95), (.3, .1, 1.05)])]),
    }
if FAM == 'volcan':  # spread wide
    KINDS = {n: (k, [(foot, size, [(x * 1.45, y, z * 1.12) for x, y, z in tips]) for foot, size, tips in trees]) for n, (k, trees) in KINDS.items()}
BUDGET = {'bare': 620 if FAM == 'volcan' else 900, 'palm': 1400, 'fern': 1100}  # triangles: under the tubes they replace (1224-2168, 1152)


def active(o):
    for x in bpy.context.selected_objects: x.select_set(False)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def mod(o, t, **kw):
    active(o)
    m = o.modifiers.new('m', t)
    for a, v in kw.items(): setattr(m, a, v)
    bpy.ops.object.modifier_apply(modifier='m')


highs, lows = [], []
for i, (name, (kind, trees)) in enumerate(KINDS.items()):
    V, F, A, tips = [], [], [], []
    for foot, k, t in trees:
        limbs, ends = tree(foot, t, k, kind)
        tips += [[*map(float, e), k] for e in ends]
        for v, f, at in limbs:
            A += at
            F += [tuple(q + len(V) for q in face) for face in f]
            V += v
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in V], [], F)
    hi = bpy.data.objects.new(name + '_hi', me)
    sc.collection.objects.link(hi)
    active(hi)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    mod(hi, 'REMESH', mode='VOXEL', voxel_size=.0075 if kind == 'palm' else .0065, use_smooth_shade=True)
    mod(hi, 'SMOOTH', factor=.4, iterations=2)
    kd = KDTree(len(V))
    for j, v in enumerate(V): kd.insert(v, j)
    kd.balance()
    at = hi.data.color_attributes.new('bark', 'FLOAT_COLOR', 'POINT')
    for v, c in zip(hi.data.vertices, at.data):
        near = kd.find_n(v.co, 3)
        c.color = (*np.mean([A[j] for _, j, _ in near], axis=0), 0, 1)
    lo = hi.copy(); lo.data = hi.data.copy(); lo.name = name
    sc.collection.objects.link(lo)
    # nothing is seen under the sand
    import bmesh
    b = bmesh.new(); b.from_mesh(lo.data)
    bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], plane_co=(0, 0, -.1), plane_no=(0, 0, 1), clear_inner=True)
    b.to_mesh(lo.data); b.free()
    mod(lo, 'SMOOTH', factor=.5, iterations=3)
    mod(lo, 'DECIMATE', ratio=BUDGET[kind] / (len(lo.data.polygons) * 2 if len(lo.data.polygons[0].vertices) == 4 else len(lo.data.polygons)))
    mod(lo, 'TRIANGULATE')
    lo['tips'] = json.dumps([[round(v, 4) for v in t] for t in tips])
    hi.location.x = lo.location.x = i * 6
    highs.append(hi); lows.append(lo)
    print('TRONC', FAM, name, len(hi.data.polygons), 'to', len(lo.data.polygons), 'tips', len(tips))

# One atlas for the six
for x in bpy.context.selected_objects: x.select_set(False)
for o in lows: o.select_set(True)
bpy.context.view_layer.objects.active = lows[0]
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(70), island_margin=.003)
bpy.ops.object.mode_set(mode='OBJECT')

BARK = {  # hollow, wood, ridge; the palms' darker (board C2's basalt), the fern trees' grey-taupe
    'palm': ((.010, .006, .005), (.044, .029, .022), (.22, .15, .105)),
    'bare': ((.001, .001, .001), (.004, .0035, .0035), (.022, .019, .018)) if FAM == 'volcan' else ((.016, .016, .022), (.085, .078, .085), (.30, .31, .35)),
    'fern': ((.026, .015, .009), (.15, .098, .064), (.42, .30, .20)),
}


def paint(kind, glow):
    """The bark as painted: grain along the wood, hollows dark, ridges worn pale, the sky's light from above left; `glow` its fissures only."""
    m = bpy.data.materials.new(kind + str(glow)); m.use_nodes = True
    t = m.node_tree; N = t.nodes; N.clear()
    def nd(ty, **kw):
        n = N.new('ShaderNode' + ty)
        for a, v in kw.items(): setattr(n, a, v)
        return n
    link = t.links.new
    def math_(op, a, b=None, c=None, clamp=False):
        n = nd('Math', operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b, c)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: link(v, n.inputs[i])
        return n.outputs[0]
    def rng(v, a, b, c=0.0, d=1.0):
        n = nd('MapRange', interpolation_type='SMOOTHSTEP'); link(v, n.inputs[0])
        for i, x in enumerate((a, b, c, d)): n.inputs[i + 1].default_value = x
        return n.outputs[0]
    def mix(f, a, b, how='MIX'):
        n = nd('MixRGB', blend_type=how)
        for i, v in enumerate((f, a, b)):
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            elif isinstance(v, tuple): n.inputs[i].default_value = (*v, 1)
            else: link(v, n.inputs[i])
        return n.outputs[0]
    geo = nd('NewGeometry'); at = nd('Attribute', attribute_name='bark'); bk = nd('SeparateXYZ'); link(at.outputs['Vector'], bk.inputs[0]); crack, streak = bk.outputs[0], bk.outputs[1]; tc = nd('TexCoord')
    ridge = rng(geo.outputs['Pointiness'], .40, .60)
    ao = nd('AmbientOcclusion', samples=16); ao.inputs['Distance'].default_value = .16
    near = nd('AmbientOcclusion', samples=16); near.inputs['Distance'].default_value = .035
    mp = nd('Mapping'); mp.inputs['Scale'].default_value = (26, 26, 5); link(tc.outputs['Object'], mp.inputs[0])
    gr = nd('TexNoise'); gr.inputs['Scale'].default_value = 1.6; gr.inputs['Detail'].default_value = 5; link(mp.outputs[0], gr.inputs[0])
    big = nd('TexNoise'); big.inputs['Scale'].default_value = 4; link(tc.outputs['Object'], big.inputs[0])
    dark, wood, pale = BARK[kind]
    hollow = math_('MULTIPLY', rng(near.outputs['AO'], .35, .95), rng(geo.outputs['Pointiness'], .36, .5))
    if glow:
        seam = math_('MULTIPLY', rng(crack, .62, .92), rng(big.outputs['Fac'], .47, .56), clamp=True) if kind == 'palm' or FAM == 'volcan' else math_('ADD', 0.0, 0.0)
        out = mix(seam, (0, 0, 0), (1, 1, 1))
    else:
        c = mix(rng(streak, .25, .75), tuple(v * .5 for v in wood), tuple(v * 1.6 for v in wood))
        c = mix(math_('MULTIPLY', ridge, rng(streak, .3, .7, .3, 1.0)), c, pale)
        c = mix(rng(big.outputs['Fac'], .45, .7, 0, .35), c, tuple(v * f for v, f in zip(wood, (1.6, 1.05, .75))))
        c = mix(math_('MULTIPLY', hollow, math_('SUBTRACT', 1.0, math_('MULTIPLY', rng(crack, .15, .75), .9))), dark, c)
        nrm = nd('VectorMath', operation='DOT_PRODUCT'); link(geo.outputs['Normal'], nrm.inputs[0]); nrm.inputs[1].default_value = (-.42, -.35, .84)
        lit = rng(nrm.outputs['Value'], -.75, .95, .42, 1.3)
        lit = math_('MULTIPLY', lit, rng(ao.outputs['AO'], .1, .95, .45, 1.0))
        sep = nd('SeparateXYZ'); link(tc.outputs['Object'], sep.inputs[0])
        s = nd('VectorMath', operation='SCALE'); link(c, s.inputs[0]); link(lit, s.inputs['Scale'])
        out = s.outputs[0]
        if FAM == 'volcan':
            seam = math_('MULTIPLY', rng(crack, .48, .78), rng(big.outputs['Fac'], .44, .54), clamp=True)
            out = mix(seam, out, (.95, .11, .006))
        elif FAM == 'glace':  # snow lying on whatever looks up, rime on the ridges
            up = nd('SeparateXYZ'); link(geo.outputs['Normal'], up.inputs[0])
            snow = rng(math_('ADD', up.outputs[2], math_('MULTIPLY', big.outputs['Fac'], .5)), .78, 1.02)
            shade = nd('VectorMath', operation='SCALE'); shade.inputs[0].default_value = (.46, .56, .68); link(rng(ao.outputs['AO'], .1, .95, .5, 1.0), shade.inputs['Scale'])
            out = mix(snow, out, shade.outputs[0])
            out = mix(math_('MULTIPLY', ridge, .25), out, (.40, .50, .60))
        else:
            out = mix(rng(sep.outputs['Z'], -.02, .13, .38, 0.0), out, (.36, .19, .07))  # sand blown on the foot
    e = nd('Emission'); link(out, e.inputs[0]); o = nd('OutputMaterial'); link(e.outputs[0], o.inputs[0])
    return m


sc.render.engine = 'CYCLES'
sc.cycles.samples = 12 if PREVIEW else 48
sc.cycles.device = 'CPU'
sc.render.threads_mode, sc.render.threads = 'FIXED', 6
sc.render.bake.use_selected_to_active = True
sc.render.bake.cage_extrusion = .03
sc.render.bake.max_ray_distance = .08
sc.render.bake.margin = 6
for glow, name, size in ((False, f'arbres-{FAM}', SIZE),) if BARE else ((False, f'troncs-{FAM}', SIZE), (True, f'troncs-{FAM}-lueur', SIZE // 2)):
    img = bpy.data.images.new(name, size, size)
    if glow: img.colorspace_settings.name = 'Non-Color'
    first = True
    for hi, lo in zip(highs, lows):
        kind = 'bare' if BARE else lo.name[:4]
        hi.data.materials.clear(); hi.data.materials.append(paint(kind, glow))
        lm = bpy.data.materials.new('bake'); lm.use_nodes = True
        ti = lm.node_tree.nodes.new('ShaderNodeTexImage'); ti.image = img; lm.node_tree.nodes.active = ti
        lo.data.materials.clear(); lo.data.materials.append(lm)
        active(hi); lo.select_set(True); bpy.context.view_layer.objects.active = lo
        bpy.ops.object.bake(type='EMIT', use_clear=first)
        first = False
    img.filepath_raw = os.path.join(OUT, name + '.png'); img.file_format = 'PNG'; img.save()
    if not glow: colour = img

bark = bpy.data.materials.new('troncs' if not BARE else 'arbres-' + FAM); bark.use_nodes = True
if BARE:
    ti = bark.node_tree.nodes.new('ShaderNodeTexImage'); ti.image = colour; colour.pack()
    bark.node_tree.links.new(ti.outputs[0], bark.node_tree.nodes['Principled BSDF'].inputs['Base Color']); bark.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .9
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f'troncs-{FAM}.blend'), compress=True)
for hi in highs: bpy.data.objects.remove(hi)
for o in lows:
    o.data.materials.clear(); o.data.materials.append(bark); o['x'] = o.location.x; o.location.x = 0
    active(o); bpy.ops.object.shade_smooth()
for o in lows: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, f'arbres-{FAM}.glb' if BARE else f'troncs-{FAM}.glb'), use_selection=True, export_extras=not BARE, export_materials='EXPORT' if BARE else 'NONE', export_image_format='WEBP' if BARE else 'AUTO', export_image_quality=86, export_yup=True)

if PREVIEW:
    m = bpy.data.materials.new('see'); m.use_nodes = True
    t = m.node_tree; ti = t.nodes.new('ShaderNodeTexImage'); ti.image = colour
    t.links.new(ti.outputs[0], t.nodes['Principled BSDF'].inputs['Base Color']); t.nodes['Principled BSDF'].inputs['Roughness'].default_value = .9
    for i, o in enumerate(lows):
        o.data.materials.clear(); o.data.materials.append(m); o.location.x = [0, 3.0, 5.2, 7.0, 8.8, 10.4][i]
    bpy.ops.mesh.primitive_plane_add(size=60, location=(5, 0, 0)); g = bpy.data.materials.new('g'); g.use_nodes = True
    g.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (.5, .29, .11, 1); bpy.context.object.data.materials.append(g)
    su = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); su.data.energy = 3; su.rotation_euler = (.5, -.6, 0); sc.collection.objects.link(su)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[1].default_value = .6; w.node_tree.nodes['Background'].inputs[0].default_value = (.8, .8, .9, 1)
    ca = bpy.data.objects.new('c', bpy.data.cameras.new('c')); ca.data.type = 'ORTHO'; ca.data.ortho_scale = 13.2
    ca.location = (5.2, -20, 20 * .7 + .6); ca.rotation_euler = (math.radians(55), 0, 0); sc.collection.objects.link(ca); sc.camera = ca
    sc.render.resolution_x, sc.render.resolution_y = 2000, 420
    sc.view_settings.view_transform = 'Standard'; sc.cycles.samples = 16
    sc.render.filepath = os.path.join(OUT, f'apercu-{FAM}.png'); bpy.ops.render.render(write_still=True)
