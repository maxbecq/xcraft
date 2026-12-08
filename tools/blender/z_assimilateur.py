"""The Z Assimilateur (board C, glass vat, chosen 08/12), built by hand after the board instead of from Rodin's mesh:
a round base plate, a ring of chamfered rust blocks, an octagonal dome of riveted plates with steel straps on its
edges, blue windows on the diagonal faces, cyan slits, four elbow pipes on the cardinal faces with riveted collars, an
octagonal crown and the glass vat of bubbling cyan liquid with four clamps, a riveted lid and a vent cap.
Textures: tileable images generated for it (dark rusted steel, rust), box-projected, mixed by noise, with bump and edge
wear from the Bevel node, so the plates are not flat colours.
Usage: Blender -b --factory-startup -P tools/blender/z_assimilateur.py -- <texture dir> <out dir> [glb] [arms=<dir>]
Renders three views (3/4 like the board, front, profile) into <out dir>; with "glb", also exports <out dir>/assim.glb;
with arms=<dir> (the zw_*.glb weapons, meshopt decoded), also renders it armed: a turret on the lid in place of the
vent cap, each weapon on it (arme-<weapon>.png). With game=<dir>, renders nothing: writes the game's model
(assimilateur-meshy.glb, its materials baked) and its weapon mount (zsupport_assimilateur.glb) into <dir>.
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index("--") + 1:]
TEX, OUT = args[0], args[1]
GLB = "glb" in args[2:]
ARMS = next((a[5:] for a in args[2:] if a.startswith("arms=")), None)
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(7)

# ---------------------------------------------------------------- materials


def image(name):
    p = os.path.join(TEX, name)
    return bpy.data.images.load(p, check_existing=True) if os.path.exists(p) else None


STEEL_IMG, RUST_IMG = image("acier-rouille.png"), image("rouille.png")


def surface(name, tint, rust=0.4, metal=0.55, rough=0.55, scale=2.2, wear=0.6, bump=0.35):
    """Box-projected steel and rust images, mixed by noise (rust = share of rust), times tint; lighter bare steel on
    the edges (Bevel node normal against the true normal); bump from the steel image."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt, N, L = m.node_tree, m.node_tree.nodes, m.node_tree.links
    bsdf = N["Principled BSDF"]
    co = N.new("ShaderNodeTexCoord")
    mp = N.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (scale, scale, scale)
    L.new(co.outputs["Object"], mp.inputs["Vector"])

    def tex(img, fallback_scale):
        if img:
            t = N.new("ShaderNodeTexImage")
            t.image, t.projection, t.projection_blend = img, "BOX", 0.25
        else:
            t = N.new("ShaderNodeTexNoise")
            t.inputs["Scale"].default_value = fallback_scale
            t.inputs["Detail"].default_value = 8
        L.new(mp.outputs["Vector"], t.inputs["Vector"])
        return t.outputs["Color"]

    steel, rusty = tex(STEEL_IMG, 12), tex(RUST_IMG, 20)
    hs = N.new("ShaderNodeHueSaturation")  # the generated rust is a vivid orange: browner, like the board
    hs.inputs["Saturation"].default_value, hs.inputs["Value"].default_value = 0.6, 0.8
    L.new(rusty, hs.inputs["Color"])
    rusty = hs.outputs["Color"]
    noise = N.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 5.0
    noise.inputs["Detail"].default_value = 6
    L.new(mp.outputs["Vector"], noise.inputs["Vector"])
    ramp = N.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.56 - 0.35 * rust
    ramp.color_ramp.elements[1].position = 0.86 - 0.35 * rust
    L.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    mix = N.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    L.new(ramp.outputs["Color"], mix.inputs["Factor"])
    L.new(steel, mix.inputs[6])
    L.new(rusty, mix.inputs[7])
    tinted = N.new("ShaderNodeMix")
    tinted.data_type, tinted.blend_type = "RGBA", "MULTIPLY"
    tinted.inputs["Factor"].default_value = 1.0
    L.new(mix.outputs[2], tinted.inputs[6])
    tinted.inputs[7].default_value = (*tint, 1)

    # bump, then the Bevel node rounds the edges; edge = 1 - dot(bevel normal, true normal)
    bw = N.new("ShaderNodeRGBToBW")
    L.new(steel, bw.inputs["Color"])
    bp = N.new("ShaderNodeBump")
    bp.inputs["Strength"].default_value = bump
    bp.inputs["Distance"].default_value = 0.004
    L.new(bw.outputs["Val"], bp.inputs["Height"])
    bev = N.new("ShaderNodeBevel")
    bev.inputs["Radius"].default_value = 0.012
    L.new(bp.outputs["Normal"], bev.inputs["Normal"])
    geo = N.new("ShaderNodeNewGeometry")
    dot = N.new("ShaderNodeVectorMath")
    dot.operation = "DOT_PRODUCT"
    L.new(bev.outputs["Normal"], dot.inputs[0])
    L.new(geo.outputs["Normal"], dot.inputs[1])
    edge = N.new("ShaderNodeMapRange")
    edge.inputs["From Min"].default_value, edge.inputs["From Max"].default_value = 0.97, 0.995
    edge.inputs["To Min"].default_value, edge.inputs["To Max"].default_value = wear, 0.0
    L.new(dot.outputs["Value"], edge.inputs["Value"])
    worn = N.new("ShaderNodeMix")
    worn.data_type = "RGBA"
    L.new(edge.outputs["Result"], worn.inputs["Factor"])
    L.new(tinted.outputs[2], worn.inputs[6])
    worn.inputs[7].default_value = (0.32, 0.3, 0.28, 1)
    L.new(worn.outputs[2], bsdf.inputs["Base Color"])
    L.new(bev.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Metallic"].default_value = metal
    rr = N.new("ShaderNodeMapRange")
    rr.inputs["To Min"].default_value, rr.inputs["To Max"].default_value = rough - 0.1, rough + 0.25
    L.new(ramp.outputs["Color"], rr.inputs["Value"])
    L.new(rr.outputs["Result"], bsdf.inputs["Roughness"])
    return m


def plain(name, rgb, glow=0.0, metal=0.0, rough=0.4, glass=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*rgb, 1)
    p.inputs["Metallic"].default_value, p.inputs["Roughness"].default_value = metal, rough
    if glow:
        p.inputs["Emission Color"].default_value = (*rgb, 1)
        p.inputs["Emission Strength"].default_value = glow
    if glass:
        p.inputs["Transmission Weight"].default_value = 1.0
        p.inputs["IOR"].default_value = 1.45
    return m


# Board colours: dark steel straps and collars, rust-brown plates, blue windows, cyan glow.
STEEL = surface("acier", (0.75, 0.75, 0.8), rust=0.1, metal=0.5, rough=0.45, scale=4.0)
PLATE = surface("tole", (0.8, 0.62, 0.54), rust=0.5, metal=0.35, rough=0.6, scale=4.0)
BLOCK = surface("bloc", (0.8, 0.62, 0.54), rust=0.5, metal=0.35, rough=0.65, scale=4.0)
PIPE = surface("tuyau", (0.8, 0.62, 0.54), rust=0.55, metal=0.45, rough=0.5, scale=5.0)
BLUE = plain("vitre", (0.03, 0.09, 0.7), glow=0.0, metal=0.1, rough=0.3)
CYAN = plain("cyan", (0.05, 0.9, 0.85), glow=2.5)
def liquid():
    """The board's liquid: a deep, glowing cyan, darker at its rim, lit from within in uneven swirls and specks of
    rising foam. Opaque (a refracting volume read as crumpled glass in the renders); the glass shell carries the
    reflections."""
    m = bpy.data.materials.new("liquide")
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    p = N["Principled BSDF"]
    # dark and barely reflective: lit, a light base washed the cyan out to milk; the colour comes from its glow
    p.inputs["Base Color"].default_value = (0.0, 0.06, 0.1, 1)
    p.inputs["Roughness"].default_value = 0.15
    p.inputs["Specular IOR Level"].default_value = 0.2
    p.inputs["Coat Weight"].default_value = 0.0
    co = N.new("ShaderNodeTexCoord")
    swirl = N.new("ShaderNodeTexNoise")
    swirl.inputs["Scale"].default_value, swirl.inputs["Detail"].default_value = 9, 6
    swirl.inputs["Distortion"].default_value = 1.5
    L.new(co.outputs["Object"], swirl.inputs["Vector"])
    specks = N.new("ShaderNodeTexVoronoi")  # small round specks: bubbles just under the surface
    specks.feature = "DISTANCE_TO_EDGE"
    specks.inputs["Scale"].default_value = 70
    L.new(co.outputs["Object"], specks.inputs["Vector"])
    sp = N.new("ShaderNodeMapRange")
    sp.inputs["From Min"].default_value, sp.inputs["From Max"].default_value = 0.0, 0.06
    sp.inputs["To Min"].default_value, sp.inputs["To Max"].default_value = 0.0, 0.0  # specks off: they read as crackle
    L.new(specks.outputs["Distance"], sp.inputs["Value"])
    sw = N.new("ShaderNodeMapRange")
    sw.inputs["From Min"].default_value, sw.inputs["From Max"].default_value = 0.35, 0.7
    sw.inputs["To Min"].default_value, sw.inputs["To Max"].default_value = 0.25, 0.55  # AgX turns a bright cyan glow to milk
    L.new(swirl.outputs["Fac"], sw.inputs["Value"])
    rim = N.new("ShaderNodeLayerWeight")  # darker where the side turns away: a rounded, deep look
    rim.inputs["Blend"].default_value = 0.45
    inv = N.new("ShaderNodeMath")
    inv.operation = "SUBTRACT"
    inv.inputs[0].default_value = 1.0
    L.new(rim.outputs["Facing"], inv.inputs[1])
    tot, mul = N.new("ShaderNodeMath"), N.new("ShaderNodeMath")
    tot.operation, mul.operation = "ADD", "MULTIPLY"
    L.new(sw.outputs["Result"], tot.inputs[0])
    L.new(sp.outputs["Result"], tot.inputs[1])
    L.new(tot.outputs[0], mul.inputs[0])
    L.new(inv.outputs[0], mul.inputs[1])
    # brighter towards the surface, where the boil is: a vertical ramp in the liquid's own height
    sep = N.new("ShaderNodeSeparateXYZ")
    L.new(co.outputs["Generated"], sep.inputs[0])
    up = N.new("ShaderNodeMapRange")
    up.inputs["To Min"].default_value, up.inputs["To Max"].default_value = 0.55, 1.5
    L.new(sep.outputs["Z"], up.inputs["Value"])
    mul2 = N.new("ShaderNodeMath")
    mul2.operation = "MULTIPLY"
    L.new(mul.outputs[0], mul2.inputs[0])
    L.new(up.outputs[0], mul2.inputs[1])
    mul = mul2
    p.inputs["Emission Color"].default_value = (0.0, 0.8, 1.0, 1)
    L.new(mul.outputs[0], p.inputs["Emission Strength"])
    return m


LIQUID = liquid()
# air in the liquid: a glass of IOR 1/1.33, so each bubble shows a bright rim and a dark core, as in the board
def ring_bubble():
    """A bubble as the board draws it: a bright cyan rim, clear in its middle (transparent where it faces the eye)."""
    m = bpy.data.materials.new("bulle")
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    N.remove(N["Principled BSDF"])
    tr, em, mix, lw = (N.new(t) for t in ("ShaderNodeBsdfTransparent", "ShaderNodeEmission", "ShaderNodeMixShader",
                                          "ShaderNodeLayerWeight"))
    em.inputs["Color"].default_value, em.inputs["Strength"].default_value = (0.2, 0.9, 1.0, 1), 1.6
    lw.inputs["Blend"].default_value = 0.15
    L.new(lw.outputs["Facing"], mix.inputs[0])
    L.new(tr.outputs[0], mix.inputs[1])
    L.new(em.outputs[0], mix.inputs[2])
    L.new(mix.outputs[0], N["Material Output"].inputs["Surface"])
    return m


BUBBLE = ring_bubble()
FOAM = None  # set below: the froth is ring bubbles too
def thin_glass():
    """A thin glass wall: see-through without bending the light (a refracting shell drew the bubbles as long white
    streaks), glossy where the fresnel says so."""
    m = bpy.data.materials.new("verre")
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    N.remove(N["Principled BSDF"])
    tr, gl, mix, fr = (N.new(t) for t in ("ShaderNodeBsdfTransparent", "ShaderNodeBsdfGlossy", "ShaderNodeMixShader",
                                          "ShaderNodeFresnel"))
    tr.inputs["Color"].default_value = (0.9, 1.0, 1.0, 1)
    gl.inputs["Roughness"].default_value = 0.04
    fr.inputs["IOR"].default_value = 1.5
    L.new(fr.outputs[0], mix.inputs[0])
    L.new(tr.outputs[0], mix.inputs[1])
    L.new(gl.outputs[0], mix.inputs[2])
    L.new(mix.outputs[0], N["Material Output"].inputs["Surface"])
    return m


GLASS = thin_glass()
ORANGE = plain("voyant", (1.0, 0.3, 0.05), glow=8)


def stripes():
    """Yellow and white diagonal stripes, worn: rust and grime eat them in patches (on the blocks' outer faces, the
    user 08/12). Drawn in the plate's own axes (plates keep their rotation unapplied)."""
    m = bpy.data.materials.new("rayures")
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    co, sep = N.new("ShaderNodeTexCoord"), N.new("ShaderNodeSeparateXYZ")
    L.new(co.outputs["Object"], sep.inputs[0])
    add, mul, frac = (N.new("ShaderNodeMath") for _ in range(3))
    add.operation, mul.operation, frac.operation = "ADD", "MULTIPLY", "FRACT"
    L.new(sep.outputs["X"], add.inputs[0])
    L.new(sep.outputs["Y"], add.inputs[1])
    L.new(add.outputs[0], mul.inputs[0])
    mul.inputs[1].default_value = 16
    L.new(mul.outputs[0], frac.inputs[0])
    ramp = N.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    ramp.color_ramp.elements[0].color = (0.82, 0.55, 0.03, 1)
    ramp.color_ramp.elements[1].position = 0.5
    ramp.color_ramp.elements[1].color = (0.78, 0.76, 0.7, 1)
    L.new(frac.outputs[0], ramp.inputs["Fac"])
    noise = N.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = 30, 8
    L.new(co.outputs["Object"], noise.inputs["Vector"])
    wear = N.new("ShaderNodeValToRGB")
    wear.color_ramp.elements[0].position, wear.color_ramp.elements[1].position = 0.55, 0.68
    L.new(noise.outputs["Fac"], wear.inputs["Fac"])
    mix = N.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    L.new(wear.outputs["Color"], mix.inputs["Factor"])
    L.new(ramp.outputs["Color"], mix.inputs[6])
    mix.inputs[7].default_value = (0.12, 0.05, 0.025, 1)
    L.new(mix.outputs[2], N["Principled BSDF"].inputs["Base Color"])
    N["Principled BSDF"].inputs["Roughness"].default_value = 0.65
    bump = N.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.3
    L.new(noise.outputs["Fac"], bump.inputs["Height"])
    L.new(bump.outputs["Normal"], N["Principled BSDF"].inputs["Normal"])
    return m


STRIPES = stripes()

# ---------------------------------------------------------------- geometry helpers


def finish(o, material, bevel=0.0, smooth=False, segments=2):
    o.data.materials.append(material)
    if bevel:
        mod = o.modifiers.new("b", "BEVEL")
        mod.width, mod.segments, mod.limit_method = bevel, segments, "ANGLE"
    for f in o.data.polygons:
        f.use_smooth = smooth
    if smooth:
        o.modifiers.new("w", "WEIGHTED_NORMAL")
    return o


def frame(origin, z_axis, y_hint=Vector((0, 0, 1))):
    """A rotation-translation matrix whose local Z is z_axis and local Y leans on y_hint."""
    z = Vector(z_axis).normalized()
    y = Vector(y_hint)
    y = (y - z * y.dot(z))
    if y.length < 1e-6:
        y = Vector((0, 1, 0)) - z * z.y
    y.normalize()
    x = y.cross(z)
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = Vector(origin)
    return m


def place(o, m):
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    o.matrix_world = m @ o.matrix_world
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o


def box(size, m, material, bevel=0.012):
    bpy.ops.mesh.primitive_cube_add()
    o = bpy.context.object
    o.scale = (size[0] / 2, size[1] / 2, size[2] / 2)
    return finish(place(o, m), material, bevel)


def cyl(r, depth, m, material, verts=32, bevel=0.008, smooth=True, r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=depth)
    return finish(place(bpy.context.object, m), material, bevel, smooth)


def plate(size, m, material):
    """A thin box with its rotation kept as the object's (for materials drawn in the object's own axes)."""
    bpy.ops.mesh.primitive_cube_add()
    o = bpy.context.object
    o.scale = (size[0] / 2, size[1] / 2, size[2] / 2)
    bpy.ops.object.transform_apply(scale=True)
    o.matrix_world = m
    return finish(o, material, 0.002)


RIVETS = []


def rivet(p, n, r=0.013):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=r)
    o = bpy.context.object
    o.scale = (1, 1, 0.55)
    place(o, frame(p, n))
    RIVETS.append(o)
    return o


def rivet_ring(center, axis, radius, n, r=0.013, phase=0.0):
    a = Vector(axis).normalized()
    u = a.orthogonal().normalized()
    v = a.cross(u)
    for k in range(n):
        t = phase + 2 * math.pi * k / n
        d = u * math.cos(t) + v * math.sin(t)
        rivet(Vector(center) + d * radius, d, r)


def at(x, y, z):
    return Matrix.Translation((x, y, z))


# ---------------------------------------------------------------- dome geometry
Z0, Z1 = 0.10, 0.60          # dome foot and top
R0, R1 = 0.70, 0.40          # circumradius at foot and top
C8 = math.cos(math.pi / 8)
A0, A1 = R0 * C8, R1 * C8    # apothems
SLOPE = math.atan2(A0 - A1, Z1 - Z0)


def apothem(z):
    return A0 + (A1 - A0) * (z - Z0) / (Z1 - Z0)


def face(theta, z, t=0.0, out=0.0):
    """Frame on the dome face centred on angle theta: at height z, t along the face (to the left seen from outside),
    out along its normal. Local Z = outward normal, local Y = up the face."""
    c, s = math.cos(theta), math.sin(theta)
    n = Vector((c * math.cos(SLOPE), s * math.cos(SLOPE), math.sin(SLOPE)))
    up = Vector((-c * math.sin(SLOPE), -s * math.sin(SLOPE), math.cos(SLOPE)))
    a = apothem(z)
    p = Vector((a * c - t * s, a * s + t * c, z)) + n * out
    return frame(p, n, up)


# base plate and its rim
cyl(1.0, 0.05, at(0, 0, 0.025), STEEL, 48, 0.01)
cyl(0.98, 0.02, at(0, 0, 0.06), PLATE, 48, 0.006)

# ring of chamfered blocks, three per quarter: the cardinal gaps leave room for the pipes going into the ground
for row, (n, rad, w, d, h, z) in enumerate([(12, 0.81, 0.3, 0.26, 0.13, 0.05)]):
    for k in range(n):
        t = math.pi / 2 * (k // 3) + math.pi / 8 * (1 + k % 3)
        p = Vector((rad * math.cos(t), rad * math.sin(t), z + h / 2))
        m = frame(p, Vector((math.cos(t), math.sin(t), 0)), Vector((0, 0, 1)))
        bpy.ops.mesh.primitive_cube_add()
        o = bpy.context.object
        # a block leaning inwards: the outer top edge cut away
        o.scale = (w / 2 * rng.uniform(0.9, 1.0), h / 2, d / 2)
        place(o, m)
        finish(o, BLOCK, 0.035, segments=1)
        # the outer face, flat between its chamfers: a striped plate
        plate((o.dimensions.x - 0.075, h - 0.06, 0.006), m @ Matrix.Translation((0, 0, d / 2 + 0.001)), STRIPES)

# the dome: octagonal frustum, faces centred on the cardinal and diagonal angles
cyl(R0, Z1 - Z0, Matrix.Translation((0, 0, (Z0 + Z1) / 2)) @ Matrix.Rotation(math.pi / 8, 4, "Z"), PLATE, 8,
    0.01, smooth=False, r2=R1)

# steel straps on the eight edges, riveted
for k in range(8):
    t = math.pi / 8 + k * math.pi / 4
    b = Vector((R0 * math.cos(t), R0 * math.sin(t), Z0 + 0.02))
    e = Vector((R1 * math.cos(t), R1 * math.sin(t), Z1))
    out = Vector((math.cos(t), math.sin(t), (R0 - R1) / (Z1 - Z0))).normalized()
    mid = (b + e) / 2 + out * 0.02
    box((0.085, (e - b).length + 0.04, 0.05), frame(mid, out, e - b), STEEL, 0.012)
    for f in (0.15, 0.5, 0.85):
        rivet(b.lerp(e, f) + out * 0.046, out)

# a riveted band round the foot of the dome
cyl(R0 * 1.01, 0.05, Matrix.Translation((0, 0, Z0 + 0.03)) @ Matrix.Rotation(math.pi / 8, 4, "Z"), STEEL, 8, 0.01,
    smooth=False)

# crown: short octagonal band, a deck and its rivets
cyl(R1 * 1.02, 0.1, Matrix.Translation((0, 0, Z1 + 0.05)) @ Matrix.Rotation(math.pi / 8, 4, "Z"), PLATE, 8, 0.012,
    smooth=False)
cyl(R1 * 1.06, 0.035, Matrix.Translation((0, 0, Z1 + 0.115)) @ Matrix.Rotation(math.pi / 8, 4, "Z"), STEEL, 8, 0.01,
    smooth=False)
TOP = Z1 + 0.133
rivet_ring((0, 0, TOP - 0.02), (0, 0, 1), R1 * 1.0, 16, 0.012)
for k in range(8):  # plates on the crown band, cyan slit in each
    t = k * math.pi / 4
    n = Vector((math.cos(t), math.sin(t), 0))
    a = R1 * 1.02 * C8
    box((0.24, 0.06, 0.012), frame(n * (a + 0.004) + Vector((0, 0, Z1 + 0.05)), n), STEEL, 0.006)
    box((0.15, 0.018, 0.01), frame(n * (a + 0.012) + Vector((0, 0, Z1 + 0.05)), n), CYAN, 0.003)

# faces: diagonal = blue window (framed) and a cyan slit above; cardinal = pipe flange
for k in range(8):
    t = k * math.pi / 4
    if k % 2:
        box((0.3, 0.27, 0.03), face(t, 0.3, 0, 0.012), STEEL, 0.01)
        box((0.25, 0.22, 0.02), face(t, 0.3, 0, 0.03), BLUE, 0.006)
        box((0.16, 0.022, 0.012), face(t, 0.5, 0, 0.008), CYAN, 0.003)
    else:
        box((0.14, 0.022, 0.012), face(t, 0.52, 0, 0.008), CYAN, 0.003)

# small things on the front-left window face: hazard plate; on the front face: the orange light
FRONT = -math.pi / 2
box((0.05, 0.09, 0.025), face(FRONT, 0.32, -0.2, 0.012), STEEL, 0.006)
box((0.028, 0.065, 0.02), face(FRONT, 0.32, -0.2, 0.024), ORANGE, 0.003)


# ---------------------------------------------------------------- pipes
def pipe(theta, z_in, reach, z_foot, r=0.075, bend=0.13):
    """An elbow pipe out of the dome face at theta, horizontal then down to z_foot, with riveted collars."""
    c, s = math.cos(theta), math.sin(theta)
    radial = Vector((c, s, 0))

    def P(rho, z):
        return Vector((rho * c, rho * s, z))

    rho0 = apothem(z_in) - 0.06
    pts = [P(rho0, z_in)]
    for i in range(13):
        a = (math.pi / 2) * i / 12
        pts.append(P(reach - bend + bend * math.sin(a), z_in - bend + bend * math.cos(a)))
    pts.append(P(reach, z_foot))
    cu = bpy.data.curves.new("pipe", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth, cu.bevel_resolution, cu.use_fill_caps = r, 5, True
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts):
        p.co = (*q, 1)
    o = bpy.data.objects.new("pipe", cu)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target="MESH")
    finish(o, PIPE, 0, smooth=True)
    # flange on the face: an octagonal riveted plate
    fl = face(theta, z_in, 0, 0.015)
    cyl(r * 2.1, 0.035, fl @ Matrix.Rotation(math.pi / 8, 4, "Z"), STEEL, 8, 0.01, smooth=False)
    for k in range(8):
        a = k * math.pi / 4
        rivet((fl @ Vector((r * 1.75 * math.cos(a), r * 1.75 * math.sin(a), 0.02))), fl.to_3x3() @ Vector((0, 0, 1)))
    # collars: on the horizontal run, under the bend, and where the pipe goes through the plate into the ground
    for p, ax, w in ((P(rho0 + 0.12, z_in), radial, 0.06), (P(reach, z_in - bend - 0.06), Vector((0, 0, 1)), 0.05),
                     (P(reach, PLATE_TOP + 0.04), Vector((0, 0, 1)), 0.08)):
        cyl(r * 1.35, w, frame(p, ax), STEEL, 24, 0.006)
        rivet_ring(p, ax, r * 1.35, 8, 0.011)
    cyl(r * 1.7, 0.03, frame(P(reach, PLATE_TOP + 0.005), Vector((0, 0, 1))), STEEL, 8, 0.006, smooth=False)


# four alike (the user, 08/12: the front one as big and as high as the others), each down through the plate into the
# ground in a gap of the block ring, not stopping on it
PLATE_TOP = 0.07
for t in (FRONT, 0.0, math.pi, math.pi / 2):
    pipe(t, 0.47, 0.84, -0.3, r=0.1, bend=0.17)

# ---------------------------------------------------------------- the vat
VR, VH = 0.2, 0.24
cyl(VR + 0.05, 0.05, at(0, 0, TOP + 0.025), STEEL, 32, 0.008)
rivet_ring((0, 0, TOP + 0.025), (0, 0, 1), VR + 0.05, 16, 0.011)
VZ = TOP + 0.05
# the glass: an open tube with a wall, so the liquid inside is a volume of its own
bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=VR, depth=VH, end_fill_type="NOTHING", location=(0, 0, VZ + VH / 2))
tube = finish(bpy.context.object, GLASS, 0, True)
tube.hide_render = "noglass" in args[2:]  # to look at the liquid alone
# the liquid, its surface churned by the boil
FILL = VH * 0.7  # air above, as on the board: the boiling surface shows
bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=VR - 0.008, depth=FILL, location=(0, 0, VZ + FILL / 2))
liq = finish(bpy.context.object, LIQUID, 0, True)
sub = liq.modifiers.new("sub", "SUBSURF")
sub.levels, sub.render_levels, sub.subdivision_type = 4, 4, "SIMPLE"  # Catmull-Clark rounded it into a floating blob
tx = bpy.data.textures.new("boil", "CLOUDS")
tx.noise_scale = 0.04
disp = liq.modifiers.new("d", "DISPLACE")
disp.texture, disp.strength, disp.direction = tx, 0.02, "Z"
vg = liq.vertex_groups.new(name="top")
vg.add([v.index for v in liq.data.vertices if v.co.z > FILL / 2 - 1e-4], 1.0, "REPLACE")
disp.vertex_group = "top"
# bubbles of air: many, of all sizes, crowding towards the surface; a froth on top
SURF = VZ + FILL
for i in range(70):
    rad = 0.004 + 0.018 * rng.random() ** 2
    a, rr = rng.uniform(0, 2 * math.pi), VR - 0.008 - rad * 0.5  # half out of the liquid's skin, against the glass
    z = SURF - 0.012 - (FILL - 0.03) * rng.random() ** 1.8
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=rad, location=(rr * math.cos(a), rr * math.sin(a), z))
    finish(bpy.context.object, BUBBLE, 0, True)
for i in range(90):
    rad = rng.uniform(0.004, 0.013)
    a, rr = rng.uniform(0, 2 * math.pi), (VR - 0.01 - rad) * math.sqrt(rng.random())
    bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=rad,
                                         location=(rr * math.cos(a), rr * math.sin(a), SURF + rng.uniform(-0.004, 0.01)))
    finish(bpy.context.object, BUBBLE, 0, True)
# the liquid's own light, on the glass, clamps and lid
bpy.ops.object.light_add(type="POINT", location=(0, 0, VZ + FILL * 0.5))
bpy.context.object.data.energy, bpy.context.object.data.color = 1.5, (0.1, 0.85, 1.0)
bpy.context.object.data.shadow_soft_size = 0.08
for k in range(4):  # clamps
    a = math.pi / 4 + k * math.pi / 2
    n = Vector((math.cos(a), math.sin(a), 0))
    box((0.055, 0.03, VH + 0.08), frame(n * (VR + 0.012) + Vector((0, 0, VZ + VH / 2)), Vector((0, 0, 1)), n),
        STEEL, 0.008)
    box((0.07, 0.05, 0.03), frame(n * (VR + 0.03) + Vector((0, 0, VZ + 0.01)), Vector((0, 0, 1)), n), STEEL, 0.006)
LZ = VZ + VH
cyl(VR + 0.035, 0.06, at(0, 0, LZ + 0.03), STEEL, 32, 0.01)
rivet_ring((0, 0, LZ + 0.03), (0, 0, 1), VR + 0.035, 18, 0.011)
cyl(VR + 0.01, 0.02, at(0, 0, LZ + 0.07), PLATE, 32, 0.006)
rivet_ring((0, 0, LZ + 0.08), (0, 0, 1), VR - 0.04, 10, 0.01)
VENT = [cyl(0.055, 0.05, at(0, 0, LZ + 0.105), STEEL, 16, 0.006)]   # vent cap, ribbed
for k in range(12):
    a = k * math.pi / 6
    VENT.append(box((0.012, 0.01, 0.04), frame(Vector((0.058 * math.cos(a), 0.058 * math.sin(a), LZ + 0.105)),
                                                Vector((math.cos(a), math.sin(a), 0))), STEEL, 0))
VENT.append(cyl(0.065, 0.015, at(0, 0, LZ + 0.137), STEEL, 16, 0.004))

# ---------------------------------------------------------------- weapon mount
def turret():
    """The weapon mount on the lid: turntable ring, team band, pivot, the weapon's plate, gussets and four lights."""
    team = plain("equipe", (0.6, 0.06, 0.04), metal=0.3, rough=0.4)
    n0 = len(RIVETS)
    mount = [cyl(0.15, 0.03, at(0, 0, MZ + 0.015), STEEL, 32, 0.006),          # turntable ring
             cyl(0.155, 0.018, at(0, 0, MZ + 0.04), team, 32, 0.004),          # team band
             cyl(0.09, 0.05, at(0, 0, MZ + 0.07), STEEL, 16, 0.006),           # pivot
             cyl(0.13, 0.02, at(0, 0, MZ + 0.105), PLATE, 16, 0.004, False)]   # weapon plate
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        n = Vector((math.cos(a), math.sin(a), 0))
        mount.append(box((0.02, 0.02, 0.012), frame(n * 0.115 + Vector((0, 0, MZ + 0.12)), Vector((0, 0, 1)), n), CYAN, 0.003))
        mount.append(box((0.03, 0.05, 0.05), frame(n * 0.13 + Vector((0, 0, MZ + 0.055)), n), STEEL, 0.006))  # gusset
    rivet_ring((0, 0, MZ + 0.015), (0, 0, 1), 0.15, 12, 0.009)
    for o in RIVETS[n0:]:
        finish(o, STEEL, 0, True)
    return mount + RIVETS[n0:]


MZ = LZ + 0.08  # the lid's plate


# ---------------------------------------------------------------- export or render
GAME = next((a[5:] for a in args[2:] if a.startswith("game=")), None)
BAKE = 2048


def join(objs, name):
    """The objects applied (modifiers, transforms) and joined into one mesh."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.hide_render = False
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = name
    return o


def flat(name, rgb, glow=0.0, metal=0.3, rough=0.65):
    """A plain glTF material (what survives export); emissive when it glows."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Metallic"].default_value, b.inputs["Roughness"].default_value = metal, rough
    if glow:
        b.inputs["Emission Color"].default_value = (*rgb, 1)
        b.inputs["Emission Strength"].default_value = glow
    return m


def bake_body(o):
    """Its procedural steel, rust, stripes and windows baked into one colour texture (darkened in its creases by an
    ambient-occlusion bake) and a normal map (bevels, bump): the game's material `meshy`, whose blue it repaints in
    the team colour (render/models.ts teamSkin)."""
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.003)
    bpy.ops.object.mode_set(mode="OBJECT")
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 32
    sc.render.bake.margin = 8
    mats = list(o.data.materials)
    for m in mats:  # a diffuse bake of metal comes out black
        p = m.node_tree.nodes.get("Principled BSDF")
        if p:
            for l in list(p.inputs["Metallic"].links):
                m.node_tree.links.remove(l)
            p.inputs["Metallic"].default_value = 0.0

    def target(name, data):
        img = bpy.data.images.new(f"assim_{name}", BAKE, BAKE, is_data=data)
        for m in mats:
            n = m.node_tree.nodes.new("ShaderNodeTexImage")
            n.image = img
            m.node_tree.nodes.active = n
        return img
    col = target("couleur", False)
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"})
    ao = target("ao", True)
    bpy.ops.object.bake(type="AO")
    nrm = target("normale", True)
    bpy.ops.object.bake(type="NORMAL")
    px, aop = list(col.pixels), ao.pixels[:]
    for i in range(0, len(px), 4):
        k = 0.35 + 0.65 * aop[i]
        px[i], px[i + 1], px[i + 2] = px[i] * k, px[i + 1] * k, px[i + 2] * k
    col.pixels[:] = px
    m = bpy.data.materials.new("meshy")
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Metallic"].default_value, b.inputs["Roughness"].default_value = 0.35, 0.65
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = col
    nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = nrm
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])
    o.data.materials.clear()
    o.data.materials.append(m)
    for img, name in ((col, "couleur"), (nrm, "normale")):  # to look at, and the HD pack's source (tools/hd/build.py)
        img.filepath_raw, img.file_format = os.path.join(GAME, f"assimilateur-{name}.png"), "PNG"
        img.save()
        img.pack()


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def export(objs, path):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_apply=True, export_yup=True)


if GAME:
    # The game's model (public/models/assimilateur-meshy.glb, then tools/meshy/compress.sh): 2 across, the ground at
    # its origin, its front (Blender -Y) to glTF +Z. The bubbles and the vat's light are left out: the game
    # draws the vat's light and its rising bubbles (render/unitfx.ts assimFx) over the liquid, which keeps a faint
    # glow of its own, behind a faint glass. The weapon mount (zsupport_assimilateur.glb) apart, its origin on the vent's cap.
    os.makedirs(GAME, exist_ok=True)
    for o in RIVETS:
        finish(o, STEEL, 0, True)
    skip = {BUBBLE.name}
    for o in list(bpy.data.objects):
        if o.type == "LIGHT" or (o.type == "MESH" and o.data.materials and o.data.materials[0].name in skip):
            bpy.data.objects.remove(o, do_unlink=True)
    glow = {CYAN.name: flat("cyan_glow", (0.05, 0.9, 0.85), 2.0), ORANGE.name: flat("voyant", (1.0, 0.3, 0.05), 3.0),
            LIQUID.name: flat("liquide", (0.0, 0.12, 0.16), 0.6, 0.0, 0.2), GLASS.name: flat("verre", (0.6, 0.9, 1.0), 0, 0, 0.08)}
    verre = glow[GLASS.name]  # a faint see-through glass: the liquid and its bubbles show
    verre.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.14
    verre.surface_render_method = "BLENDED"
    glow[LIQUID.name].node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (0.0, 0.55, 0.75, 1)
    for m in list(liq.modifiers):  # its boil is the game's (bubbles, flicker): a plain cylinder
        liq.modifiers.remove(m)
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    groups = {name: [o for o in meshes if o.data.materials and o.data.materials[0].name == name] for name in glow}
    rest = [o for o in meshes if not any(o in g for g in groups.values())]
    parts = []
    for name, group in groups.items():
        if group:
            g = join(group, glow[name].name)
            g.data.materials.clear()
            g.data.materials.append(glow[name])
            parts.append(g)
    body = join(rest, "corps")
    # below the ground: only the pipes' feet, never seen
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.bisect(plane_co=(0, 0, 0), plane_no=(0, 0, 1), clear_inner=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    print("triangles before", tris(body), "+", sum(tris(p) for p in parts))
    if tris(body) > 24000:
        d = body.modifiers.new("dec", "DECIMATE")
        d.ratio = 24000 / tris(body)
        bpy.ops.object.modifier_apply(modifier="dec")
    print("triangles after", tris(body))
    bake_body(body)
    export([body] + parts, os.path.join(GAME, "assimilateur-meshy.glb"))
    # the weapon mount, in flat colours; 1 across (its turntable's band), its origin on the vent cap
    for o in [body] + parts:
        bpy.data.objects.remove(o, do_unlink=True)
    mount = turret()
    tm = {STEEL.name: flat("zsteel", (0.16, 0.16, 0.18), 0, 0.6, 0.5), PLATE.name: flat("zrust", (0.3, 0.14, 0.08)),
          "equipe": flat("team", (0.6, 0.06, 0.04)), CYAN.name: glow[CYAN.name]}
    for o in mount:
        m = o.data.materials[0]
        o.data.materials.clear()
        o.data.materials.append(tm[next(k for k in tm if m.name.startswith(k))])
    top = LZ + 0.145  # the vent cap's top, where the game finds the dome's apex
    wide = 0.31
    root = bpy.data.objects.new("zsupport_assimilateur", None)
    bpy.context.collection.objects.link(root)
    for o in mount:
        o.parent = root
    root.matrix_world = Matrix.Scale(1 / wide, 4) @ Matrix.Translation((0, 0, -top))
    export(mount + [root], os.path.join(GAME, "zsupport_assimilateur.glb"))
    print("mount: weapon plate at", round((MZ + 0.115 - top) / wide, 4), "of its width over its origin; fit",
          round(wide / 2.0, 4))
    sys.exit(0)

for o in RIVETS:
    finish(o, STEEL, 0, True)

if GLB:
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "assim.glb"), export_apply=True)

sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.samples, sc.cycles.use_denoising = 160, True
sc.cycles.volume_bounces, sc.cycles.transmission_bounces, sc.cycles.max_bounces = 4, 16, 16
try:
    bpy.context.preferences.addons["cycles"].preferences.compute_device_type = "METAL"
    bpy.context.preferences.addons["cycles"].preferences.get_devices()
    for d in bpy.context.preferences.addons["cycles"].preferences.devices:
        d.use = True
    sc.cycles.device = "GPU"
except Exception:
    pass
sc.render.resolution_x = sc.render.resolution_y = 1200
sc.view_settings.view_transform = "AgX"
w = bpy.data.worlds.new("w")
w.use_nodes = True
w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.55, 0.45, 0.33, 1)
w.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.45
sc.world = w
bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))
finish(bpy.context.object, plain("sol", (0.42, 0.3, 0.19), rough=0.9))
bpy.ops.object.light_add(type="SUN", rotation=(math.radians(40), 0, math.radians(-35)))
bpy.context.object.data.energy, bpy.context.object.data.angle = 3.2, math.radians(8)
bpy.ops.object.light_add(type="AREA", location=(3, 3, 3))
bpy.context.object.data.energy, bpy.context.object.data.size = 120, 4
bpy.context.object.rotation_euler = (Vector((-3, -3, -2.5))).to_track_quat("-Z", "Y").to_euler()


def shoot(name, azimuth, elevation, dist=5.2, lens=60, at_z=0.42):
    a, e = math.radians(azimuth), math.radians(elevation)
    target = Vector((0, 0, at_z))
    loc = target + Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e))) * dist
    if "cam" not in bpy.data.objects:
        bpy.ops.object.camera_add()
        bpy.context.object.name = "cam"
    cam = bpy.data.objects["cam"]
    cam.location = loc
    cam.rotation_euler = (target - loc).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens
    sc.camera = cam
    sc.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)


QUICK = "quick" in args[2:]  # 3/4 and the vat only, while retouching
shoot("trois-quarts", -80, 38)
if not QUICK:
    shoot("face", -90, 8)
    shoot("profil", 0, 8)
shoot("cuve", -80, 18, dist=1.5, lens=60, at_z=VZ + VH / 2)  # close on the vat

# ---------------------------------------------------------------- armed
if ARMS:
    turret()
    for o in VENT:
        o.hide_render = True
    sc.cycles.samples = 96
    sc.render.resolution_x = sc.render.resolution_y = 900
    for name in ("mitrailleuse", "laser", "flammes", "roquettes", "dechiqueteur", "jetsonique", "laserlourd", "arc",
                 "canonx04"):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(ARMS, f"zw_{name}.glb"))
        new = [o for o in bpy.data.objects if o not in before]
        root = bpy.data.objects.new("arme", None)
        bpy.context.collection.objects.link(root)
        for o in new:
            if o.parent is None:
                o.parent = root
        bpy.context.view_layer.update()
        pts = [o.matrix_world @ Vector(c) for o in new if o.type == "MESH" for c in o.bound_box]
        lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        k = 0.6 / max(hi.x - lo.x, hi.y - lo.y)  # 0.5 across: wider than the lid, as a turret
        root.matrix_world = (Matrix.Translation((0, 0, MZ + 0.115)) @ Matrix.Rotation(math.radians(-30), 4, "Z")
                             @ Matrix.Scale(k, 4) @ Matrix.Translation((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z)))
        shoot("arme-" + name, -80, 32, dist=5.0)
        for o in new + [root]:
            bpy.data.objects.remove(o, do_unlink=True)
