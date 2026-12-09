"""The Z Centre de recherche (board B, glass cupola, chosen 08/12), built by hand after the board: an armoured
octagonal base on a plinth, chamfered corner posts, a cornice of dark slits, the door in a projecting portal with its
step and orange lights, riveted blue panels (one with a hazard plate) and louvred vents on the other faces; on it a
two-tier faceted glass cupola on thick bolted steel ribs, a cyan light ring under its flat crown, and inside a
holographic column with a floating crystal on a lit dais, two consoles with cyan screens.
Materials and helpers from z_assimilateur.py (its tileable steel and rust images, box-projected).
Usage: Blender -b --factory-startup -P tools/blender/z_centrerecherche.py -- <texture dir> <out dir> [quick]
Renders the 3/4 view of the board, the front and the left profile into <out dir>.
"""
import math
import random
import os
import sys

import bpy
from mathutils import Matrix, Vector

# the shared materials and geometry helpers: z_assimilateur.py from "def image" up to its dome geometry
_src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_assimilateur.py")).read()
_head = _src[_src.index("args = sys.argv"):_src.index("# ---------------------------------------------------------------- dome geometry")]
exec(_head)
QUICK = "quick" in args[2:]

ORANGE = plain("voyant2", (1.0, 0.16, 0.01), glow=1.6)
# Board colours: gunmetal steel, a darker armour for the base, painted blue panels, cyan glass and light.
TEXD = os.path.join(os.path.dirname(os.path.abspath(OUT)), "textures")
PATINA_IMG = bpy.data.images.load(os.path.join(TEXD, "acier-patine.png"))
BLUE_IMG = bpy.data.images.load(os.path.join(TEXD, "bleu-use.png"))
DARK = plain("fente", (0.02, 0.022, 0.026), metal=0.3, rough=0.6)


def weathered(name, img, tint, scale=3.0, metal=0.5, rough=0.45, rust=1.0, wear=0.5, grime=0.5, sat=0.35, chip=0.0):
    """The board's weathering over a generated tileable image (box-projected, times tint): lighter worn steel on the
    edges (the Bevel node's normal against the true one), orange-brown rust along the edges, in the hollows and in
    short streaks running down (the Assimilateur's rust image), grime darkening the hollows (ambient occlusion)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    bsdf = N["Principled BSDF"]

    def node(kind, **inputs):
        n = N.new(kind)
        for k, v in inputs.items():
            n.inputs[k].default_value = v
        return n

    def math_(op, a, b):
        n = N.new("ShaderNodeMath")
        n.operation, n.use_clamp = op, True
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                L.new(v, n.inputs[i])
        return n.outputs[0]

    def mixc(fac, a, b, blend="MIX"):
        n = N.new("ShaderNodeMix")
        n.data_type, n.blend_type = "RGBA", blend
        for sock, v in ((n.inputs["Factor"], fac), (n.inputs[6], a), (n.inputs[7], b)):
            if isinstance(v, (int, float)):
                sock.default_value = v
            elif isinstance(v, tuple):
                sock.default_value = v
            else:
                L.new(v, sock)
        return n.outputs[2]

    co = N.new("ShaderNodeTexCoord")
    mp = node("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (scale, scale, scale)
    L.new(co.outputs["Object"], mp.inputs["Vector"])
    tex = N.new("ShaderNodeTexImage")
    tex.image, tex.projection, tex.projection_blend = img, "BOX", 0.25
    L.new(mp.outputs["Vector"], tex.inputs["Vector"])
    desat = node("ShaderNodeHueSaturation", Saturation=sat)  # the board's steel is a cool grey, not brown
    L.new(tex.outputs["Color"], desat.inputs["Color"])
    base = mixc(1.0, desat.outputs["Color"], (*tint, 1), "MULTIPLY")
    rimg = N.new("ShaderNodeTexImage")
    rimg.image, rimg.projection, rimg.projection_blend = RUST_IMG, "BOX", 0.25
    L.new(mp.outputs["Vector"], rimg.inputs["Vector"])
    hs = node("ShaderNodeHueSaturation", Saturation=1.0, Value=0.85)
    L.new(rimg.outputs["Color"], hs.inputs["Color"])
    # masks: edges, hollows, streaks, breakup
    bev = node("ShaderNodeBevel", Radius=0.02)
    geo = N.new("ShaderNodeNewGeometry")
    dot = N.new("ShaderNodeVectorMath")
    dot.operation = "DOT_PRODUCT"
    L.new(bev.outputs["Normal"], dot.inputs[0])
    L.new(geo.outputs["Normal"], dot.inputs[1])
    edge = node("ShaderNodeMapRange")
    edge.inputs["From Min"].default_value, edge.inputs["From Max"].default_value = 0.985, 0.94
    L.new(dot.outputs["Value"], edge.inputs["Value"])
    ao = node("ShaderNodeAmbientOcclusion", Distance=0.12)
    ao.samples = 8
    hollow = math_("SUBTRACT", 1.0, ao.outputs["AO"])
    hollow = math_("MULTIPLY", hollow, 2.2)
    brk = node("ShaderNodeTexNoise", Scale=7.0, Detail=8.0, Roughness=0.65)
    L.new(mp.outputs["Vector"], brk.inputs["Vector"])
    brk_r = node("ShaderNodeMapRange")
    brk_r.inputs["From Min"].default_value, brk_r.inputs["From Max"].default_value = 0.5, 0.64
    L.new(brk.outputs["Fac"], brk_r.inputs["Value"])
    smp = node("ShaderNodeMapping")
    smp.inputs["Scale"].default_value = (scale * 9, scale * 9, scale * 0.6)  # stretched down: streaks
    L.new(co.outputs["Object"], smp.inputs["Vector"])
    st = node("ShaderNodeTexNoise", Scale=3.0, Detail=4.0)
    L.new(smp.outputs["Vector"], st.inputs["Vector"])
    st_r = node("ShaderNodeMapRange")
    st_r.inputs["From Min"].default_value, st_r.inputs["From Max"].default_value = 0.63, 0.75
    L.new(st.outputs["Fac"], st_r.inputs["Value"])
    rust_m = math_("ADD", math_("MULTIPLY", edge.outputs["Result"], brk_r.outputs["Result"]),
                   math_("MULTIPLY", math_("MULTIPLY", hollow, 0.5), brk_r.outputs["Result"]))
    rust_m = math_("ADD", rust_m, math_("MULTIPLY", st_r.outputs["Result"], 0.3))
    rust_m = math_("MULTIPLY", rust_m, rust)
    worn = mixc(1.0, base, (2.1, 2.1, 2.15, 1), "MULTIPLY")
    col = mixc(math_("MULTIPLY", edge.outputs["Result"], wear), base, worn)
    if chip:  # paint chipped to bare grey steel: specks over the face, more on the edges, fine scratches
        sp = node("ShaderNodeTexNoise", Scale=28.0, Detail=10.0, Roughness=0.75)
        L.new(mp.outputs["Vector"], sp.inputs["Vector"])
        sp_r = node("ShaderNodeMapRange")
        sp_r.inputs["From Min"].default_value, sp_r.inputs["From Max"].default_value = 0.585, 0.63
        L.new(sp.outputs["Fac"], sp_r.inputs["Value"])
        scm = node("ShaderNodeMapping")
        scm.inputs["Scale"].default_value = (scale * 40, scale * 2, scale * 40)
        L.new(co.outputs["Object"], scm.inputs["Vector"])
        sc_ = node("ShaderNodeTexNoise", Scale=4.0, Detail=2.0)
        L.new(scm.outputs["Vector"], sc_.inputs["Vector"])
        sc_r = node("ShaderNodeMapRange")
        sc_r.inputs["From Min"].default_value, sc_r.inputs["From Max"].default_value = 0.69, 0.72
        L.new(sc_.outputs["Fac"], sc_r.inputs["Value"])
        ch = math_("ADD", math_("ADD", sp_r.outputs["Result"], sc_r.outputs["Result"]),
                   math_("MULTIPLY", edge.outputs["Result"], brk_r.outputs["Result"]))
        col = mixc(math_("MULTIPLY", ch, chip), col, (0.3, 0.29, 0.28, 1))
    col = mixc(rust_m, col, hs.outputs["Color"])
    dirt = mixc(1.0, col, (0.55, 0.5, 0.45, 1), "MULTIPLY")
    col = mixc(math_("MULTIPLY", hollow, grime), col, dirt)
    L.new(col, bsdf.inputs["Base Color"])
    L.new(bev.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Metallic"].default_value = metal
    rr = node("ShaderNodeMapRange")
    rr.inputs["To Min"].default_value, rr.inputs["To Max"].default_value = rough, 0.85
    L.new(rust_m, rr.inputs["Value"])
    L.new(rr.outputs["Result"], bsdf.inputs["Roughness"])
    return m


# v27: the Assimilateur's rust-brown steel (its surface(): steel and rust images, edge wear), a stronger bump for grain
GUN = surface("acier_canon", (0.75, 0.75, 0.8), rust=0.2, metal=0.5, rough=0.45, scale=3.5, bump=0.8)
ARMOUR = surface("blindage", (0.8, 0.62, 0.54), rust=0.5, metal=0.35, rough=0.6, scale=3.5, bump=0.8)
DOOR = surface("porte", (0.75, 0.73, 0.75), rust=0.3, metal=0.45, rough=0.5, scale=3.5, bump=0.8)
BLUEP = plain("bleu", (0.03, 0.09, 0.7), metal=0.1, rough=0.3)  # pure: the game repaints it in the player's colour
# the board's hazard plate is yellow and black
for n in STRIPES.node_tree.nodes:
    if n.type == "VALTORGB" and n.color_ramp.interpolation == "CONSTANT":
        n.color_ramp.elements[0].color = (0.85, 0.6, 0.02, 1)
        n.color_ramp.elements[1].color = (0.02, 0.02, 0.02, 1)


def cyan_glass():
    """The cupola's glass: a cyan tint seen through, glossy on its fresnel, faintly lit from within."""
    m = bpy.data.materials.new("verre")
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    N.remove(N["Principled BSDF"])
    tr, gl, em, a1, a2, fr = (N.new(t) for t in ("ShaderNodeBsdfTransparent", "ShaderNodeBsdfGlossy", "ShaderNodeEmission",
                                                  "ShaderNodeAddShader", "ShaderNodeMixShader", "ShaderNodeFresnel"))
    tr.inputs["Color"].default_value = (0.5, 0.88, 0.94, 1)
    gl.inputs["Roughness"].default_value = 0.05
    em.inputs["Color"].default_value, em.inputs["Strength"].default_value = (0.0, 0.5, 0.62, 1), 0.06
    fr.inputs["IOR"].default_value = 1.5
    L.new(fr.outputs[0], a2.inputs[0])
    L.new(tr.outputs[0], a2.inputs[1])
    L.new(gl.outputs[0], a2.inputs[2])
    L.new(a2.outputs[0], a1.inputs[0])
    L.new(em.outputs[0], a1.inputs[1])
    L.new(a1.outputs[0], N["Material Output"].inputs["Surface"])
    return m


GLASSC = cyan_glass()


def holo_tube():
    """The hologram's column: see-through, a soft cyan glow, brighter at its silhouette."""
    m = bpy.data.materials.new("holo_tube")
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    N.remove(N["Principled BSDF"])
    tr, em, mix, lw = (N.new(t) for t in ("ShaderNodeBsdfTransparent", "ShaderNodeEmission", "ShaderNodeMixShader",
                                          "ShaderNodeLayerWeight"))
    em.inputs["Color"].default_value, em.inputs["Strength"].default_value = (0.1, 0.8, 1.0, 1), 1.0
    lw.inputs["Blend"].default_value = 0.5
    rr = N.new("ShaderNodeMapRange")
    rr.inputs["To Min"].default_value, rr.inputs["To Max"].default_value = 0.04, 0.6
    L.new(lw.outputs["Facing"], rr.inputs["Value"])
    L.new(rr.outputs["Result"], mix.inputs[0])
    L.new(tr.outputs[0], mix.inputs[1])
    L.new(em.outputs[0], mix.inputs[2])
    L.new(mix.outputs[0], N["Material Output"].inputs["Surface"])
    return m
HOLO = plain("holo", (0.0, 0.75, 1.0), glow=3)
HOLO_SOFT = plain("holo_doux", (0.0, 0.55, 0.8), glow=0.25)
SCREEN = plain("ecran", (0.1, 0.9, 1.0), glow=4)

C8 = math.cos(math.pi / 8)
T8 = math.tan(math.pi / 8)

# ---------------------------------------------------------------- proportions (the board's front: 2.8 wide)
A_PL = 1.45                 # plinth apothem
A_B = 1.38                  # base apothem
Z_PL, Z_B, Z_C = 0.12, 0.74, 1.0
A_BAND = 1.3              # the set-back band between the base and the cupola   # plinth top, base top, cornice top
# cupola: foot, kink, crown (heights) and their apothems
ZD = (1.0, 2.05, 2.55)
AD = (1.22, 0.98, 0.58)
RIB_W, RIB_T = 0.14, 0.08


def oct_prism(apothem, z0, z1, mat, bevel=0.01, top=None):
    """An octagonal prism (or frustum to apothem `top`), flats facing the axes."""
    r = apothem / C8
    if top is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=r, depth=z1 - z0)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=r, radius2=top / C8, depth=z1 - z0)
    o = bpy.context.object
    o.rotation_euler.z = math.pi / 8
    return finish(place(o, at(0, 0, (z0 + z1) / 2)), mat, bevel)


def theta(k):
    """Outward angle of face k: 0 the front (-Y), counting anticlockwise seen from above."""
    return -math.pi / 2 + k * math.pi / 4


def wall(k, apothem, z, t=0.0, out=0.0):
    """Frame on vertical face k: at height z, t along the face (to the right seen from outside), out along its
    normal. Local Z = outward normal, local Y = up, local X = along the face."""
    c, s = math.cos(theta(k)), math.sin(theta(k))
    n = Vector((c, s, 0))
    p = Vector((apothem * c, apothem * s, z)) + Vector((-s, c, 0)) * -t + n * out
    return frame(p, n, Vector((0, 0, 1)))


def prism(pts, depth, m, mat, bevel=0.006):
    """A flat polygon (x, y in the frame's plane) extruded `depth` along the frame's Z (outwards)."""
    import bmesh
    me = bpy.data.meshes.new("prisme")
    bm = bmesh.new()
    f = bm.faces.new([bm.verts.new((x, y, 0)) for x, y in pts])
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    for v in (g for g in ext["geom"] if isinstance(g, bmesh.types.BMVert)):
        v.co.z += depth
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    o = bpy.data.objects.new("prisme", me)
    bpy.context.collection.objects.link(o)
    o.matrix_world = m
    return finish(o, mat, bevel) if mat else o


def cut_rect(w, h, c, top=True, bottom=True):
    """A w x h rectangle centred on the origin, its corners cut by c (the top ones, the bottom ones)."""
    ct, cb = (c if top else 0), (c if bottom else 0)
    pts = [(-w / 2 + cb, -h / 2), (w / 2 - cb, -h / 2), (w / 2, -h / 2 + cb), (w / 2, h / 2 - ct), (w / 2 - ct, h / 2),
           (-w / 2 + ct, h / 2), (-w / 2, h / 2 - ct), (-w / 2, -h / 2 + cb)]
    out = []
    for q in pts:  # drop the doubled points of square corners
        if not out or (abs(out[-1][0] - q[0]) > 1e-6 or abs(out[-1][1] - q[1]) > 1e-6):
            out.append(q)
    return out[:-1] if abs(out[0][0] - out[-1][0]) < 1e-6 and abs(out[0][1] - out[-1][1]) < 1e-6 else out


# ---------------------------------------------------------------- base (the board's profile: a plinth of blocks,
# the wall, its cap, a sloped pan stepping in to a band of slits, on which the cupola stands)
oct_prism(A_PL, 0.0, Z_PL, ARMOUR, 0.015)
oct_prism(A_B, Z_PL, Z_B, ARMOUR, 0.01)
oct_prism(A_B + 0.03, Z_B, Z_B + 0.045, GUN, 0.008)                  # the wall's cap
oct_prism(A_B, Z_B + 0.045, Z_B + 0.11, GUN, 0.006, top=A_BAND)      # the pan stepping in
oct_prism(A_BAND, Z_B + 0.11, Z_C, GUN, 0.01)                        # the band
oct_prism(A_BAND + 0.02, Z_C - 0.02, Z_C, GUN, 0.005)                # its top lip

FW = 2 * A_B * T8  # a face's width
BW = 2 * A_BAND * T8
# chamfered corner posts, standing a little proud of the faces, a small orange light on some
for j in range(8):
    a = theta(j) + math.pi / 8
    c, s = math.cos(a), math.sin(a)
    r = A_B / C8
    m = frame(Vector((r * c, r * s, (Z_PL + Z_B) / 2)), Vector((c, s, 0)), Vector((0, 0, 1)))
    box((0.17, Z_B - Z_PL, 0.07), m, GUN, 0.012)
    if j in (0, 7, 2, 5):
        box((0.035, 0.12, 0.02), m @ Matrix.Translation((0, 0.05, 0.045)), ORANGE, 0.004)
    # the band's corner blocks
    rb = A_BAND / C8
    m = frame(Vector((rb * c, rb * s, (Z_B + 0.11 + Z_C) / 2)), Vector((c, s, 0)), Vector((0, 0, 1)))
    box((0.12, Z_C - Z_B - 0.13, 0.04), m, GUN, 0.008)
for k in range(8):
    # the band's slits: a long one in the middle, a short one either side
    zb = (Z_B + 0.11 + Z_C) / 2
    for t, w in ((-BW * 0.36, BW * 0.14), (0.0, BW * 0.42), (BW * 0.36, BW * 0.14)):
        box((w, 0.045, 0.03), wall(k, A_BAND, zb, t, -0.004), DARK, 0.004)
        box((w + 0.04, 0.085, 0.012), wall(k, A_BAND, zb, t, 0.0), GUN, 0.003)  # its rim
    # the plinth's blocks: dark joints
    for t in (-FW * 0.3, FW * 0.3):
        box((0.014, Z_PL - 0.02, 0.012), wall(k, A_PL, Z_PL / 2, t, 0.0), DARK, 0.0)
    box((FW + 0.1, 0.012, 0.012), wall(k, A_PL, Z_PL - 0.004, 0, -0.004), DARK, 0.0)
    # a seam under the cap
    box((FW - 0.2, 0.012, 0.012), wall(k, A_B, Z_B - 0.05, 0, 0.0), DARK, 0.0)


def panel_frame(k, z, w, h, depth=0.035, bar=0.05):
    """A raised steel frame round a recess on face k."""
    for dt, dz, sw, sh in ((0, h / 2 - bar / 2, w, bar), (0, -h / 2 + bar / 2, w, bar),
                           (-w / 2 + bar / 2, 0, bar, h), (w / 2 - bar / 2, 0, bar, h)):
        box((sw, sh, depth), wall(k, A_B, z + dz, dt, depth / 2 - 0.005), GUN, 0.008)


def blue_panel(k, hazard=False):
    z, w, h = 0.43, FW * 0.72, 0.4
    panel_frame(k, z, w + 0.1, h + 0.1)
    plate((w, h, 0.03), wall(k, A_B, z, 0, 0.012), BLUEP)
    for dt in (-w / 2 + 0.05, w / 2 - 0.05):
        for dz in (-h / 2 + 0.05, h / 2 - 0.05):
            rivet(wall(k, A_B, z + dz, dt, 0.028).translation, Vector((math.cos(theta(k)), math.sin(theta(k)), 0)), 0.014)
    if hazard:
        plate((0.28, 0.12, 0.01), wall(k, A_B, z - h / 2 + 0.11, w / 2 - 0.2, 0.03), STRIPES)


def vents(k):
    """The board's profile: a plain plate with two dark slots, a small orange light beside it."""
    z, w, h = 0.43, FW * 0.36, 0.44
    panel_frame(k, z, w + 0.06, h + 0.06)
    box((w, h, 0.02), wall(k, A_B, z, 0, 0.0), ARMOUR, 0.004)
    for dz in (0.1, 0.0):
        box((w * 0.7, 0.05, 0.02), wall(k, A_B, z + dz, 0, 0.005), DARK, 0.004)
        box((w * 0.7 + 0.03, 0.075, 0.01), wall(k, A_B, z + dz, 0, 0.012), GUN, 0.003)
    box((w * 0.6, 0.035, 0.02), wall(k, A_B, z + h / 2 - 0.03, 0, 0.012), DARK, 0.003)
    box((0.09, 0.045, 0.02), wall(k, A_B, z - 0.05, FW * 0.3, 0.01), ORANGE, 0.004)


# the door as Rodin drew it: a portal standing out of the front face, its top corners cut, an octagonal opening
# with a recessed double door (an octagon in its middle, lines from it to the door's corners), a threshold, a step;
# an orange light in the portal's head, a tall one in each post
PW, PH, PB = 1.0, 0.8, Z_PL - 0.02       # portal width, height, foot
OW, OH, OB = 0.62, 0.56, Z_PL + 0.03     # opening
PZ, OZ = PB + PH / 2, OB + OH / 2
portal = prism(cut_rect(PW, PH, 0.16, bottom=False), 0.1, wall(0, A_B, PZ, 0, -0.01), None)
cutter = prism(cut_rect(OW, OH, 0.1), 0.4, wall(0, A_B, OZ, 0, -0.2), None)
cutter.hide_render = cutter.hide_viewport = True
bo = portal.modifiers.new("ouverture", "BOOLEAN")
bo.operation, bo.object, bo.solver = "DIFFERENCE", cutter, "EXACT"
finish(portal, GUN, 0.01)
prism(cut_rect(OW, OH, 0.1), 0.03, wall(0, A_B, OZ, 0, -0.005), DOOR, 0.006)     # the door, set back
box((0.01, OH - 0.02, 0.012), wall(0, A_B, OZ, 0, 0.026), DARK, 0.0)           # the leaves' joint
ring = prism([(0.1 * math.cos(math.pi / 8 + i * math.pi / 4), 0.1 * math.sin(math.pi / 8 + i * math.pi / 4)) for i in range(8)],
             0.018, wall(0, A_B, OZ + 0.02, 0, 0.022), GUN, 0.004)
prism([(0.075 * math.cos(math.pi / 8 + i * math.pi / 4), 0.075 * math.sin(math.pi / 8 + i * math.pi / 4)) for i in range(8)],
      0.02, wall(0, A_B, OZ + 0.02, 0, 0.024), ARMOUR, 0.003)
for sx in (-1, 1):
    for sy in (-1, 1):
        a = Vector((sx * 0.085, sy * 0.085 + 0.02))
        b = Vector((sx * (OW / 2 - 0.07), sy * (OH / 2 - 0.07) + 0.0))
        d = b - a
        m = wall(0, A_B, OZ + (a.y + b.y) / 2, (a.x + b.x) / 2, 0.026) @ Matrix.Rotation(math.atan2(d.y, d.x), 4, "Z")
        box((d.length, 0.012, 0.008), m, DARK, 0.0)
box((OW + 0.04, 0.04, 0.06), wall(0, A_B, OB + 0.0, 0, 0.03), GUN, 0.006)      # threshold
box((PW + 0.2, 0.07, 0.22), wall(0, A_B, 0.035, 0, 0.12), ARMOUR, 0.012)       # the step
box((0.2, 0.05, 0.02), wall(0, A_B, PB + PH - 0.07, 0, 0.09), ORANGE, 0.004)   # light in the portal's head
for sx in (-1, 1):
    box((0.04, 0.16, 0.02), wall(0, A_B, OZ + 0.02, sx * (OW / 2 + (PW - OW) / 4), 0.09), ORANGE, 0.004)
    box((0.15, 0.06, 0.02), wall(0, A_B, PB + 0.03, sx * (OW / 2 + (PW - OW) / 4), 0.09), GUN, 0.004)  # post feet

blue_panel(1, hazard=False)
blue_panel(7, hazard=True)
blue_panel(3)
blue_panel(5)
vents(2)
vents(6)
vents(4)

# ---------------------------------------------------------------- cupola
# v11's cupola (the user's pick, 09/12): two tiers of glass on steel ribs at the corners, a ring at the foot and a
# frame round the crown; no cross-beam at the tiers' joint (the user: « faire disparaître les pans horizontaux
# intermédiaires de la verrière »), the ribs alone bend there.
ZD = (1.0, 2.05, 2.55)
AD = (1.22, 0.98, 0.58)
RIB_W, RIB_T = 0.14, 0.08
glass = []
for (z0, z1), (a0, a1) in zip(((ZD[0], ZD[1]), (ZD[1], ZD[2])), ((AD[0], AD[1]), (AD[1], AD[2]))):
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=a0 / C8, radius2=a1 / C8, depth=z1 - z0, end_fill_type="NOTHING")
    o = bpy.context.object
    o.rotation_euler.z = math.pi / 8
    glass.append(finish(place(o, at(0, 0, (z0 + z1) / 2)), GLASSC))
bpy.ops.mesh.primitive_circle_add(vertices=8, radius=AD[2] / C8, fill_type="NGON")
o = bpy.context.object
o.rotation_euler.z = math.pi / 8
glass.append(finish(place(o, at(0, 0, ZD[2])), GLASSC))


def corner(j, z, a):
    """Corner j of the cupola's octagon of apothem a at height z."""
    ang = theta(j) + math.pi / 8
    r = a / C8
    return Vector((r * math.cos(ang), r * math.sin(ang), z))


def beam(p0, p1, out, w=RIB_W, t=RIB_T, ext=0.0):
    """A steel rib from p0 to p1, its thickness along `out`, standing proud of the glass."""
    d = p1 - p0
    m = frame((p0 + p1) / 2 + out.normalized() * (t / 2 - 0.01), d, out)
    return box((w, t, d.length + ext), m, GUN, 0.012)


for i in range(2):
    z0, z1, a0, a1 = ZD[i], ZD[i + 1], AD[i], AD[i + 1]
    for j in range(8):
        p0, p1 = corner(j, z0, a0), corner(j, z1, a1)
        radial = Vector((p0.x, p0.y, 0)).normalized()
        slope = (p1 - p0).normalized()
        out = (radial - slope * radial.dot(slope)).normalized()
        beam(p0, p1, out, ext=RIB_W * 0.6)
# rings at the foot and the crown only
for z, a, w in ((ZD[0] + 0.04, AD[0] - 0.02, 0.13), (ZD[2], AD[2], RIB_W * 1.1)):
    for j in range(8):
        p0, p1 = corner(j, z, a), corner(j + 1, z, a)
        mid = (p0 + p1) / 2
        n = Vector((mid.x, mid.y, 0)).normalized()
        beam(p0, p1, n + Vector((0, 0, 0.25 if z > ZD[0] + 0.1 else 0)), w=w, ext=w * 0.8)
        q = corner(j, z, a)
        rivet(q + Vector((q.x, q.y, 0)).normalized() * (RIB_T + 0.005), Vector((q.x, q.y, 0.3)), 0.022)

# ---------------------------------------------------------------- inside
# int=v27 (default): the column, crystal and two consoles validated so far. Proposals for the dome's inside, with
# their glow animation (anim: a looping run of frames, see ANIM below):
#   A "planche": the board's own: stepped dais, a glass vat between two machined caps with segmented light bands, a
#      rock-like crystal, a machine shaft up to the crown, four consoles, racks, the floor engraved in rings.
#   B "gyroscope": a tall crystal floating in three nested light rings that turn on their own axes.
#   C "scanner": the holographic column, a band of light sweeping up and down it, a gridded floor, flickering screens.
INT = next((x[4:] for x in args[2:] if x.startswith("int=")), "v27")
GAME = next((x[5:] for x in args[2:] if x.startswith("game=")), None)  # the game's model: interior B (09/12)
if GAME:
    INT = "B"
ANIM = []  # callables f(t), t the loop's phase in [0, 1)


def glow(name, rgb, strength):
    return plain(name, rgb, glow=strength)


def set_glow(m, v):
    m.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = v


def engraved(kind="rings"):
    """Dark machined floor with faint cyan engraved lines: concentric rings, or a square grid."""
    m = bpy.data.materials.new("sol_grave_" + kind)
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    b = N["Principled BSDF"]
    co = N.new("ShaderNodeTexCoord")
    ramp = N.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    if kind == "rings":
        w = N.new("ShaderNodeTexWave")
        w.wave_type, w.rings_direction = "RINGS", "SPHERICAL"
        w.inputs["Scale"].default_value, w.inputs["Distortion"].default_value = 9.0, 0.0
        L.new(co.outputs["Object"], w.inputs["Vector"])
        L.new(w.outputs["Fac"], ramp.inputs["Fac"])
        ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.0, 0.94
        ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (0, 0, 0, 1), (1, 1, 1, 1)
    else:
        bk = N.new("ShaderNodeTexBrick")
        bk.inputs["Scale"].default_value, bk.inputs["Mortar Size"].default_value = 6.0, 0.01
        bk.offset = 0.0
        L.new(co.outputs["Object"], bk.inputs["Vector"])
        L.new(bk.outputs["Fac"], ramp.inputs["Fac"])
        ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.0, 0.5
        ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (0, 0, 0, 1), (1, 1, 1, 1)
    base = N.new("ShaderNodeMix")
    base.data_type = "RGBA"
    L.new(ramp.outputs["Color"], base.inputs["Factor"])
    base.inputs[6].default_value, base.inputs[7].default_value = (0.09, 0.1, 0.11, 1), (0.03, 0.12, 0.15, 1)
    L.new(base.outputs[2], b.inputs["Base Color"])
    b.inputs["Emission Color"].default_value = (0.1, 0.8, 1.0, 1)
    mul = N.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    mul.inputs[1].default_value = 0.35
    L.new(ramp.outputs["Color"], mul.inputs[0])
    L.new(mul.outputs[0], b.inputs["Emission Strength"])
    b.inputs["Metallic"].default_value, b.inputs["Roughness"].default_value = 0.6, 0.35
    return m


def rock(r, loc, mat):
    """A rough faceted crystal (displaced icosphere, flat shaded), returned for animation."""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=r, location=loc)
    o = bpy.context.object
    tx = bpy.data.textures.new("roc", "CLOUDS")
    tx.noise_scale, tx.noise_depth = 0.35, 1
    d = o.modifiers.new("d", "DISPLACE")
    d.texture, d.strength, d.mid_level = tx, r * 0.9, 0.5
    o.modifiers.new("dec", "DECIMATE").ratio = 0.25
    o.data.materials.append(mat)
    return o


def seg_band(z, r, n, h, base_name, rgb=(0.1, 0.85, 1.0), strength=3.0, gap=0.35):
    """A ring of n glowing segments (each its own material, to chase), returned as materials."""
    mats = []
    for i in range(n):
        a = 2 * math.pi * i / n
        m = glow(f"{base_name}{i}", rgb, strength)
        arc = 2 * math.pi * r / n * (1 - gap)
        box((arc, h, 0.02), frame(Vector((r * math.cos(a), r * math.sin(a), z)), Vector((math.cos(a), math.sin(a), 0))),
            m, 0.0)
        mats.append(m)
    return mats


def consoles(angles, crt=False):
    screens = []
    for ang in angles:
        p = Vector((0.85 * math.cos(ang), 0.85 * math.sin(ang), ZD[0]))
        inward = -Vector((math.cos(ang), math.sin(ang), 0))
        box((0.2, 0.3, 0.16), frame(p + Vector((0, 0, 0.15)), Vector((0, 0, 1)), inward), GUN, 0.01)
        if crt:  # the board's: a boxy monitor on the desk, its screen tilted back
            m = frame(p + Vector((0, 0, 0.36)) + inward * 0.02, inward + Vector((0, 0, 0.25)), Vector((0, 0, 1)))
            box((0.2, 0.17, 0.14), m @ Matrix.Translation((0, 0, -0.06)), GUN, 0.01)
            sm = glow(f"ecran{len(screens)}", (0.1, 0.9, 1.0), 4)
            box((0.15, 0.12, 0.01), m @ Matrix.Translation((0, 0, 0.012)), sm, 0.0)
        else:
            m = frame(p + Vector((0, 0, 0.36)) - inward * 0.02, inward + Vector((0, 0, 0.6)), Vector((0, 0, 1)))
            box((0.22, 0.15, 0.03), m, GUN, 0.006)
            sm = glow(f"ecran{len(screens)}", (0.1, 0.9, 1.0), 4)
            box((0.17, 0.11, 0.01), m @ Matrix.Translation((0, 0, 0.02)), sm, 0.0)
        screens.append(sm)
    return screens


def wave(t, k=1.0, lo=0.0, hi=1.0, ph=0.0):
    return lo + (hi - lo) * (0.5 - 0.5 * math.cos(2 * math.pi * (k * t + ph)))


if INT == "v27":
    oct_prism(AD[0] - 0.05, ZD[0] - 0.02, ZD[0] + 0.02, ARMOUR, 0.005)   # floor
    cyl(0.36, 0.14, at(0, 0, ZD[0] + 0.09), GUN, 8, 0.01)                 # dais
    cyl(0.3, 0.025, at(0, 0, ZD[0] + 0.17), HOLO, 48, 0.0)                # lit ring on the dais
    cyl(0.24, 0.9, at(0, 0, ZD[0] + 0.63), holo_tube(), 32, 0.0, r2=None)  # holographic column
    cyl(0.25, 0.04, at(0, 0, ZD[0] + 0.21), HOLO, 32, 0.0)
    cyl(0.25, 0.04, at(0, 0, ZD[0] + 1.06), HOLO, 32, 0.0)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.085, location=(0, 0, ZD[0] + 0.66))
    crystal = bpy.context.object
    crystal.scale = (1.0, 0.7, 1.25)
    crystal.rotation_euler = (0.4, 0.3, 0.2)
    finish(crystal, plain("cristal", (0.2, 0.8, 1.0), glow=2.2), 0, False)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.24, minor_radius=0.018, location=(0, 0, ZD[2] - 0.12))
    finish(bpy.context.object, HOLO, 0, True)
    consoles([theta(0) - math.radians(60), theta(0) + math.radians(60)])

elif INT == "A":
    oct_prism(AD[0] - 0.05, ZD[0] - 0.02, ZD[0] + 0.02, engraved("rings"), 0.005)
    cyl(0.46, 0.06, at(0, 0, ZD[0] + 0.05), GUN, 8, 0.01)                 # stepped dais
    cyl(0.36, 0.08, at(0, 0, ZD[0] + 0.12), GUN, 8, 0.01)
    cap_lo, cap_hi = ZD[0] + 0.2, ZD[0] + 0.98
    cyl(0.27, 0.1, at(0, 0, cap_lo), GUN, 16, 0.01)                       # lower cap
    cyl(0.27, 0.1, at(0, 0, cap_hi), GUN, 16, 0.01)                       # upper cap
    lo = seg_band(cap_lo, 0.272, 6, 0.035, "bande_b")
    hi = seg_band(cap_hi, 0.272, 6, 0.035, "bande_h")
    cyl(0.2, cap_hi - cap_lo - 0.1, at(0, 0, (cap_lo + cap_hi) / 2), holo_tube(), 32, 0.0)   # the glass vat
    for k in range(4):                                                    # its four uprights
        a = math.pi / 4 + k * math.pi / 2
        box((0.04, cap_hi - cap_lo, 0.04), frame(Vector((0.235 * math.cos(a), 0.235 * math.sin(a), (cap_lo + cap_hi) / 2)),
                                                 Vector((math.cos(a), math.sin(a), 0))), GUN, 0.005)
    cry_m = glow("cristal", (0.45, 0.9, 1.0), 1.2)
    crystal = rock(0.1, (0, 0, (cap_lo + cap_hi) / 2), cry_m)
    crystal.scale = (1.0, 0.8, 1.35)
    # the machine shaft from the upper cap to the crown, its own light ring under the crown
    cyl(0.15, ZD[2] - cap_hi - 0.08, at(0, 0, (cap_hi + ZD[2]) / 2), GUN, 12, 0.01)
    cyl(0.3, 0.08, at(0, 0, ZD[2] - 0.08), GUN, 16, 0.01)
    crown = seg_band(ZD[2] - 0.08, 0.302, 4, 0.03, "couronne", gap=0.25)
    screens = consoles([theta(0) + d for d in map(math.radians, (-60, 60, -125, 125))], crt=True)
    for d in (-160, 160, 180):                                             # racks at the back
        ang = theta(0) + math.radians(d)
        p = Vector((0.92 * math.cos(ang), 0.92 * math.sin(ang), ZD[0] + 0.3))
        out = Vector((math.cos(ang), math.sin(ang), 0))
        box((0.22, 0.56, 0.12), frame(p, out), GUN, 0.01)
        for j in range(3):
            box((0.14, 0.02, 0.01), frame(p - out * 0.061 + Vector((0, 0, -0.15 + 0.15 * j)), out), HOLO, 0.0)

    def anim_a(t):  # the crystal breathes and turns, the bands chase round the vat, the crown dims with it
        set_glow(cry_m, wave(t, 2, 0.6, 2.4))
        crystal.rotation_euler = (0, 0, 2 * math.pi * t)
        for i, m in enumerate(lo):
            set_glow(m, wave(t, 2, 0.4, 4.5, -i / 6))
        for i, m in enumerate(hi):
            set_glow(m, wave(t, 2, 0.4, 4.5, i / 6))
        for m in crown:
            set_glow(m, wave(t, 2, 1.0, 3.5))
    ANIM.append(anim_a)

elif INT == "B":
    oct_prism(AD[0] - 0.05, ZD[0] - 0.02, ZD[0] + 0.02, engraved("rings"), 0.005)
    cyl(0.4, 0.1, at(0, 0, ZD[0] + 0.07), GUN, 8, 0.01)
    base_ring = glow("anneau_socle", (0.1, 0.85, 1.0), 3)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.32, minor_radius=0.014, location=(0, 0, ZD[0] + 0.125))
    finish(bpy.context.object, base_ring, 0, True)
    cz = ZD[0] + 0.7
    cry_m = glow("cristal", (0.45, 0.9, 1.0), 2.5)
    crystal = rock(0.13, (0, 0, cz), cry_m)
    crystal.scale = (0.85, 0.85, 1.9)
    rings = []
    for k, (rad, m_n) in enumerate(((0.42, "orbite0"), (0.34, "orbite1"), (0.27, "orbite2"))):
        bpy.ops.mesh.primitive_torus_add(major_radius=rad, minor_radius=0.014, location=(0, 0, cz))
        o = bpy.context.object
        m = glow(m_n, (0.1, 0.85, 1.0), 3.5)
        finish(o, m, 0, True)
        o.rotation_mode = "XYZ"
        rings.append((o, m))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.2, minor_radius=0.018, location=(0, 0, ZD[2] - 0.12))
    finish(bpy.context.object, HOLO, 0, True)
    screens = consoles([theta(0) - math.radians(60), theta(0) + math.radians(60)])

    # halo: a soft glowing sheath round each ring (emissive volume, fading to nothing at its rim) and a faint haze
    # filling the dome, lit by a light in the crystal; all breathe together, slowly
    def halo_vol(name, strength, density=0.0):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        N, L = m.node_tree.nodes, m.node_tree.links
        N.remove(N["Principled BSDF"])
        v = N.new("ShaderNodeVolumePrincipled")
        v.inputs["Color"].default_value = (0.3, 0.85, 1.0, 1)
        v.inputs["Emission Color"].default_value = (0.1, 0.8, 1.0, 1)
        v.inputs["Emission Strength"].default_value = strength
        if density:  # the haze: densest at the crystal, nothing at its edge (no hard rim)
            g = N.new("ShaderNodeTexGradient")
            g.gradient_type = "SPHERICAL"
            co = N.new("ShaderNodeTexCoord")
            L.new(co.outputs["Object"], g.inputs["Vector"])
            mul = N.new("ShaderNodeMath")
            mul.operation = "MULTIPLY"
            mul.inputs[1].default_value = density
            L.new(g.outputs["Fac"], mul.inputs[0])
            L.new(mul.outputs[0], v.inputs["Density"])
            L.new(mul.outputs[0], v.inputs["Emission Strength"])
        else:
            v.inputs["Density"].default_value = 0.0
        L.new(v.outputs[0], N["Material Output"].inputs["Volume"])
        return m, v

    sheaths = []
    for k, ((o, _), rad) in enumerate(zip(rings, (0.42, 0.34, 0.27))):
        bpy.ops.mesh.primitive_torus_add(major_radius=rad, minor_radius=0.06,
                                         location=(0, 0, cz), major_segments=64, minor_segments=16)
        h = bpy.context.object
        hm, hv = halo_vol(f"halo{k}", 1.5)
        h.data.materials.append(hm)
        h.parent = o
        h.location = (0, 0, 0)
        sheaths.append(hv)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1.0, location=(0, 0, cz), segments=32, ring_count=16)
    bpy.context.object.scale = (0.8, 0.8, 0.8)  # unit object coords: the gradient reaches 0 at the surface
    haze_m, haze = halo_vol("brume_dome", 0.0, density=1.0)
    bpy.context.object.data.materials.append(haze_m)
    bpy.ops.object.light_add(type="POINT", location=(0, 0, cz))
    core = bpy.context.object.data
    core.color, core.shadow_soft_size = (0.3, 0.9, 1.0), 0.1

    def anim_b(t):  # gyroscope: each ring turns on its own tilted axis; the light swells and ebbs slowly, once a loop
        (o0, _), (o1, _), (o2, _) = rings
        o0.rotation_euler = (2 * math.pi * t, math.radians(20), 0)
        o1.rotation_euler = (0, -2 * math.pi * t, math.radians(35))
        o2.rotation_euler = (math.radians(60), 2 * math.pi * t, 0)
        crystal.rotation_euler = (0, 0, -2 * math.pi * t)
        p = wave(t, 1, 0.0, 1.0)  # one slow breath per loop
        set_glow(cry_m, 0.8 + 2.6 * p)
        core.energy = 15 + 75 * p
        haze.inputs["Density"].links[0].from_node.inputs[1].default_value = 0.4 + 1.0 * p
        for i, (_, m) in enumerate(rings):  # each ring a third of a breath behind the one inside it
            q = wave(t, 1, 0.0, 1.0, -i / 6)
            set_glow(m, 1.5 + 4.0 * q)
            sheaths[i].inputs["Emission Strength"].default_value = 0.4 + 2.2 * q
        set_glow(base_ring, 1.0 + 3.0 * p)
    ANIM.append(anim_b)

    # research props round the floor (chunky, to read at game size): an alembic boiling cyan, a cabinet of dials
    # under a coil, a rack of test tubes by a centrifuge
    import bmesh
    rnd = random.Random(7)

    def spot(deg, r):
        a = math.radians(deg)
        return Vector((r * math.cos(a), r * math.sin(a), ZD[0] + 0.02)), -Vector((math.cos(a), math.sin(a), 0))

    def sphere(r, loc, mat, cut=None, seg=32):
        """A sphere; cut: keep only what lies below that height above its centre (a liquid's flat surface)."""
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=seg, ring_count=seg // 2)
        o = bpy.context.object
        if cut is not None:
            bm = bmesh.new()
            bm.from_mesh(o.data)
            res = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, cut),
                                         plane_no=(0, 0, 1), clear_outer=True)
            bmesh.ops.contextual_create(bm, geom=[e for e in res["geom_cut"] if isinstance(e, bmesh.types.BMEdge)])
            bm.to_mesh(o.data)
            bm.free()
        return finish(o, mat, 0, True)

    def tube(points, r, mat):
        """A pipe along a polyline (a curve with a round bevel)."""
        cu = bpy.data.curves.new("tube", "CURVE")
        cu.dimensions, cu.bevel_depth, cu.bevel_resolution = "3D", r, 4
        sp = cu.splines.new("POLY")
        sp.points.add(len(points) - 1)
        for q, pt in zip(sp.points, points):
            q.co = (*pt, 1)
        o = bpy.data.objects.new("tube", cu)
        bpy.context.collection.objects.link(o)
        o.data.materials.append(mat)
        return o

    G = 1.35  # each prop built at a natural size, then grown about its spot so it reads at game size

    def grow(before, p):
        for o in set(bpy.data.objects) - before:
            o.location = p + (o.location - p) * G
            o.scale = o.scale * G

    bub_m = plain("bulle_matiere", (0.75, 1.0, 1.0), glow=0.5, rough=0.15)  # small beads of matter, not lights
    LAB = plain("liquide_labo", (0.02, 0.75, 0.9), glow=1.3, rough=0.1)  # a bright cyan (the vat's dark one reads grey here)
    _n, _l = LAB.node_tree.nodes, LAB.node_tree.links  # partly see-through, so the beads rising in it show
    _tr, _mx = _n.new("ShaderNodeBsdfTransparent"), _n.new("ShaderNodeMixShader")
    _tr.inputs["Color"].default_value = (0.3, 0.95, 1.0, 1)
    _mx.inputs[0].default_value = 0.55
    _l.new(_tr.outputs[0], _mx.inputs[1])
    _l.new(_n["Principled BSDF"].outputs[0], _mx.inputs[2])
    _l.new(_mx.outputs[0], _n["Material Output"].inputs["Surface"])
    cam_dir = Vector((math.cos(math.radians(-62)), math.sin(math.radians(-62)), 0))
    heat = plain("resistance", (1.0, 0.25, 0.03), glow=3)

    # the alembic: a big round flask on a ring stand over a glowing coil, a swan neck to a small receiver flask
    p, inn = spot(-100, 0.66)
    pa, seen = p, set(bpy.data.objects)
    side = inn.cross(Vector((0, 0, 1)))
    box((0.42, 0.06, 0.24), frame(p + Vector((0, 0, 0.03)), Vector((0, 0, 1)), inn), GUN, 0.01)  # bench slab
    fc = p + side * 0.08 + Vector((0, 0, 0.27))
    for k in range(3):  # the stand's legs
        a = 2 * math.pi * k / 3
        foot = p + side * 0.08 + Vector((0.12 * math.cos(a), 0.12 * math.sin(a), 0.06))
        tube([foot, fc + Vector((0.09 * math.cos(a), 0.09 * math.sin(a), -0.08))], 0.009, GUN)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.1, minor_radius=0.01, location=fc + Vector((0, 0, -0.08)))
    finish(bpy.context.object, GUN, 0, True)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.05, minor_radius=0.012, location=fc + Vector((0, 0, -0.17)))
    finish(bpy.context.object, heat, 0, True)  # the heating coil under it
    FR = 0.14
    sphere(FR, fc, GLASS)
    liq = sphere(FR - 0.01, fc, LAB, cut=0.05)
    cyl(0.035, 0.2, at(*(fc + Vector((0, 0, FR + 0.08)))), GLASS, 24, 0.0)  # its neck
    top = fc + Vector((0, 0, FR + 0.19))
    rec = p - side * 0.14 + Vector((0, 0, 0.14))  # the receiver, on the bench
    neck = [top, top + Vector((0, 0, 0.05)), top + Vector((0, 0, 0.07)) - side * 0.06,
            rec + Vector((0, 0, 0.19)) + side * 0.03, rec + Vector((0, 0, 0.09))]
    tube(neck, 0.013, GLASS)
    tube(neck, 0.006, LAB)  # a thread of distillate in the swan neck
    sphere(0.075, rec, GLASS)
    sphere(0.068, rec, LAB, cut=0.0)
    bubbles = []  # (object, start, phase, speed, radius, flask centre, flask radius, surface height)
    for i in range(16):
        big = i < 12
        c, R, surf = (fc, FR - 0.02, 0.05) if big else (rec, 0.06, 0.0)
        b = sphere(1.0, c, bub_m, seg=10)
        ang, rr = rnd.uniform(0, 2 * math.pi), rnd.uniform(0, 0.6)
        bubbles.append((b, Vector((rr * R * math.cos(ang), rr * R * math.sin(ang), 0)), rnd.random(),
                        rnd.choice((3, 4, 5)) if big else 2, rnd.uniform(0.013, 0.022) if big else 0.01, c, R, surf))

    grow(seen, pa)

    # the cabinet: a tall box of dials and lamps, a coil on top, cables down to the floor
    p, inn = spot(15, 0.74)
    inn = (inn + cam_dir).normalized()  # its dials turned half towards the viewer
    seen = set(bpy.data.objects)
    box((0.26, 0.5, 0.2), frame(p + Vector((0, 0, 0.25)), inn), GUN, 0.012)
    face = p + inn * 0.101
    lamps = []
    for j in range(4):
        lm = glow(f"voyant_labo{j}", (1.0, 0.3, 0.05) if j % 2 else (0.1, 0.85, 1.0), 3)
        box((0.035, 0.035, 0.012), frame(face + Vector((0, 0, 0.36)) +
                                         inn.cross(Vector((0, 0, 1))) * (j - 1.5) * 0.05, inn), lm, 0.0)
        lamps.append(lm)
    for j in range(2):  # two round gauges
        g = face + Vector((0, 0, 0.2)) + inn.cross(Vector((0, 0, 1))) * (j - 0.5) * 0.11
        cyl(0.04, 0.012, frame(g, inn), DOOR, 24, 0.003)
        box((0.004, 0.03, 0.004), frame(g + inn * 0.008 + Vector((0, 0, 0.01)), inn), ORANGE, 0.0)
    cz2 = p + Vector((0, 0, 0.5))
    cyl(0.05, 0.16, at(*(cz2 + Vector((0, 0, 0.08)))), PIPE, 16, 0.004)
    coil_m = glow("bobine", (0.1, 0.85, 1.0), 2)
    for k in range(4):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.06, minor_radius=0.009,
                                         location=cz2 + Vector((0, 0, 0.03 + k * 0.035)))
        finish(bpy.context.object, coil_m, 0, True)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.075, minor_radius=0.025, location=cz2 + Vector((0, 0, 0.19)))
    finish(bpy.context.object, GUN, 0, True)
    for k in (-1, 1):
        a0 = p - inn * 0.06 + inn.cross(Vector((0, 0, 1))) * k * 0.1 + Vector((0, 0, 0.3))
        tube([a0, a0 - inn * 0.06, a0 - inn * 0.08 + Vector((0, 0, -0.25)), Vector((a0.x * 0.75, a0.y * 0.75, ZD[0] + 0.035))],
             0.014, PIPE)

    # the rack: four test tubes of cyan by a lidded centrifuge drum, on a low bench
    grow(seen, p)
    p, inn = spot(172, 0.7)
    inn = (inn + cam_dir).normalized()
    seen = set(bpy.data.objects)
    side = inn.cross(Vector((0, 0, 1)))
    box((0.4, 0.14, 0.2), frame(p + Vector((0, 0, 0.07)), Vector((0, 0, 1)), inn), GUN, 0.01)
    box((0.2, 0.03, 0.08), frame(p + side * 0.07 + Vector((0, 0, 0.22)), Vector((0, 0, 1)), inn), PIPE, 0.005)
    tubes = []
    for j in range(4):
        q = p + side * (0.07 + (j - 1.5) * 0.045) + Vector((0, 0, 0.14))
        cyl(0.017, 0.2, at(*(q + Vector((0, 0, 0.1)))), GLASS, 16, 0.0)
        tm = glow(f"eprouvette{j}", (0.05, 0.85, 1.0), 2.5)
        cyl(0.013, 0.08 + 0.025 * j, at(*(q + Vector((0, 0, 0.005 + (0.08 + 0.025 * j) / 2)))), tm, 16, 0.0)
        tubes.append(tm)
    drum = p - side * 0.11 + Vector((0, 0, 0.14))
    cyl(0.085, 0.14, at(*(drum + Vector((0, 0, 0.07)))), DOOR, 24, 0.01)
    lid = cyl(0.07, 0.025, at(*(drum + Vector((0, 0, 0.155)))), BLUEP, 6, 0.004)
    bpy.context.view_layer.objects.active = lid
    bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY")  # spin about its own axis
    lid.rotation_mode = "XYZ"
    grow(seen, p)

    def anim_lab(t):  # the alembic boils: beads rise and swell, the surface shivers; lamps and tubes blink slowly
        for b, st, ph, k, r, c, R, surf in bubbles:
            u = (k * t + ph) % 1.0
            zb = -R * 0.85 + (surf + 0.012 + R * 0.85) * u  # the last of the rise breaks the surface
            wob = Vector((0.006 * math.sin(2 * math.pi * (3 * u + ph)), 0.006 * math.cos(2 * math.pi * (2 * u + ph)), 0))
            lim = math.sqrt(max(R * R - zb * zb, 0.0)) * 0.9 / max(st.length, 1e-6) if st.length else 1.0
            b.location = pa + (c + st * min(1.0, lim) + wob + Vector((0, 0, zb)) - pa) * G
            sc_ = G * r * (0.6 + 0.6 * u) * (1.0 if u < 0.93 else (1 - u) / 0.07)  # bursts at the surface
            b.scale = (sc_, sc_, sc_)
        liq.scale = (G, G, G + 0.04 * math.sin(2 * math.pi * 8 * t))
        for j, m in enumerate(lamps):
            set_glow(m, 0.5 + 4 * (wave(t, 2, 0, 1, j / 4) > 0.5))
        for j, m in enumerate(tubes):
            set_glow(m, wave(t, 1, 0.8, 2.6, j / 4))
        lid.rotation_euler = (0, 0, 2 * math.pi * 2 * t)
        set_glow(heat, wave(t, 1, 2.0, 4.0))
    ANIM.append(anim_lab)
    anim_lab(0.5)
    anim_b(0.5)  # the still: at the top of the breath

elif INT == "C":
    oct_prism(AD[0] - 0.05, ZD[0] - 0.02, ZD[0] + 0.02, engraved("grid"), 0.005)
    cyl(0.36, 0.14, at(0, 0, ZD[0] + 0.09), GUN, 8, 0.01)
    cyl(0.24, 0.9, at(0, 0, ZD[0] + 0.63), holo_tube(), 32, 0.0)
    for z, r in ((ZD[0] + 0.165, 0.3), (ZD[0] + 0.2, 0.245), (ZD[0] + 1.07, 0.245)):  # lit rings, not lit discs
        bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=0.014, location=(0, 0, z))
        finish(bpy.context.object, HOLO, 0, True)
    cry_m = glow("cristal", (0.45, 0.9, 1.0), 2.2)
    crystal = rock(0.09, (0, 0, ZD[0] + 0.66), cry_m)
    crystal.scale = (1.0, 0.8, 1.4)
    scan_m = glow("balayage", (0.4, 0.95, 1.0), 6)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.255, minor_radius=0.012, location=(0, 0, ZD[0] + 0.3))
    scan = bpy.context.object
    finish(scan, scan_m, 0, True)
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.235, depth=0.006, location=(0, 0, ZD[0] + 0.3))
    sheet = bpy.context.object
    finish(sheet, holo_tube(), 0, True)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.24, minor_radius=0.018, location=(0, 0, ZD[2] - 0.12))
    finish(bpy.context.object, HOLO, 0, True)
    screens = consoles([theta(0) + d for d in map(math.radians, (-60, 60, -125, 125))])

    def anim_c(t):  # the scan sweeps up then down the column; each screen flickers in turn as it passes
        z = ZD[0] + 0.25 + 0.78 * (0.5 - 0.5 * math.cos(2 * math.pi * t))
        scan.location.z = sheet.location.z = z
        crystal.rotation_euler = (0, 0, 2 * math.pi * t)
        near = math.exp(-((z - (ZD[0] + 0.66)) / 0.08) ** 2)
        set_glow(cry_m, 0.8 + 2.4 * near)
        for i, m in enumerate(screens):
            set_glow(m, 2.5 + 3.0 * (0.5 + 0.5 * math.sin(2 * math.pi * (4 * t + i * 0.37))) ** 6)
    ANIM.append(anim_c)
    anim_c(0.25)

bpy.ops.object.light_add(type="POINT", location=(0.55, -0.3, ZD[1] - 0.1))
bpy.context.object.data.energy, bpy.context.object.data.color = 30, (0.3, 0.9, 1.0)
bpy.context.object.data.shadow_soft_size = 0.05
bpy.context.object.data.use_soft_falloff = False


if GAME and "list" in args[2:]:
    from collections import Counter
    print("MATS", Counter(m.name for o in bpy.data.objects if o.type == "MESH" for m in o.data.materials))
    sys.exit(0)

if GAME:
    # The game's model (public/models/centrerecherche-meshy.glb, then tools/meshy/compress.sh), as the Assimilateur's
    # (z_assimilateur.py game=, whose join, flat, bake and export it borrows): 2.8 across like its Z neighbours, the
    # ground at its origin, its front (Blender -Y) to glTF +Z. The body baked into one texture with a normal map and
    # an emission map (the floor's engraved cyan lines); its blue plates take the team colour. Apart, for the game to
    # bring alive (render/unitfx.ts centreFx; render/life.ts floaters for spin_*): the three gyroscope rings spin_0..2,
    # each flat in its own XZ plane with its halo (centre_halo), the cyan glows (centre_glow), the orange lamps, the
    # alembic's liquid, the dome's glass and the lab glass. The haze, the rings' volume halo and the bubbles are left out.
    os.makedirs(GAME, exist_ok=True)
    _fn = _src[_src.index("def join(objs, name):"):_src.index("\nif GAME:")]
    _fn = _fn.replace('f"assimilateur-{name}.png"', 'f"centrerecherche-{name}.png"').replace('f"assim_{name}"', 'f"centre_{name}"')
    # and an emission bake: the floor's glowing lines, which a diffuse bake drops
    _fn = _fn.replace('    nrm = target("normale", True)\n', '    emi = target("emission", False)\n    bpy.ops.object.bake(type="EMIT")\n    nrm = target("normale", True)\n')
    _fn = _fn.replace('    tn = nt.nodes.new("ShaderNodeTexImage")\n', '    te = nt.nodes.new("ShaderNodeTexImage")\n    te.image = emi\n    nt.links.new(te.outputs["Color"], b.inputs["Emission Color"])\n    b.inputs["Emission Strength"].default_value = 1.0\n    tn = nt.nodes.new("ShaderNodeTexImage")\n')
    _fn = _fn.replace('for img, name in ((col, "couleur"), (nrm, "normale")):', 'for img, name in ((col, "couleur"), (emi, "emission"), (nrm, "normale")):')
    assert "EMIT" in _fn and "te.image" in _fn and "emi, " in _fn
    BAKE = 2048
    exec(_fn)
    for o in list(bpy.data.objects):  # lights, cutters, the haze, the volume haloes, the bubbles
        mats = [m.name for m in o.data.materials] if o.type in ("MESH", "CURVE") else []
        if o.type not in ("MESH", "CURVE") or o.hide_render or any(n.startswith(("brume", "halo", "bulle")) for n in mats):
            if o.type == "MESH" and not o.data.materials and not o.hide_render:  # the rivets
                o.data.materials.append(GUN)
                continue
            bpy.data.objects.remove(o, do_unlink=True)
    meshes = [o for o in bpy.data.objects if o.type in ("MESH", "CURVE")]
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    k = 2.8 / max(max(p.x for p in pts) - min(p.x for p in pts), max(p.y for p in pts) - min(p.y for p in pts))
    print("scale", round(k, 4), "height", round(max(p.z for p in pts) * k, 3))
    for o in meshes:  # brought to the game's size about the ground's centre
        if o.parent is None:
            o.matrix_world = Matrix.Scale(k, 4) @ o.matrix_world
    bpy.context.view_layer.update()
    cyan = flat("centre_glow", (0.1, 0.85, 1.0), 3.0)
    orange = flat("voyant", (1.0, 0.3, 0.05), 3.0)
    liquid = flat("centre_liquide", (0.02, 0.75, 0.9), 1.6, 0.0, 0.15)
    dome = flat("centre_verre", (0.5, 0.88, 0.94), 0, 0, 0.06)
    lab = flat("verre_labo", (0.7, 0.95, 1.0), 0, 0, 0.06)
    for m, a in ((dome, 0.22), (lab, 0.18)):
        m.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = a
        m.surface_render_method = "BLENDED"
    halo = flat("centre_halo", (0.1, 0.85, 1.0), 2.0, 0, 0.5)
    halo.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.3
    halo.surface_render_method = "BLENDED"

    def kind(o):
        n = o.data.materials[0].name if o.data.materials else ""
        if o.data.materials and o.data.materials[0] == GLASSC:
            return dome
        if o.data.materials and o.data.materials[0] == GLASS:
            return lab
        if n.startswith("liquide_labo"):
            return liquid
        if n.startswith(("voyant", "resistance")):
            p = o.data.materials[0].node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value
            return orange if p[0] > p[2] else cyan
        if n.startswith(("cristal", "anneau_socle", "holo", "ecran", "bobine", "eprouvette")):
            return cyan
        return None
    # the rings, each its own node turning about its centre (life.ts floaters spins spin_*), at rest flat
    spins = []
    for i, (o, _) in enumerate(rings):
        o.rotation_euler = (0, 0, 0)
        bpy.context.view_layer.update()
        c = o.matrix_world.translation.copy()
        g = join([o], f"spin_{i}")
        g.data.materials.clear()
        g.data.materials.append(cyan)
        g.data.transform(Matrix.Translation(-c))
        g.location = c
        rad = (0.42, 0.34, 0.27)[i] * k
        bpy.ops.mesh.primitive_torus_add(major_radius=rad, minor_radius=0.045 * k, major_segments=48, minor_segments=10,
                                         location=c)
        h = bpy.context.object
        h.name = f"halo_{i}"
        h.data.materials.append(halo)
        h.data.transform(Matrix.Translation(Vector()))  # its origin at the ring's centre already
        h.parent = g
        h.matrix_parent_inverse = g.matrix_world.inverted()
        spins += [g, h]
    meshes = [o for o in bpy.data.objects if o.type in ("MESH", "CURVE") and o not in spins]
    parts = []
    kinds = {o.name: kind(o) for o in meshes}  # before any join removes them
    groups = {m: [o for o in meshes if kinds[o.name] == m] for m in (cyan, orange, liquid, dome, lab)}
    rest = [o for o in meshes if kinds[o.name] is None]
    for m, group in groups.items():
        if group:
            g = join(group, m.name)
            g.data.materials.clear()
            g.data.materials.append(m)
            parts.append(g)
    body = join(rest, "corps")
    bpy.ops.object.mode_set(mode="EDIT")  # below the ground: nothing seen
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.bisect(plane_co=(0, 0, 0), plane_no=(0, 0, 1), clear_inner=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    print("triangles before", tris(body), "+", sum(tris(p) for p in parts))
    if tris(body) > 24000:
        d = body.modifiers.new("dec", "DECIMATE")
        d.ratio = 24000 / tris(body)
        bpy.ops.object.modifier_apply(modifier="dec")
    print("triangles after", tris(body))
    for i, m in enumerate(body.data.materials):  # an empty slot (a pipe's curve) baked as the gunmetal
        if m is None:
            body.data.materials[i] = GUN
    bake_body(body)
    export([body] + parts + spins, os.path.join(GAME, "centrerecherche-meshy.glb"))
    sys.exit(0)

# ---------------------------------------------------------------- render
sc = bpy.context.scene
sc.render.engine = "CYCLES"
sc.cycles.samples, sc.cycles.use_denoising = (64 if QUICK else 128), True
sc.cycles.transmission_bounces, sc.cycles.max_bounces = 12, 12
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    sc.cycles.device = "GPU"
except Exception:
    pass
sc.render.resolution_x = sc.render.resolution_y = 1000
sc.view_settings.view_transform = "Standard"
sc.view_settings.exposure = -0.2
w = bpy.data.worlds.new("w")
w.use_nodes = True
w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.55, 0.45, 0.33, 1)
w.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.5
sc.world = w
bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
finish(bpy.context.object, plain("sol", (0.5, 0.38, 0.25), rough=0.9))
bpy.ops.object.light_add(type="SUN", rotation=(math.radians(40), 0, math.radians(-35)))
bpy.context.object.data.energy, bpy.context.object.data.angle = 3.0, math.radians(8)
bpy.ops.object.light_add(type="AREA", location=(-5, -6, 6))
bpy.context.object.data.energy, bpy.context.object.data.size = 400, 6
bpy.context.object.rotation_euler = (Vector((5, 6, -5))).to_track_quat("-Z", "Y").to_euler()


def shoot(name, azimuth, elevation, dist=8, lens=60, at_z=1.2, ortho=False):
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
    cam.data.type = "ORTHO" if ortho else "PERSP"
    cam.data.ortho_scale = 3.4
    sc.camera = cam
    sc.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)


if "anim" in args[2:]:  # the glow's loop: 48 frames (4 s at 12 fps) on the dome, small and quick
    sc.render.resolution_x = sc.render.resolution_y = 640
    sc.cycles.samples = 40
    n = 96 if INT == "B" else 48  # B breathes slowly: an 8 s loop
    for i in range(n):
        for f in ANIM:
            f(i / n)
        shoot(f"anim/f{i:03d}", -62, 30, dist=6.0, lens=70, at_z=1.7)
    raise SystemExit
shoot("trois-quarts", -62, 35, dist=14, lens=100)
if "dome" in args[2:]:
    shoot("dome", -62, 30, dist=6.0, lens=70, at_z=1.7)
    shoot("dome-haut", -62, 55, dist=6.0, lens=70, at_z=1.5)
else:
    shoot("gros-plan", -75, 25, dist=5.5, lens=70, at_z=0.8)
if not QUICK:
    shoot("face", -90, 0, ortho=True)
    shoot("profil", 180, 0, ortho=True)
if "blend" in args[2:]:  # for a side-by-side with the Assimilateur (z_duo.py)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "centre.blend"))
