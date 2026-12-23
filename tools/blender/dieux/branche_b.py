# Branche d'Yggdrasill, track B « Déraciné qui marche et gifle » (534; the user 23/12: « OK B »): the board
# revues/retours-2312/recherches-2d/534-branche/B-1.png is the result to reach. An uprooted golden tree standing on its
# roots: one ivory body whose deep grain runs from the chest down to the knotty root tips, broad shoulders grown out of
# the trunk, a marked elbow, a thicker forearm of brown cracked bark with twigs, a big gnarled hand of twig claws; the
# right arm the more massive one, carried forward (its slap). A pleated blue sash with a gold edge knotted round the
# trunk, a blue cloth over the right shoulder, blue cuffs with leaves; a wide crown flat underneath, of big maple
# leaves in distinct tufts, warm gold over dark hollows, brown boughs seen under it. Renders (views, the board overlay)
# and the .blend that tools/blender/dieux/branche_export.py turns into the game's model.
#   blender -b --python tools/blender/dieux/branche_b.py -- <out prefix> [overlay]
import bpy, bmesh, sys, math, random, os
from mathutils import Matrix, Vector, noise

args = sys.argv[sys.argv.index('--') + 1:]
out = args[0]
overlay_only = len(args) > 1 and args[1] == 'overlay'
# the planted form (the user 23/12: « La branche plantée prendra la même silhouette avec les bras au repos »): its
# roots sunk straight into the ground, its arms hanging at rest, held off the trunk
planted = 'plante' in args[1:]
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
col = sc.collection


def V(x, y, z): return Vector((x, y, z))


# ---------------------------------------------------------------- materials
def bark(name, rgb, dark, streak=(22, 22, 1.6), ao=0.55, top=None, crack=(5, 0.4), deep=(0.16, 0.09, 0.04), veins=(0.04, 0.55), flow=False):
    """Bark: long fibres (a noise stretched along the height), darkened deep in its grooves (ambient occlusion).
    `top` = (z0, z1, rgb, dark): the bark turns to that colour from height z0 up to z1, along the fibres.
    `veins` = (width, darkness at the bottom, 1 none) of its cracks.
    `flow`: fibres and cracks run up the trunk and out along the roots (around the axis and along height + distance
    from it), not only up: on a root lying on the ground, height-long cracks ran across it and read as stone."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = 0.85
    tc = nt.nodes.new('ShaderNodeTexCoord')
    fib = tc.outputs['Object']
    if flow:
        fx = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(fib, fx.inputs['Vector'])
        fh = nt.nodes.new('ShaderNodeCombineXYZ'); nt.links.new(fx.outputs['X'], fh.inputs['X']); nt.links.new(fx.outputs['Y'], fh.inputs['Y'])
        fr = nt.nodes.new('ShaderNodeVectorMath'); fr.operation = 'LENGTH'; nt.links.new(fh.outputs['Vector'], fr.inputs[0])
        fn = nt.nodes.new('ShaderNodeVectorMath'); fn.operation = 'NORMALIZE'; nt.links.new(fh.outputs['Vector'], fn.inputs[0])
        fs = nt.nodes.new('ShaderNodeVectorMath'); fs.operation = 'SCALE'; fs.inputs['Scale'].default_value = 0.4  # the trunk's girth
        nt.links.new(fn.outputs['Vector'], fs.inputs[0])
        fa = nt.nodes.new('ShaderNodeMath'); fa.operation = 'ADD'
        nt.links.new(fr.outputs['Value'], fa.inputs[0]); nt.links.new(fx.outputs['Z'], fa.inputs[1])
        fz = nt.nodes.new('ShaderNodeCombineXYZ'); nt.links.new(fa.outputs['Value'], fz.inputs['Z'])
        fv = nt.nodes.new('ShaderNodeVectorMath'); fv.operation = 'ADD'
        nt.links.new(fs.outputs['Vector'], fv.inputs[0]); nt.links.new(fz.outputs['Vector'], fv.inputs[1])
        fib = fv.outputs['Vector']
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = streak
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1.2; nz.inputs['Detail'].default_value = 3
    nt.links.new(fib, mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], nz.inputs['Vector'])
    rp = nt.nodes.new('ShaderNodeValToRGB')
    rp.color_ramp.elements[0].position = 0.35; rp.color_ramp.elements[0].color = (*dark, 1)
    rp.color_ramp.elements[1].position = 0.65; rp.color_ramp.elements[1].color = (*rgb, 1)
    nt.links.new(nz.outputs['Fac'], rp.inputs['Fac'])
    col = rp.outputs['Color']
    if top:
        rt = nt.nodes.new('ShaderNodeValToRGB')
        rt.color_ramp.elements[0].position = 0.35; rt.color_ramp.elements[0].color = (*top[3], 1)
        rt.color_ramp.elements[1].position = 0.65; rt.color_ramp.elements[1].color = (*top[2], 1)
        nt.links.new(nz.outputs['Fac'], rt.inputs['Fac'])
        sx = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], sx.inputs['Vector'])
        zf = nt.nodes.new('ShaderNodeMath'); zf.operation = 'MULTIPLY_ADD'; zf.inputs[1].default_value = 0.3
        nt.links.new(nz.outputs['Fac'], zf.inputs[0]); nt.links.new(sx.outputs['Z'], zf.inputs[2])
        mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = top[0]; mr.inputs['From Max'].default_value = top[1]
        nt.links.new(zf.outputs['Value'], mr.inputs['Value'])
        tm = nt.nodes.new('ShaderNodeMix'); tm.data_type = 'RGBA'
        nt.links.new(mr.outputs['Result'], tm.inputs['Factor']); nt.links.new(col, tm.inputs['A']); nt.links.new(rt.outputs['Color'], tm.inputs['B'])
        col = tm.outputs['Result']
    # deep brown in the hollows: ambient occlusion over a groove's depth, and long dark cracks along the fibres
    occ = nt.nodes.new('ShaderNodeAmbientOcclusion'); occ.inputs['Distance'].default_value = 0.22; occ.samples = 12
    hol = nt.nodes.new('ShaderNodeMapRange'); hol.inputs['From Min'].default_value = 0.25; hol.inputs['From Max'].default_value = 0.85
    hol.inputs['To Min'].default_value = ao
    nt.links.new(occ.outputs['AO'], hol.inputs['Value'])
    mc = nt.nodes.new('ShaderNodeMapping'); mc.inputs['Scale'].default_value = (crack[0], crack[0], crack[1])  # long cells: cracks along the fibres
    nt.links.new(fib, mc.inputs['Vector'])
    wob = nt.nodes.new('ShaderNodeTexNoise'); wob.inputs['Scale'].default_value = 3; nt.links.new(fib, wob.inputs['Vector'])
    wv = nt.nodes.new('ShaderNodeVectorMath'); wv.operation = 'MULTIPLY_ADD'; wv.inputs[1].default_value = (0.3, 0.3, 0.3)
    nt.links.new(wob.outputs['Color'], wv.inputs[0]); nt.links.new(mc.outputs['Vector'], wv.inputs[2])
    # cracks: where a noise stretched along the fibres crosses its middle, long thin wandering lines
    cn = nt.nodes.new('ShaderNodeTexNoise'); cn.inputs['Scale'].default_value = 1; cn.inputs['Detail'].default_value = 2
    nt.links.new(wv.outputs['Vector'], cn.inputs['Vector'])
    dv = nt.nodes.new('ShaderNodeMath'); dv.operation = 'SUBTRACT'; dv.inputs[1].default_value = 0.5
    nt.links.new(cn.outputs['Fac'], dv.inputs[0])
    ab = nt.nodes.new('ShaderNodeMath'); ab.operation = 'ABSOLUTE'; nt.links.new(dv.outputs['Value'], ab.inputs[0])
    cr = nt.nodes.new('ShaderNodeMapRange'); cr.inputs['From Min'].default_value = 0.0; cr.inputs['From Max'].default_value = veins[0]
    cr.interpolation_type = 'SMOOTHERSTEP'
    nt.links.new(ab.outputs['Value'], cr.inputs['Value'])
    # a crack is a groove cut in the wood (its walls shaded by the bump and the displacement), dark only at its bottom
    cb = nt.nodes.new('ShaderNodeMapRange'); cb.inputs['To Min'].default_value = veins[1]  # (lighter: the fine ones read as lines afar)
    nt.links.new(cr.outputs['Result'], cb.inputs['Value'])
    lit = nt.nodes.new('ShaderNodeMath'); lit.operation = 'MINIMUM'
    nt.links.new(hol.outputs['Result'], lit.inputs[0]); nt.links.new(cb.outputs['Result'], lit.inputs[1])
    dsp = nt.nodes.new('ShaderNodeDisplacement'); dsp.inputs['Scale'].default_value = 0.015; dsp.inputs['Midlevel'].default_value = 1
    nt.links.new(cr.outputs['Result'], dsp.inputs['Height'])
    nt.links.new(dsp.outputs['Displacement'], [n_ for n_ in nt.nodes if n_.type == 'OUTPUT_MATERIAL'][0].inputs['Displacement'])
    m.displacement_method = 'BOTH'
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'
    nt.links.new(lit.outputs['Value'], mix.inputs['Factor'])
    mix.inputs['A'].default_value = (*deep, 1)
    nt.links.new(col, mix.inputs['B'])
    nt.links.new(mix.outputs['Result'], b.inputs['Base Color'])
    bu = nt.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = 0.9; bu.inputs['Distance'].default_value = 0.02
    nt.links.new(cr.outputs['Result'], bu.inputs['Height']); nt.links.new(bu.outputs['Normal'], b.inputs['Normal'])
    return m


def flat(name, rgb, rough=0.6, metal=0.0, vcol=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if vcol:
        a = m.node_tree.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'col'
        m.node_tree.links.new(a.outputs['Color'], b.inputs['Base Color'])
    else:
        b.inputs['Base Color'].default_value = (*rgb, 1)
    return m


# warm ivory; its cracks a few long soft veins (the vigie 23/12: the dark zigzags read as a road map)
# one bark from the crown down to the root tips, its fibres and cracks following the wood (flow)
M_IVORY = bark('bark', (0.82, 0.66, 0.42), (0.56, 0.41, 0.23), ao=0.0, crack=(5.5, 0.12), veins=(0.03, 0.45), flow=True, top=(1.85, 2.1, (0.5, 0.35, 0.2), (0.26, 0.17, 0.09)))
M_BROWN = bark('bark_brune', (0.38, 0.24, 0.12), (0.21, 0.13, 0.06), streak=(18, 18, 2.2), ao=0.0, crack=(7, 0.6), deep=(0.08, 0.045, 0.02))
M_BOUGH = bark('rameaux', (0.42, 0.3, 0.18), (0.25, 0.17, 0.1))
M_BLUE = flat('sash', (0.03, 0.12, 0.5), 0.55)
M_GOLD = flat('gold', (0.95, 0.66, 0.16), 0.3, 0.9)
M_KNOT = flat('knot', (0.12, 0.08, 0.05), 0.9)
M_INNER = flat('crown_inner', (0.45, 0.25, 0.0), 0.9)


# ---------------------------------------------------------------- tubes
def catmull(pts, n):
    P = [pts[0]] + pts + [pts[-1]]
    res = []
    for i in range(n):
        t = i / (n - 1) * (len(pts) - 1)
        k = min(int(t), len(pts) - 2)
        u = t - k
        p0, p1, p2, p3 = P[k], P[k + 1], P[k + 2], P[k + 3]
        res.append(0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3))
    return res


def polyline(pts, n):
    res = []
    for i in range(n):
        t = i / (n - 1) * (len(pts) - 1)
        k = min(int(t), len(pts) - 2)
        res.append(pts[k].lerp(pts[k + 1], t - k))
    return res


def ease(vals, n):
    out = []
    for i in range(n):
        t = i / (n - 1) * (len(vals) - 1)
        k = min(int(t), len(vals) - 2)
        out.append(vals[k] + (vals[k + 1] - vals[k]) * (t - k))
    return out


def tube(pts, radii, seg=16, ridge=0.0, lobes=7, twist=0.0, seed=0.0, smooth=True):
    """A tapered tube along `pts`; `ridge` cuts deep grooves running along it (`lobes` of them)."""
    pts = [Vector(p) for p in pts]
    L = sum((pts[i + 1] - pts[i]).length for i in range(len(pts) - 1))
    n = max(6, int(L / 0.03))
    C = catmull(pts, n) if smooth else polyline(pts, n)
    R = ease(radii, n)
    bm = bmesh.new()
    rings = []
    prev = None
    for i, c in enumerate(C):
        d = (C[min(i + 1, n - 1)] - C[max(i - 1, 0)]).normalized()
        if prev is None:
            a = V(0, 0, 1) if abs(d.z) < 0.9 else V(1, 0, 0)
            prev = d.cross(a).normalized()
        x = (prev - d * prev.dot(d)).normalized(); prev = x
        y = d.cross(x)
        ring = []
        for j in range(seg):
            a = j / seg * 2 * math.pi
            g = 0.0
            if ridge:
                # grooves running along the limb, wandering a little, and a knotty swelling here and there
                ph = a * lobes + twist * i / n + 0.8 * noise.noise(V(i * 0.05, seed, 0))
                g = ridge * (0.55 * math.cos(ph) + 0.25 * math.cos(2 * ph + 1.3)) + ridge * 0.35 * noise.noise(V(math.cos(a) * 3, math.sin(a) * 3, i * 0.08 + seed))
            ring.append(bm.verts.new(c + (x * math.cos(a) + y * math.sin(a)) * R[i] * (1 + g)))
        rings.append(ring)
    for i in range(n - 1):
        for j in range(seg):
            bm.faces.new((rings[i][j], rings[i][(j + 1) % seg], rings[i + 1][(j + 1) % seg], rings[i + 1][j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    me = bpy.data.meshes.new('t')
    bm.to_mesh(me)
    o = bpy.data.objects.new('t', me)
    col.objects.link(o)
    return o


def ball(c, r, sc_=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=c, segments=16, ring_count=10)
    o = bpy.context.object
    o.scale = sc_
    return o


def fuse(name, parts, voxel, mat, smooth=1):
    """`parts` joined into one volume (voxel remesh: no seam where limbs meet), lightly smoothed."""
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts: p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    o = bpy.context.object
    o.name = name
    r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = voxel
    bpy.ops.object.modifier_apply(modifier='r')
    if smooth:
        s = o.modifiers.new('s', 'SMOOTH'); s.iterations = smooth; s.factor = 0.5
        bpy.ops.object.modifier_apply(modifier='s')
    o.data.materials.clear(); o.data.materials.append(mat)
    for p in o.data.polygons: p.use_smooth = True
    return o


# ---------------------------------------------------------------- the ivory body: trunk, roots, shoulders, upper arms
# Front is -Y (glTF +Z); +X is the right arm as seen on the board (its massive one, carried forward).
TRUNK_Z = [0.05, 0.4, 0.85, 1.3, 1.8, 2.5]
TRUNK_R = [0.36, 0.36, 0.35, 0.33, 0.29, 0.22]
# the trunk's grooves shallow and many, fibres rather than flutes (the user 23/12: « une division entre une partie
# blanche et une partie plus sombre du tronc »: deep flutes went dark above the sash, the roots below were smooth)
parts = [tube([V(0, 0.02, TRUNK_Z[0]), V(0, 0.01, TRUNK_Z[1]), V(0, 0, TRUNK_Z[2]), V(0.01, -0.01, TRUNK_Z[3]), V(0, 0, TRUNK_Z[4]), V(0, 0.02, TRUNK_Z[5])],
              TRUNK_R, seg=56, ridge=0.22, lobes=11, twist=1.2)]
# roots: grown out of the trunk from just under the sash (the user 23/12: « articuler les racines un peu plus haut sur
# le corps »), round, tapering, curving as they spread on the ground, forking into rootlets, as on board B (the user
# 23/12: « Les racines ressemblent plus à de la pierre qu'à du bois »: three-lobed slabs read as stone); planted, the
# tips dive into the earth
ROOTS = [(-100, 1.15), (-60, 1.2), (-20, 1.1), (20, 1.15), (60, 1.05), (100, 1.0), (145, 0.95), (180, 1.0), (-145, 0.95)]


def root_tube(pts, radii, seed):
    return tube(pts, radii, seg=20, ridge=0.1, lobes=6, twist=0.8, seed=seed)


for i, (deg, L) in enumerate(ROOTS):
    d = V(math.sin(math.radians(deg)), -math.cos(math.radians(deg)), 0)  # deg from the front (-Y), positive to +X
    s = d.cross(V(0, 0, 1))
    k1, k2 = random.uniform(-0.12, 0.12), random.uniform(-0.14, 0.14)
    z3, z4, z5 = (0.1, -0.02, -0.26) if planted else (0.12, 0.06, 0.03)  # planted: the tips go into the earth
    pts = [V(0, 0, 1.12) + d * 0.18, d * 0.4 + V(0, 0, 0.66), d * 0.66 + s * k1 * 0.4 + V(0, 0, 0.27),
           d * (0.95 * L) + s * k1 + V(0, 0, z3), d * (1.17 * L) + s * (k1 + k2) + V(0, 0, z4),
           d * (1.4 * L) + s * (k1 + k2 * 1.8 - k1 * 0.6) + V(0, 0, z5)]
    parts.append(root_tube(pts, [0.19, 0.2, 0.16, 0.105, 0.065, 0.014], i * 3.3))
    # rootlets forking off it, to the side away from its bend, one more near the trunk on the longer ones
    sd = 1 if k1 < 0 else -1
    b0 = pts[3]
    parts.append(root_tube([b0 - d * 0.04, b0 + d * 0.16 + s * 0.16 * sd + V(0, 0, (z4 - z3) * 0.6), b0 + d * 0.3 + s * 0.34 * sd + V(0, 0, z5 - z3 + 0.02)], [0.07, 0.045, 0.01], i * 1.7 + 9))
    if L > 1.05:
        b1 = pts[2].lerp(pts[3], 0.4)
        e1 = b1 + d * 0.34 - s * 0.4 * sd; e1.z = z5 + 0.02
        parts.append(root_tube([b1, b1.lerp(e1, 0.5) + V(0, 0, 0.03), e1], [0.08, 0.05, 0.012], i * 2.1 + 4))

ARMS = {
    # sloping shoulders, the arms hanging, the elbows nearly open as on the board (the user 23/12: « Baisser ces bras,
    # ils sont trop coudés »)
    1: dict(sh=V(0.42, -0.05, 1.76), el=V(0.8, -0.16, 1.32), wr=V(0.98, -0.38, 0.86), hand=V(0.98, -0.6, 0.36), k=1.0),
    -1: dict(sh=V(-0.4, 0.0, 1.74), el=V(-0.76, -0.06, 1.34), wr=V(-0.92, -0.18, 0.9), hand=V(-0.94, -0.34, 0.46), k=0.8),
}
if planted:  # at rest: the arms hanging by the trunk, the hands low, the massive right one a little forward still
    ARMS = {
        1: dict(sh=V(0.42, -0.05, 1.76), el=V(0.82, -0.08, 1.32), wr=V(0.98, -0.14, 0.86), hand=V(0.98, -0.2, 0.42), k=1.0),
        -1: dict(sh=V(-0.4, 0.0, 1.74), el=V(-0.78, -0.02, 1.34), wr=V(-0.94, -0.06, 0.9), hand=V(-0.94, -0.1, 0.5), k=0.8),
    }  # held off the trunk (the vigie 23/12: the cuffs ran into the sash), the waist seen between trunk and forearms
FA = 0.85 if planted else 1.0  # planted: the forearms a little slimmer
for s, A in ARMS.items():
    k = A['k']
    # the shoulder grown out of the trunk, broad, then the upper arm to a marked elbow
    parts.append(tube([V(0.05 * s, 0, 1.64), V(0.2 * s, -0.02, 1.8), A['sh'], A['el']], [0.3 * k, 0.27 * k, 0.21 * k, 0.17 * k], seg=20, ridge=0.16, lobes=5, seed=s))
    parts.append(ball(A['el'], 0.2 * k, (1, 1, 0.9)))
fuse('body', parts, 0.018, M_IVORY)

# ---------------------------------------------------------------- forearms and hands: brown cracked bark, twigs, claws
for s, A in ARMS.items():
    k = A['k']
    hp = []
    fdir = (A['wr'] - A['el']).normalized()
    # the forearm thicker than the arm, its bark rough
    # the forearm goes on from the arm at its girth by the cuff, then swells; its bark in long plates (cracks in the shader)
    hp.append(tube([A['el'] + fdir * 0.04, A['el'] + fdir * 0.16, A['el'].lerp(A['wr'], 0.55) + V(0.03 * s, 0, 0), A['wr']], [0.17 * k, 0.175 * k * FA, 0.25 * k * FA, 0.22 * k * FA], seg=36, ridge=0.16, lobes=6, twist=0.6, seed=5 + s))
    x = fdir.cross(V(0, 0, 1)).normalized()
    # twigs sticking out of the bark, past the silhouette (kept out of the voxel fuse, which would eat their tips)
    for t, ang, ln in ((0.3, 0.4, 0.75), (0.55, -0.5, 0.66), (0.72, 2.7, 0.72), (0.45, 1.9, 0.56), (0.85, 0.1, 0.6)):
        b0 = A['el'].lerp(A['wr'], t)
        dirn = (x * math.cos(ang) * s + V(0, 0, 1) * math.sin(ang) * 0.7 - fdir * 0.35).normalized()
        mid = b0 + dirn * ln * 0.55
        tip = mid + (dirn + V(0, 0, 0.6)).normalized() * ln * 0.45
        tw = tube([b0 - dirn * 0.05, mid, tip], [0.065 * k, 0.038 * k, 0.012], seg=8, smooth=False); tw.data.materials.append(M_BROWN)
        fk = tube([mid, mid + (dirn + x * 0.8 * s - V(0, 0, 0.2)).normalized() * ln * 0.3], [0.03 * k, 0.008], seg=6, smooth=False); fk.data.materials.append(M_BROWN)
    # the hand coming out of the bark: a knotty palm, four long claws bent down and in, a thumb
    hd = (A['hand'] - A['wr']).normalized()
    palm_end = A['wr'] + hd * 0.2 * k
    hp.append(tube([A['wr'] - fdir * 0.05, A['wr'] + hd * 0.1 * k, palm_end], [0.22 * k, 0.21 * k, 0.17 * k], seg=18, ridge=0.2, lobes=5))
    side = hd.cross(V(0, 0, 1)).normalized()
    if side.length < 0.5: side = V(1, 0, 0)
    inward = side.cross(hd).normalized() * -s
    for f in range(4):
        o = side * (f - 1.5) * 0.085 * k
        L = (0.82 if f in (1, 2) else 0.66) * k
        p0 = palm_end + o
        spread = (hd + side * (f - 1.5) * 0.25).normalized()
        p1 = p0 + spread * L * 0.38
        p2 = p1 + (spread + inward * 0.6).normalized() * L * 0.34
        p3 = p2 + (spread * 0.3 + inward * 1.2).normalized() * L * 0.3
        hp.append(tube([p0, p1, p2, p3], [0.085 * k, 0.07 * k, 0.045 * k, 0.006], seg=10, ridge=0.25, lobes=3, smooth=False))
        hp.append(ball(p1, 0.075 * k))  # knuckle
    t0 = A['wr'] + hd * 0.08 * k - side * 0.17 * k
    hp.append(tube([t0, t0 - side * 0.12 * k + hd * 0.12 * k, t0 - side * 0.08 * k + hd * 0.28 * k + inward * 0.1], [0.06 * k, 0.045 * k, 0.006], seg=10, smooth=False))
    fuse(f'hand{s}', hp, 0.014, M_BROWN)


# ---------------------------------------------------------------- cloth: ribbons with folds
def rest_on_wood(q, n, across, w, reach=0.22):
    """How far along `n` the strip at `q` (`w` wide across `across`) must move to lie on the outermost wood under it."""
    body = bpy.data.objects['body']
    best = None
    for t in ((-0.5, -0.25, 0, 0.25, 0.5) if w else (0,)):
        o = q + across * (t * w) + n * reach  # from just outside: from further the elbows would catch the ray
        hit, loc, _, _ = body.ray_cast(o, -n, distance=reach + 0.6)
        if hit:
            d = (loc - q).dot(n)
            best = d if best is None else max(best, d)
    return best


def ribbon(name, path, width, normals, folds=0.02, nfold=14, mat=M_BLUE, edges=True, thick=0.014, pleats=0, skin=None, closed=False):
    """A cloth strip along `path` (its middle line), `width` wide, facing `normals`, gold piping along its edges.
    `pleats`: that many folds running along the strip (else ripples across it, `nfold` of them). `skin`: the strip is
    laid on the body's wood, that far off it, bridging its grooves (never sinking into them)."""
    path = [Vector(p) for p in path]
    n = max(8, int(sum((path[i + 1] - path[i]).length for i in range(len(path) - 1)) / 0.015))
    P = catmull(path, n)
    Ns = [Vector(v) for v in normals]
    N = [Vector((ease([v.x for v in Ns], n)[i], ease([v.y for v in Ns], n)[i], ease([v.z for v in Ns], n)[i])) if len(Ns) > 1 else Ns[0] for i in range(n)]
    W = ease(width, n)
    frames = []
    for i, c in enumerate(P):
        d = (P[(i + 1) % n if closed else min(i + 1, n - 1)] - P[(i - 1) % n if closed else max(i - 1, 0)]).normalized()
        nrm = N[i].normalized()
        across = d.cross(nrm).normalized()
        nrm = across.cross(d).normalized() if across.cross(d).dot(nrm) > 0 else -across.cross(d).normalized()
        frames.append((c, nrm, across))
    U = [j / 8 for j in range(9)]
    lift = [[0.0] * 9 for _ in range(n)]
    if skin is not None:
        # each line along the strip rests on the wood under it (so the cloth hugs a trunk that narrows), spanning the
        # grooves: the highest wood a little way along it
        raw = [[rest_on_wood(c + across * (u - 0.5) * W[i], nrm, across, 0) for u in U] for i, (c, nrm, across) in enumerate(frames)]
        k = 4
        for j in range(9):
            col_ = [r[j] if r[j] is not None else None for r in raw]
            fill = [v for v in col_ if v is not None]
            dflt = max(fill) if fill else 0.0
            col_ = [dflt if v is None else v for v in col_]
            for i in range(n):
                lift[i][j] = max(col_[(m % n) if closed else min(max(m, 0), n - 1)] for m in range(i - k, i + k + 1)) + skin
        # then eased along the strip (each eased value still above the wood under it) and a little across it
        at = lambda m: (m % n) if closed else min(max(m, 0), n - 1)
        lift = [[sum(lift[at(m)][j] for m in range(i - 3, i + 4)) / 7 for j in range(9)] for i in range(n)]
        lift = [[max(row[j], (row[max(j - 1, 0)] + row[j] + row[min(j + 1, 8)]) / 3) for j in range(9)] for row in lift]
    bm = bmesh.new()
    rows = []
    for i, (c, nrm, across) in enumerate(frames):
        row = []
        for j, u in enumerate(U):
            if pleats:
                f = folds * (0.5 + 0.5 * math.cos(u * 2 * math.pi * pleats + 0.6 * math.sin(i * 0.11))) * math.sin(u * math.pi) ** 0.3
            else:
                f = folds * (0.5 + 0.5 * math.sin(i / n * nfold * 2 * math.pi)) + folds * 0.25 * (1 + math.sin(u * 3.1 + i * 0.4))
            row.append(bm.verts.new(c + across * (u - 0.5) * W[i] + nrm * (f + lift[i][j])))
        rows.append(row)
    for i in range(n if closed else n - 1):
        for j in range(8):
            a, b = rows[i], rows[(i + 1) % n]
            bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); me.materials.append(mat)
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    so = o.modifiers.new('s', 'SOLIDIFY'); so.thickness = thick; so.offset = 0
    for p in me.polygons: p.use_smooth = True
    if edges:
        for e in (0, 8):
            pts = [rows[i][e].co.copy() for i in range(0, n, 2)]
            if closed: pts.append(pts[0])
            g = tube(pts, [0.011, 0.011], seg=6)
            g.data.materials.append(M_GOLD)
    return o


def trunk_r(z):
    """The trunk's outer radius (its ridges' crests) at height z."""
    for i in range(len(TRUNK_Z) - 1):
        if TRUNK_Z[i] <= z <= TRUNK_Z[i + 1]:
            return (TRUNK_R[i] + (TRUNK_R[i + 1] - TRUNK_R[i]) * (z - TRUNK_Z[i]) / (TRUNK_Z[i + 1] - TRUNK_Z[i])) * 1.45
    return TRUNK_R[-1] * 1.45


# the sash: round the waist, laid on the wood all round, its pleats running along it; dipping at the front-left
# where it is knotted under a gold boss
KA = -math.pi / 2 - 0.35  # the knot's bearing
path, nrm = [], []
for i in range(48):
    a = i / 48 * 2 * math.pi
    z = 1.38 - 0.08 * max(0, math.cos(a))
    path.append(V(math.cos(KA + a) * trunk_r(z), math.sin(KA + a) * trunk_r(z), z))
    nrm.append(V(math.cos(KA + a), math.sin(KA + a), 0))
# a smooth band laid over the ridges' crests, not into them (the vigie 23/12: it read as corrugated iron)
ribbon('sash', [q + n * 0.012 for q, n in zip(path, nrm)], [0.2, 0.21, 0.19, 0.2, 0.2], nrm, folds=0.0, nfold=1, closed=True)
KN = V(math.cos(KA), math.sin(KA), 0)
k0 = KN * trunk_r(1.3) + V(0, 0, 1.3)
KNOT = k0 + KN * (rest_on_wood(k0, KN, V(0, 0, 1), 0.2) + 0.05)
# the brooch: an upright oval of gold, rimmed, a blue stone in it, as on the board
UP = V(0, 0, 1); SIDE = UP.cross(KN).normalized()
def oval(prim, c, w, h, d, mat):
    if prim == 'torus': bpy.ops.mesh.primitive_torus_add(major_radius=1, minor_radius=0.16)
    else: bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=24, ring_count=12)
    o = bpy.context.object
    o.matrix_world = Matrix.Translation(c) @ Matrix((SIDE * w, UP * h, KN * d)).transposed().to_4x4()
    o.data.materials.append(mat)
    for p in o.data.polygons: p.use_smooth = True
oval('sphere', KNOT, 0.075, 0.1, 0.025, M_GOLD)
oval('torus', KNOT + KN * 0.012, 0.075, 0.1, 0.08, M_GOLD)
# its point: a blue tip hanging under the brooch, gold edged, as on the board
tip = [KNOT - KN * 0.03 - UP * 0.02, KNOT - KN * 0.015 - UP * 0.16, KNOT - UP * 0.3 + KN * 0.01]
ribbon('sash_tip', tip, [0.24, 0.14, 0.01], [KN] * 3, folds=0.0, nfold=1)
oval('sphere', KNOT + KN * 0.018, 0.04, 0.058, 0.018, M_BLUE)
# the triangular flap of cloth under the knot, gold edged, lying on the trunk
ribbon('fall', [KNOT - KN * 0.02, KNOT + V(0.03, 0, -0.18), KNOT + V(0.05, 0, -0.36)], [0.36, 0.22, 0.02], [KN], folds=0.012, pleats=2, skin=0.02)
# the cloth from the sash up the chest, over the right shoulder and down its back under the leaves, on the wood
ribbon('drape', [V(0.12, -0.4, 1.45), V(0.22, -0.33, 1.72), V(0.36, -0.2, 1.95), V(0.4, 0.05, 2.02), V(0.28, 0.25, 2.0), V(0.12, 0.3, 2.18)],
       [0.16, 0.18, 0.2, 0.2, 0.18, 0.16], [V(0.3, -1, 0.1), V(0.4, -1, 0.4), V(0.5, -0.4, 1), V(0.5, 0.2, 1), V(0.4, 1, 0.4), V(0.2, 1, 0.3)],
       folds=0.016, pleats=2, skin=0.012)
# cuffs at the wrists
for s, A in ARMS.items():
    k = A['k']
    ax = (A['wr'] - A['el']).normalized()
    c = A['el'] + ax * 0.12
    u = ax.cross(V(0, 0, 1)).normalized(); w = ax.cross(u)
    ring = [c + (u * math.cos(t) + w * math.sin(t)) * 0.22 * k for t in [i / 32 * 2 * math.pi for i in range(33)]]
    ribbon(f'cuff{s}', ring, [0.12 * k, 0.12 * k], [(p - c).normalized() for p in ring], folds=0.01, nfold=8)

# a face of knots in the bark, discreet, low under the crown
for x, z, r in ((-0.08, 2.02, 0.035), (0.08, 2.02, 0.035), (0, 1.92, 0.03)):
    o = ball(V(x, -trunk_r(z) * 0.78, z), r, (1, 0.5, 0.8 if r > 0.032 else 1.3)); o.data.materials.append(M_KNOT)

# ---------------------------------------------------------------- crown: boughs, a wide crown of big maple leaves in tufts
# (the vigie 23/12, on the game: « une boule lisse et régulière », « se lit comme une chevelure »): raised to show the
# brown fork opening into boughs, wide and flat underneath, its outline cut in big pointed leaves, bright tufts over
# dark hollows. In game too as these flat leaves (one textured quad each), not leaves.ts's cards.
CROWN, RX, RY, RZ = V(0, -0.02, 3.05), 0.98, 0.86, 0.36
bp = []
for i in range(8):
    a = i / 8 * 2 * math.pi + 0.3
    d = V(math.cos(a), math.sin(a), 0)
    # brown boughs rising from the neck into the crown, seen under it (the trunk's top goes brown under the leaves)
    bp.append(tube([d * 0.1 + V(0, 0, 1.98), d * 0.26 + V(0, 0, 2.42), d * 0.55 + V(0, 0, 2.76), d * 0.82 + V(0, 0, 2.92)], [0.17, 0.1, 0.06, 0.025], seg=12, ridge=0.25, lobes=3, smooth=False))
# three thick boughs seen under the leaves, towards the front
for a in (-math.pi / 2 - 0.8, -math.pi / 2 + 0.05, -math.pi / 2 + 0.9):
    d = V(math.cos(a), math.sin(a), 0)
    bp.append(tube([d * 0.1 + V(0, 0, 2.0), d * 0.36 + V(0, 0, 2.34), d * 0.66 + V(0, 0, 2.64), d * 0.9 + V(0, 0, 2.86)], [0.14, 0.09, 0.055, 0.025], seg=12, ridge=0.25, lobes=3, smooth=False))
fuse('boughs', bp, 0.015, M_BOUGH)
# the dark inside the crown, seen between the tufts
M_INNER.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.1, 0.055, 0.01, 1)
o = ball(CROWN + V(0, 0, 0.0), 1, (RX * 0.78, RY * 0.78, RZ * 0.85)); o.data.materials.append(M_INNER)


def maple_texture():
    """One maple leaf, white with darker veins, on a transparent square: five pointed lobes, smaller teeth, a stem notch."""
    import numpy as np
    S = 256
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    px, py = (xx - S / 2) / (S / 2), (S / 2 - yy) / (S / 2)  # -1..1, y up; the stem at the bottom
    t = np.arctan2(px, -py)  # 0 at the stem (down), round to pi at the tip
    t = np.where(t < 0, t + 2 * np.pi, t)
    r = 0.5 + 0.5 * np.abs(np.sin(t * 2.5)) ** 2 + 0.1 * np.abs(np.sin(t * 12.5)) ** 3
    r = np.where(np.abs(np.sin(t / 2)) < 0.1, r * 0.6, r) * 0.95
    d = np.sqrt(px * px + py * py)
    inside = d < r
    # veins: five from the stem to the lobes' tips, darker; the leaf a little lighter towards its edge
    vein = np.zeros_like(d)
    for k in range(5):
        a = (k + 0.5) / 5 * 2 * np.pi
        ux, uy = math.sin(a), -math.cos(a)
        along = px * ux + py * uy
        across = np.abs(px * uy - py * ux)
        vein = np.maximum(vein, ((along > 0) & (across < 0.025 * (1.2 - along))).astype(np.float32))
    v = 0.82 + 0.18 * np.clip(d / np.maximum(r, 1e-3), 0, 1) - 0.3 * vein
    img = np.zeros((S, S, 4), np.float32)
    img[..., 0] = img[..., 1] = img[..., 2] = np.where(inside, v, 0)
    img[..., 3] = inside.astype(np.float32)
    im = bpy.data.images.new('feuille_erable', S, S, alpha=True)
    im.pixels.foreach_set(img[::-1].ravel())
    im.filepath_raw = f'{out}-feuille.png'; im.file_format = 'PNG'; im.save(); im.pack()
    return im


# the leaves' material: the maple texture times each leaf's colour, cut out at its alpha
M_LEAF = bpy.data.materials.new('branche_feuilles'); M_LEAF.use_nodes = True
nt = M_LEAF.node_tree
bl = nt.nodes['Principled BSDF']
tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = maple_texture(); tx.interpolation = 'Linear'
vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'col'
mu = nt.nodes.new('ShaderNodeMix'); mu.data_type = 'RGBA'; mu.blend_type = 'MULTIPLY'; mu.inputs['Factor'].default_value = 1
nt.links.new(tx.outputs['Color'], mu.inputs['A']); nt.links.new(vc.outputs['Color'], mu.inputs['B'])
nt.links.new(mu.outputs['Result'], bl.inputs['Base Color'])
rd = nt.nodes.new('ShaderNodeMath'); rd.operation = 'ROUND'  # the glTF exporter reads a rounded alpha as MASK
nt.links.new(tx.outputs['Alpha'], rd.inputs[0]); nt.links.new(rd.outputs[0], bl.inputs['Alpha'])
bl.inputs['Roughness'].default_value = 0.6

GOLDS = [(1.0, 0.45, 0.02), (1.0, 0.52, 0.03), (1.0, 0.4, 0.01), (1.0, 0.58, 0.05)]  # the board's warm gold (linear)
SHADE = (0.32, 0.08, 0.005)  # its shadows orange-brown, not a darker lemon
lv, lf, luv, lcol = [], [], [], []


def leaf(p, nn, s, light):
    """One leaf: a quad of side 2s at p facing nn, turned at random, its colour lit by `light` (0 dark .. 1 bright)."""
    x = nn.cross(V(0, 0, 1) if abs(nn.z) < 0.95 else V(1, 0, 0)).normalized()
    y = nn.cross(x)
    rot = random.uniform(-0.9, 0.9)
    x, y = x * math.cos(rot) + y * math.sin(rot), -x * math.sin(rot) + y * math.cos(rot)
    g = random.choice(GOLDS)
    f = min(1, light) ** 1.2
    c = tuple(sh + (ch - sh) * f for ch, sh in zip(g, SHADE))
    base = len(lv)
    for (u, w) in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        q = p + (x * u + y * w) * s + nn * 0.04 * s * (u * u + w * w)  # a little cupped
        lv.append(q); luv.append(((u + 1) / 2, (w + 1) / 2)); lcol.append(c)
    lf.append((base, base + 1, base + 2, base + 3))


# the tufts: a ring round the rim, a ring higher up, two on the top; each a heap of big leaves, bright on its top and
# outside, dark under and inside; the crown's underside flat
TUFTS = []
for i in range(9):
    a = i / 9 * 2 * math.pi + 0.2
    TUFTS.append((CROWN + V(math.cos(a) * RX * 0.86, math.sin(a) * RY * 0.86, -RZ * 0.15), 0.36))
for i in range(6):
    a = i / 6 * 2 * math.pi + 0.55
    TUFTS.append((CROWN + V(math.cos(a) * RX * 0.45, math.sin(a) * RY * 0.45, RZ * 0.55), 0.36))
TUFTS += [(CROWN + V(0.12, 0.05, RZ * 1.05), 0.34), (CROWN + V(-0.15, -0.1, RZ * 0.95), 0.32)]
FLOOR = CROWN.z - RZ * 0.75  # the crown's underside
for c, tr in TUFTS:
    for _ in range(48):
        u = random.uniform(-0.35, 1); a = random.uniform(0, 2 * math.pi)
        n0 = V(math.sqrt(1 - u * u) * math.cos(a), math.sqrt(1 - u * u) * math.sin(a), u)
        p = c + n0 * tr * random.uniform(0.75, 1.05)
        p.z = max(p.z, FLOOR + random.uniform(0, 0.04))
        if math.hypot(p.x - CROWN.x, p.y - CROWN.y) < 0.5 and p.z < CROWN.z - 0.05:
            continue  # its underside hollowed round the fork, the boughs seen opening (the vigie 23/12)
        out_ = (c - CROWN).normalized() if (c - CROWN).length > 0.01 else V(0, 0, 1)
        nn = (n0 + V(0, 0, 0.35) + V(random.uniform(-.4, .4), random.uniform(-.4, .4), random.uniform(-.25, .25))).normalized()
        # lit: up and out bright, under and in dark
        light = 0.45 + 0.4 * n0.z + 0.3 * max(0, n0.dot(out_)) - 0.25 * (p - c).length / tr * (n0.z < 0) + random.uniform(-0.1, 0.1)
        leaf(p, nn, random.uniform(0.16, 0.22), min(1, max(0, light)))
# leaves caught on the right shoulder's cloth and round the cuffs, big enough to read in game (the vigie 23/12)
for c, r, n in ((V(0.44, -0.16, 1.86), 0.17, 9), (ARMS[1]['el'].lerp(ARMS[1]['wr'], 0.3) + V(0.02, -0.08, 0), 0.22, 8), (ARMS[-1]['el'].lerp(ARMS[-1]['wr'], 0.25) + V(0, -0.06, 0), 0.18, 6)):
    for _ in range(n):
        d = V(random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(-0.3, 1)).normalized()
        leaf(c + d * r * random.uniform(0.8, 1.1), (d + V(0, 0, 0.6)).normalized(), random.uniform(0.09, 0.12), 0.85)
me = bpy.data.meshes.new('leaves')
me.from_pydata([tuple(v) for v in lv], [], lf)
uvl = me.uv_layers.new(name='UVMap')
lay = me.color_attributes.new('col', 'FLOAT_COLOR', 'CORNER')
for poly in me.polygons:
    for li in poly.loop_indices:
        vi = me.loops[li].vertex_index
        uvl.data[li].uv = luv[vi]
        lay.data[li].color = (*lcol[vi], 1)
me.materials.append(M_LEAF)
o = bpy.data.objects.new('leaves', me); col.objects.link(o)

# ---------------------------------------------------------------- render
if not overlay_only:
    bpy.ops.mesh.primitive_plane_add(size=30)
    bpy.context.object.data.materials.append(flat('ground', (0.8, 0.8, 0.82), 0.9))
    # (planted: no mound of earth, which looked set down; its root tips go straight under the ground, the vigie 23/12)
bpy.ops.object.light_add(type='SUN')
sun = bpy.context.object
sun.rotation_mode = 'QUATERNION'
sun.rotation_quaternion = V(1, 0.6, -1.3).normalized().to_track_quat('-Z', 'Y')  # from the upper left of the board's view
sun.data.energy = 2.6
bpy.context.object.data.angle = math.radians(10)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
bg = [n for n in w.node_tree.nodes if n.type == 'BACKGROUND'][0]
bg.inputs['Color'].default_value = (0.8, 0.78, 0.75, 1); bg.inputs['Strength'].default_value = 0.4
sc.render.engine = 'CYCLES'
sc.cycles.samples = 24
sc.cycles.use_denoising = True
sc.view_settings.view_transform = 'Standard'
sc.render.film_transparent = overlay_only


def shoot(name, yaw, pitch, ortho=3.9, tz=1.45, w=900, h=900):
    cam = bpy.data.cameras.new(name)
    cam.type = 'ORTHO'; cam.ortho_scale = ortho
    o = bpy.data.objects.new(name, cam); col.objects.link(o)
    t = V(0, -0.1, tz)
    d = V(math.sin(yaw) * math.cos(pitch), -math.cos(yaw) * math.cos(pitch), math.sin(pitch))
    o.location = t + d * 15
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = (-d).to_track_quat('-Z', 'Y')
    sc.camera = o
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.filepath = f'{out}-{name}.png'
    bpy.ops.render.render(write_still=True)


# the board's view: three-quarter from the front-right, from above (fitted by the overlay loop)
YAW, PITCH = math.radians(float(os.environ.get('B_YAW', 28))), math.radians(float(os.environ.get('B_PITCH', 30)))
shoot('34', YAW, PITCH, ortho=float(os.environ.get('B_ORTHO', 5.6)), tz=1.6, w=1024, h=768)
if not overlay_only:
    shoot('face', 0, math.radians(6), ortho=4.4, tz=1.75)
    shoot('profil', math.radians(90), math.radians(6), ortho=4.4, tz=1.75)
    # game size: the game's camera, the unit some 90 px tall as on a 1080p screen
    shoot('jeu', math.radians(45), math.radians(55), ortho=3.4 * 8, w=480, h=270)
    bpy.ops.wm.save_as_mainfile(filepath=f'{out}.blend')
print('DONE')
