"""Shared kit for the Z models built by hand in Blender (backlog 170, 19/12: « on va tout refaire dans Blender, comme pour
l'assimilateur »). A model script sets MODEL (its game type) and BUDGET (triangles), runs this file, builds its parts
at game size (metres = tiles, ground at z 0, front towards -Y), then calls done().

From z_assimilateur.py: its tileable steel and rust materials (STEEL, PLATE, BLOCK, PIPE), its blue team-colour glass
(BLUE), cyan and orange lights (CYAN, ORANGE), its shape helpers (box, cyl, frame, at, rivet...) and its game export
(join, bake into one texture with a normal map, export).

Usage: Blender -b --factory-startup -P tools/blender/z_<model>.py -- <texture dir> <out dir> [game=<dir>]
Without game=: saves <out dir>/<model>.blend, the editable source (tools/blender/z_views.py draws its views).
With game=<dir>: writes <dir>/<model>-meshy.glb, its body baked (2048 px; colour and normal maps also saved as png),
its cyan and orange lights apart as plain glowing materials. Then tools/meshy/compress.sh and tools/hd/build.py.
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

_src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_assimilateur.py")).read()
exec(_src[_src.index("args = sys.argv"):_src.index("# ---------------------------------------------------------------- dome geometry")])
GAME = next((a[5:] for a in args[2:] if a.startswith("game=")), None)
LOW = "low=1" in args  # with game=: only the shape its cut starts from, unpainted, in <dir>/low/ (a model that draws its hull lean: z_cut.sh)
BAKE = next((int(a[5:]) for a in args[2:] if a.startswith("bake=")), 2048)
_fn = _src[_src.index("def join(objs, name):"):_src.index("\nif GAME:")]
_fn = _fn.replace('f"assimilateur-{name}.png"', 'f"{MODEL}-{name}.png"').replace('f"assim_{name}"', 'f"{MODEL}_{name}"')
assert "{MODEL}-{name}" in _fn
exec(_fn)
CYAN.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 0.9  # teal on the boards, not white
DARK = surface("acier_sombre", (0.45, 0.45, 0.5), rust=0.15, metal=0.55, rough=0.5, scale=4.0)


def weathered(name, paint, streak, grain=0.14, wear=0.5, metal=0.35, rough=0.6, gscale=3.5):
    """Painted steel weathered for real, in place of the rust mottle (the user 19/12: « ne pas conserver la rouille
    tachetée, trouver quelque chose de plus réaliste »): an even paint with a fine grain, thin rust streaks running
    down from the top (noise stretched upright), grime rising from the ground, bare steel on worn edges."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    p = N["Principled BSDF"]
    co = N.new("ShaderNodeTexCoord")
    grainN, streakN = N.new("ShaderNodeTexNoise"), N.new("ShaderNodeTexNoise")
    grainN.inputs["Scale"].default_value, grainN.inputs["Detail"].default_value = gscale, 6
    L.new(co.outputs["Object"], grainN.inputs["Vector"])
    mp = N.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (5.0, 5.0, 0.6)           # long upright streaks
    L.new(co.outputs["Object"], mp.inputs["Vector"])
    streakN.inputs["Scale"].default_value, streakN.inputs["Detail"].default_value = 3.0, 3
    L.new(mp.outputs["Vector"], streakN.inputs["Vector"])
    sr = N.new("ShaderNodeMapRange")                                # only the strongest streaks show, thin
    sr.inputs["From Min"].default_value, sr.inputs["From Max"].default_value = 0.6, 0.78
    L.new(streakN.outputs["Fac"], sr.inputs["Value"])
    gr = N.new("ShaderNodeMapRange")
    gr.inputs["To Min"].default_value, gr.inputs["To Max"].default_value = 1.0 - grain, 1.0 + grain
    L.new(grainN.outputs["Fac"], gr.inputs["Value"])
    c1 = N.new("ShaderNodeMix"); c1.data_type = "RGBA"
    L.new(sr.outputs["Result"], c1.inputs["Factor"])
    c1.inputs[6].default_value, c1.inputs[7].default_value = (*paint, 1), (*streak, 1)
    c2 = N.new("ShaderNodeMix"); c2.data_type, c2.blend_type = "RGBA", "MULTIPLY"
    c2.inputs["Factor"].default_value = 1.0
    L.new(c1.outputs[2], c2.inputs[6])
    comb = N.new("ShaderNodeCombineColor")
    for k in ("Red", "Green", "Blue"):
        L.new(gr.outputs["Result"], comb.inputs[k])
    L.new(comb.outputs["Color"], c2.inputs[7])
    xyz = N.new("ShaderNodeSeparateXYZ")                            # grime from the ground up
    L.new(co.outputs["Object"], xyz.inputs["Vector"])
    gz = N.new("ShaderNodeMapRange")
    gz.inputs["From Min"].default_value, gz.inputs["From Max"].default_value = 0.0, 0.35
    gz.inputs["To Min"].default_value, gz.inputs["To Max"].default_value = 0.6, 1.0
    L.new(xyz.outputs["Z"], gz.inputs["Value"])
    c3 = N.new("ShaderNodeMix"); c3.data_type, c3.blend_type = "RGBA", "MULTIPLY"
    c3.inputs["Factor"].default_value = 1.0
    L.new(c2.outputs[2], c3.inputs[6])
    comb2 = N.new("ShaderNodeCombineColor")
    for k in ("Red", "Green", "Blue"):
        L.new(gz.outputs["Result"], comb2.inputs[k])
    L.new(comb2.outputs["Color"], c3.inputs[7])
    bev, geo, dot = N.new("ShaderNodeBevel"), N.new("ShaderNodeNewGeometry"), N.new("ShaderNodeVectorMath")
    bev.inputs["Radius"].default_value = 0.012
    dot.operation = "DOT_PRODUCT"
    L.new(bev.outputs["Normal"], dot.inputs[0])
    L.new(geo.outputs["Normal"], dot.inputs[1])
    ed = N.new("ShaderNodeMapRange")
    ed.inputs["From Min"].default_value, ed.inputs["From Max"].default_value = 0.97, 0.995
    ed.inputs["To Min"].default_value, ed.inputs["To Max"].default_value = wear, 0.0
    L.new(dot.outputs["Value"], ed.inputs["Value"])
    c4 = N.new("ShaderNodeMix"); c4.data_type = "RGBA"
    L.new(ed.outputs["Result"], c4.inputs["Factor"])
    L.new(c3.outputs[2], c4.inputs[6])
    c4.inputs[7].default_value = (0.3, 0.29, 0.28, 1)
    L.new(c4.outputs[2], p.inputs["Base Color"])
    L.new(bev.outputs["Normal"], p.inputs["Normal"])
    p.inputs["Metallic"].default_value, p.inputs["Roughness"].default_value = metal, rough
    return m


def plates(m, scale=5.0, lo=0.7, hi=1.2):
    """Tint m plate by plate: a Voronoi cell's random colour scales its base colour, so the dome reads as patched plates."""
    N, L = m.node_tree.nodes, m.node_tree.links
    p = N["Principled BSDF"]
    src = p.inputs["Base Color"].links[0].from_socket
    vo, co, mr = N.new("ShaderNodeTexVoronoi"), N.new("ShaderNodeTexCoord"), N.new("ShaderNodeMapRange")
    vo.inputs["Scale"].default_value = scale
    L.new(co.outputs["Object"], vo.inputs["Vector"])
    mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = lo, hi
    bw = N.new("ShaderNodeRGBToBW")
    L.new(vo.outputs["Color"], bw.inputs["Color"])
    L.new(bw.outputs["Val"], mr.inputs["Value"])
    mx = N.new("ShaderNodeMix"); mx.data_type, mx.blend_type = "RGBA", "MULTIPLY"
    mx.inputs["Factor"].default_value = 1.0
    L.new(src, mx.inputs[6])
    comb = N.new("ShaderNodeCombineColor")
    for k in ("Red", "Green", "Blue"):
        L.new(mr.outputs["Result"], comb.inputs[k])
    L.new(comb.outputs["Color"], mx.inputs[7])
    L.new(mx.outputs[2], p.inputs["Base Color"])



def rod(p, q, r, mat, verts=12, bevel=0.004, r2=None):
    """A cylinder from p to q (a cone to radius r2 at q)."""
    p, q = Vector(p), Vector(q)
    d = q - p
    return cyl(r, d.length, frame((p + q) / 2, d), mat, verts, bevel, True, r2)


def ball(r, loc, mat, seg=24, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=seg, ring_count=max(6, seg // 2))
    o = bpy.context.object
    o.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    return finish(o, mat, 0, True)


def ring(R, r, m, mat, seg=48, scale=(1, 1, 1)):
    """A torus round m's local Z (scaled in its own axes before it is placed)."""
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=seg, minor_segments=10)
    o = bpy.context.object
    o.scale = scale
    return finish(place(o, m), mat, 0, True)


def lathe(profile, mat, seg=32, bevel=0.0, smooth=True, scale=(1, 1), phase=0.0):
    """A solid of revolution round Z through profile [(radius, z), ...], bottom to top, capped."""
    import bmesh
    bm = bmesh.new()
    loops = [[bm.verts.new((r * scale[0] * math.cos(phase + 2 * math.pi * k / seg), r * scale[1] * math.sin(phase + 2 * math.pi * k / seg), z))
              for k in range(seg)] for r, z in profile]
    bm.faces.new(loops[0][::-1])
    bm.faces.new(loops[-1])
    for a, b in zip(loops, loops[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new("lathe")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("lathe", me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    return finish(o, mat, bevel, smooth)


def lathe_y(profile, mat, cz, scale=(1, 1), seg=12, smooth=False, phase=0.0):
    """A body segment lying along Y (front -Y): a lathe through profile [(radius, y), ...], scaled across (X) and
    high (Z), its axis at height cz."""
    o = lathe(profile, mat, seg, 0.0, smooth, scale, phase)
    o.data.transform(Matrix.Translation((0, 0, cz)) @ Matrix.Rotation(-math.pi / 2, 4, "X"))
    return o


def mirror4(fn):
    """fn(sx, sy) at the four diagonal corners."""
    for sx in (-1, 1):
        for sy in (-1, 1):
            fn(sx, sy)





RIVET_DIR = "/Users/keub/Documents/INFORMATIQUE/Xcraft/revues/z/peinture-1912/mistral/"


def riveted(name, img, tint=(1.0, 1.0, 1.0), scale=0.5, metal=0.45, rough=0.55, wear=0.35, bump=0.5, bare=(0.32, 0.3, 0.28)):
    """Real riveted, rusted metal in plates (the user 19/12, after the speckled tries: « du métal riveté rouillé »): a
    tileable photo-painted image of riveted plates (Mistral, mirrored into a seamless tile) box-projected at its true
    size (scale = tiles per metre), times tint; bump from its luminance; bare steel on the edges (the Bevel node's
    normal against the true one); no noise mottling. Occlusion comes from the bake."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    bsdf = N["Principled BSDF"]
    co, mp = N.new("ShaderNodeTexCoord"), N.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (scale, scale, scale)
    L.new(co.outputs["Object"], mp.inputs["Vector"])
    t = N.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(RIVET_DIR + img, check_existing=True)
    t.projection, t.projection_blend = "BOX", 0.2
    L.new(mp.outputs["Vector"], t.inputs["Vector"])
    tinted = N.new("ShaderNodeMix")
    tinted.data_type, tinted.blend_type = "RGBA", "MULTIPLY"
    tinted.inputs["Factor"].default_value = 1.0
    L.new(t.outputs["Color"], tinted.inputs[6])
    tinted.inputs[7].default_value = (*tint, 1)
    bw = N.new("ShaderNodeRGBToBW")
    L.new(t.outputs["Color"], bw.inputs["Color"])
    bp = N.new("ShaderNodeBump")
    bp.inputs["Strength"].default_value, bp.inputs["Distance"].default_value = bump, 0.004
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
    worn.inputs[7].default_value = (*bare, 1)
    L.new(worn.outputs[2], bsdf.inputs["Base Color"])
    L.new(bev.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Metallic"].default_value = metal
    rr = N.new("ShaderNodeMapRange")
    rr.inputs["To Min"].default_value, rr.inputs["To Max"].default_value = rough + 0.2, rough - 0.15
    L.new(bw.outputs["Val"], rr.inputs["Value"])
    L.new(rr.outputs["Result"], bsdf.inputs["Roughness"])
    return m


HULL_IMG, STEEL_PLATES, COPPER_IMG = "tuile-coque-brune-rivetee.png", "tuile-acier-rivete.png", "tuile-cuivre-uni.png"
# the shared materials in riveted plates too, in place of the Assimilateur's speckled ones
DARK = riveted("acier_sombre", STEEL_PLATES, (0.85, 0.85, 0.9), 0.6, metal=0.5)
STEEL = riveted("acier", STEEL_PLATES, (1.5, 1.5, 1.55), 0.8, metal=0.55, rough=0.45)
PLATE = riveted("tole", HULL_IMG, (0.72, 0.6, 0.52), 0.45)
BLOCK = riveted("bloc", HULL_IMG, (0.66, 0.55, 0.48), 0.45)
PIPE = riveted("tuyau", COPPER_IMG, (1.0, 0.95, 0.9), 1.2, metal=0.55, rough=0.45)


def decal(path, w, h, m, circle=False, glow=0.6):
    """A painted image laid flat (a porthole's glass, a screen): a disc or a w x h rectangle at m (facing its local Z),
    UV-mapped to the whole image; baked into the body's colour like any part, lit in the views by a soft emission."""
    import bmesh
    bm = bmesh.new()
    if circle:
        ring_ = [bm.verts.new((w / 2 * math.cos(2 * math.pi * k / 40), w / 2 * math.sin(2 * math.pi * k / 40), 0)) for k in range(40)]
        f = bm.faces.new(ring_)
    else:
        f = bm.faces.new([bm.verts.new((sx * w / 2, sy * h / 2, 0)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    uv = bm.loops.layers.uv.new()
    for lp in f.loops:
        lp[uv].uv = (lp.vert.co.x / w + 0.5, lp.vert.co.y / h + 0.5)
    me = bpy.data.meshes.new("decal")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("decal", me)
    bpy.context.collection.objects.link(o)
    o.matrix_world = m
    name = os.path.basename(path)
    mat = bpy.data.materials.get("decal_" + name)
    if mat is None:
        mat = bpy.data.materials.new("decal_" + name)
        mat.use_nodes = True
        N, L = mat.node_tree.nodes, mat.node_tree.links
        t = N.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(path, check_existing=True)
        b = N["Principled BSDF"]
        L.new(t.outputs["Color"], b.inputs["Base Color"])
        L.new(t.outputs["Color"], b.inputs["Emission Color"])
        b.inputs["Emission Strength"].default_value = glow
        b.inputs["Roughness"].default_value = 0.15
    return finish(o, mat)

def aged(m, stain=0.45, streak=0.4):
    """Life on a surface() material (the user 19/12: « des irrégularités de couleur liées à l'usure, la rouille »): broad
    blotches of fresher orange rust and darker grime, and rust streaks running down (noise stretched along z)."""
    N, L = m.node_tree.nodes, m.node_tree.links
    p = N["Principled BSDF"]
    src = p.inputs["Base Color"].links[0].from_socket
    co = N.new("ShaderNodeTexCoord")

    def noise(scale, stretch, lo, hi):
        mp = N.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (scale, scale, scale * stretch)
        L.new(co.outputs["Object"], mp.inputs["Vector"])
        n = N.new("ShaderNodeTexNoise")
        n.inputs["Detail"].default_value, n.inputs["Roughness"].default_value = 8, 0.6
        L.new(mp.outputs["Vector"], n.inputs["Vector"])
        r = N.new("ShaderNodeMapRange")
        r.inputs["From Min"].default_value, r.inputs["From Max"].default_value = lo, hi
        L.new(n.outputs["Fac"], r.inputs["Value"])
        return r.outputs["Result"]

    def over(fac, rgb, amount, col):
        mx = N.new("ShaderNodeMix")
        mx.data_type = "RGBA"
        k = N.new("ShaderNodeMath")
        k.operation = "MULTIPLY"
        k.inputs[1].default_value = amount
        L.new(fac, k.inputs[0])
        L.new(k.outputs[0], mx.inputs["Factor"])
        L.new(col, mx.inputs[6])
        mx.inputs[7].default_value = (*rgb, 1)
        return mx.outputs[2]

    c = over(noise(1.3, 1.0, 0.5, 0.75), (0.42, 0.16, 0.05), stain, src)        # fresh orange rust blotches
    c = over(noise(2.1, 1.0, 0.55, 0.8), (0.05, 0.035, 0.025), stain, c)        # grime blotches
    c = over(noise(6.0, 0.08, 0.55, 0.8), (0.2, 0.07, 0.02), streak, c)         # streaks running down
    L.new(c, p.inputs["Base Color"])

def paint_halo(body, cyans, gain=1.1, blur=3):
    """A painted halo round every cyan part (the user 19/12, the Centre d'armement): the cyan light the body's
    surface would catch from them alone, baked (world dark, the cyan parts the only emitters), softened and added in
    cyan to its colour texture, so the glow reads painted on the hull even without the game's bloom."""
    import numpy as np
    if not cyans:
        return
    sc = bpy.context.scene
    world = sc.world
    sc.world = None
    em = cyans[0].data.materials[0].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"]
    keep, em.default_value = em.default_value, 200.0
    others = [o for o in bpy.data.objects if o.type == "MESH" and o is not body and o not in cyans and not o.hide_render]
    for o in others:
        o.hide_render = True
    sc.cycles.samples = 96
    m = body.data.materials[0]
    col = next(n.image for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image and n.image.name.endswith("couleur"))
    img = bpy.data.images.new(f"{MODEL}_halo", BAKE, BAKE, is_data=True, float_buffer=True)  # unclamped
    n = m.node_tree.nodes.new("ShaderNodeTexImage")
    n.image = img
    m.node_tree.nodes.active = n
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"})
    m.node_tree.nodes.remove(n)
    em.default_value = keep
    for o in others:
        o.hide_render = False
    sc.world = world
    h = np.array(img.pixels[:], np.float32).reshape(BAKE, BAKE, 4)[..., :3].mean(-1)
    for _ in range(blur):  # soften the bake's noise
        h = sum(np.roll(np.roll(h, a, 0), b, 1) for a in (-1, 0, 1) for b in (-1, 0, 1)) / 9.0
    print("halo raw max", float(h.max()), "p99", float(np.percentile(h, 99)))
    ref = max(float(np.percentile(h, 99.8)), 1e-6)  # the light right by the strips, whatever their total area
    h = (np.clip(h * gain / ref, 0.0, 1.0) ** 3 * 0.8)[..., None]  # steep: tight round the strips, not over whole panels
    c = np.array(col.pixels[:], np.float32).reshape(BAKE, BAKE, 4)
    cy = np.array((0.05, 0.9, 0.85), np.float32)
    c[..., :3] = c[..., :3] * (1 - h * 0.5) + cy * h  # cyan light over the paint, the paint a little under it
    col.pixels[:] = c.ravel()
    resave(col)


def body_colour(body):
    m = body.data.materials[0]
    return next(n.image for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image and n.image.name.endswith("couleur"))


def grade(body, sat=1.0, contrast=1.0, detail=0.0):
    """The baked colour graded (the Pod, the user 19/12: « avive les couleurs », then « trop saturé… on perd toute la
    finesse »): local contrast (detail: the texture less its blur, added back), then saturation and contrast about
    the texture's own mean grey."""
    import numpy as np
    col = body_colour(body)
    c = np.array(col.pixels[:], np.float32).reshape(BAKE, BAKE, 4)
    if detail:
        b = c[..., :3].copy()
        for _ in range(3):  # a wide box blur, ~12 px
            for ax in (0, 1):
                b = sum(np.roll(b, k, ax) for k in range(-4, 5)) / 9.0
        c[..., :3] = c[..., :3] + (c[..., :3] - b) * detail
    c = c.reshape(-1, 4)
    g = c[:, :3].mean(1, keepdims=True)
    c[:, :3] = g + (c[:, :3] - g) * sat
    mid = float(g.mean())
    c[:, :3] = np.clip(mid + (c[:, :3] - mid) * contrast, 0.0, 1.0)
    col.pixels[:] = c.ravel()
    resave(col)


def resave(col):
    """Write a changed baked image over its file, and have the export take it (not the packed copy)."""
    path = bpy.path.abspath(col.filepath_raw)
    col.save(filepath=path)
    if col.packed_file:  # the export takes the packed copy: pack the haloed file in its place
        col.unpack(method="REMOVE")
    col.filepath_raw = path
    col.reload()
    col.pack()


# ---------------------------------------------------------------- shared by the Z units (moved from z_drone.py, 20/12)
import bmesh
X = Vector((1, 0, 0))


def worn(m, edge=0.004, stain=0.35, streak=0.5, k=10.0):
    """Wear sized for a small unit: the bare edge band narrow, aged()'s blotches and rust streaks k times finer."""
    m.node_tree.nodes["Bevel"].inputs["Radius"].default_value = edge
    before = set(m.node_tree.nodes)
    aged(m, stain, streak)
    for n in m.node_tree.nodes:
        if n not in before and n.type == "MAPPING":
            n.inputs["Scale"].default_value = tuple(v * k for v in n.inputs["Scale"].default_value)
    return m


def warm(m, other, share, rust=0.75):
    """The 2D's front view (user 20/12: « une texture plus belle et similaire à celle de la 2D vue de face »): plate
    after plate differs, some swapped for the other riveted tile (cells of plate size, share of them), each a little
    lighter or darker; warm orange rust gathers in the creases (ambient occlusion, kept by the bake)."""
    N, L = m.node_tree.nodes, m.node_tree.links
    t = next(n for n in N if n.type == "TEX_IMAGE")
    mp = next(n for n in N if n.type == "MAPPING")
    tinted = next(l.to_node for l in t.outputs["Color"].links if l.to_node.type == "MIX")
    t2 = N.new("ShaderNodeTexImage")
    t2.image = bpy.data.images.load(RIVET_DIR + other, check_existing=True)
    t2.projection, t2.projection_blend = "BOX", 0.2
    L.new(mp.outputs["Vector"], t2.inputs["Vector"])
    co = N.new("ShaderNodeTexCoord")
    vor = N.new("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 14.0
    L.new(co.outputs["Object"], vor.inputs["Vector"])
    sep = N.new("ShaderNodeSeparateColor")
    L.new(vor.outputs["Color"], sep.inputs["Color"])
    cell = N.new("ShaderNodeMapRange")
    cell.inputs["From Min"].default_value, cell.inputs["From Max"].default_value = share - 0.03, share + 0.03
    cell.inputs["To Min"].default_value, cell.inputs["To Max"].default_value = 1.0, 0.0
    L.new(sep.outputs["Red"], cell.inputs["Value"])
    mix = N.new("ShaderNodeMix"); mix.data_type = "RGBA"
    L.new(cell.outputs["Result"], mix.inputs["Factor"])
    L.new(t.outputs["Color"], mix.inputs[6])
    L.new(t2.outputs["Color"], mix.inputs[7])
    tone = N.new("ShaderNodeMapRange")                              # each plate a little lighter or darker
    tone.inputs["To Min"].default_value, tone.inputs["To Max"].default_value = 0.7, 1.3
    L.new(sep.outputs["Green"], tone.inputs["Value"])
    mul = N.new("ShaderNodeMix"); mul.data_type, mul.blend_type = "RGBA", "MULTIPLY"
    mul.inputs["Factor"].default_value = 1.0
    L.new(mix.outputs[2], mul.inputs[6])
    L.new(tone.outputs["Result"], mul.inputs[7])
    bc = N.new("ShaderNodeBrightContrast")                          # crisper plates: the 2D's contrast
    bc.inputs["Contrast"].default_value = 0.1
    L.new(mul.outputs[2], bc.inputs["Color"])
    L.new(bc.outputs["Color"], tinted.inputs[6])
    bsdf = N["Principled BSDF"]
    bsdf.inputs["Metallic"].default_value = min(bsdf.inputs["Metallic"].default_value, 0.25)   # its colour, not the sky's grey
    bsdf.inputs["Specular IOR Level"].default_value = 0.35
    p = N["Principled BSDF"]
    src = p.inputs["Base Color"].links[0].from_socket
    ao = N.new("ShaderNodeAmbientOcclusion")
    ao.inputs["Distance"].default_value = 0.012
    k = N.new("ShaderNodeMapRange")
    k.inputs["From Min"].default_value, k.inputs["From Max"].default_value = 0.45, 0.95
    k.inputs["To Min"].default_value, k.inputs["To Max"].default_value = rust, 0.0
    L.new(ao.outputs["AO"], k.inputs["Value"])
    rr = N.new("ShaderNodeMix"); rr.data_type = "RGBA"
    L.new(k.outputs["Result"], rr.inputs["Factor"])
    L.new(src, rr.inputs[6])
    rr.inputs[7].default_value = (0.36, 0.16, 0.05, 1)
    L.new(rr.outputs[2], p.inputs["Base Color"])
    return m


def solid(points, mat, bevel=0.003, name="piece"):
    """The convex hull of points (metres): a faceted block."""
    bm = bmesh.new()
    for p in points:
        bm.verts.new(p)
    bmesh.ops.convex_hull(bm, input=bm.verts[:])
    bmesh.ops.dissolve_limit(bm, angle_limit=0.01, verts=bm.verts[:], edges=bm.edges[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return finish(o, mat, bevel)


def shell(rings, mat, name="peau"):
    """One closed skin over rings of points (as many in each, in the same order), its two ends capped."""
    import bmesh
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in r] for r in rings]
    for a, b in zip(vs, vs[1:]):
        for i in range(len(a)):
            j = (i + 1) % len(a)
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(vs[0])
    bm.faces.new(vs[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    return finish(o, mat, 0.0, True)


def turned(sections, x, z, n, close=False):
    """A drum round Y about (x, z), n-sided, its steps real: each section (mat, [(y, r), ...]) a bare strip, no hidden
    face, facing out where y grows (its inside listed back to front). close: its last radius run in to the axis."""
    for mat, prof in sections:
        bm = bmesh.new()
        rs = [[bm.verts.new((x + r * math.cos(2 * math.pi * (k + 0.5) / n), y, z + r * math.sin(2 * math.pi * (k + 0.5) / n)))
               for k in range(n)] for y, r in prof]
        for a, b in zip(rs, rs[1:]):
            for k in range(n):
                j = (k + 1) % n
                bm.faces.new((a[k], b[k], b[j], a[j]))
        if close:
            bm.faces.new(rs[-1])
        me = bpy.data.meshes.new("tambour")
        bm.to_mesh(me)
        bm.free()
        me.materials.append(mat)
        o = bpy.data.objects.new("tambour", me)
        bpy.context.collection.objects.link(o)
        for f in me.polygons:
            f.use_smooth = True
        me.set_sharp_from_angle(angle=0.6)


def blades(x, y, z, r, count, mat):
    """An engine's blades round its hub (their middles at y): thin boxes, or bare quads when LOW."""
    for k in range(count):
        a = 2 * math.pi * k / count
        o = Vector((math.cos(a), 0, math.sin(a)))
        m = frame(Vector((x, y, z)) + o * r * 0.53, o.cross(Vector((0, 1, 0))) * 0.3 + Vector((0, 1, 0)), o)
        if not LOW:
            box((r * 0.2, r * 0.66, 0.006), m, mat, 0.001)
            continue
        me = bpy.data.meshes.new("pale")
        me.from_pydata([m @ Vector((sx * r * 0.1, sy * r * 0.33, 0.0)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [], [(0, 1, 2, 3)])
        me.materials.append(mat)
        bpy.context.collection.objects.link(bpy.data.objects.new("pale", me))


def slab(x0, x1, outline, mat, bevel=0.003):
    """A block from x0 to x1 across, its side outline [(y, z), ...]."""
    return solid([(x, y, z) for x in (x0, x1) for y, z in outline], mat, bevel)


def beam(p, q, w, h, mat, bevel=0.004, side=X):
    """A square bar from p to q, w across (along side) and h deep."""
    p, q = Vector(p), Vector(q)
    return box((w, h, (q - p).length), frame((p + q) / 2, q - p, side.cross(q - p)), mat, bevel)


def repaint(m, img, tint=(1.0, 1.0, 1.0), scale=None):
    """Hand-painted tile in place of the photo ones (user 22/12, choice B: « texture peinte » from each 2D, plain from
    afar, wear only on edges and in hollows): every image of m swapped for img (path from RIVET_DIR), the tint reset.
    Run before calm(), which reads the image's mean."""
    N = m.node_tree.nodes
    im = bpy.data.images.load(RIVET_DIR + img, check_existing=True)
    for t in [n for n in N if n.type == "TEX_IMAGE" and n.image]:
        t.image = im
    for mx in [n for n in N if n.type == "MIX" and n.blend_type == "MULTIPLY" and not n.inputs[7].links]:
        mx.inputs[7].default_value = (*tint, 1)                       # riveted()'s tint (warm() relinks its input)
    if scale:                                                         # tiles per metre: broad painted zones, not specks
        for mp in [n for n in N if n.type == "MAPPING" and any(l.to_node.type == "TEX_IMAGE" for l in n.outputs["Vector"].links)
                   or n.type == "MAPPING" and any(l.to_node.type == "VECT_MATH" for l in n.outputs["Vector"].links)]:
            mp.inputs["Scale"].default_value = (scale, scale, scale)
    return m


def painted_sheen(m, amount, col=(0.3, 0.29, 0.28), scale=1.1):
    """A highlight painted into the colour, not a material effect (user 22/12 on V10, the wing: « peindre le reflet avec
    la texture pour lui donner une apparence un peu moins mate, sans passer par les effets de matériau »): soft broad
    diagonal bands, lighter on the faces turned up, screened over the base colour; it survives the bake."""
    N, L = m.node_tree.nodes, m.node_tree.links
    p = N["Principled BSDF"]
    if p.inputs["Base Color"].links:
        src = p.inputs["Base Color"].links[0].from_socket
    else:
        rgb = N.new("ShaderNodeRGB"); rgb.outputs[0].default_value = p.inputs["Base Color"].default_value
        src = rgb.outputs[0]
    geo, sep = N.new("ShaderNodeNewGeometry"), N.new("ShaderNodeSeparateXYZ")
    L.new(geo.outputs["Normal"], sep.inputs[0])
    up = N.new("ShaderNodeMapRange")
    up.inputs["From Min"].default_value, up.inputs["From Max"].default_value = 0.3, 1.0
    L.new(sep.outputs["Z"], up.inputs["Value"])
    co, wv = N.new("ShaderNodeTexCoord"), N.new("ShaderNodeTexWave")
    wv.bands_direction = "DIAGONAL"
    wv.inputs["Scale"].default_value, wv.inputs["Distortion"].default_value = scale, 1.5
    L.new(co.outputs["Object"], wv.inputs["Vector"])
    band = N.new("ShaderNodeMapRange")
    band.inputs["From Min"].default_value, band.inputs["From Max"].default_value = 0.55, 0.95
    L.new(wv.outputs["Fac"], band.inputs["Value"])
    k = N.new("ShaderNodeMath"); k.operation = "MULTIPLY"
    L.new(up.outputs[0], k.inputs[0]); L.new(band.outputs[0], k.inputs[1])
    k2 = N.new("ShaderNodeMath"); k2.operation = "MULTIPLY"; k2.inputs[1].default_value = amount
    L.new(k.outputs[0], k2.inputs[0])
    mx = N.new("ShaderNodeMix"); mx.data_type = "RGBA"; mx.blend_type = "SCREEN"
    L.new(k2.outputs[0], mx.inputs[0]); L.new(src, mx.inputs[6]); mx.inputs[7].default_value = (*col, 1)
    L.new(mx.outputs[2], p.inputs["Base Color"])


def matte(m, rough=(0.95, 0.85), edge=None):
    """Paint laid on a texture, not varnished plastic (user 22/12 on the painted V8: « des reflets qui font très matériau
    3D avec finition non mate »): no metal, almost no specular, the roughness map pushed high; edge, if given, narrows the
    worn edge band (the Bevel node's radius: « les lignes sont un peu floues par endroit »). Run last."""
    N = m.node_tree.nodes
    p = N["Principled BSDF"]
    p.inputs["Metallic"].default_value = 0.0
    p.inputs["Specular IOR Level"].default_value = 0.08
    for r in [n for n in N if n.type == "MAP_RANGE" and any(l.to_socket == p.inputs["Roughness"] for l in n.outputs["Result"].links)]:
        r.inputs["To Min"].default_value, r.inputs["To Max"].default_value = rough
    if not p.inputs["Roughness"].links:
        p.inputs["Roughness"].default_value = rough[0]
    if edge is not None and "Bevel" in N:
        N["Bevel"].inputs["Radius"].default_value = edge
    return m


def calm(m, keep=0.15, broad=(0.86, 1.1), scale=1.2, relief=0.25, stains=0.35, wide=6.0, swap=1.0):
    """Plain metal from afar (user 22/12: « refaire les textures qui font très "mouchetées" plus que métal, de loin »):
    the photo's colour drawn towards its own mean (only keep of its detail left; its relief kept for the bump), and the
    plates' small random tones (warm()'s cells) replaced by broad, soft wear, lighter and darker over the whole unit."""
    import numpy as np
    N, L = m.node_tree.nodes, m.node_tree.links
    for t in [n for n in N if n.type == "TEX_IMAGE" and n.image]:
        px = np.array(t.image.pixels[:], dtype=np.float32).reshape(-1, 4)[::97, :3]
        mean = px.mean(0)
        if t.image.colorspace_settings.name == "sRGB":                 # pixels come encoded; the mix works linear
            mean = np.where(mean <= 0.04045, mean / 12.92, ((mean + 0.055) / 1.055) ** 2.4)
        mean = (*mean, 1.0)
        outs = [l for l in t.outputs["Color"].links if l.to_node.type == "MIX"]
        if not outs:
            continue
        flat = N.new("ShaderNodeMix"); flat.data_type = "RGBA"
        flat.inputs["Factor"].default_value = 1.0 - keep
        L.new(t.outputs["Color"], flat.inputs[6])
        flat.inputs[7].default_value = mean
        for l in outs:
            to = l.to_socket
            L.remove(l)
            L.new(flat.outputs[2], to)
    for bp in [n for n in N if n.type == "BUMP"]:                     # the photo's blotches shaded as relief, less
        bp.inputs["Strength"].default_value *= relief
    for nn in [n for n in N if n.type == "TEX_NOISE" and n.inputs["Vector"].links      # aged()'s blotches and streaks:
               and n.inputs["Vector"].links[0].from_node.type == "MAPPING"]:          # wide and faint, not specks
        mp = nn.inputs["Vector"].links[0].from_node
        mp.inputs["Scale"].default_value = tuple(v / wide for v in mp.inputs["Scale"].default_value)
        nn.inputs["Detail"].default_value = 2.0
    for k in [n for n in N if n.type == "MATH" and n.operation == "MULTIPLY" and n.inputs[0].links
              and n.inputs[0].links[0].from_node.type == "MAP_RANGE"
              and n.inputs[0].links[0].from_node.inputs["Value"].links
              and n.inputs[0].links[0].from_node.inputs["Value"].links[0].from_node.type == "TEX_NOISE"]:
        k.inputs[1].default_value *= stains
    co = N.new("ShaderNodeTexCoord")
    nz = N.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value, nz.inputs["Detail"].default_value = scale, 2.0
    L.new(co.outputs["Object"], nz.inputs["Vector"])
    for cell in [n for n in N if n.type == "MAP_RANGE" and n.inputs["Value"].links       # warm()'s swapped plates,
                 and n.inputs["Value"].links[0].from_node.type == "SEPARATE_COLOR"        # only swap of their weight
                 and n.inputs["Value"].links[0].from_socket.name == "Red"]:
        cell.inputs["To Min"].default_value *= swap
    for tone in [n for n in N if n.type == "MAP_RANGE" and n.inputs["Value"].links
                 and n.inputs["Value"].links[0].from_node.type == "SEPARATE_COLOR"
                 and n.inputs["Value"].links[0].from_socket.name == "Green"]:
        L.remove(tone.inputs["Value"].links[0])
        L.new(nz.outputs["Fac"], tone.inputs["Value"])
        tone.inputs["From Min"].default_value, tone.inputs["From Max"].default_value = 0.35, 0.65
        tone.inputs["To Min"].default_value, tone.inputs["To Max"].default_value = broad
    return m


def per_piece(m, spread=7.0):
    """Each piece reads its own patch of the image: the "piece" colour attribute (one random colour per piece, kept
    when the pieces are joined) shifts the image's coordinates."""
    N, L = m.node_tree.nodes, m.node_tree.links
    mp = next(n for n in N if n.type == "MAPPING" and n.inputs["Vector"].links
              and n.inputs["Vector"].links[0].from_node.type == "TEX_COORD"
              and any(l.to_node.type == "TEX_IMAGE" for l in n.outputs["Vector"].links))
    at_ = N.new("ShaderNodeAttribute")
    at_.attribute_name = "piece"
    mul = N.new("ShaderNodeVectorMath"); mul.operation = "SCALE"
    mul.inputs["Scale"].default_value = spread
    L.new(at_.outputs["Vector"], mul.inputs[0])
    add = N.new("ShaderNodeVectorMath"); add.operation = "ADD"
    L.new(mp.outputs["Vector"], add.inputs[0])
    L.new(mul.outputs["Vector"], add.inputs[1])
    for l in list(mp.outputs["Vector"].links):
        if l.to_node.type == "TEX_IMAGE":
            to = l.to_socket
            L.remove(l)
            L.new(add.outputs["Vector"], to)


def piece_colours(seed=7):
    """One random colour per piece, the "piece" attribute per_piece() reads its own patch of the image with."""
    rnd = random.Random(seed)
    for o in bpy.data.objects:
        if o.type == "MESH" and "piece" not in o.data.color_attributes:
            a = o.data.color_attributes.new("piece", "FLOAT_COLOR", "POINT")
            c = (rnd.random(), rnd.random(), rnd.random(), 1.0)
            for v in a.data:
                v.color = c


def done():
    for o in RIVETS:
        finish(o, STEEL, 0, True)
    if not GAME:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f"{MODEL}.blend"))
        return
    os.makedirs(GAME, exist_ok=True)
    for o in list(bpy.data.objects):
        if o.type not in ("MESH", "CURVE"):
            bpy.data.objects.remove(o, do_unlink=True)
    # under the game's bloom (threshold 0.9) 2.0 and 3.0 turned white (the Pod, 19/12)
    glow = {CYAN.name: flat("cyan_glow", (0.05, 0.9, 0.85), globals().get("CYAN_GLOW", 0.8)), ORANGE.name: flat("voyant", (1.0, 0.3, 0.05), 1.1)}
    for n in globals().get("ORANGE_NAMES", ()):  # a model's own orange lamps go with the orange lights
        glow[n] = glow[ORANGE.name]
    for n in globals().get("CYAN_NAMES", ()):
        glow[n] = glow[CYAN.name]
    for m, (rgb, strength) in globals().get("OWN_GLOWS", {}).items():  # lights of their own colour (red eyes...)
        glow[m.name] = flat(m.name + "_glow", rgb, strength)
    moving = globals().get("MOVING", {})  # node name -> parts: baked with the body, then cut off as their own node
    # A unit's jointed parts: (node, pivot, parent node or None, parts). Each becomes an empty node at its pivot (a
    # Z walker's zleg_<pair>_<l|r> at the hip, its zshin_ at the knee, the Drone's arm and load), its mesh in a child
    # <node>_geo at no offset, as tools/meshy/pivots.py leaves them: compression then shifts only that child.
    rig = globals().get("RIG", [])
    for node, _, _, objs in rig:
        if objs:
            moving[node] = objs
    for node, objs in moving.items():
        for o in objs:
            g = o.vertex_groups.new(name=node)
            g.add(list(range(len(o.data.vertices))), 1.0, "REPLACE")
    meshes = list(bpy.data.objects)
    first = {o.name: (o.data.materials[0].name if o.data.materials and o.data.materials[0] else "") for o in meshes}
    groups = {n: [o for o in meshes if first[o.name] == n] for n in glow}
    # painted glass and screens (decal()) keep their own image, sharp, as lit parts: baked into the body they blurred
    decals = {n: [o for o in meshes if first[o.name] == n] for n in set(first.values()) if n.startswith("decal_")}
    rest = [o for o in meshes if first[o.name] not in glow and first[o.name] not in decals]
    parts = []
    for n, group in decals.items():
        g = join(group, n)
        mat = bpy.data.materials[n]
        g.data.materials.clear()
        g.data.materials.append(mat)
        parts.append(g)
    for n, group in groups.items():
        if group:
            g = join(group, glow[n].name)
            g.data.materials.clear()
            g.data.materials.append(glow[n])
            parts.append(g)
    body = join(rest, "corps")
    for i, m in enumerate(body.data.materials):
        if m is None:
            body.data.materials[i] = STEEL
    bpy.ops.object.mode_set(mode="EDIT")  # below the ground: never seen
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.bisect(plane_co=(0, 0, 0), plane_no=(0, 0, 1), clear_inner=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    def cut_out(src, node):
        """The vertices of src in node's group, as an object of their own (None if it has none)."""
        g = src.vertex_groups.get(node)
        if g is None or not any(x.group == g.index for v in src.data.vertices for x in v.groups):
            return None
        bpy.ops.object.select_all(action="DESELECT")
        src.select_set(True)
        bpy.context.view_layer.objects.active = src
        src.vertex_groups.active_index = g.index
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="DESELECT")
        bpy.ops.object.vertex_group_select()
        bpy.ops.mesh.separate(type="SELECTED")
        bpy.ops.object.mode_set(mode="OBJECT")
        return next(o for o in bpy.context.selected_objects if o is not src)

    print("triangles", tris(body), "+", sum(tris(p) for p in parts))
    if LOW:
        body.data.materials.clear()
        body.data.materials.append(flat("meshy", (1.0, 1.0, 1.0), *globals().get("PBR", (0.0, 0.35, 0.65))))
        os.makedirs(os.path.join(GAME, "low"), exist_ok=True)
        export([body] + parts, os.path.join(GAME, "low", f"{MODEL}-meshy.glb"))
        return
    if tris(body) > BUDGET:
        d = body.modifiers.new("dec", "DECIMATE")
        d.ratio = BUDGET / tris(body)
        bpy.ops.object.modifier_apply(modifier="dec")
        print("decimated to", tris(body))
    bake_body(body)
    if globals().get("PBR"):  # a matt model stays matt in the game: (glow, metal, rough) of its body
        b = body.data.materials[0].node_tree.nodes["Principled BSDF"]
        b.inputs["Metallic"].default_value, b.inputs["Roughness"].default_value = PBR[1:]
    if globals().get("GRADE"):
        grade(body, *GRADE)
    if globals().get("HALO"):
        paint_halo(body, [p for p in parts if p.data.materials[0] is glow[CYAN.name]])
    for node in moving:  # its origin stays the model's: it turns about the model's axis (e.g. zfx.ts spinHorns)
        # cut out of the body and of the lights alike: a moving part carries its own glowing lines (the Drone's arm)
        pieces = [q for q in (cut_out(src, node) for src in [body] + [p for p in parts if p.type == "MESH"]) if q]
        part = join(pieces, node) if len(pieces) > 1 else pieces[0]
        part.name = node
        parts.append(part)
    for p in [p for p in parts if p.type == "MESH" and not p.data.polygons]:  # a light wholly on moving parts
        parts.remove(p)
        bpy.data.objects.remove(p, do_unlink=True)
    empties = {}
    rig_pivot = {node: pivot for node, pivot, _, _ in rig}
    turn = globals().get("RIG_TURN", {})      # node -> its parts turned back by this about X (track links: laid flat)
    for node, pivot, parent, objs in rig:
        part = next(p for p in parts if p.name == node) if objs else None
        if part:
            part.name = node + "_geo"           # first, so the node takes its own name
        e = bpy.data.objects.new(node, None)
        bpy.context.collection.objects.link(e)
        empties[node] = e
        for k, val in globals().get("RIG_EXTRAS", {}).get(node, {}).items():
            e[k] = val                         # read by the game (glTF extras), e.g. the tracks' loop
        e.location = Vector(pivot) - (Vector(rig_pivot[parent]) if parent else Vector())
        if parent:
            e.parent = empties[parent]
        if not objs:                           # a holder only (the tracks' links hang from it)
            continue
        part.data.transform(Matrix.Translation(-Vector(pivot)))
        if node in turn:
            part.data.transform(Matrix.Rotation(-turn[node], 4, "X"))
        part.parent = e
    parts += list(empties.values())
    if globals().get("RIG_EXTRAS"):
        bpy.ops.object.select_all(action="DESELECT")
        for o in [body] + parts:
            o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=os.path.join(GAME, f"{MODEL}-meshy.glb"), use_selection=True, export_apply=True,
                                  export_yup=True, export_extras=True)
        return
    export([body] + parts, os.path.join(GAME, f"{MODEL}-meshy.glb"))


if os.environ.get("ZKIT_LOW"):  # a small kit's game version: few faces, flat materials (tools/blender/z_kit_low.py)
    exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit_low.py")).read())
