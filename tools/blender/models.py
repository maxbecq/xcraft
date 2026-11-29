"""Builds Xcraft's low-poly models and HUD icons in Blender, headless.

Usage (from the repo root):
  ${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender} -b --factory-startup -P tools/blender/models.py -- public/models public/icons [type ...]

Conventions: 1 Blender unit = 1 tile, Z up, models face -Y (glTF turns that into +Z, the game's forward),
origin on the ground at the footprint centre. Faces using the material named "team" are recoloured per player in game.
"""
import math
import os
import shutil
import subprocess
import sys

import bmesh
import bpy
from mathutils import Vector, noise

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "public/models"
ICONS = argv[1] if len(argv) > 1 else "public/icons"
ONLY = set(argv[2:])

MATS = {}
#: Pivot points of animated parts (legs, arms), filled by humanoid().
JOINTS = {}


def linear(hex_color):
    """sRGB hex to linear RGB, as Blender and glTF expect."""
    out = []
    for i in (16, 8, 0):
        c = ((hex_color >> i) & 255) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


def mat(name, color, emission=None, metallic=0.0, rough=0.8):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes = m.node_tree.nodes
    b = nodes["Principled BSDF"]
    # Base colour times the hand-painted vertex colour (see paint()).
    attr = nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Col"
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 1.0
    mix.inputs[6].default_value = (*linear(color), 1)
    m.node_tree.links.new(attr.outputs["Color"], mix.inputs[7])
    m.node_tree.links.new(mix.outputs[2], b.inputs["Base Color"])
    b.inputs["Base Color"].default_value = (*linear(color), 1)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = rough
    if emission is not None:
        b.inputs["Emission Color"].default_value = (*linear(emission), 1)
        b.inputs["Emission Strength"].default_value = 1.5
    MATS[name] = m
    return m


def _noise(rng, size, cells, stretch=(1, 1)):
    """Tileable value noise: a random grid of `cells` (times stretch per axis), bilinear, wrapping."""
    import numpy as np
    gy, gx = cells * stretch[1], cells * stretch[0]
    grid = rng.random((gy, gx))
    y = np.arange(size) * gy / size
    x = np.arange(size) * gx / size
    y0, x0 = np.floor(y).astype(int), np.floor(x).astype(int)
    fy, fx = (y - y0)[:, None], (x - x0)[None, :]
    fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
    y1, x1 = (y0 + 1) % gy, (x0 + 1) % gx
    a = grid[y0][:, x0] * (1 - fx) + grid[y0][:, x1] * fx
    b = grid[y1][:, x0] * (1 - fx) + grid[y1][:, x1] * fx
    return a * (1 - fy) + b * fy


def _fbm(rng, size, base, octaves=4, stretch=(1, 1)):
    total, amp, norm = 0, 1.0, 0
    for o in range(octaves):
        total = total + _noise(rng, size, base * 2 ** o, stretch) * amp
        norm += amp
        amp *= 0.5
    return total / norm


def metal_texture(name, rusty):
    """A tileable 512px plate texture, mostly neutral so the material's colour shows through: brushed metal
    in riveted panels with scratches, grime and rust stains (`rusty`: a rusted plate, pitted and flaking, with
    a little bare metal left)."""
    if name in bpy.data.images:
        return bpy.data.images[name]
    import numpy as np
    S = 512
    rng = np.random.default_rng(7 if rusty else 3)
    brushed = _noise(rng, S, 4, (32, 1)) * 0.5 + _noise(rng, S, 8, (16, 1)) * 0.5
    fine = _fbm(rng, S, 32, 3)
    blotch = _fbm(rng, S, 4, 5)
    grime = _fbm(rng, S, 3, 4)
    lum = 0.84 + 0.1 * (brushed - 0.5) + 0.08 * (fine - 0.5)
    rgb = np.stack([lum, lum, lum], -1)
    # Panel seams every quarter of the tile, rivets along them.
    yy, xx = np.mgrid[0:S, 0:S]
    seam = (np.minimum(yy % 128, 128 - yy % 128) < 2) | (np.minimum(xx % 128, 128 - xx % 128) < 2)
    rivet = np.zeros((S, S), bool)
    for c in (10, 118):
        for k in range(8, 128, 24):
            for (ry, rx) in ((c, k), (k, c)):
                d = (yy % 128 - ry) ** 2 + (xx % 128 - rx) ** 2
                rivet |= d < 9
    rgb[seam] *= 0.45
    rgb[rivet] = rgb[rivet] * 0.6 + 0.35
    # Scratches: short bright strokes.
    for _ in range(140):
        x0, y0 = rng.integers(0, S, 2)
        ang = rng.random() * np.pi
        length = rng.integers(8, 40)
        t = np.arange(length)
        px = (x0 + np.cos(ang) * t).astype(int) % S
        py = (y0 + np.sin(ang) * t).astype(int) % S
        rgb[py, px] = np.minimum(1, rgb[py, px] + 0.18)
    # Rust: stains with darker rims, pitting inside.
    level = 0.42 if rusty else 0.72
    m = np.clip((blotch + 0.25 * fine - level) / 0.1, 0, 1)[..., None]
    rim = np.clip(1 - np.abs(blotch + 0.25 * fine - level - 0.03) / 0.03, 0, 1)[..., None]
    if rusty:
        # On the rust material, stay near neutral: pitting and flakes, bare metal where the rust is gone.
        pits = (fine < 0.32)[..., None]
        rust = np.ones(3) * (0.8 + 0.25 * (fine[..., None] - 0.5))
        rgb = rgb * (1 - m) * np.array([1.25, 1.55, 1.8]) * 0.62 + rust * m
        rgb = np.where(pits & (m > 0.5), rgb * 0.6, rgb)
    else:
        rust = np.array([0.95, 0.52, 0.28]) * (0.75 + 0.5 * fine[..., None])
        rgb = rgb * (1 - m) + rust * m
        rgb = rgb * (1 - 0.35 * rim)
    rgb = rgb * (0.82 + 0.18 * grime[..., None])
    rgb = np.clip(rgb, 0, 1)
    img = bpy.data.images.new(name, S, S)
    # A byte image stores its sRGB values as they are.
    img.colorspace_settings.name = "sRGB"
    img.pixels.foreach_set(np.concatenate([rgb, np.ones((S, S, 1))], -1).astype(np.float32).ravel())
    img.pack()
    return img


def foil_texture(name):
    """A tileable crinkled thermal blanket, like a lander's gold foil: creased facets catching the light in
    bright and dark streaks, tarnished with soot and rust-brown grime."""
    if name in bpy.data.images:
        return bpy.data.images[name]
    import numpy as np
    S = 512
    rng = np.random.default_rng(11)
    n = _fbm(rng, S, 12, 3)
    gy, gx = np.gradient(n)
    # Folds: the light rakes across, so each crease shows a bright face and a dark one.
    soot = _fbm(rng, S, 3, 4)
    g = gx * 0.7 + gy * 0.3
    lum = 0.9 + 0.35 * g / (np.abs(g).max() * 0.4)
    lum = np.clip(np.round(lum * 5) / 5, 0.35, 1.25)  # flattened facets rather than smooth bumps
    rgb = np.stack([lum, lum * 0.97, lum * 0.92], -1) * (0.8 + 0.2 * soot[..., None])
    stain = np.clip((soot - 0.62) / 0.08, 0, 1)[..., None]
    rgb = rgb * (1 - stain) + np.array([0.45, 0.25, 0.14]) * stain
    rgb = np.clip(rgb, 0, 1)
    img = bpy.data.images.new(name, S, S)
    img.colorspace_settings.name = "sRGB"
    img.pixels.foreach_set(np.concatenate([rgb, np.ones((S, S, 1))], -1).astype(np.float32).ravel())
    img.pack()
    return img


def textured(name, color, image, metallic, rough):
    """A material whose base colour is an image texture times `color` (the vertex colours still multiply in
    game, exported alongside)."""
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes = m.node_tree.nodes
    b = nodes["Principled BSDF"]
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 1.0
    m.node_tree.links.new(tex.outputs["Color"], mix.inputs[6])
    mix.inputs[7].default_value = (*linear(color), 1)
    m.node_tree.links.new(mix.outputs[2], b.inputs["Base Color"])
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = rough
    MATS[name] = m
    return m


def box_uv(o, scale=1.2):
    """World-scale box projection: each face takes the two coordinates across its main axis, one repeat of
    the texture every `scale` units, so plates keep the same grain on a building and on a bolt."""
    me = o.data
    uv = me.uv_layers.active or me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        n = poly.normal
        axis = max(range(3), key=lambda i: abs(n[i]))
        a, b = [i for i in range(3) if i != axis]
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = (co[a] / scale, co[b] / scale)


def palette():
    return {
        "team": mat("team", 0x3A7BD5, rough=0.6),
        "skin": mat("skin", 0xE8C4A0),
        "cloth": mat("cloth", 0x9A7650),
        "dark": mat("dark", 0x4A423A),
        "leather": mat("leather", 0x5A3B22),
        "bronze": mat("bronze", 0xB08A3C, metallic=0.8, rough=0.35),
        "steel": mat("steel", 0x9AA3AB, metallic=0.9, rough=0.3),
        "wood": mat("wood", 0x7A5634),
        "stone": mat("stone", 0xC9BEA2),
        "stone_dark": mat("stone_dark", 0x8A8070),
        "linen": mat("linen", 0xE8E0CC),
        "thatch": mat("thatch", 0xC2A25A),
        "green_glow": mat("green_glow", 0x6CFF7A, emission=0x3CFF5A),
        "orange_glow": mat("orange_glow", 0xFFB040, emission=0xFF7A10),
        "cyan_glow": mat("cyan_glow", 0x7FF5FF, emission=0x30D8FF),
        "purple_glow": mat("purple_glow", 0xB27BFF, emission=0x7A30FF),
        "crystal": mat("crystal", 0x56C8FF, emission=0x0F5A99, rough=0.2),
        "rock": mat("rock", 0x6E655A),
        "rust": mat("rust", 0x7E4A32, metallic=0.3, rough=0.9),
        "scrap": mat("scrap", 0x7D786C, metallic=0.6, rough=0.6),
        "hazard": mat("hazard", 0xD9A420, rough=0.7),
        "khaki": mat("khaki", 0x8F8460),
        "coat": mat("coat", 0xBDB49A),
        "rubber": mat("rubber", 0x2A2724, rough=0.95),
        "concrete": mat("concrete", 0x8E8a80),
        "glass": mat("glass", 0x9FD8E0, metallic=0.2, rough=0.1),
        "dark_glass": mat("dark_glass", 0x1C2A30, metallic=0.3, rough=0.15),
        "boulder": mat("boulder", 0x8A6E56, rough=0.95),
        "tag": mat("tag", 0xFFFFFF),
        "window_glow": mat("window_glow", 0xFFC870, emission=0xFFA040),
        "lamp_glow": mat("lamp_glow", 0xFFF2C0, emission=0xFFE090),
        "grimy_glow": mat("grimy_glow", 0x5A4A36, emission=0x3A2610),  # light through filthy glass
        "red_glow": mat("red_glow", 0xFF4A3A, emission=0xFF2010),
        "crystal_pale": mat("crystal_pale", 0xA8E8FF, emission=0x2A7AB0, rough=0.15),
        "crystal_deep": mat("crystal_deep", 0x2E86D8, emission=0x0A3A80, rough=0.2),
        "purple_deep": mat("purple_deep", 0xE0C0FF, emission=0xB060FF),
        "crystal_vein": mat("crystal_vein", 0x8FE6FF, emission=0x2AA8FF),
        "rock_geode": mat("rock_geode", 0x5E5852, rough=0.95),
        "geode_band": mat("geode_band", 0xD8CCB2, rough=0.6),
        "geode_lining": mat("geode_lining", 0x9A5E2C, rough=0.85),
        "geode_core": mat("geode_core", 0xC8742A, emission=0x5A2208, rough=0.5),
        # Isdaris, clinical style (like the Réserve psy): white enamel, frosted glass lit from within, laser seams.
        "enamel": mat("enamel", 0xDCE0E5, rough=0.35),
        "frost": mat("frost", 0xCDEAF2, emission=0x2E7F96, rough=0.2),
        "laser": mat("laser", 0x9FEFFF, emission=0x2A9CC0, rough=0.3),
        "ivory": mat("ivory", 0xEDE6D6, rough=0.35),
        "chrome": mat("chrome", 0xC8CCD2, metallic=1.0, rough=0.18),
        "gold": mat("gold", 0xD4AF37, metallic=1.0, rough=0.25),
        "flesh": mat("flesh", 0x8A3A5A, rough=0.55),
        "violet_glow": mat("violet_glow", 0xC890FF, emission=0x9040FF),
        "deadwood": mat("deadwood", 0x5E4A3A, rough=0.95),
        "drygrass": mat("drygrass", 0xB59A5C, rough=1.0),
        "bone": mat("bone", 0xB8AC92, rough=0.95),
        "rock_mars": mat("rock_mars", 0x9A5A3C, rough=0.95),
        "rock_mars_pale": mat("rock_mars_pale", 0xC08A60, rough=0.95),
        "rock_mars_dark": mat("rock_mars_dark", 0x6A3A28, rough=0.95),
        "alien_bark": mat("alien_bark", 0x4A5560, rough=0.8),
        "alien_glass": mat("alien_glass", 0xBFEFEA, emission=0x0E3A38, rough=0.15),
        "carbon": mat("carbon", 0x22262C, metallic=0.5, rough=0.3),
        "graphite": mat("graphite", 0x4A505A, metallic=0.8, rough=0.35),
        "pink_glow": mat("pink_glow", 0xFF5AC8, emission=0xFF20A0),
        # Z: a light steel base, so the rust stains painted in paint() read as orange-brown.
        "zsteel": textured("zsteel", 0x8E8A80, metal_texture("zsteel_tex", False), metallic=0.7, rough=0.55),
        "zrust": textured("zrust", 0x9A5430, metal_texture("zrust_tex", True), metallic=0.25, rough=0.95),
        "zcopper": mat("zcopper", 0xC07038, metallic=0.9, rough=0.35),
        "zfoil": textured("zfoil", 0xE0B050, foil_texture("zfoil_tex"), metallic=0.45, rough=0.4),
        "zdark": textured("zdark", 0x6A6C72, metal_texture("zsteel_tex", False), metallic=0.5, rough=0.6),
    }


def _finish(o, m, name):
    o.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    o.data.materials.clear()
    o.data.materials.append(m)
    return o


def box(m, size, loc, rot=(0, 0, 0), name="box"):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = size
    _finish(o, m, name)
    # Chamfered edges catch the light, which reads much better than razor-sharp boxes.
    width = min(size) * 0.12
    if width > 0.004:
        mod = o.modifiers.new("bevel", "BEVEL")
        mod.width = min(width, 0.05)
        mod.segments = 1
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return o


def cyl(m, r, depth, loc, rot=(0, 0, 0), verts=12, r2=None, name="cyl"):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r if r2 is None else r2, depth=depth, location=loc, rotation=rot)
    return _finish(bpy.context.active_object, m, name)


def cone(m, r, depth, loc, rot=(0, 0, 0), verts=8, name="cone"):
    return cyl(m, r, depth, loc, rot, verts, 0, name)


def ball(m, r, loc, scale=(1, 1, 1), seg=10, rings=6, name="ball"):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, radius=r, location=loc)
    o = bpy.context.active_object
    o.scale = scale
    _finish(o, m, name)
    for poly in o.data.polygons:
        poly.use_smooth = True
    return o


def soften(o, level=1):
    """Rounds a part (subdivision) and shades it smooth: organic, sculpted shapes instead of blocks."""
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    mod = o.modifiers.new("soft", "SUBSURF")
    mod.levels = level
    mod.render_levels = level
    bpy.ops.object.modifier_apply(modifier=mod.name)
    for poly in o.data.polygons:
        poly.use_smooth = True
    return o


def limb(m, top, bottom, r_top, r_bottom, name="limb"):
    """A tapered, rounded limb between two points."""
    a, b = Vector(top), Vector(bottom)
    d = b - a
    o = cyl(m, r_top, d.length, (a + b) / 2, verts=8, r2=r_bottom, name=name)
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = (-d).to_track_quat("Z", "Y")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    return soften(o)


# ------------------------------------------------------------------ Humans: low tech, scavenged, Mad Max meets Terrans

def humanoid(p, outfit, height=1.0, bulk=1.0, armor=None):
    """A sculpted heroic figure: rounded chest and pelvis, tapered limbs, shoulder balls, gloves and boots.
    Returns the head height. Legs and arms are separate parts pivoting at hip and shoulder, for animation."""
    h = height
    armor = armor or outfit
    for side, x in (("l", -0.08), ("r", 0.08)):
        xb = x * bulk
        limb(outfit, (xb, 0, 0.34 * h), (xb, -0.01, 0.2 * h), 0.065 * bulk, 0.05 * bulk, name=f"leg_{side}")  # thigh
        limb(outfit, (xb, -0.01, 0.2 * h), (xb, 0.0, 0.07), 0.05 * bulk, 0.04 * bulk, name=f"leg_{side}")  # shin
        soften(box(p["rubber"], (0.1 * bulk, 0.17, 0.09), (xb, -0.03, 0.05), name=f"leg_{side}"))  # boot
        ball(armor, 0.045 * bulk, (xb, -0.045, 0.2 * h), scale=(1, 0.7, 1.1), seg=8, rings=5, name=f"leg_{side}")  # knee
        JOINTS[f"leg_{side}"] = (xb, 0, 0.34 * h)
    ball(outfit, 0.15 * bulk, (0, 0, 0.36 * h), scale=(1.05, 0.75, 0.55), seg=12, rings=6)  # pelvis
    soften(box(outfit, (0.3 * bulk, 0.2 * bulk, 0.22 * h), (0, 0, 0.53 * h)))  # chest
    soften(box(p["leather"], (0.3 * bulk, 0.21 * bulk, 0.05), (0, 0, 0.38 * h)))  # belt
    box(p["leather"], (0.05, 0.22 * bulk, 0.22 * h), (0.07, 0, 0.52 * h), rot=(0, 0.5, 0))  # harness strap
    for x in (-0.09, 0.09):
        soften(box(p["leather"], (0.06, 0.05, 0.06), (x * bulk, -0.11 * bulk, 0.38 * h)))  # pouches
    cyl(p["skin"], 0.042, 0.06, (0, 0, 0.66 * h), verts=8)  # neck
    for side, x in (("l", -0.2), ("r", 0.2)):
        xb = x * bulk
        ball(armor, 0.07 * bulk, (xb, 0, 0.6 * h), seg=10, rings=6, name=f"arm_{side}")  # shoulder
        limb(outfit, (xb, 0, 0.6 * h), (xb * 1.05, -0.06, 0.4 * h), 0.05 * bulk, 0.042 * bulk, name=f"arm_{side}")
        ball(p["leather"], 0.045, (xb * 1.05, -0.075, 0.37 * h), scale=(1, 1, 1.15), seg=8, rings=5, name=f"arm_{side}")  # glove
        JOINTS[f"arm_{side}"] = (xb, 0, 0.6 * h)
    ball(p["skin"], 0.088, (0, -0.01, 0.75 * h), scale=(0.92, 1, 1.08), seg=12, rings=8)
    return 0.75 * h


def goggles(p, z, glass="glass"):
    box(p["rubber"], (0.19, 0.04, 0.04), (0, -0.08, z))
    for x in (-0.045, 0.045):
        cyl(p[glass], 0.03, 0.035, (x, -0.1, z), rot=(math.radians(90), 0, 0), verts=8)


def pauldron(p, m, x, z, size=0.11):
    ball(m, size, (x, 0, z), scale=(1.1, 1.0, 0.7), seg=8, rings=5)


def serf(p):
    """Scavenger: hard hat with a lamp, goggles, a big scrap pack with an antenna, wrench in hand."""
    head = humanoid(p, p["khaki"])
    goggles(p, head + 0.01)
    ball(p["hazard"], 0.1, (0, 0, head + 0.05), scale=(1.05, 1.05, 0.6), seg=10, rings=5)  # hard hat
    box(p["hazard"], (0.24, 0.24, 0.02), (0, 0, head + 0.03))
    cyl(p["lamp_glow"], 0.025, 0.03, (0, -0.1, head + 0.07), rot=(math.radians(90), 0, 0), verts=8)
    soften(box(p["team"], (0.33, 0.2, 0.05), (0, 0, 0.6)))  # team shoulder band
    soften(box(p["scrap"], (0.24, 0.14, 0.26), (0, 0.16, 0.52)))  # pack
    cyl(p["rust"], 0.07, 0.24, (0.08, 0.22, 0.66), verts=8)
    box(p["hazard"], (0.25, 0.02, 0.04), (0, 0.235, 0.46))
    pipe(p["steel"], (-0.08, 0.2, 0.62), (-0.12, 0.25, 0.95), r=0.008, verts=4)  # antenna
    ball(p["red_glow"], 0.015, (-0.12, 0.25, 0.96), seg=6, rings=4)
    cyl(p["steel"], 0.02, 0.4, (0.21, -0.15, 0.3), rot=(math.radians(-25), 0, 0), verts=6)  # wrench
    box(p["steel"], (0.1, 0.035, 0.06), (0.21, -0.24, 0.48))


def auxiliaire(p):
    """Rifleman: painted chest plate, team pauldrons, gas mask piped to a back tank, scoped pipe rifle."""
    head = humanoid(p, p["khaki"], armor=p["scrap"])
    soften(box(p["team"], (0.3, 0.06, 0.2), (0, -0.1, 0.54)))  # chest plate
    box(p["hazard"], (0.3, 0.065, 0.03), (0, -0.1, 0.45))
    pauldron(p, p["team"], -0.2, 0.64)
    pauldron(p, p["scrap"], 0.2, 0.64)
    ball(p["scrap"], 0.105, (0, 0.01, head + 0.03), scale=(1, 1.05, 0.8), seg=10, rings=5)  # helmet
    soften(box(p["rubber"], (0.13, 0.07, 0.1), (0, -0.08, head - 0.03)))  # gas mask
    cyl(p["scrap"], 0.032, 0.06, (0, -0.14, head - 0.06), rot=(math.radians(90), 0, 0), verts=8)
    cyl(p["green_glow"], 0.06, 0.24, (0, 0.16, 0.54), verts=8)  # back tank
    pipe(p["rubber"], (0.03, -0.12, head - 0.07), (0.1, 0.12, 0.6), r=0.015, verts=4)
    for x in (-0.1, 0.0, 0.1):
        box(p["leather"], (0.06, 0.04, 0.08), (x, -0.13, 0.37))  # ammo pouches
    cyl(p["scrap"], 0.03, 0.62, (0.13, -0.3, 0.5), rot=(math.radians(90), 0, 0), verts=6)  # barrel
    box(p["wood"], (0.05, 0.18, 0.09), (0.13, -0.02, 0.46))  # stock
    cyl(p["steel"], 0.02, 0.14, (0.13, -0.2, 0.56), rot=(math.radians(90), 0, 0), verts=6)  # scope
    cyl(p["green_glow"], 0.045, 0.14, (0.18, -0.2, 0.47), rot=(math.radians(90), 0, 0), verts=8)


def legionnaire(p):
    """Brute in welded scrap armour: spiked pauldrons, bucket helmet with a glowing slit, buzz saw, exhausts."""
    head = humanoid(p, p["rubber"], height=1.08, bulk=1.3, armor=p["scrap"])
    soften(box(p["scrap"], (0.4, 0.09, 0.28), (0, -0.13, 0.58)))
    box(p["hazard"], (0.4, 0.095, 0.04), (0, -0.13, 0.45))
    for x in (-0.3, 0.3):
        pauldron(p, p["team"], x, 0.72, size=0.15)
        for k in (-1, 1):
            cone(p["steel"], 0.03, 0.14, (x * 1.05, k * 0.05, 0.82), verts=5)
    box(p["rust"], (0.18, 0.18, 0.16), (0, 0, head + 0.02))  # bucket helmet
    box(p["red_glow"], (0.13, 0.02, 0.025), (0, -0.091, head + 0.03))  # eye slit
    for x in (-0.08, 0.08):
        cyl(p["scrap"], 0.035, 0.32, (x, 0.15, 0.72), verts=6)
        cyl(p["orange_glow"], 0.036, 0.04, (x, 0.15, 0.89), verts=6)
    cyl(p["steel"], 0.22, 0.025, (0.3, -0.32, 0.45), rot=(0, math.radians(90), 0), verts=16)  # saw
    for k in range(8):
        a = k / 8 * math.tau
        cone(p["steel"], 0.02, 0.05, (0.3, -0.32 + math.cos(a) * 0.23, 0.45 + math.sin(a) * 0.23), rot=(a + math.pi / 2, 0, 0), verts=3)
    cyl(p["hazard"], 0.06, 0.05, (0.3, -0.32, 0.45), rot=(0, math.radians(90), 0), verts=8)
    box(p["scrap"], (0.07, 0.25, 0.07), (0.3, -0.15, 0.45))
    box(p["scrap"], (0.03, 0.2, 0.2), (0.34, -0.3, 0.55))  # saw guard


def soigneur(p):
    """Field medic: long coat, goggles, team armband, tank pack with tubes, injector crossbow."""
    head = humanoid(p, p["coat"])
    soften(box(p["coat"], (0.3, 0.2, 0.22), (0, 0.01, 0.24)))  # coat skirt
    goggles(p, head + 0.01, glass="cyan_glow")
    cone(p["coat"], 0.12, 0.2, (0, 0.01, head + 0.08), verts=8)  # hood
    box(p["team"], (0.08, 0.09, 0.07), (-0.2, -0.03, 0.55))  # armband
    for x in (-0.06, 0.06):
        cyl(p["scrap"], 0.055, 0.3, (x, 0.15, 0.52), verts=8)
        cyl(p["cyan_glow"], 0.02, 0.32, (x, 0.2, 0.52), verts=6)
    pipe(p["rubber"], (0.06, 0.15, 0.68), (0.2, -0.05, 0.5), r=0.012, verts=4)
    box(p["leather"], (0.14, 0.08, 0.1), (-0.17, 0.06, 0.36))  # satchel
    box(p["wood"], (0.05, 0.34, 0.05), (0.14, -0.24, 0.5))  # crossbow
    box(p["scrap"], (0.34, 0.04, 0.03), (0.14, -0.37, 0.5))
    cyl(p["cyan_glow"], 0.025, 0.12, (0.14, -0.43, 0.53), rot=(math.radians(90), 0, 0), verts=6)


def corrugated(m, size, loc, ribs_along="x"):
    """A sheet of corrugated metal: a plate with raised ribs."""
    sx, sy, sz = size
    box(m, size, loc)
    n = max(2, int((sx if ribs_along == "x" else sy) / 0.25))
    for i in range(n):
        t = -0.5 + (i + 0.5) / n
        if ribs_along == "x":
            box(m, (0.06, sy, sz + 0.05), (loc[0] + t * sx, loc[1], loc[2]))
        else:
            box(m, (sx, 0.06, sz + 0.05), (loc[0], loc[1] + t * sy, loc[2]))


def container(p, size, loc, paint):
    sx, sy, sz = size
    box(paint, size, loc)
    for i in range(int(sx / 0.3)):  # ribbed sides
        x = loc[0] - sx / 2 + 0.15 + i * 0.3
        box(paint, (0.05, sy + 0.04, sz - 0.1), (x, loc[1], loc[2]))
    box(p["rust"], (sx + 0.02, sy + 0.02, 0.06), (loc[0], loc[1], loc[2] + sz / 2))
    box(p["rust"], (sx * 0.3, sy + 0.03, sz * 0.25), (loc[0] - sx * 0.25, loc[1], loc[2] - sz * 0.3))  # rust stain


def pipe(m, a, b, r=0.05, verts=8):
    """A cylinder from point a to point b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    o = cyl(m, r, d.length, (a + b) / 2, verts=verts)
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = d.to_track_quat("Z", "Y")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    return o


def ladder(p, x, y, z0, z1, along="x"):
    w = 0.12
    for s in (-w, w):
        pipe(p["scrap"], (x + (s if along == "x" else 0), y + (0 if along == "x" else s), z0), (x + (s if along == "x" else 0), y + (0 if along == "x" else s), z1), r=0.018, verts=5)
    z = z0 + 0.15
    while z < z1:
        box(p["scrap"], (2 * w if along == "x" else 0.025, 0.025 if along == "x" else 2 * w, 0.025), (x, y, z))
        z += 0.18


def window(p, size, loc):
    """A lit window: dark frame around a warm glow."""
    box(p["dark"], (size[0] + 0.06, size[1] + 0.02, size[2] + 0.06), loc)
    box(p["window_glow"], (size[0], size[1] + 0.04, size[2]), loc)


def lamp(p, loc):
    cyl(p["dark"], 0.06, 0.08, loc, verts=8)
    ball(p["lamp_glow"], 0.07, (loc[0], loc[1], loc[2] - 0.06), seg=8, rings=4)


def sandbags(p, cx, cy, r, a0, a1, n, z=0.2):
    for i in range(n):
        a = a0 + (a1 - a0) * (i + 0.5) / n
        ball(p["khaki"], 0.22, (cx + math.cos(a) * r, cy + math.sin(a) * r, z), scale=(1.25, 0.7, 0.45), seg=8, rings=4)
        if i % 2 == 0:
            ball(p["khaki"], 0.2, (cx + math.cos(a + 0.12) * r, cy + math.sin(a + 0.12) * r, z + 0.18), scale=(1.2, 0.7, 0.45), seg=8, rings=4)


def tag(p, loc, size, facing="-y"):
    """A quad flush on a wall where the game paints a graffiti (material "tag", UV 0..1)."""
    rot = {"-y": (math.radians(90), 0, 0), "+x": (math.radians(90), 0, math.radians(90))}[facing]
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = (size[0] * 1.3, size[1] * 1.3, 1)
    return _finish(o, p["tag"], "tag")


def plate_floor(p, size):
    """Base pad: concrete with welded steel plates and hazard edges."""
    box(p["concrete"], (size, size, 0.2), (0, 0, 0.1))
    for i, (x, y) in enumerate(((-0.25, -0.25), (0.25, -0.25), (0.25, 0.25), (-0.25, 0.25))):
        box(p["scrap"] if i % 2 else p["rust"], (size * 0.45, size * 0.45, 0.04), (x * size, y * size, 0.21))
    for s in (-1, 1):
        box(p["hazard"], (size, 0.1, 0.05), (0, s * (size / 2 - 0.05), 0.22))


def conseil(p):
    """Command post: stacked containers, a watchtower, antenna mast, pipes, lit windows and tyre fires."""
    plate_floor(p, 4.9)
    container(p, (3.2, 1.3, 1.1), (-0.4, 0.6, 0.85), p["team"])
    container(p, (3.0, 1.3, 1.1), (0.2, -0.75, 0.85), p["rust"])
    container(p, (2.4, 1.3, 1.0), (-0.1, 0.0, 1.95), p["scrap"])
    corrugated(p["rust"], (2.6, 1.5, 0.05), (-0.1, 0.0, 2.5))
    box(p["hazard"], (0.9, 0.06, 0.65), (0.2, -1.42, 0.65))  # door
    box(p["dark"], (0.7, 0.07, 0.55), (0.2, -1.43, 0.62))
    lamp(p, (0.2, -1.5, 1.15))
    for x in (-1.0, -0.4, 0.8):
        window(p, (0.32, 0.04, 0.22), (x, -1.42, 1.1))
    window(p, (0.7, 0.04, 0.25), (-0.1, -0.66, 2.05))
    # Catwalk along the upper container, with a railing.
    box(p["scrap"], (2.6, 0.35, 0.05), (-0.1, -0.85, 1.42))
    for i in range(6):
        pipe(p["scrap"], (-1.35 + i * 0.5, -1.0, 1.42), (-1.35 + i * 0.5, -1.0, 1.75), r=0.02, verts=5)
    pipe(p["scrap"], (-1.35, -1.0, 1.75), (1.15, -1.0, 1.75), r=0.02, verts=5)
    ladder(p, 1.45, -1.3, 0.25, 1.45)
    # Watchtower on stilts with a searchlight.
    for x, y in ((1.35, 1.0), (2.05, 1.0), (1.35, 1.7), (2.05, 1.7)):
        cyl(p["scrap"], 0.05, 2.6, (x, y, 1.4), verts=6)
    pipe(p["rust"], (1.35, 1.0, 0.6), (2.05, 1.7, 2.0), r=0.025, verts=5)
    pipe(p["rust"], (2.05, 1.0, 0.6), (1.35, 1.7, 2.0), r=0.025, verts=5)
    box(p["team"], (1.0, 1.0, 0.55), (1.7, 1.35, 2.85))
    window(p, (0.6, 0.04, 0.18), (1.7, 0.84, 2.9))
    corrugated(p["rust"], (1.2, 1.2, 0.06), (1.7, 1.35, 3.2))
    ladder(p, 2.15, 1.35, 0.25, 2.6, along="y")
    cyl(p["steel"], 0.1, 0.18, (1.25, 0.9, 3.0), rot=(math.radians(70), 0, 0), verts=10)  # searchlight
    cyl(p["lamp_glow"], 0.08, 0.02, (1.25, 0.82, 2.97), rot=(math.radians(70), 0, 0), verts=10)
    # Antenna mast, dish and a blinking-red tip.
    cyl(p["steel"], 0.03, 2.4, (-1.5, 1.4, 3.1), verts=6)
    for z in (2.4, 3.0, 3.6):
        box(p["steel"], (0.3, 0.02, 0.02), (-1.5, 1.4, z))
    cone(p["scrap"], 0.38, 0.2, (-1.2, 1.4, 3.6), rot=(0, math.radians(-60), 0), verts=12)
    ball(p["red_glow"], 0.05, (-1.5, 1.4, 4.32), seg=6, rings=4)
    # Pipes from the tank to the containers.
    cyl(p["team"], 0.32, 0.9, (-1.95, -0.6, 0.65), verts=12)
    pipe(p["scrap"], (-1.95, -0.6, 1.0), (-1.95, -0.1, 1.0), r=0.05)
    pipe(p["scrap"], (-1.95, -0.1, 1.0), (-1.95, -0.1, 1.6), r=0.05)
    pipe(p["scrap"], (-1.95, -0.1, 1.6), (-1.3, -0.1, 1.6), r=0.05)
    # Sandbags, tyre stacks with a fire, barrels.
    sandbags(p, 0.2, -1.6, 1.1, math.radians(200), math.radians(250), 3)
    sandbags(p, 0.2, -1.6, 1.1, math.radians(290), math.radians(340), 3)
    for x, y in ((-2.0, -1.9), (-1.4, -2.0), (2.0, -1.9)):
        for k in range(3):
            cyl(p["rubber"], 0.25, 0.12, (x, y, 0.32 + k * 0.13), verts=10)
    cone(p["orange_glow"], 0.16, 0.35, (-1.4, -2.0, 0.85), verts=6)
    for x in (1.0, 1.35):
        cyl(p["hazard"], 0.16, 0.45, (x, -2.0, 0.45), verts=10)
    box(p["team"], (0.5, 0.03, 0.32), (-1.25, 1.4, 3.75))  # flag
    tag(p, (-0.75, -1.44, 0.55), (0.8, 0.32))
    tag(p, (1.12, 0.0, 1.95), (0.9, 0.36), "+x")


def grenier(p):
    """Supply depot: welded drums under a team-painted tank, with a ladder, valves and a pipe."""
    plate_floor(p, 1.9)
    for x, y in ((-0.45, -0.45), (0.45, -0.45), (0.45, 0.45), (-0.45, 0.45)):
        cyl(p["rust"], 0.3, 0.75, (x, y, 0.6), verts=12)
        cyl(p["scrap"], 0.31, 0.05, (x, y, 0.8), verts=12)
        cyl(p["scrap"], 0.31, 0.05, (x, y, 0.42), verts=12)
    cyl(p["team"], 0.75, 0.7, (0, 0, 1.33), verts=16)
    for z in (1.08, 1.58):
        cyl(p["scrap"], 0.77, 0.05, (0, 0, z), verts=16)  # straps
    cyl(p["hazard"], 0.76, 0.08, (0, 0, 1.33), verts=16)
    cone(p["scrap"], 0.8, 0.3, (0, 0, 1.83), verts=16)
    cyl(p["steel"], 0.06, 0.2, (0, 0, 2.05), verts=8)  # vent
    ladder(p, 0.0, -0.78, 0.25, 1.7)
    cyl(p["red_glow"], 0.07, 0.03, (0.55, -0.55, 1.2), rot=(math.radians(90), 0, math.radians(45)), verts=10)  # valve wheel
    pipe(p["scrap"], (0.5, 0.5, 1.1), (0.9, 0.9, 0.3), r=0.04)
    lamp(p, (0.0, -0.8, 1.85))
    tag(p, (0.45, -0.765, 0.62), (0.4, 0.2))


def caserne(p):
    """Barracks: a scrap bunker behind sandbags, with firing slits, spotlights, barbed wire and a flag."""
    plate_floor(p, 2.9)
    box(p["scrap"], (2.4, 2.4, 1.1), (0, 0, 0.75))
    for i in range(4):  # welded plates on the walls
        box(p["rust"], (0.5, 0.04, 0.4), (-0.8 + i * 0.55, -1.21, 0.55 + (i % 2) * 0.3))
    corrugated(p["team"], (2.6, 2.6, 0.08), (0, 0, 1.35))
    box(p["hazard"], (2.62, 2.62, 0.06), (0, 0, 1.28))
    box(p["dark"], (0.9, 0.1, 0.8), (0, -1.22, 0.6))  # gate
    for x in (-0.22, 0.22):
        box(p["rust"], (0.4, 0.12, 0.78), (x, -1.23, 0.6))
    box(p["hazard"], (1.0, 0.12, 0.1), (0, -1.23, 1.05))
    for x in (-0.85, 0.85):
        window(p, (0.4, 0.04, 0.08), (x, -1.21, 0.95))  # firing slits
        lamp(p, (x, -1.3, 1.2))
    for i in range(11):  # sandbag ring
        a = i / 11 * math.tau
        x, y = math.cos(a) * 1.38, math.sin(a) * 1.38
        if y < -1.0 and abs(x) < 0.7:
            continue  # keep the gate clear
        ball(p["khaki"], 0.24, (x, y, 0.3), scale=(1.2, 0.7, 0.45), seg=8, rings=4)
        ball(p["khaki"], 0.22, (x * 0.98, y * 0.98, 0.48), scale=(1.15, 0.7, 0.45), seg=8, rings=4)
    for x, y in ((-1.2, -1.2), (1.2, -1.2), (1.2, 1.2), (-1.2, 1.2)):
        cone(p["steel"], 0.06, 0.45, (x, y, 1.6), verts=5)  # spikes
    for s in (-1, 1):  # barbed wire along the roof edge
        pipe(p["steel"], (-1.25, s * 1.25, 1.5), (1.25, s * 1.25, 1.5), r=0.012, verts=4)
        pipe(p["steel"], (s * 1.25, -1.25, 1.5), (s * 1.25, 1.25, 1.5), r=0.012, verts=4)
    box(p["scrap"], (0.5, 0.5, 0.35), (-0.6, 0.6, 1.55))  # roof vent
    for i in range(3):
        box(p["dark"], (0.4, 0.02, 0.04), (-0.6, 0.34, 1.45 + i * 0.1))
    cyl(p["steel"], 0.03, 1.4, (0.9, 0.9, 2.05), verts=6)
    box(p["team"], (0.55, 0.03, 0.35), (1.17, 0.9, 2.55))  # flag
    cyl(p["steel"], 0.1, 0.16, (0.7, -0.9, 1.5), rot=(math.radians(-70), 0, 0), verts=10)  # spotlight
    cyl(p["lamp_glow"], 0.08, 0.02, (0.7, -0.97, 1.47), rot=(math.radians(-70), 0, 0), verts=10)
    tag(p, (-0.72, -1.235, 0.5), (0.6, 0.28))
    tag(p, (1.215, 0.25, 0.7), (0.9, 0.4), "+x")


def mine(p):
    """Energy rig: lattice derrick, pumpjack, storage tank, gas flare and glowing pipelines."""
    cyl(p["concrete"], 1.45, 0.3, (0, 0, 0.15), verts=20)
    box(p["hazard"], (2.6, 0.1, 0.05), (0, -1.3, 0.31))
    legs = ((-0.6, -0.6), (0.6, -0.6), (0.6, 0.6), (-0.6, 0.6))
    top = 3.0
    for x, y in legs:  # derrick legs leaning in to a point
        pipe(p["scrap"], (x * 1.0, y * 1.0, 0.3), (x * 0.25, y * 0.25, top), r=0.05, verts=6)
    for z in (0.9, 1.5, 2.1, 2.6):
        f = 1 - (z - 0.3) / (top - 0.3) * 0.75
        corners = [(x * f, y * f, z) for x, y in legs]
        for i in range(4):
            pipe(p["rust"], corners[i], corners[(i + 1) % 4], r=0.025, verts=5)
    box(p["team"], (0.6, 0.6, 0.25), (0, 0, top + 0.1))
    ball(p["red_glow"], 0.06, (0, 0, top + 0.3), seg=6, rings=4)
    pipe(p["steel"], (0, 0, 0.3), (0, 0, top), r=0.04, verts=6)  # drill string
    # Pumpjack: base, walking beam, horse head, counterweight.
    box(p["scrap"], (0.2, 0.2, 0.8), (0.95, -0.55, 0.7))
    box(p["hazard"], (1.3, 0.12, 0.12), (0.85, -0.55, 1.12), rot=(0, math.radians(12), 0))
    box(p["scrap"], (0.18, 0.2, 0.35), (0.25, -0.55, 1.12))
    cyl(p["rust"], 0.22, 0.14, (1.45, -0.55, 0.55), rot=(math.radians(90), 0, 0), verts=12)
    # Storage tank and generator.
    cyl(p["team"], 0.38, 0.9, (-0.85, 0.75, 0.75), verts=14)
    cyl(p["scrap"], 0.4, 0.05, (-0.85, 0.75, 1.2), verts=14)
    box(p["rust"], (0.5, 0.5, 0.45), (-0.95, -0.7, 0.52))
    for i in range(3):
        box(p["dark"], (0.02, 0.4, 0.04), (-0.69, -0.7, 0.42 + i * 0.1))
    # Gas flare with its flame.
    pipe(p["scrap"], (1.0, 0.9, 0.3), (1.0, 0.9, 2.0), r=0.05)
    cone(p["orange_glow"], 0.1, 0.35, (1.0, 0.9, 2.2), verts=6)
    # Glowing energy pipes into the ground.
    pipe(p["purple_glow"], (0.3, 0.4, 0.35), (-0.85, 0.75, 0.35), r=0.09)
    pipe(p["purple_glow"], (-0.3, -0.2, 0.35), (-0.95, -0.7, 0.35), r=0.07)
    lamp(p, (0.0, -0.95, 1.2))
    tag(p, (-0.95, -0.96, 0.55), (0.42, 0.21))


# Mineral fields: outcrops where crystal veins break through slabs of rock, not crystals sitting on the ground.
def crystal(p, mat, base, tilt, length, radius, tip_mat=None):
    """A hexagonal crystal tapering to a faceted point, growing from `base` along `tilt` (x, z rotation in radians);
    the point can be of a paler crystal, as light gathers there."""
    body = cyl(p[mat], radius, length, (0, 0, length / 2), verts=6, r2=radius * 0.78)
    tip = cone(p[tip_mat or mat], radius * 0.78, radius * 2.4, (0, 0, length + radius * 1.2), verts=6)
    for o in (body, tip):
        # Bake the offset into the mesh so both pieces pivot around the crystal's base.
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
        o.rotation_euler = (tilt[0], 0, tilt[1])
        o.location = base
    # Rotation and location are applied when the model is joined.
    return body, tip


def geode(p, seed, r, loc, lean, name="geode"):
    """A stone shell split open: a flat cut face (tilted by `lean` radians towards `seed`'s direction, so it shows
    from above whatever way the field is turned) with a thin pale agate band, an ochre lining sloping into a hollow,
    and a glowing core. Partly buried."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    off = Vector((seed * 3.1, seed * 1.7, seed * 0.9))
    for v in bm.verts:
        v.co *= 1 + 0.16 * noise.noise(v.co * 1.6 + off)
        v.co.z *= 0.85
    a = seed * 2.4
    n = Vector((math.cos(a) * math.sin(lean), math.sin(a) * math.sin(lean), math.cos(lean)))
    cut = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n * 0.22, plane_no=n, clear_outer=True)
    face = bmesh.ops.holes_fill(bm, edges=[e for e in cut["geom_cut"] if isinstance(e, bmesh.types.BMEdge)], sides=0)["faces"]
    # Concentric rings inwards: shell wall, agate band, lining sloping down, then the hollow's glowing floor.
    for slot, thick, depth in ((0, 0.1, 0.0), (1, 0.07, 0.0), (2, 0.22, -0.16), (2, 0.08, -0.06)):
        ring = bmesh.ops.inset_region(bm, faces=face, thickness=thick, depth=depth)["faces"]
        for f in ring:
            f.material_index = slot
    for f in face:
        f.material_index = 3
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.scale(bm, vec=(r, r, r), verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in ("rock_geode", "geode_band", "geode_lining", "geode_core"):
        me.materials.append(p[m])
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    o.location = (loc[0], loc[1], r * 0.4)
    return o


def geode_field(p, seed, big, small):
    """A mineral field of glowing geodes. `big` geodes stay till the field runs dry; each of the `small` ones is a
    part (geode_a, geode_b, geode_c) the game hides as the field is mined, the first one first."""
    r = lambda k: ((seed * 7919 + k * 104729) % 1000) / 1000
    for i, (size, x, y) in enumerate(big):
        geode(p, seed * 10 + i, size, (x, y), 0.25 + 0.15 * r(i))
    for i, (size, x, y) in enumerate(small):
        name = f"geode_{'abc'[i]}"
        JOINTS[name] = (x, y, 0.0)
        geode(p, seed * 10 + 5 + i, size, (x, y), 0.3 + 0.2 * r(i + 9), name)
    # Shell chips and grit round the field.
    for j in range(10):
        ang = r(j + 20) * math.tau
        d = 0.5 + r(j + 40) * 0.4
        o = rock_mesh(p, seed * 31 + j, 1.0, (0, 0, 0), squash=0.6)
        o.data.materials[0] = p["rock_geode"]
        sz = 0.04 + r(j + 60) * 0.05
        o.scale = (sz, sz * 0.8, sz * 0.6)
        o.location = (math.cos(ang) * d, math.sin(ang) * d, 0.0)


def minerai(p):
    geode_field(p, 1, [(0.4, -0.05, 0.05)], [(0.26, 0.48, -0.22), (0.22, -0.45, -0.35), (0.16, 0.12, 0.55)])


def minerai_1(p):
    geode_field(p, 2, [(0.34, 0.15, 0.1), (0.24, -0.35, 0.3)], [(0.22, -0.3, -0.35), (0.18, 0.5, -0.3), (0.14, 0.55, 0.35)])


def minerai_2(p):
    geode_field(p, 3, [(0.44, 0.0, 0.0)], [(0.2, -0.5, 0.15), (0.24, 0.35, -0.4), (0.15, -0.15, -0.55)])


def minerai_3(p):
    geode_field(p, 4, [(0.32, -0.2, 0.0), (0.3, 0.3, 0.2)], [(0.2, 0.25, -0.45), (0.17, -0.55, -0.2), (0.13, -0.1, 0.55)])


def puits(p):
    """An energy well: a crater with a raised, broken rim, glowing fissures and a sunken pool of light."""
    cyl(p["rock"], 1.3, 0.1, (0, 0, -0.02), verts=18)  # basin floor
    cyl(p["purple_glow"], 0.75, 0.08, (0, 0, 0.03), verts=16)
    cyl(p["purple_deep"], 0.38, 0.1, (0, 0, 0.05), verts=12)
    for i in range(11):  # rim of slabs leaning outwards
        a = i / 11 * math.tau + 0.2
        size = 0.32 + (i % 3) * 0.08
        o = boulder(p, 60 + i, 1.0, (0, 0, 0), squash=1.0)
        o.scale = (size, size * 0.7, size * 0.9)
        o.rotation_euler = (0.5 * math.cos(a), 0.5 * math.sin(a), a)
        o.location = (math.cos(a) * 1.25, math.sin(a) * 1.25, 0.1)
    for i in range(7):  # fissures running out from the pool
        a = i / 7 * math.tau + 0.4
        pipe(p["purple_glow"], (math.cos(a) * 0.7, math.sin(a) * 0.7, 0.04), (math.cos(a + 0.15) * 1.45, math.sin(a + 0.15) * 1.45, 0.02), r=0.035, verts=4)
    for i in range(5):  # crystal growths around the rim
        a = i / 5 * math.tau
        crystal(p, "purple_glow", (math.cos(a) * 1.0, math.sin(a) * 1.0, 0.0), (0.6, a + math.pi / 2), 0.25 + (i % 2) * 0.15, 0.06)


# ------------------------------------------------------------------ Isdaris: 1930s-50s science fiction, Art Deco, light

def ring(m, major, minor, loc, rot=(0, 0, 0), seg=24, name="ring"):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=seg, minor_segments=6, location=loc, rotation=rot)
    return _finish(bpy.context.active_object, m, name)


def fins(p, m, n, radius, z, height, depth=0.04, width=0.25, tilt=0.0):
    """Art Deco fins radiating around an axis."""
    for i in range(n):
        a = i / n * math.tau
        box(m, (depth, width, height), (math.cos(a) * radius, math.sin(a) * radius, z), rot=(0, tilt, a))


def moissonneur(p):
    """Harvester robot: a hovering chrome disc with a glowing ring, two collector arms and an antigravity glow."""
    ball(p["ivory"], 0.22, (0, 0, 0.42), scale=(1.2, 1.2, 0.55), seg=16, rings=8)
    ring(p["cyan_glow"], 0.25, 0.025, (0, 0, 0.4))
    ball(p["chrome"], 0.11, (0, -0.05, 0.52), scale=(1, 1, 0.8), seg=12, rings=6)  # sensor dome
    cyl(p["cyan_glow"], 0.04, 0.02, (0, -0.15, 0.53), rot=(math.radians(90), 0, 0), verts=10)  # eye
    for s in (-1, 1):
        pipe(p["chrome"], (s * 0.2, -0.05, 0.38), (s * 0.28, -0.25, 0.22), r=0.025, verts=6)
        cone(p["gold"], 0.04, 0.12, (s * 0.28, -0.27, 0.18), rot=(math.radians(160), 0, 0), verts=6)
    box(p["team"], (0.06, 0.18, 0.04), (0, 0.18, 0.46))  # tail fin
    cyl(p["cyan_glow"], 0.12, 0.03, (0, 0, 0.18), verts=14)  # antigravity glow


def archer(p):
    """Slender warrior in ivory armour with gold trims, a crested helmet with a glowing visor, a long plasma rifle."""
    head = humanoid(p, p["ivory"], height=1.12, bulk=0.88, armor=p["gold"])
    soften(box(p["gold"], (0.28, 0.05, 0.03), (0, -0.09, 0.62)))  # collar trim
    for s in (-1, 1):
        box(p["team"], (0.04, 0.22, 0.2), (s * 0.2, 0.02, 0.72), rot=(0.3, 0, 0))  # shoulder fins
    ball(p["ivory"], 0.1, (0, 0, head + 0.03), scale=(0.9, 1.1, 1.15), seg=12, rings=6)  # helmet
    box(p["gold"], (0.02, 0.2, 0.12), (0, 0.02, head + 0.12))  # crest
    box(p["cyan_glow"], (0.14, 0.02, 0.03), (0, -0.095, head + 0.02))  # visor
    cyl(p["chrome"], 0.028, 0.7, (0.13, -0.32, 0.55), rot=(math.radians(90), 0, 0), verts=8)  # rifle
    for k in range(3):
        ring(p["cyan_glow"], 0.045, 0.012, (0.13, -0.42 - k * 0.09, 0.55), rot=(math.radians(90), 0, 0), seg=12)
    box(p["gold"], (0.05, 0.14, 0.08), (0.13, -0.06, 0.52))
    cone(p["team"], 0.14, 0.5, (0, 0.1, 0.42), rot=(math.radians(-8), 0, 0), verts=4)  # cape


def creature(p):
    """Vat-grown horror: a lump of muscle with a random number of blade-tipped arms, glowing veins."""
    ball(p["flesh"], 0.26, (0, 0, 0.3), scale=(1.1, 1.2, 0.85), seg=12, rings=8)
    ball(p["flesh"], 0.14, (0, -0.2, 0.34), scale=(1, 1, 0.8), seg=10, rings=6)
    for k in range(5):
        a = -0.6 + k * 0.3
        s = -1 if k % 2 else 1
        base = (s * 0.18, -0.05 + a * 0.2, 0.32)
        tip = (s * 0.42, -0.25 + a * 0.3, 0.12 + (k % 3) * 0.08)
        pipe(p["flesh"], base, tip, r=0.04, verts=5)
        cone(p["bone"], 0.03, 0.18, tip, rot=(math.radians(150), 0, s * 0.6), verts=4)
    for k in range(4):
        pipe(p["violet_glow"], (0.05 * k - 0.08, 0.1, 0.5), (0.1 * k - 0.15, -0.15, 0.4), r=0.012, verts=4)
    box(p["team"], (0.12, 0.06, 0.04), (0, 0.24, 0.45))  # implant tag


def druide(p):
    """Psychic master: a flared robe, a tall crested headpiece, gold bands and an orb of energy above the hand."""
    head = humanoid(p, p["ivory"], height=1.1, bulk=0.9, armor=p["gold"])
    cone(p["team"], 0.3, 0.55, (0, 0, 0.27), verts=10)  # flared robe
    for z in (0.12, 0.3):
        ring(p["gold"], 0.3 - z * 0.45, 0.015, (0, 0, z))
    cone(p["gold"], 0.09, 0.32, (0, 0.02, head + 0.18), verts=8)  # headpiece
    ring(p["cyan_glow"], 0.12, 0.012, (0, 0.02, head + 0.12), rot=(math.radians(90), 0, 0))  # halo
    ball(p["violet_glow"], 0.07, (0.24, -0.18, 0.75), seg=10, rings=6)  # energy orb
    ring(p["violet_glow"], 0.1, 0.01, (0.24, -0.18, 0.75), rot=(0.6, 0.3, 0))


def obelisque(p):
    """Command obelisk: stepped plinth, a tapering spire with light strips, a floating beam ring at the top."""
    for i, (sz, z) in enumerate(((4.8, 0.15), (4.0, 0.45), (3.0, 0.75))):
        box(p["ivory"] if i % 2 == 0 else p["chrome"], (sz, sz, 0.3), (0, 0, z))
        box(p["gold"], (sz + 0.04, sz + 0.04, 0.05), (0, 0, z + 0.15))
    cyl(p["ivory"], 0.95, 3.6, (0, 0, 2.7), verts=4, r2=0.35).rotation_euler = (0, 0, 0)
    for k in range(4):  # vertical light strips on each face
        a = k / 4 * math.tau + math.pi / 4
        box(p["cyan_glow"], (0.06, 0.08, 3.0), (math.cos(a) * 0.5, math.sin(a) * 0.5, 2.5), rot=(0, -0.16 * math.cos(a - math.pi / 4) * 0, a))
    fins(p, p["team"], 4, 1.2, 1.5, 1.2, width=0.6)
    ring(p["gold"], 0.6, 0.06, (0, 0, 4.7))
    ring(p["cyan_glow"], 0.45, 0.035, (0, 0, 5.05))
    ball(p["cyan_glow"], 0.16, (0, 0, 4.7), seg=12, rings=6)
    for x, y in ((-2.1, -2.1), (2.1, -2.1), (2.1, 2.1), (-2.1, 2.1)):  # corner lamps
        cyl(p["chrome"], 0.08, 0.6, (x, y, 0.6), verts=8)
        ball(p["cyan_glow"], 0.1, (x, y, 0.95), seg=8, rings=4)


def reservepsy(p):
    """Psy reserve, sober like the other Isdaris buildings: a low ivory drum with chrome bands, a flat pale shell
    over it, a thin cyan seam where the stored energy shows, and the team colour on two plain pylons."""
    cyl(p["ivory"], 0.92, 0.22, (0, 0, 0.11), verts=24)
    cyl(p["ivory"], 0.78, 0.42, (0, 0, 0.43), verts=24)
    # Two levels of dotted light, separate parts so the game turns them (in opposite directions).
    for k, z in enumerate((0.3, 0.62)):
        part = f"psyband_{k}"
        JOINTS[part] = (0, 0, z)
        ring(p["chrome"], 0.8, 0.03, (0, 0, z), seg=24, name=part)
        for i in range(12):
            a = (i + 0.5 * k) / 12 * math.tau
            box(p["cyan_glow"], (0.022, 0.13, 0.04), (math.cos(a) * 0.83, math.sin(a) * 0.83, z), rot=(0, 0, a), name=part)
    cyl(p["cyan_glow"], 0.79, 0.04, (0, 0, 0.67), verts=24)  # energy seam
    ball(p["concrete"], 0.74, (0, 0, 0.68), scale=(1, 1, 0.32), seg=24, rings=8)  # flat shell
    for s in (-1, 1):
        box(p["ivory"], (0.16, 0.16, 0.8), (s * 0.85, 0, 0.4))
        box(p["team"], (0.17, 0.05, 0.5), (s * 0.85, -0.08, 0.45))


def portail(p):
    """Gate: a great gold arch on a stepped base, filled with a sheet of light where warriors arrive."""
    for sz, z in ((2.9, 0.12), (2.3, 0.35)):
        box(p["ivory"], (sz, sz, 0.24), (0, 0, z))
    ring(p["gold"], 1.05, 0.14, (0, 0, 1.4), rot=(math.radians(90), 0, 0), seg=28)
    ring(p["chrome"], 0.88, 0.05, (0, 0, 1.4), rot=(math.radians(90), 0, 0), seg=28)
    cyl(p["cyan_glow"], 0.85, 0.04, (0, 0, 1.4), rot=(math.radians(90), 0, 0), verts=24)  # energy sheet
    for s in (-1, 1):
        box(p["ivory"], (0.35, 0.5, 1.3), (s * 1.0, 0, 0.95))
        box(p["team"], (0.06, 0.52, 1.0), (s * 1.18, 0, 1.0))
        box(p["cyan_glow"], (0.06, 0.06, 0.9), (s * 0.82, -0.26, 0.95))
    cone(p["gold"], 0.12, 0.5, (0, 0, 2.7), verts=8)


def recepteur(p):
    """Receptor on an energy well: three curved chrome arms converging over the well, a beam of light rising."""
    cyl(p["ivory"], 1.4, 0.25, (0, 0, 0.12), verts=18)
    ring(p["gold"], 1.35, 0.05, (0, 0, 0.26))
    for k in range(3):
        a = k / 3 * math.tau
        pipe(p["chrome"], (math.cos(a) * 1.1, math.sin(a) * 1.1, 0.25), (math.cos(a) * 0.5, math.sin(a) * 0.5, 1.6), r=0.09, verts=8)
        box(p["team"], (0.05, 0.3, 0.5), (math.cos(a) * 0.95, math.sin(a) * 0.95, 0.65), rot=(0, 0.5, a))
    ring(p["chrome"], 0.5, 0.07, (0, 0, 1.6))
    cyl(p["violet_glow"], 0.18, 1.6, (0, 0, 1.0), verts=10)  # beam
    ball(p["violet_glow"], 0.25, (0, 0, 1.75), seg=12, rings=6)


# ------------------------------------------------------------------ doodads (scenery, render only)

def rock_mesh(p, seed, size, loc=(0, 0, 0), squash=0.7):
    """A lumpy boulder: a low-poly sphere with each vertex pushed in or out."""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=size, location=loc)
    o = bpy.context.active_object
    for i, v in enumerate(o.data.vertices):
        k = 0.75 + 0.5 * (((i * 7919 + seed * 104729) % 1000) / 1000)
        v.co = v.co * k
        v.co.z *= squash
    return _finish(o, p["boulder"], "rock")


def boulder(p, seed, size, loc=(0, 0, 0), squash=0.8):
    """A weathered boulder: a finer sphere warped by a few smooth waves and a little grit, then rounded and
    shaded smooth, so it reads as worn stone rather than a cut gem."""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=size, location=loc)
    o = bpy.context.active_object
    s1, s2, s3 = seed * 1.7, seed * 2.3, seed * 3.1
    for i, v in enumerate(o.data.vertices):
        c = v.co / max(size, 1e-3)
        k = 1 + 0.24 * math.sin(3.1 * c.x + s1) + 0.18 * math.sin(4.7 * c.y + s2) + 0.14 * math.sin(6.3 * c.z + s3) + 0.06 * math.sin(11 * (c.x + c.z) + s1)
        k += 0.05 * ((((i * 7919 + seed * 104729) % 1000) / 1000) - 0.5)
        v.co = v.co * k
        v.co.z *= squash
        if v.co.z < -size * 0.25:
            v.co.z = -size * 0.25  # flat underside, sitting in the ground
    soften(o, 1)
    return _finish(o, p["boulder"], "rock")


def eroded(p, seed, size, loc=(0, 0, 0), squash=0.7, subdiv=2):
    """A weathered rock for the scenery: a sphere worn by broad lumps and hollows, its sides stepped by soft strata,
    a flat underside, shaded smooth; its grain and cracks come from the baked rock texture (rock_texture)."""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=1.0, location=(0, 0, 0))
    o = bpy.context.active_object
    off = Vector((seed * 3.7, seed * 1.3, seed * 2.9))
    for v in o.data.vertices:
        c = v.co.copy()
        k = 1 + 0.36 * noise.fractal(c * 1.3 + off, 0.6, 2.0, 3) + 0.1 * noise.noise(c * 3.3 + off)
        c *= k
        c.z *= squash
        # Soft strata: the sides pulled a little toward level steps, as worn rock splits along its beds.
        step = 0.16
        c.z += (round(c.z / step) * step - c.z) * 0.55
        if c.z < -0.3 * squash:
            c.z = -0.3 * squash  # flat underside, sitting in the ground
        v.co = c * size
    for poly in o.data.polygons:
        poly.use_smooth = True
    o.location = loc
    return _finish(o, p["boulder"], "rock")


def rocks_a(p):
    eroded(p, 1, 0.5, (0, 0, 0.15))
    eroded(p, 2, 0.28, (0.45, 0.2, 0.05), subdiv=1)


def rocks_b(p):
    eroded(p, 3, 0.8, (0, 0, 0.25), squash=0.55)
    eroded(p, 4, 0.35, (-0.6, -0.3, 0.05), subdiv=1)
    eroded(p, 5, 0.22, (0.5, -0.5, 0.0), subdiv=1)


def pebbles(p):
    for i, (x, y) in enumerate(((0, 0), (0.3, 0.15), (-0.25, 0.2), (0.1, -0.3), (-0.3, -0.2))):
        eroded(p, 10 + i, 0.09 + (i % 3) * 0.04, (x, y, 0.02), subdiv=1)


def limb(m, pts, r0, r1, sides=5):
    """A tapering tube along `pts` (a curve with a bevel), turned into a mesh: branches and trunks."""
    cu = bpy.data.curves.new("limb", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = 1.0
    cu.bevel_resolution = 0
    cu.resolution_u = 2
    cu.use_fill_caps = True
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for i, (pt, q) in enumerate(zip(sp.points, pts)):
        pt.co = (*q, 1)
        pt.radius = r0 + (r1 - r0) * i / (len(pts) - 1)
    o = bpy.data.objects.new("limb", cu)
    bpy.context.collection.objects.link(o)
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target="MESH")
    o = bpy.context.active_object
    o.data.materials.clear()
    o.data.materials.append(m)
    for poly in o.data.polygons:
        poly.use_smooth = True
    return o


def dead_tree(p):
    """An alien tree: a slate-blue trunk twisting up like a spiral of coral, its branches forking and curling up,
    each tip a cluster of pale glassy buds. Nothing of an Earth tree but its height."""
    bark, glass = p["alien_bark"], p["alien_glass"]
    at = lambda z: Vector((0.13 * math.sin(z * 4.2), 0.13 * math.cos(z * 3.1) - 0.13, z))
    limb(bark, [tuple(at(z)) for z in (0, 0.3, 0.6, 0.9, 1.2, 1.45)], 0.11, 0.04)

    def buds(tip, n, r):
        for b in range(n):
            ball(glass, r * (1 - 0.18 * b), (tip.x + r * 0.9 * math.cos(b * 2.1), tip.y + r * 0.9 * math.sin(b * 2.1), tip.z + r * 0.6 * b), seg=5, rings=3)

    for k in range(6):
        a = k * 2.4 + 0.3
        base = at(0.5 + 0.15 * k)
        d = Vector((math.cos(a), math.sin(a), 0))
        mid = base + d * 0.22 + Vector((0, 0, 0.12))
        tip = mid + d * 0.18 + Vector((-d.y, d.x, 0)) * 0.08 + Vector((0, 0, 0.2))
        limb(bark, [tuple(base), tuple(mid), tuple(tip)], 0.035, 0.014)
        buds(tip, 2, 0.06)
        # A fork from the middle, curling the other way.
        fork = mid + d * 0.12 + Vector((d.y, -d.x, 0)) * 0.12 + Vector((0, 0, 0.14))
        limb(bark, [tuple(mid), tuple(fork)], 0.02, 0.01)
        buds(fork, 1, 0.045)
    buds(at(1.45) + Vector((0, 0, 0.04)), 3, 0.075)


def lathe(m, profile, loc, seed, sides=8, wobble=0.12):
    """A worn column: a surface of revolution through (radius, height) rings, each vertex pushed in or out a little."""
    bm = bmesh.new()
    rings = []
    for i, (r, z) in enumerate(profile):
        ring = []
        for k in range(sides):
            a = k / sides * math.tau
            w = 1 + wobble * noise.noise(Vector((math.cos(a) * 1.5, math.sin(a) * 1.5, z * 3 + seed)))
            ring.append(bm.verts.new((math.cos(a) * r * w, math.sin(a) * r * w, z)))
        rings.append(ring)
    for lo, hi in zip(rings, rings[1:]):
        for k in range(sides):
            bm.faces.new((lo[k], lo[(k + 1) % sides], hi[(k + 1) % sides], hi[k]))
    bm.faces.new(rings[-1])
    me = bpy.data.meshes.new("lathe")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("lathe", me)
    bpy.context.collection.objects.link(o)
    me.materials.append(m)
    for poly in me.polygons:
        poly.use_smooth = True
    o.location = loc
    return o


def yardang(p):
    """A wind-carved ridge: blunt upwind, tapering downwind, low and grooved along the wind."""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1.0)
    o = bpy.context.active_object
    for v in o.data.vertices:
        c = v.co.copy()
        t = (c.x + 1) / 2
        c.y *= 0.45 * (1 - 0.6 * t)
        c.z *= 0.55 * (1 - 0.55 * t)
        c.z += 0.04 * math.sin(c.y * 30) * max(c.z, 0)
        c.x *= 1.5
        c *= 1 + 0.08 * noise.noise(c * 3)
        c.z = max(c.z, -0.05)
        v.co = c
    for poly in o.data.polygons:
        poly.use_smooth = True
    o.location = (0, 0, 0.04)
    _finish(o, p["rock_mars"], "rock")


def hoodoos(p):
    """Fairy chimneys: soft pillars pinched at the waist, each under a harder, darker cap stone."""
    for i, (x, y, h) in enumerate(((0, 0, 1.2), (0.5, 0.3, 0.85), (-0.38, 0.4, 0.6))):
        k = (h / 1.2) ** 0.4
        lathe(p["rock_mars_pale"], [(0.24 * k, 0), (0.2 * k, h * 0.3), (0.13 * k, h * 0.65), (0.16 * k, h * 0.92)], (x, y, 0), seed=i, sides=7)
        cap = eroded(p, 60 + i, 0.27 * k, (x, y, h * 0.95), squash=0.35, subdiv=1)
        cap.data.materials[0] = p["rock_mars_dark"]


def mesa(p):
    """A small layered mesa: stacked beds of red, ochre and pale rock, flat-topped, the sides stepped."""
    z = 0.0
    for i, m in enumerate(("rock_mars_dark", "rock_mars", "rock_mars_pale", "rock_mars", "rock_mars_pale")):
        h = 0.13 + 0.04 * (i % 2)
        r = 0.8 - i * 0.085
        lathe(p[m], [(r, 0), (r * 0.94, h)], (0, 0, z), seed=i * 3, sides=10, wobble=0.14)
        z += h
    eroded(p, 70, 0.22, (0.72, -0.42, 0.04), subdiv=1).data.materials[0] = p["rock_mars"]


def fossil(p):
    """The fossil of a giant beast: a spine of vertebrae and curved ribs rising out of the sand, sun-bleached."""
    bone = p["bone"]
    for i in range(6):
        x = -0.8 + i * 0.3
        box(bone, (0.15, 0.18, 0.12), (x, 0, 0.07), rot=(0, 0, 0.12 * i))
        h = 0.8 - abs(i - 2.5) * 0.14
        for side in (-1, 1):
            pts = [(x, side * (0.08 + 0.45 * math.sin(t / 4 * math.pi * 0.9)), 0.04 + h * math.sin(t / 4 * math.pi)) for t in range(5)]
            limb(bone, pts, 0.032, 0.014, sides=4)
    ball(bone, 0.24, (1.1, 0, 0.15), scale=(1.4, 0.9, 0.8), seg=8, rings=5)


def pillars(p):
    """Dust-scoured pillars: tall, lean columns worn into knobs and waists by the sand-laden wind."""
    for i, (x, y, h) in enumerate(((0, 0, 1.5), (0.42, -0.3, 1.05), (-0.32, 0.34, 0.75))):
        n = 6
        prof = [(0.14 + 0.05 * math.sin(k * 1.9 + i), h * k / n) for k in range(n + 1)]
        prof[0] = (0.2, 0)
        lathe(p["rock_mars"], prof, (x, y, 0), seed=10 + i, sides=7, wobble=0.18)


def dry_bush(p):
    for k in range(7):
        a = k / 7 * math.tau
        b = cyl(p["drygrass"], 0.03, 0.4, (0, 0, 0), verts=4, r2=0.005)
        b.rotation_euler = (0.6, 0, a)
        b.location = (math.sin(a) * 0.08, -math.cos(a) * 0.08, 0.15)


def bones(p):
    ball(p["bone"], 0.16, (0, 0, 0.1), scale=(1.3, 1, 0.8), seg=8, rings=5)  # skull
    for k in range(4):
        cyl(p["bone"], 0.03, 0.5, (0.3, -0.2 + k * 0.13, 0.04), rot=(0, math.radians(90), 0.3 * k), verts=5)


def crates(p):
    """Two stacked cargo crates and a third knocked over, hazard-striped."""
    box(p["scrap"], (0.6, 0.45, 0.4), (0, 0, 0.2))
    box(p["hazard"], (0.62, 0.05, 0.08), (0, -0.23, 0.3))
    box(p["rust"], (0.45, 0.4, 0.32), (0.04, 0.02, 0.56), rot=(0, 0, 0.2))
    box(p["scrap"], (0.4, 0.35, 0.35), (-0.45, 0.35, 0.15), rot=(0.25, 0.1, 0.9))
    for x in (-0.31, 0.31):
        box(p["dark"], (0.03, 0.47, 0.42), (x, 0, 0.2))  # ribs


def barrier(p):
    """Concrete road barriers, one cracked and tipped over, with a faded hazard band."""
    for k, (x, rz, rx) in enumerate(((-0.35, 0.05, 0), (0.4, 0.4, 1.35))):
        z = 0.2 if rx == 0 else 0.13
        box(p["concrete"], (0.7, 0.2, 0.22), (x, 0, z), rot=(rx, 0, rz))
        box(p["concrete"], (0.7, 0.12, 0.2), (x, 0, z + 0.18 if rx == 0 else z), rot=(rx, 0, rz))
        if k == 0:
            box(p["hazard"], (0.71, 0.13, 0.05), (x, 0, 0.32), rot=(rx, 0, rz))
    box(p["concrete"], (0.18, 0.15, 0.1), (0.05, 0.3, 0.05), rot=(0.3, 0.4, 0.7))  # chunk


def vending(p):
    """A dead street kiosk: a tall box with a cracked, still-glowing alien screen and a slot."""
    box(p["scrap"], (0.45, 0.35, 0.95), (0, 0, 0.48))
    box(p["dark"], (0.5, 0.4, 0.06), (0, 0, 0.98))
    box(p["cyan_glow"], (0.34, 0.02, 0.45), (0, -0.18, 0.62))
    box(p["dark_glass"], (0.12, 0.03, 0.2), (0.08, -0.18, 0.55), rot=(0, 0.3, 0.6))  # crack
    box(p["red_glow"], (0.06, 0.02, 0.03), (-0.12, -0.18, 0.3))
    box(p["dark"], (0.25, 0.04, 0.06), (0.05, -0.18, 0.2))  # slot
    cyl(p["rubber"], 0.03, 0.6, (0.3, 0.1, 0.05), rot=(0, math.radians(90), 0.4), verts=5)  # loose cable


def trash(p):
    """A tipped bin and a heap of black bags."""
    cyl(p["scrap"], 0.16, 0.42, (0.25, 0.15, 0.16), rot=(math.radians(80), 0, 0.5), verts=10)
    for x, y, s in ((-0.1, 0, 0.18), (-0.3, 0.12, 0.15), (-0.15, -0.2, 0.14), (0.05, -0.15, 0.12)):
        ball(p["rubber"], s, (x, y, s * 0.8), scale=(1.1, 1, 0.85), seg=8, rings=5)
    box(p["hazard"], (0.12, 0.08, 0.02), (0.15, -0.3, 0.01), rot=(0, 0, 0.7))


def vent(p):
    """A rooftop-style air vent on the deck: a housing, a grille, a fan and pipes into the plates."""
    box(p["scrap"], (0.6, 0.6, 0.3), (0, 0, 0.15))
    cyl(p["dark"], 0.24, 0.04, (0, 0, 0.31), verts=14)
    for k in range(4):
        box(p["steel"], (0.42, 0.04, 0.02), (0, 0, 0.34), rot=(0, 0, k * math.pi / 4))  # fan blades
    for y in (-0.22, -0.11, 0.0, 0.11, 0.22):
        box(p["steel"], (0.02, 0.5, 0.02), (0.31, y * 0, 0.15 + y * 0.4), rot=(0, 0, math.radians(90)))
    pipe(p["rust"], (-0.3, 0.2, 0.2), (-0.55, 0.2, 0.02), r=0.05)
    pipe(p["rust"], (-0.3, -0.15, 0.12), (-0.5, -0.35, 0.02), r=0.04)


def terminal(p):
    """A broken public terminal on a post, its holo screen flickering magenta."""
    cyl(p["scrap"], 0.08, 0.1, (0, 0, 0.05), verts=8)
    cyl(p["steel"], 0.04, 0.8, (0, 0, 0.45), verts=8)
    box(p["dark"], (0.36, 0.08, 0.26), (0, 0, 0.9), rot=(0.3, 0, 0))
    box(p["purple_glow"], (0.3, 0.02, 0.2), (0, -0.05, 0.91), rot=(0.3, 0, 0))
    box(p["dark_glass"], (0.14, 0.03, 0.1), (-0.07, -0.06, 0.92), rot=(0.3, 0, 0.5))  # shattered corner
    box(p["dark"], (0.1, 0.06, 0.06), (0.3, 0.2, 0.03), rot=(0, 0, 0.8))  # fallen panel


def cables(p):
    """A cable drum and a tangle of thick cables and pipe sections."""
    cyl(p["rust"], 0.26, 0.05, (0, -0.12, 0.26), rot=(math.radians(90), 0, 0), verts=14)
    cyl(p["rust"], 0.26, 0.05, (0, 0.12, 0.26), rot=(math.radians(90), 0, 0), verts=14)
    cyl(p["rubber"], 0.18, 0.22, (0, 0, 0.26), rot=(math.radians(90), 0, 0), verts=12)
    pipe(p["rubber"], (0.1, 0.0, 0.1), (0.6, 0.2, 0.03), r=0.03)
    pipe(p["rubber"], (0.6, 0.2, 0.03), (0.75, -0.2, 0.03), r=0.03)
    cyl(p["scrap"], 0.07, 0.7, (-0.35, 0.35, 0.07), rot=(0, math.radians(90), 0.7), verts=8)
    cyl(p["scrap"], 0.07, 0.5, (-0.4, 0.2, 0.2), rot=(0.3, math.radians(80), 0.5), verts=8)


def rubble(p):
    """Fallen concrete from the towers: broken slabs with bent rebar sticking out."""
    box(p["concrete"], (0.6, 0.45, 0.1), (0, 0, 0.06), rot=(0.1, 0.08, 0.3))
    box(p["concrete"], (0.4, 0.3, 0.1), (0.2, 0.15, 0.17), rot=(0.4, 0.2, 0.9))
    box(p["concrete"], (0.25, 0.2, 0.15), (-0.35, -0.2, 0.07), rot=(0.2, 0.3, 0.2))
    for k in range(3):
        cyl(p["rust"], 0.012, 0.5, (0.1 + k * 0.08, 0.05, 0.25), rot=(0.5 + k * 0.2, 0.4, k), verts=4)


def streetlamp(p):
    """A slim street lamp: a pole on a plinth, a curved arm and a lit hood, a cable box at its foot."""
    cyl(p["dark"], 0.11, 0.12, (0, 0, 0.06), verts=8)
    cyl(p["steel"], 0.035, 1.35, (0, 0, 0.73), verts=8)
    pipe(p["steel"], (0, 0, 1.38), (0.22, 0, 1.48), r=0.03, verts=6)
    pipe(p["steel"], (0.22, 0, 1.48), (0.42, 0, 1.46), r=0.03, verts=6)
    box(p["dark"], (0.26, 0.14, 0.06), (0.42, 0, 1.43))
    box(p["lamp_glow"], (0.2, 0.09, 0.02), (0.42, 0, 1.4))
    box(p["scrap"], (0.1, 0.08, 0.18), (0, -0.07, 0.3))
    box(p["hazard"], (0.08, 0.02, 0.05), (0, -0.115, 0.34))


def techbox(p):
    """A row of street utility cabinets: louvres, a hazard plate, a status light, cables down into the deck."""
    box(p["scrap"], (0.42, 0.28, 0.6), (-0.22, 0, 0.3))
    box(p["steel"], (0.34, 0.26, 0.42), (0.2, 0.01, 0.21))
    for k in range(4):
        box(p["dark"], (0.3, 0.02, 0.025), (-0.22, -0.145, 0.38 + k * 0.05))  # louvres
    box(p["hazard"], (0.12, 0.02, 0.08), (-0.22, -0.145, 0.18))
    ball(p["green_glow"], 0.02, (-0.06, -0.15, 0.52), seg=6, rings=4)
    ball(p["red_glow"], 0.02, (0.3, -0.135, 0.36), seg=6, rings=4)
    box(p["dark"], (0.36, 0.2, 0.03), (0.2, 0.01, 0.43))  # lid
    box(p["dark"], (0.02, 0.1, 0.2), (0.09, -0.14, 0.2), rot=(0, 0, 0.9))  # door hanging open
    pipe(p["rubber"], (0.38, 0.05, 0.1), (0.62, 0.2, 0.02), r=0.025, verts=6)
    pipe(p["rubber"], (-0.44, 0.0, 0.12), (-0.6, -0.15, 0.02), r=0.03, verts=6)


def billboard(p):
    """An old street ad on two legs: a frame, a half-dead screen with coloured bands, a torn corner."""
    for x in (-0.42, 0.42):
        cyl(p["steel"], 0.03, 0.55, (x, 0.04, 0.27), verts=6)
    box(p["dark"], (1.0, 0.08, 0.58), (0, 0.04, 0.82))
    box(p["purple_glow"], (0.86, 0.02, 0.18), (-0.0, -0.005, 0.95))
    box(p["cyan_glow"], (0.5, 0.02, 0.08), (-0.18, -0.005, 0.76))
    box(p["orange_glow"], (0.2, 0.02, 0.12), (0.28, -0.005, 0.72))
    box(p["dark_glass"], (0.3, 0.025, 0.22), (0.3, -0.01, 0.92), rot=(0, 0.25, 0))  # dead pixels
    box(p["dark"], (0.25, 0.04, 0.2), (0.42, -0.2, 0.06), rot=(1.3, 0, 0.5))  # fallen panel
    box(p["scrap"], (1.04, 0.1, 0.05), (0, 0.04, 1.12))  # top rail


def hovercar(p):
    """An abandoned flying car grounded askew: a teardrop body, a cracked canopy, dead thruster pods."""
    body = ball(p["scrap"], 0.5, (0, 0, 0.32), scale=(1.7, 0.85, 0.42), seg=14, rings=8)
    body.rotation_euler = (0.08, -0.06, 0)
    ball(p["dark_glass"], 0.3, (-0.18, 0, 0.5), scale=(1.5, 0.9, 0.55), seg=10, rings=6)
    for x, y in ((-0.55, -0.42), (0.55, -0.42), (-0.55, 0.42), (0.55, 0.42)):
        cyl(p["dark"], 0.16, 0.14, (x, y, 0.12), verts=10)
        cyl(p["scrap"], 0.1, 0.02, (x, y, 0.05), verts=10)
    box(p["red_glow"], (0.04, 0.5, 0.04), (0.84, 0, 0.36))  # tail light, still on
    box(p["cyan_glow"], (0.03, 0.3, 0.03), (-0.85, 0, 0.3))
    box(p["rust"], (0.3, 0.4, 0.05), (0.15, 0.35, 0.48), rot=(0.5, 0, 0.2))  # crumpled panel
    box(p["scrap"], (0.25, 0.12, 0.04), (0.9, 0.55, 0.03), rot=(0, 0, 0.8))  # fallen fin


# ---- Fixtures on the city's cliff walls: the wall stands at y = 0, the fixture juts out towards -y.

def walldoor(p):
    """A service door set in the wall: a steel frame, a half-raised shutter over a dark inside, a lit sign, a step."""
    box(p["steel"], (0.7, 0.08, 0.95), (0, -0.04, 0.48))
    box(p["dark"], (0.56, 0.06, 0.8), (0, -0.07, 0.42))
    box(p["scrap"], (0.56, 0.05, 0.42), (0, -0.09, 0.62))  # shutter, half up
    for k in range(4):
        box(p["dark"], (0.56, 0.06, 0.012), (0, -0.1, 0.46 + k * 0.1))
    box(p["dark"], (0.4, 0.05, 0.1), (0, -0.09, 0.99))
    box(p["cyan_glow"], (0.34, 0.02, 0.06), (0, -0.12, 0.99))
    box(p["hazard"], (0.7, 0.04, 0.04), (0, -0.09, 0.9))
    box(p["concrete"], (0.8, 0.25, 0.06), (0, -0.14, 0.03))  # step
    ball(p["orange_glow"], 0.025, (0.38, -0.1, 0.8), seg=6, rings=4)


def wallpanel(p):
    """Electrical boxes bolted to the wall, conduits climbing out of them, a warning light."""
    box(p["scrap"], (0.32, 0.14, 0.42), (-0.15, -0.07, 0.55))
    box(p["steel"], (0.24, 0.12, 0.3), (0.2, -0.06, 0.45))
    box(p["dark"], (0.26, 0.02, 0.06), (-0.15, -0.15, 0.62))
    box(p["hazard"], (0.1, 0.02, 0.1), (-0.15, -0.15, 0.45))
    box(p["dark"], (0.04, 0.1, 0.2), (0.34, -0.12, 0.45), rot=(0, 0, 0.7))  # door hanging open
    ball(p["green_glow"], 0.018, (0.12, -0.13, 0.55), seg=6, rings=4)
    ball(p["red_glow"], 0.025, (-0.15, -0.15, 0.82), seg=6, rings=4)
    for x in (-0.24, -0.15, -0.06):
        cyl(p["dark"], 0.02, 0.45, (x, -0.04, 0.98), verts=6)  # conduits up the wall
    cyl(p["dark"], 0.025, 0.3, (0.2, -0.04, 0.15), verts=6)  # and down into the deck
    pipe(p["rubber"], (0.3, -0.08, 0.32), (0.45, -0.3, 0.02), r=0.02, verts=5)


def wallpipe(p):
    """A big exhaust duct: out of the wall, a flanged elbow, straight down into the deck through a collar."""
    r = 0.13
    pipe(p["rust"], (0, 0.0, 0.82), (0, -0.32, 0.82), r=r, verts=12)
    pipe(p["rust"], (0, -0.32, 0.82), (0, -0.42, 0.72), r=r, verts=12)  # elbow
    pipe(p["rust"], (0, -0.45, 0.68), (0, -0.45, 0.0), r=r, verts=12)
    for y, z, rot in ((-0.02, 0.82, (math.radians(90), 0, 0)), (-0.3, 0.82, (math.radians(90), 0, 0)), (-0.45, 0.6, (0, 0, 0)), (-0.45, 0.25, (0, 0, 0))):
        cyl(p["steel"], r + 0.03, 0.04, (0, y, z), rot=rot, verts=12)  # flanges
    cyl(p["concrete"], r + 0.08, 0.08, (0, -0.45, 0.04), verts=12)  # collar in the deck
    box(p["steel"], (0.06, 0.3, 0.04), (0.16, -0.2, 0.7))  # bracket
    box(p["hazard"], (0.02, 0.15, 0.08), (r + 0.01, -0.45, 0.4))


def rounded(m, w, h, r, depth, loc, seg=5, name="rounded"):
    """A rounded-rectangle slab standing in the XZ plane (w wide, h tall, corner radius r), depth along Y."""
    pts = []
    for cx, cz, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for k in range(seg + 1):
            a = math.radians(a0 + 90 * k / seg)
            pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    n = len(pts)
    verts = [(x, -depth / 2, z) for x, z in pts] + [(x, depth / 2, z) for x, z in pts]
    faces = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    o.location = loc
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    return _finish(o, m, name)


def shopfront(p):
    """A shop window in the wall, old-republic style: one big rounded bay of filthy glass, dim light inside, grime run down from it."""
    rounded(p["steel"], 0.86, 0.62, 0.2, 0.1, (0, -0.02, 0.5))  # frame, half sunk in the wall
    rounded(p["grimy_glow"], 0.74, 0.5, 0.15, 0.02, (0, -0.075, 0.5))  # lit glass
    rounded(p["dark_glass"], 0.3, 0.22, 0.08, 0.02, (0.2, -0.085, 0.42))  # a dead, smashed pane corner
    for x, z, w, h in ((-0.2, 0.36, 0.3, 0.1), (0.05, 0.62, 0.22, 0.07), (-0.27, 0.58, 0.12, 0.14)):
        rounded(p["dark"], w, h, min(w, h) / 2.2, 0.01, (x, -0.088, z))  # smears of filth on the glass
    box(p["dark"], (0.74, 0.03, 0.025), (0, -0.085, 0.47))  # transom bar
    box(p["scrap"], (0.8, 0.1, 0.035), (0, -0.07, 0.2))  # sill
    box(p["dark"], (0.2, 0.15, 0.12), (-0.28, -0.22, 0.06), rot=(0, 0, 0.3))  # junk left out front


DOODADS = {
    "rocks_a": rocks_a, "rocks_b": rocks_b, "pebbles": pebbles, "dead_tree": dead_tree, "dry_bush": dry_bush,
    "bones": bones, "yardang": yardang, "hoodoos": hoodoos, "mesa": mesa, "fossil": fossil, "pillars": pillars,
    "crates": crates, "barrier": barrier, "vending": vending, "trash": trash, "vent": vent, "terminal": terminal,
    "cables": cables, "rubble": rubble, "streetlamp": streetlamp, "techbox": techbox, "billboard": billboard,
    "hovercar": hovercar, "walldoor": walldoor, "wallpanel": wallpanel, "wallpipe": wallpipe, "shopfront": shopfront,
}

def canvas_texture(name):
    """A tileable 256px canvas, near neutral so the material's colour shows through: an over-under plain weave
    (8px threads, one repeat per box_uv tile), uneven slubbed threads and sun-faded patches."""
    if name in bpy.data.images:
        return bpy.data.images[name]
    import numpy as np
    S, T = 256, 8
    rng = np.random.default_rng(11)
    yy, xx = np.mgrid[0:S, 0:S]
    over = ((xx // T + yy // T) % 2) == 0
    h = np.where(over, np.sin(np.pi * (xx % T + 0.5) / T), np.sin(np.pi * (yy % T + 0.5) / T))
    lum = 0.74 + 0.22 * h
    slub = np.where(over, _noise(rng, S, 4, (1, 32)), _noise(rng, S, 4, (32, 1)))
    lum = lum * (0.94 + 0.12 * slub) * (0.86 + 0.2 * _fbm(rng, S, 3, 4))
    rgb = np.clip(np.stack([lum * 1.01, lum, lum * 0.97], -1), 0, 1)
    img = bpy.data.images.new(name, S, S)
    img.colorspace_settings.name = "sRGB"
    img.pixels.foreach_set(np.concatenate([rgb, np.ones((S, S, 1))], -1).astype(np.float32).ravel())
    img.pack()
    return img


def awning(team, linen, front=-1.1, rear=1.1, zf=1.67, zr=1.9, half=1.35, posts=(-1.05, 0.0, 1.05), stripes=7,
           over=0.18, sag=0.17, hang=0.11, scallop=0.08, wave=0.012):
    """Striped canvas laid over two beams: it sags between them (deeper between the posts), its overhangs droop,
    it ripples a little, and a scalloped valance hangs front and back, one tongue per stripe."""
    def z(x, y):
        t = (y - front) / (rear - front)
        h = zf + (zr - zf) * t
        span = abs(math.sin(math.pi * (x - posts[0]) / (posts[1] - posts[0])))
        if 0 <= t <= 1:
            h -= sag * 4 * t * (1 - t) * (0.7 + 0.3 * span)
        else:
            d = (front - y) if t < 0 else (y - rear)
            h -= 0.7 * d + 1.8 * d * d
        dx = max(0.0, abs(x) - abs(posts[-1]))
        return h - 0.9 * dx * dx + wave * math.sin(x * 9 + y * 4) + 0.6 * wave * math.sin(y * 13 - x * 3)
    w = 2 * half / stripes
    nu, nv, nh = 6, 20, 3
    y0, y1 = front - over, rear + over
    rows = [("f", k / nh) for k in range(nh, 0, -1)] + [("c", y0 + (y1 - y0) * j / nv) for j in range(nv + 1)] + [("r", k / nh) for k in range(1, nh + 1)]
    for s in range(stripes):
        verts, faces, cols = [], [], nu + 1
        for kind, v in rows:
            for i in range(cols):
                u = i / nu
                x = -half + (s + u) * w
                drop = (hang + scallop * math.sin(math.pi * u)) * v
                if kind == "c":
                    verts.append((x, v, z(x, v)))
                elif kind == "f":
                    verts.append((x, y0 - 0.04 * v, z(x, y0) - drop))
                else:
                    verts.append((x, y1 + 0.04 * v, z(x, y1) - drop))
        for r in range(len(rows) - 1):
            for i in range(nu):
                a = r * cols + i
                faces.append((a, a + 1, a + cols + 1, a + cols))
        me = bpy.data.meshes.new("awning")
        me.from_pydata(verts, [], faces)
        me.update()
        o = bpy.data.objects.new("awning", me)
        bpy.context.collection.objects.link(o)
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        mod = o.modifiers.new("cloth", "SOLIDIFY")
        mod.thickness = 0.025
        mod.offset = 0
        bpy.ops.object.modifier_apply(modifier=mod.name)
        o.data.materials.append(team if s % 2 == 0 else linen)
        for poly in o.data.polygons:
            poly.use_smooth = True


def glow_vein(p, glow, pts, r=0.02, into=(0, 1, 0)):
    """A thin glass vein of team light in a dark iron gutter (set back into the wall along `into`), brass clamps
    at the ends and about every 40 cm."""
    back = lambda q: (q[0] + into[0] * r, q[1] + into[1] * r, q[2] + into[2] * r)
    last = None
    for a, b in zip(pts, pts[1:]):
        pipe(p["dark"], back(a), back(b), r=r * 1.3, verts=8)
        pipe(glow, a, b, r=r, verts=8)
    for q in pts:
        if last is None or (Vector(q) - Vector(last)).length > 0.4 or q is pts[-1]:
            ball(p["bronze"], r * 2.2, q, seg=8, rings=4)
            last = q


def armillary(p, glow, loc, s=1.0):
    """A brass armillary sphere on a stand, its core lit in the team's colour."""
    x, y, z = loc
    cyl(p["dark"], 0.12 * s, 0.1 * s, (x, y, z + 0.05 * s), verts=10)
    cyl(p["bronze"], 0.03 * s, 0.35 * s, (x, y, z + 0.25 * s), verts=8)
    c = (x, y, z + 0.62 * s)
    # The rings are parts of their own, pivoting at the centre: the game turns the meridians one way and the
    # tilted ecliptic the other.
    k = sum(1 for n in JOINTS if n.startswith("armillary_"))
    meridians, ecliptic = f"armillary_{k}", f"armillaryb_{k}"
    JOINTS[meridians] = JOINTS[ecliptic] = c
    ring(p["bronze"], 0.3 * s, 0.02 * s, c, rot=(math.radians(90), 0, 0), name=meridians)
    ring(p["bronze"], 0.3 * s, 0.02 * s, c, rot=(math.radians(90), 0, math.radians(60)), name=meridians)
    ring(p["bronze"], 0.26 * s, 0.022 * s, c, rot=(math.radians(23), 0, 0), name=ecliptic)
    ball(glow, 0.09 * s, c)


def gear(p, loc, r=0.17, teeth=10):
    """A brass cog flat on a wall facing -y."""
    x, y, z = loc
    ring(p["bronze"], r * 0.82, 0.04, (x, y, z), rot=(math.radians(90), 0, 0))
    cyl(p["dark"], 0.05, 0.06, (x, y - 0.01, z), rot=(math.radians(90), 0, 0), verts=12)
    for i in range(4):
        box(p["bronze"], (r * 1.6, 0.03, 0.03), (x, y, z), rot=(0, i * math.pi / 4, 0))
    for i in range(teeth):
        a = i / teeth * math.tau
        box(p["bronze"], (0.06, 0.05, 0.06), (x + math.cos(a) * r, y, z + math.sin(a) * r), rot=(0, -a, 0))


def ray(origin, d):
    """First hit of a ray in the scene: (location, normal) or None."""
    dg = bpy.context.evaluated_depsgraph_get()
    hit, loc, nor, *_ = bpy.context.scene.ray_cast(dg, Vector(origin), Vector(d))
    return (loc, nor) if hit else None


def roof(x, y):
    h = ray((x, y, 20), (0, 0, -1))
    return h[0].z if h else 0.0


def wall(x, z, d=(0, 1, 0)):
    """Where a ray along d (from outside) meets the wall at height z: its depth along d."""
    d = Vector(d)
    o = Vector((x, 0, z)) if d.y else Vector((0, x, z))
    h = ray(o - d * 20, d)
    return h[0].dot(d) if h else 0.0


def traced_vein(p, glow, a, b, d, pad=0.03, step=0.025, r=0.02, tol=0.06):
    """A glow vein that hugs a wall: rays cast along d from points on the line a-b. Small bumps in the masonry
    are ignored; where the wall really steps in or out (over `tol`) the vein turns a right angle round the edge,
    like pipework clamped to the stone. Collinear points merge."""
    a, b, d = Vector(a), Vector(b), Vector(d).normalized()
    n = max(2, int((b - a).length / step))
    runs, pts, prev = [], [], None
    for i in range(n + 1):
        o = a + (b - a) * (i / n) - d * 20
        h = ray(o, d)
        if not h:
            if len(pts) > 1:
                runs.append(pts)
            pts, prev = [], None
            continue
        depth = h[0].dot(d) - pad
        if prev is not None and abs(depth - prev[1]) <= tol:
            depth = prev[1]
        q = o + d * (depth - o.dot(d))
        if prev is not None and abs(depth - prev[1]) > tol:
            if abs(depth - prev[1]) > 0.7:  # off the building: start a new run
                if len(pts) > 1:
                    runs.append(pts)
                pts = []
            else:
                m = (prev[0] + q) / 2
                pts.append(m + d * (prev[1] - m.dot(d)))
                pts.append(m + d * (depth - m.dot(d)))
        pts.append(q)
        prev = (q, depth)
    if len(pts) > 1:
        runs.append(pts)
    for pts in runs:
        if (pts[-1] - pts[0]).length < 0.3:
            continue  # a scrap of wall between gaps: a stub of vein there reads as noise
        out = [pts[0]]
        for j in range(1, len(pts) - 1):
            u, v = pts[j] - out[-1], pts[j + 1] - pts[j]
            if u.length < 1e-4 or v.length < 1e-4 or u.normalized().dot(v.normalized()) < 0.999:
                out.append(pts[j])
        out.append(pts[-1])
        glow_vein(p, glow, [tuple(q) for q in out], r=r, into=tuple(d))


def dress_conseil(p, glow):
    Y, X, NX = (0, 1, 0), (-1, 0, 0), (1, 0, 0)
    traced_vein(p, glow, (-1.9, 0, 1.02), (1.9, 0, 1.02), Y)
    for x in (-1.9, 1.9):
        traced_vein(p, glow, (x, 0, 0.1), (x, 0, 1.02), Y)
    traced_vein(p, glow, (0, -1.7, 1.02), (0, 1.7, 1.02), X)
    traced_vein(p, glow, (0, -1.7, 1.02), (0, 1.7, 1.02), NX)
    gear(p, (1.3, wall(1.3, 1.5) - 0.03, 1.5), r=0.3, teeth=14)
    armillary(p, glow, (-0.4, -0.3, roof(-0.4, -0.3)), 1.6)


def dress_caserne(p, glow):
    Y, X, NX = (0, 1, 0), (-1, 0, 0), (1, 0, 0)
    traced_vein(p, glow, (-1.25, 0, 0.98), (1.25, 0, 0.98), Y)
    for x in (-1.2, 1.2):
        traced_vein(p, glow, (x, 0, 0.35), (x, 0, 0.98), Y)
    traced_vein(p, glow, (0, -1.15, 0.98), (0, 1.15, 0.98), X)
    traced_vein(p, glow, (0, -1.15, 0.98), (0, 1.15, 0.98), NX)
    gear(p, (0.75, wall(0.75, 1.3) - 0.03, 1.3), r=0.2, teeth=12)
    armillary(p, glow, (-0.6, 0.0, roof(-0.6, 0.0)), 1.2)


def band(p, glow, z, hx, hy, z0=0.15, corners=True, tol=0.06):
    """The usual dressing: a vein round the front and both sides at height z (the building spans +-hx, +-hy),
    and down the two front corners to the ground."""
    Y, X, NX = (0, 1, 0), (-1, 0, 0), (1, 0, 0)
    traced_vein(p, glow, (-hx, 0, z), (hx, 0, z), Y, tol=tol)
    traced_vein(p, glow, (0, -hy, z), (0, hy, z), X, tol=tol)
    traced_vein(p, glow, (0, -hy, z), (0, hy, z), NX, tol=tol)
    if corners:
        for x in (-hx + 0.08, hx - 0.08):
            traced_vein(p, glow, (x, 0, z0), (x, 0, z), Y, tol=tol)


def front_gear(p, x, z, r=0.17, teeth=10):
    gear(p, (x, wall(x, z) - 0.03, z), r=r, teeth=teeth)


def dress_grenier(p, glow):
    band(p, glow, 0.62, 0.9, 0.86)
    front_gear(p, 0.55, 0.95, 0.13, 9)


def dress_mine(p, glow):
    band(p, glow, 0.72, 1.05, 1.15)
    front_gear(p, -0.6, 1.0, 0.16)


def dress_forge(p, glow):
    band(p, glow, 0.95, 1.3, 1.0)
    front_gear(p, 0.75, 1.4, 0.18, 11)
    armillary(p, glow, (-0.2, 0.2, roof(-0.2, 0.2)), 1.0)


def dress_fortin(p, glow):
    band(p, glow, 0.62, 0.9, 0.8)
    front_gear(p, 0.55, 1.15, 0.13, 9)


def dress_tour(p, glow):
    band(p, glow, 1.15, 0.88, 0.9)
    front_gear(p, 0.45, 1.75, 0.13, 9)


def dress_metallurgie(p, glow):
    band(p, glow, 0.62, 1.35, 0.92)
    front_gear(p, -0.85, 1.05, 0.16)


def dress_alchimisterie(p, glow):
    band(p, glow, 0.8, 1.25, 1.18, tol=0.14)
    front_gear(p, 0.8, 1.25, 0.16)


def dress_creaturium(p, glow):
    band(p, glow, 0.5, 1.38, 1.26, corners=False, tol=0.3)
    armillary(p, glow, (0.0, 0.0, roof(0.0, 0.0)), 1.1)


#: Meshy buildings dressed with Blender parts: veins of team light fitted to their walls by ray casts and a
#: little brass mechanism. Only the parts are exported (`<type>-dress.glb`); the game adds them to the model.
DRESS = {
    "conseil": dress_conseil, "caserne": dress_caserne, "grenier": dress_grenier, "mine": dress_mine, "forge": dress_forge,
    "metallurgie": dress_metallurgie,
}


def dress(name, fn):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()
    JOINTS.clear()
    p = palette()
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT, f"{name}-meshy.glb"))
    shell = set(bpy.context.scene.objects)
    bpy.context.view_layer.update()
    fn(p, mat("team_glow", 0x3A7BD5, emission=0x3A7BD5))
    for o in shell:
        bpy.data.objects.remove(o)
    # Moving parts (armillary rings) stay apart, each pivoting at its joint.
    parts = []
    for part, pivot in JOINTS.items():
        pieces = [o for o in bpy.context.scene.objects if o.type == "MESH" and o not in parts and o.name.split(".")[0] == part]
        if not pieces:
            continue
        o = join(pieces, part)
        bpy.context.scene.cursor.location = pivot
        bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
        parts.append(o)
    rest = [o for o in bpy.context.scene.objects if o.type == "MESH" and o not in parts]
    return [join(rest, f"{name}-dress"), *parts]


def marche(p):
    """Market (notice: trade and the economy): a stone floor under a team-striped canvas awning on timber posts,
    a stone counter with a brass balance, crates, sacks, amphorae and a small alchemical still. A touch of the
    camp's alchemical engineering: thin veins of team light along the beam, posts and counter, a cog on the
    counter and a brass armillary sphere on a mast."""
    box(p["stone_dark"], (2.8, 2.8, 0.16), (0, 0, 0.08))
    box(p["stone"], (2.5, 2.5, 0.06), (0, 0, 0.19))
    for x, y in ((-1.05, -1.05), (1.05, -1.05), (1.05, 1.05), (-1.05, 1.05), (0, -1.05), (0, 1.05)):
        cyl(p["wood"], 0.07, 1.5, (x, y, 0.95), verts=8)
    canvas = canvas_texture("canvas_tex")
    # "team_canvas" is recoloured per player in game, keeping its weave.
    awning(textured("team_canvas", 0x3A7BD5, canvas, 0.0, 0.9), textured("linen_canvas", 0xDDD2B8, canvas, 0.0, 0.9))
    box(p["wood"], (2.7, 0.08, 0.08), (0, -1.1, 1.62))
    box(p["wood"], (2.7, 0.08, 0.08), (0, 1.1, 1.85))
    # "team_glow" lights up in the player's colour in game.
    glow = mat("team_glow", 0x3A7BD5, emission=0x3A7BD5)
    glow_vein(p, glow, [(-1.3, -1.165, 1.6), (1.3, -1.165, 1.6)])
    for x in (-1.05, 1.05):
        glow_vein(p, glow, [(x, -1.14, 1.56), (x, -1.14, 0.24)])
    glow_vein(p, glow, [(-0.68, -0.795, 0.76), (0.68, -0.795, 0.76)], r=0.016)
    gear(p, (-0.52, -0.79, 0.5))
    cyl(p["bronze"], 0.035, 0.6, (1.05, 1.05, 1.98), verts=8)
    armillary(p, glow, (1.05, 1.05, 2.22), 0.75)
    # Stone counter with a brass balance.
    box(p["stone"], (1.4, 0.45, 0.6), (0, -0.55, 0.52))
    box(p["wood"], (1.5, 0.5, 0.05), (0, -0.55, 0.84))
    cyl(p["bronze"], 0.03, 0.4, (0, -0.55, 1.07), verts=8)
    box(p["bronze"], (0.5, 0.03, 0.03), (0, -0.55, 1.27))
    for x in (-0.24, 0.24):
        cyl(p["bronze"], 0.09, 0.03, (x, -0.55, 1.12), verts=12)
    # Goods: crates, sacks, amphorae.
    for x, y, s in ((-0.85, 0.6, 0.38), (-0.45, 0.75, 0.3), (-0.8, 0.2, 0.3)):
        box(p["wood"], (s, s, s), (x, y, 0.22 + s / 2))
    for x, y in ((0.5, 0.6), (0.75, 0.35), (0.85, 0.75)):
        ball(p["cloth"], 0.2, (x, y, 0.38), scale=(1, 1, 1.2))
    for x, y in ((0.3, 0.95), (0.95, -0.2)):
        ball(p["rust"], 0.14, (x, y, 0.42), scale=(1, 1, 1.6))
        cyl(p["rust"], 0.05, 0.16, (x, y, 0.72), verts=8)
    # A small still: a copper pot with a glowing flask.
    cyl(p["bronze"], 0.16, 0.3, (-0.7, -0.55, 0.37), verts=12)
    ball(p["green_glow"], 0.1, (-0.7, -0.55, 0.6))
    pipe(p["bronze"], (-0.7, -0.55, 0.65), (-0.95, -0.2, 0.9), r=0.025)
    lamp(p, (1.0, -1.1, 1.45))
    tag(p, (0.0, -0.785, 0.55), (0.5, 0.25))


def cuve(p):
    """Réservoir de substances (notice): a heavy copper vat of glowing reagents on a timber sledge, with
    pipes, valves and a little crane holding a bomb ready to throw; the front is -y."""
    box(p["wood"], (0.9, 1.3, 0.12), (0, 0, 0.16))
    for x in (-0.38, 0.38):
        box(p["wood"], (0.1, 1.45, 0.1), (x, 0, 0.07))  # runners
    for x, y in ((-0.48, -0.42), (0.48, -0.42), (-0.48, 0.42), (0.48, 0.42)):
        cyl(p["rust"], 0.17, 0.08, (x, y, 0.17), rot=(0, math.radians(90), 0), verts=12)  # wheels
    cyl(p["bronze"], 0.4, 0.62, (0, 0.08, 0.55), verts=16)
    cyl(p["scrap"], 0.42, 0.05, (0, 0.08, 0.36), verts=16)
    cyl(p["scrap"], 0.42, 0.05, (0, 0.08, 0.76), verts=16)
    cyl(p["team"], 0.41, 0.1, (0, 0.08, 0.6), verts=16)
    ball(p["green_glow"], 0.34, (0, 0.08, 0.86), scale=(1, 1, 0.35))
    cone(p["bronze"], 0.12, 0.25, (0, 0.08, 1.02), verts=10)
    pipe(p["bronze"], (0.3, 0.3, 0.8), (0.3, 0.55, 0.3), r=0.035)
    pipe(p["bronze"], (-0.3, -0.15, 0.75), (-0.3, -0.5, 0.95), r=0.03)
    ball(p["green_glow"], 0.07, (-0.3, -0.52, 0.98))
    cyl(p["red_glow"], 0.05, 0.03, (0.41, -0.05, 0.6), rot=(0, math.radians(90), 0), verts=10)  # valve
    pipe(p["wood"], (0.25, -0.35, 0.22), (0.25, -0.55, 0.85), r=0.035)  # crane arm
    ball(p["orange_glow"], 0.08, (0.25, -0.58, 0.8))


def scarabee(p):
    """Scarabée (notice): a slow amphibious armoured wagon shaped like a beetle, firing slits along its sides,
    six stubby wheels and a hatch on top; the front is -y."""
    for x in (-0.5, 0.5):
        for y in (-0.45, 0.0, 0.45):
            cyl(p["rubber"], 0.2, 0.14, (x, y, 0.2), rot=(0, math.radians(90), 0), verts=12)
    box(p["rust"], (0.95, 1.4, 0.3), (0, 0, 0.42))
    ball(p["scrap"], 0.62, (0, 0.05, 0.6), scale=(0.85, 1.25, 0.6), seg=12, rings=8)
    box(p["team"], (0.08, 1.3, 0.12), (0, 0.05, 0.98))  # ridge stripe
    ball(p["rust"], 0.3, (0, -0.72, 0.5), scale=(1.1, 0.8, 0.7))  # head
    for x in (-0.12, 0.12):
        ball(p["orange_glow"], 0.05, (x, -0.95, 0.55))  # lamps
    for y in (-0.3, 0.1, 0.45):
        for x in (-0.53, 0.53):
            box(p["dark"], (0.04, 0.2, 0.05), (x, y, 0.7))  # firing slits
    cyl(p["scrap"], 0.16, 0.08, (0, 0.25, 1.0), verts=12)  # hatch
    pipe(p["scrap"], (0.3, 0.6, 0.7), (0.35, 0.8, 1.0), r=0.04)  # exhaust


def baliste(p):
    """Baliste plasma: a levitating Art Deco gun platform, a fan of ion barrels, cyan levitation rings; front -y."""
    ball(p["coat"], 0.55, (0, 0.05, 0.45), scale=(1, 1.3, 0.45), seg=16, rings=8)
    ring(p["cyan_glow"], 0.45, 0.04, (0, 0.05, 0.22), seg=20)
    ring(p["gold"], 0.58, 0.03, (0, 0.05, 0.45), seg=20)
    box(p["team"], (0.1, 0.9, 0.06), (0, 0.05, 0.68))
    for i, x in enumerate((-0.16, -0.05, 0.05, 0.16)):
        cyl(p["chrome"], 0.04, 0.7, (x, -0.55, 0.62 + (i % 2) * 0.05), rot=(math.radians(90), 0, 0), verts=8)
    cyl(p["gold"], 0.2, 0.18, (0, -0.25, 0.62), rot=(math.radians(90), 0, 0), verts=12)
    ball(p["cyan_glow"], 0.07, (0, -0.92, 0.65))


def espion(p):
    """Espion: a small chrome scout drone, a teardrop with fins and a cyan eye; front -y."""
    ball(p["chrome"], 0.25, (0, 0, 0.3), scale=(0.8, 1.4, 0.7), seg=14, rings=8)
    ball(p["cyan_glow"], 0.08, (0, -0.32, 0.32))
    fins(p, p["gold"], 3, 0.18, 0.3, 0.12, width=0.25)
    ring(p["team"], 0.22, 0.025, (0, 0.05, 0.3), rot=(math.radians(90), 0, 0), seg=16)


def dragon(p):
    """Dragon: the Chimère made for space, a long flying wing with two plasma concentrators on its sides; front -y."""
    ball(p["coat"], 0.3, (0, 0, 0.35), scale=(0.9, 2.4, 0.5), seg=16, rings=8)
    box(p["coat"], (1.6, 0.4, 0.05), (0, 0.15, 0.32), rot=(0, 0, 0))
    for sx in (-1, 1):
        cyl(p["gold"], 0.1, 0.8, (sx * 0.75, -0.1, 0.35), rot=(math.radians(90), 0, 0), verts=10)
        ball(p["cyan_glow"], 0.08, (sx * 0.75, -0.52, 0.35))
        box(p["team"], (0.25, 0.3, 0.06), (sx * 0.45, 0.2, 0.36))
    box(p["gold"], (0.05, 0.4, 0.25), (0, 0.55, 0.5))


def voyageur(p):
    """Voyageur: a large unarmed flying generator, a ringed sphere with a glowing core and Art Deco fins."""
    ball(p["coat"], 0.55, (0, 0, 0.6), seg=18, rings=10)
    ring(p["gold"], 0.75, 0.06, (0, 0, 0.6), seg=28)
    ring(p["chrome"], 0.68, 0.04, (0, 0, 0.6), rot=(math.radians(90), 0, 0), seg=28)
    ball(p["cyan_glow"], 0.12, (0, -0.42, 0.6))
    fins(p, p["team"], 6, 0.5, 0.6, 0.5, width=0.2)


def behemoth(p):
    """Béhémoth: a flying fortress, a stepped Art Deco hull with towers, rows of lights and heavy cannons; front -y."""
    ball(p["coat"], 0.9, (0, 0, 0.6), scale=(1, 1.6, 0.4), seg=20, rings=10)
    for z, sz in ((0.85, 0.9), (1.05, 0.6), (1.22, 0.35)):
        box(p["coat"], (sz, sz * 1.6, 0.2), (0, 0.1, z))
    ring(p["gold"], 0.95, 0.05, (0, 0, 0.6), seg=32)
    for sx in (-1, 1):
        cyl(p["chrome"], 0.08, 1.0, (sx * 0.45, -1.1, 0.75), rot=(math.radians(90), 0, 0), verts=10)
        box(p["team"], (0.08, 1.2, 0.1), (sx * 0.62, 0.1, 0.9))
        for k in range(5):
            ball(p["window_glow"], 0.04, (sx * 0.7, -0.6 + k * 0.3, 0.7))
    cone(p["gold"], 0.12, 0.6, (0, 0.3, 1.6), verts=8)
    ball(p["cyan_glow"], 0.2, (0, 0, 0.18))


def orbecommandement(p):
    """Orbe de commandement: a great luminous orb held in a gold ring above a stepped ivory base."""
    for sz, z in ((2.7, 0.12), (2.1, 0.35), (1.4, 0.55)):
        box(p["ivory"], (sz, sz, 0.22), (0, 0, z))
    for k in range(4):
        a = k / 4 * math.tau + math.pi / 4
        pipe(p["gold"], (math.cos(a) * 0.9, math.sin(a) * 0.9, 0.6), (math.cos(a) * 0.55, math.sin(a) * 0.55, 1.8), r=0.07, verts=8)
    ring(p["gold"], 0.62, 0.07, (0, 0, 1.8), seg=28)
    ball(p["cyan_glow"], 0.48, (0, 0, 1.8), seg=18, rings=10)
    fins(p, p["team"], 4, 1.15, 0.5, 0.4, width=0.3)


def laser_square(p, size, z, inset=0.03):
    """Thin cyan laser seams along the four top edges of a square tier."""
    h = size / 2 - inset
    for sx, sy, along in ((0, h, "x"), (0, -h, "x"), (h, 0, "y"), (-h, 0, "y")):
        dims = (size - 2 * inset, 0.025, 0.025) if along == "x" else (0.025, size - 2 * inset, 0.025)
        box(p["laser"], dims, (sx, sy, z))


def wall_strip(m, pts_bottom, pts_top, thickness=0.1, name="wall"):
    """A wall from a row of bottom points to a row of top points (same count), given some thickness."""
    me = bpy.data.meshes.new(name)
    verts = [tuple(v) for v in pts_bottom] + [tuple(v) for v in pts_top]
    n = len(pts_bottom)
    faces = [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)]
    me.from_pydata(verts, [], faces)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    mod = o.modifiers.new("solid", "SOLIDIFY")
    mod.thickness = thickness
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return _finish(o, m, name)


def trone(p):
    """Trône d'Altar Sargon, after the chosen sketch (the god-king's crescent): a square stepped terrace, a stepped
    dais up to a throne of light between two Art Deco pillars, and behind it no vault but two tall enamel walls along
    the back edges, rising from the side corners to meet in a pointed arch over the back corner like a monumental
    backrest, ribs fanning up them from behind the throne with cyan light between, a chrome rim with a laser seam,
    the team blue on the feet. Faces the corner the game camera looks at."""
    front = Vector((1, -1, 0)).normalized()
    back, side = -front, Vector((1, 1, 0)).normalized()
    yaw = math.atan2(front.y, front.x)
    # The terrace.
    for sz, z, h in ((3.9, 0.0, 0.14), (3.5, 0.14, 0.1)):
        box(p["enamel"], (sz, sz, h), (0, 0, z + h / 2))
        laser_square(p, sz, z + h)
    z0 = 0.24
    # The two walls, along the back edges (x = -W and y = +W), from the side corners up to the back corner.
    W, H, N = 1.6, 3.2, 24
    A, Q = 4.4, 0.42  # fitted to the sketch's outline (silhouette overlap 0.967)
    top = lambda s: z0 + H * (1 - (1 - s) ** A) ** Q  # upright at the feet, round shoulders, a soft point at the back corner
    corner_b = Vector((-W, W, 0))
    for foot, inward, thick in ((Vector((-W, -W, 0)), Vector((1, 0, 0)), 0.12), (Vector((W, W, 0)), Vector((0, -1, 0)), -0.12)):  # walls thickened outwards
        along = corner_b - foot
        bottom = [foot + along * (i / (N - 1)) + Vector((0, 0, z0)) for i in range(N)]
        tops = [foot + along * (i / (N - 1)) + Vector((0, 0, top(i / (N - 1)))) for i in range(N)]
        wall_strip(p["enamel"], bottom, tops, thickness=thick)
        # Broad planks fanning, as on the sketch, from a point below the floor behind the throne up to the rim, cut
        # by the floor; each leans out at one edge, so they catch the light in turn, a thin line of light in each fold.
        F = corner_b + Vector((0, 0, z0 - 3.0))
        n_planks = 12
        rim = [foot + along * (k / n_planks) + Vector((0, 0, top(k / n_planks) - 0.1)) for k in range(n_planks + 1)]
        rim[0] = foot + Vector((0, 0, z0 + 0.5))
        floor = lambda t: F + (t - F) * ((z0 + 0.01 - F.z) / (t.z - F.z))  # where the line from F to t meets the floor
        sign = 1 if (inward.x > 0.5 or inward.y > 0.5) else -1
        for k in range(n_planks):
            t0, t1 = rim[k], rim[k + 1]
            u = (t1 - t0).normalized()
            t0g, t1g = t0 + u * 0.03, t1 - u * 0.03
            b0, b1 = floor(t0g), floor(t1g)
            wall_strip(p["enamel"], [b0 + inward * 0.02, b1 + inward * 0.06], [t0g + inward * 0.02, t1g + inward * 0.13], thickness=sign * 0.03)
            if k:
                pipe(p["laser"], floor(t0) + inward * 0.05, t0 + inward * 0.05, r=0.018, verts=5)
        for i in range(N - 1):  # chrome rim, a laser seam just inside it
            pa, pb = tops[i], tops[i + 1]
            pipe(p["enamel"], pa, pb, r=0.12, verts=4)  # a thick framing rim
            pipe(p["laser"], pa + inward * 0.07 - Vector((0, 0, 0.05)), pb + inward * 0.07 - Vector((0, 0, 0.05)), r=0.018, verts=5)
        # The foot: a stepped pedestal with the team colour facing out.
        box(p["enamel"], (0.44, 0.44, 0.16), (foot.x, foot.y, z0 + 0.08))  # a low stepped plinth under the foot
        box(p["enamel"], (0.34, 0.34, 0.1), (foot.x, foot.y, z0 + 0.21))
        tdir = along.normalized()  # the team blue on the arch's leg, low on its inner face
        q = foot + tdir * 0.16 + inward * 0.07
        box(p["team"], (0.03, 0.14, 0.6) if abs(inward.x) > 0.5 else (0.14, 0.03, 0.6), (q.x, q.y, z0 + 0.6))
    # The dais: square steps with laser seams, up to the throne.
    c = back * 0.3
    for i, sz in enumerate((2.45, 2.0, 1.6, 1.25, 0.95)):
        z = z0 + i * 0.11
        box(p["enamel"], (sz, sz, 0.11), (c.x, c.y, z + 0.055))
        laser_square(p, sz, z + 0.11, inset=0.05)
    box(p["frost"], (0.85, 0.85, 0.012), (c.x, c.y, z0 + 0.556))  # light spilling from the throne onto the top step
    zs = z0 + 0.55
    before = set(bpy.context.scene.objects)
    # The throne: a block seat with a glowing round cushion, a tall arched back of lit glass in an enamel frame.
    box(p["enamel"], (0.72, 0.72, 0.28), (c.x, c.y, zs + 0.14), rot=(0, 0, yaw))
    ball(p["cyan_glow"], 0.27, (c.x, c.y, zs + 0.3), scale=(1, 1, 0.55), seg=24, rings=8)  # a glowing domed cushion, the light source
    bk = c + back * 0.3
    box(p["frost"], (0.07, 0.48, 1.0), (bk.x, bk.y, zs + 0.78), rot=(0, 0, yaw))
    cyl(p["frost"], 0.24, 0.07, (bk.x, bk.y, zs + 1.28), rot=(math.pi / 2, 0, yaw + math.pi / 2), verts=20)
    for sd in (-1, 1):
        q = bk + side * sd * 0.27
        box(p["enamel"], (0.13, 0.13, 1.02), (q.x, q.y, zs + 0.77), rot=(0, 0, yaw))
    for k in range(10):  # the round top of the frame
        t0, t1 = k * math.pi / 10, (k + 1) * math.pi / 10
        pa = bk + side * 0.27 * math.cos(t0) + Vector((0, 0, zs + 1.28 + 0.27 * math.sin(t0)))
        pb = bk + side * 0.27 * math.cos(t1) + Vector((0, 0, zs + 1.28 + 0.27 * math.sin(t1)))
        pipe(p["enamel"], pa, pb, r=0.075, verts=6)
    # Two Art Deco pillars beside the seat: stepped tops, a tall team panel and a glowing slit on the front.
    for sd in (-1, 1):
        q = c + side * sd * 0.5 + front * 0.02  # slabs: narrow sideways, deep front to back
        box(p["enamel"], (0.36, 0.2, 1.0), (q.x, q.y, zs + 0.5), rot=(0, 0, yaw))
        box(p["enamel"], (0.3, 0.16, 0.16), (q.x, q.y, zs + 1.08), rot=(0, 0, yaw))
        box(p["enamel"], (0.2, 0.11, 0.1), (q.x, q.y, zs + 1.21), rot=(0, 0, yaw))
        f = q + front * 0.185
        box(p["team"], (0.02, 0.1, 0.5), (f.x - side.x * sd * 0.05, f.y - side.y * sd * 0.05, zs + 0.45), rot=(0, 0, yaw))
        box(p["laser"], (0.02, 0.03, 0.5), (f.x + side.x * sd * 0.07, f.y + side.y * sd * 0.07, zs + 0.45), rot=(0, 0, yaw))
    k = 1.2  # the throne and its pillars, larger as on the sketch
    for o in set(bpy.context.scene.objects) - before:
        o.location = Vector((c.x, c.y, zs)) + (o.location - Vector((c.x, c.y, zs))) * k
        o.scale = o.scale * k



# ------------------------------------------------------------------ Isdaris: the Émetteur family on its common Art Deco base

def loft(m, sections, name="loft"):
    """A closed tube through same-sized polygons (lists of Vectors), capped at both ends."""
    bm = bmesh.new()
    rings = [[bm.verts.new(v) for v in s] for s in sections]
    n = len(sections[0])
    for r0, r1 in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new((r0[i], r0[(i + 1) % n], r1[(i + 1) % n], r1[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(m)
    return o


TOWER_FACES = [(Vector((1, 0, 0)), Vector((0, 1, 0))), (Vector((0, 1, 0)), Vector((-1, 0, 0))),
         (Vector((-1, 0, 0)), Vector((0, -1, 0))), (Vector((0, -1, 0)), Vector((1, 0, 0)))]


def tower(p, zt, upper=None):
    """The common base and shaft, up to zt; `upper` recolours the glass between the fins above mid-height."""
    W0, W1, E = 0.70, 0.25, 2.0
    w = lambda z: W1 + (W0 - W1) * (1 - z / zt) ** E
    N = 14
    zs = [zt * i / N for i in range(N + 1)]
    sq = lambda z, k=1.0: [Vector((sx * w(z) * k, sy * w(z) * k, z)) for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
    split = N // 2 if upper else N
    loft(p["team"], [sq(z, 0.99) for z in zs[: split + 1]], "core")
    if upper:
        loft(p[upper], [sq(z, 0.99) for z in zs[split:]], "core_up")
    box(p["enamel"], (1.86, 1.86, 0.06), (0, 0, 0.03))
    laser_square(p, 1.86, 0.06)
    for n, s in TOWER_FACES:
        for t, half in ((0.0, 0.07), (-0.45, 0.026), (0.45, 0.026), (-0.8, 0.024), (0.8, 0.024)):
            dep = lambda z: (0.03 if t else 0.06) + 0.06 * (1 - z / zt) ** 3  # fins fan out at the foot
            secs = []
            for z in zs:
                c = s * t * w(z)
                o0, o1 = n * (w(z) * 0.9), n * (w(z) + dep(z))
                hw = half * w(z) / 0.45  # the fins narrow with the shaft, so the glass between them shows up to the top
                secs.append([o0 + c - s * hw + Vector((0, 0, z)), o1 + c - s * hw + Vector((0, 0, z)),
                             o1 + c + s * hw + Vector((0, 0, z)), o0 + c + s * hw + Vector((0, 0, z))])
            loft(p["enamel"], secs, "fin")
        # The setback buttress in the middle of the face, three steps.
        for k, (bw, out, h) in enumerate(((0.36, 0.95, 0.42), (0.28, 0.86, 0.85), (0.2, 0.78, 1.25))[: int(1)]):
            c = n * (out - 0.18)
            box(p["enamel"], (0.36 if n.x else bw, bw if n.x else 0.36, h), (c.x, c.y, h / 2))
        q = n * 0.96
        box(p["laser"], (0.02 if n.x else 0.3, 0.3 if n.x else 0.02, 0.02), (q.x, q.y, 0.42))
    for sx in (-1, 1):  # corner bastions: a sloped block and a pier behind it
        for sy in (-1, 1):
            cyl(p["enamel"], 0.36 * math.sqrt(2), 0.4, (sx * 0.66, sy * 0.66, 0.4 / 2), rot=(0, 0, math.pi / 4), verts=4, r2=0.24 * math.sqrt(2))
            for off, size, h in ((0.62, 0.42, 0.6), (0.52, 0.32, 1.0), (0.43, 0.24, 1.4)):  # stepped buttress up the corner
                box(p["enamel"], (size, size, h * 0.9), (sx * off, sy * off, h * 0.9 / 2))
            loft(p["enamel"], [[Vector((sx * w(z), sy * w(z), z)) + Vector(d) * 0.05 for d in ((sx, 0, 0), (0, sy, 0), (-sx, 0, 0), (0, -sy, 0))] for z in zs], "edge")
    # Collar on top of the shaft.
    cyl(p["enamel"], 0.42, 0.12, (0, 0, zt + 0.06), verts=32)
    ring(p["laser"], 0.42, 0.014, (0, 0, zt + 0.1), seg=40)
    cyl(p["chrome"], 0.34, 0.08, (0, 0, zt + 0.16), verts=32)


def bowl(m, r0, r1, z0, z1, thick=0.04):
    bpy.ops.mesh.primitive_cone_add(vertices=40, radius1=r0, radius2=r1, depth=z1 - z0, location=(0, 0, (z0 + z1) / 2), end_fill_type="NOTHING")
    o = bpy.context.active_object
    o.data.materials.append(m)
    mod = o.modifiers.new("s", "SOLIDIFY"); mod.thickness = thick
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return o


def emetteur(p):
    """Émetteur, on the common Art Deco base: a dark graphite ring round a pale sphere of light, a chrome finial."""
    zt = 2.9
    tower(p, zt)
    z = zt + 0.2
    R = 0.68
    cyl(p["graphite"], 0.36, 0.3, (0, 0, z + 0.05), verts=32)
    ring(p["laser"], 0.365, 0.014, (0, 0, z + 0.12), seg=40)
    cyl(p["frost"], 0.19, 0.5, (0, 0, z + 0.45), verts=24, r2=0.12)
    ball(p["crystal_pale"], 0.24, (0, 0, z + 0.58), seg=24, rings=12)
    ring(p["graphite"], R, 0.05, (0, 0, z + 0.7), seg=56)
    ring(p["chrome"], R - 0.06, 0.025, (0, 0, z + 0.58), rot=(0.12, 0.08, 0), seg=56)
    for k in range(4):  # arms holding the ring
        a_ = k / 4 * math.tau + math.pi / 4
        pipe(p["graphite"], (math.cos(a_) * 0.22, math.sin(a_) * 0.22, z + 0.3), (math.cos(a_) * (R - 0.02), math.sin(a_) * (R - 0.02), z + 0.55), r=0.022, verts=5)
    cyl(p["chrome"], 0.15, 0.16, (0, 0, z + 0.86), verts=20)
    cyl(p["graphite"], 0.07, 0.12, (0, 0, z + 1.0), verts=12)
    cyl(p["chrome"], 0.025, 0.14, (0, 0, z + 1.13), verts=8)


def deflecteur(p):
    """Déflecteur, on the common base: a frosted glass cage and a wide shallow dish of frosted glass, chrome rim."""
    zt = 2.9
    tower(p, zt)
    z = zt + 0.2
    cyl(p["frost"], 0.3, 0.32, (0, 0, z + 0.16), verts=32)
    ring(p["laser"], 0.31, 0.014, (0, 0, z + 0.06), seg=40)
    for k in range(8):
        a_ = k / 8 * math.tau
        box(p["chrome"], (0.03, 0.03, 0.32), (math.cos(a_) * 0.3, math.sin(a_) * 0.3, z + 0.16))
    cyl(p["enamel"], 0.33, 0.05, (0, 0, z + 0.34), verts=32)
    BR, BZ, BD = 0.66, 0.6, 0.2  # the dish: rim radius, rim height, depth
    bowl(p["frost"], 0.34, BR, z + BZ - BD, z + BZ)
    cyl(p["frost"], 0.34, 0.03, (0, 0, z + BZ - BD), verts=32)
    ring(p["chrome"], BR + 0.01, 0.05, (0, 0, z + BZ), seg=56)
    ball(p["crystal_pale"], 0.22, (0, 0, z + BZ - 0.02), seg=24, rings=12)  # rides above the rim, seen over the frosted dish


def pylonesanglant(p):
    """Pylône sanglant, on the common base: red stained glass up the shaft, a red sphere between two white horns."""
    zt = 2.9
    tower(p, zt, upper="red_glow")
    z = zt + 0.2
    cyl(p["red_glow"], 0.25, 0.34, (0, 0, z + 0.17), verts=24)
    for k in range(10):
        a_ = k / 10 * math.tau
        box(p["graphite"], (0.035, 0.035, 0.34), (math.cos(a_) * 0.26, math.sin(a_) * 0.26, z + 0.17))
    ring(p["graphite"], 0.27, 0.02, (0, 0, z + 0.34), seg=32)
    ball(p["red_glow"], 0.29, (0, 0, z + 0.58), seg=24, rings=12)
    side = Vector((1, 1, 0)).normalized()
    for sd in (-1, 1):  # two curved horns, base beside the sphere, sweeping out then up and in
        pts = []
        for i in range(13):
            t = i / 12
            out = 0.3 + 0.35 * math.sin(t * math.pi * 0.8) - 0.12 * t
            pts.append(side * sd * out + Vector((0, 0, z + 0.3 + 1.05 * t)))
        for i in range(12):
            pipe(p["enamel"], pts[i], pts[i + 1], r=0.18 * (1 - i / 12) + 0.012, verts=12)



# ------------------------------------------------------------------ Z: a nest of metal insects, rusted steel, hydraulics and live wires

def shell(m, r, loc, scale=(1, 1, 1), seg=8, rings=4):
    """A faceted armour shell: a low-poly sphere left flat-shaded, riveted plates rather than a smooth carapace."""
    o = ball(m, r, loc, scale, seg, rings)
    for poly in o.data.polygons:
        poly.use_smooth = False
    return o


def connector(p, at, toward, r):
    """A cable end: a steel sleeve along the cable, a copper ring at its mouth, so no wire ends bare."""
    at, toward = Vector(at), Vector(toward)
    d = toward - at
    d = d.normalized() if d.length > 1e-6 else Vector((0, 0, 1))
    pipe(p["zsteel"], at, at + d * r * 4, r=r * 1.7, verts=6)
    pipe(p["zcopper"], at + d * r * 0.6, at + d * r * 1.3, r=r * 1.9, verts=6)


def cable(p, a, b, sag=0.15, r=0.02):
    """A live wire: black rubber sheath hanging between two points, a connector at both ends."""
    a, b = Vector(a), Vector(b)
    n = 4
    pts = [a.lerp(b, k / n) - Vector((0, 0, sag * 4 * (k / n) * (1 - k / n))) for k in range(n + 1)]
    for u, v in zip(pts, pts[1:]):
        pipe(p["rubber"], u, v, r=r, verts=5)
    connector(p, a, pts[1], r)
    connector(p, b, pts[-2], r)


def piston(p, a, b, r):
    """A hydraulic jack: a steel sleeve and a bright chrome rod, pinned at both ends."""
    a, b = Vector(a), Vector(b)
    mid = a.lerp(b, 0.55)
    pipe(p["zsteel"], a, mid, r=r, verts=6)
    cyl(p["graphite"], r * 1.25, r * 0.6, mid, verts=6)  # gland where the rod leaves the sleeve
    pipe(p["chrome"], mid, b, r=r * 0.55, verts=6)
    for q in (a, b):
        ball(p["zsteel"], r * 1.3, q, seg=6, rings=3)


def joint_leg(p, base, knee, foot, r=0.035, part=None):
    """An insect leg built like a crane: a square rusted femur pushed by a hydraulic jack, an axle at the knee,
    a steel shin ending in a claw. With `part` ("zleg_<pair>_<side>"), the femur is its own object pivoting at
    the hip and the shin ("zshin_<pair>_<side>") its child pivoting at the knee, for the walk and for
    unfolding the leg straight."""
    before = set(bpy.context.scene.objects)
    base, knee, foot = Vector(base), Vector(knee), Vector(foot)
    shell(p["zsteel"], r * 1.6, base, seg=6, rings=3)
    pipe(p["zrust"], base, knee, r=r, verts=4)
    up = Vector((0, 0, r * 2.2))
    piston(p, base + up * 0.6 + (base - knee) * 0.15, base.lerp(knee, 0.75) + up, r * 0.5)
    yaw = math.atan2(knee.y - base.y, knee.x - base.x) + math.pi / 2
    cyl(p["zsteel"], r * 1.4, r * 2.6, knee, rot=(0, math.pi / 2, yaw), verts=8)
    cyl(p["zcopper"], r * 0.7, r * 2.9, knee, rot=(0, math.pi / 2, yaw), verts=6)  # axle caps
    if r >= 0.035:
        cable(p, base + Vector((0, 0, -r)), knee + Vector((0, 0, -r)), sag=r * 2.5, r=r * 0.3)
    femur = set(bpy.context.scene.objects) - before
    pipe(p["zsteel"], knee, foot + Vector((0, 0, r * 2)), r=r * 0.7, verts=4)
    cyl(p["zsteel"], r, r * 0.8, foot + Vector((0, 0, r * 2)), verts=6)  # ankle collar
    cone(p["zsteel"], r * 0.9, r * 3, (foot.x, foot.y, foot.z + r * 1.5), rot=(math.pi, 0, 0), verts=4)
    shin = set(bpy.context.scene.objects) - before - femur
    if part:
        for o in femur:
            o.name = part
        JOINTS[part] = tuple(base)
        child = part.replace("zleg_", "zshin_") if part.startswith("zleg_") else part + "_tip"
        for o in shin:
            o.name = child
        JOINTS[child] = tuple(knee)


def legs(p, n, rx, ry, z, reach, lift, r=0.035):
    """n pairs of legs along the body (front -y), splayed out and slightly forward or back."""
    for i in range(n):
        t = 0 if n == 1 else i / (n - 1) - 0.5
        y = t * ry * 2
        for s in (-1, 1):
            base = (s * rx, y, z)
            knee = (s * (rx + reach * 0.55), y + t * reach * 0.6, z + lift)
            foot = (s * (rx + reach), y + t * reach * 1.1, 0.0)
            joint_leg(p, base, knee, foot, r, part=f"zleg_{i}_{'l' if s < 0 else 'r'}")


def gun(p, loc, length=0.3, barrels=1, r=0.025):
    """A gun pod: a riveted breech, barrels with muzzle brakes, an ammo feed wire."""
    x, y, z = loc
    w = 0.12 + 0.05 * barrels
    box(p["zsteel"], (w, 0.16, 0.1), (x, y, z))
    box(p["hazard"], (w + 0.01, 0.03, 0.06), (x, y + 0.05, z + 0.02))
    for k in range(barrels):
        bx = x + (k - (barrels - 1) / 2) * r * 2.6
        cyl(p["graphite"], r, length, (bx, y - length / 2 - 0.05, z), rot=(math.radians(90), 0, 0), verts=6)
        cyl(p["zsteel"], r * 1.5, length * 0.12, (bx, y - length - 0.03, z), rot=(math.radians(90), 0, 0), verts=6)
    box(p["cyan_glow"], (w * 0.6, 0.02, 0.02), (x, y - 0.085, z + 0.035))
    cable(p, (x + w / 2, y + 0.06, z - 0.02), (x + w / 2 + 0.03, y + 0.16, z - 0.12), sag=0.03, r=0.01)


def eyes(p, x, y, z, n=2, r=0.03, spread=0.06):
    """A cluster of red sensor lenses in steel sockets."""
    for k in range(n):
        ex = x + (k - (n - 1) / 2) * spread
        cyl(p["zsteel"], r * 1.4, r, (ex, y + r * 0.3, z), rot=(math.radians(90), 0, 0), verts=6)
        ball(p["red_glow"], r, (ex, y, z), seg=6, rings=4)


def cell(p, loc, r=0.06, h=0.18, rot=(0, 0, 0)):
    """A power cell: a steel can with a glowing cyan band."""
    cyl(p["zsteel"], r, h, loc, rot=rot, verts=8)
    cyl(p["cyan_glow"], r * 1.05, h * 0.2, loc, rot=rot, verts=8)


def wheel(p, c, r, w=None, part=None):
    """A rugged wheel, axle along x: lugged rubber tyre, rusted rim, steel hub, copper cap. With `part`
    ("zwheel_<k>") it is its own object pivoting on its hub, so it rolls."""
    before = set(bpy.context.scene.objects)
    c = Vector(c)
    w = w or r * 0.65
    cyl(p["rubber"], r * 0.9, w, c, rot=(0, math.pi / 2, 0), verts=12)
    for k in range(12):
        a = k / 12 * math.tau
        box(p["rubber"], (w * 1.04, r * 0.32, r * 0.16), c + Vector((0, math.cos(a) * r * 0.92, math.sin(a) * r * 0.92)), rot=(a - math.pi / 2, 0, 0))
    cyl(p["zrust"], r * 0.62, w * 1.06, c, rot=(0, math.pi / 2, 0), verts=8)
    cyl(p["zsteel"], r * 0.36, w * 1.18, c, rot=(0, math.pi / 2, 0), verts=6)
    cyl(p["zcopper"], r * 0.16, w * 1.3, c, rot=(0, math.pi / 2, 0), verts=6)
    if part:
        for o in set(bpy.context.scene.objects) - before:
            o.name = part
        JOINTS[part] = tuple(c)


def stout_leg(p, base, knee, foot, r, part=None):
    """A heavy walker's leg: an armoured femur on a big jack, a thick knee axle, a sleeved shin, a broad
    three-toed foot. Named like `joint_leg` (femur "zleg_<pair>_<side>", shin "zshin_<pair>_<side>") so it
    walks the same way."""
    before = set(bpy.context.scene.objects)
    base, knee, foot = Vector(base), Vector(knee), Vector(foot)
    shell(p["zsteel"], r * 2.1, base, seg=6, rings=3)
    pipe(p["zrust"], base, knee, r=r * 1.5, verts=4)
    up = Vector((0, 0, r * 1.6))
    pipe(p["zsteel"], base + up, base.lerp(knee, 0.8) + up, r=r * 1.25, verts=4)  # armour plate on top
    piston(p, base - up * 0.8 + (base - knee) * 0.1, base.lerp(knee, 0.7) - up * 0.4, r * 0.75)
    d = knee - base
    yaw = math.atan2(d.y, d.x) + math.pi / 2
    cyl(p["zsteel"], r * 1.9, r * 3, knee, rot=(0, math.pi / 2, yaw), verts=8)
    cyl(p["zcopper"], r * 0.8, r * 3.3, knee, rot=(0, math.pi / 2, yaw), verts=6)
    femur = set(bpy.context.scene.objects) - before
    ankle = foot + Vector((0, 0, r * 2.4))
    pipe(p["zsteel"], knee, ankle, r=r * 1.15, verts=6)
    pipe(p["zrust"], knee.lerp(ankle, 0.15), knee.lerp(ankle, 0.55), r=r * 1.45, verts=6)  # sleeve
    cyl(p["zsteel"], r * 2.4, r * 1.1, foot + Vector((0, 0, r * 0.55)), r2=r * 1.9, verts=8)
    out = Vector((foot.x - base.x, foot.y - base.y, 0))
    a0 = math.atan2(out.y, out.x) if out.length > 1e-4 else 0
    for da in (-0.9, 0, 0.9):  # toes
        a = a0 + da
        tip = foot + Vector((math.cos(a) * r * 3.6, math.sin(a) * r * 3.6, r * 0.3))
        pipe(p["zsteel"], foot + Vector((0, 0, r * 0.6)), tip, r=r * 0.55, verts=4)
    shin = set(bpy.context.scene.objects) - before - femur
    if part:
        for o in femur:
            o.name = part
        JOINTS[part] = tuple(base)
        child = part.replace("zleg_", "zshin_")
        for o in shin:
            o.name = child
        JOINTS[child] = tuple(knee)


def stout_legs(p, pairs, r):
    """Pairs of heavy legs, front first: (hip, knee, foot) for the right side, mirrored to the left."""
    for i, (base, knee, foot) in enumerate(pairs):
        for s in (-1, 1):
            m = lambda v: (s * v[0], v[1], v[2])
            stout_leg(p, m(base), m(knee), m(foot), r, part=f"zleg_{i}_{'l' if s < 0 else 'r'}")


def drone(p):
    """Drone: a rusted three-wheeled tug, two wheels up front and a castor behind, pincer mandibles for
    harvesting, a power cell on its back."""
    box(p["zdark"], (0.26, 0.42, 0.06), (0, 0.02, 0.12))  # chassis
    shell(p["zsteel"], 0.18, (0, 0.05, 0.26), scale=(1.05, 1.25, 0.6))
    box(p["zrust"], (0.15, 0.135, 0.12), (0, -0.2, 0.26), rot=(0.2, 0, 0))  # head
    eyes(p, 0, -0.27, 0.28, n=2, r=0.022, spread=0.06)
    for k in (-1, 1):  # pincers
        box(p["zsteel"], (0.033, 0.13, 0.044), (k * 0.066, -0.32, 0.2), rot=(0, 0, k * 0.4))
        box(p["zrust"], (0.028, 0.11, 0.038), (k * 0.044, -0.42, 0.17), rot=(0.3, 0, -k * 0.5))
    box(p["team"], (0.1, 0.18, 0.03), (0, 0.0, 0.37))
    cell(p, (0, 0.2, 0.34), r=0.05, h=0.16, rot=(math.radians(90), 0, 0))
    cable(p, (0.04, 0.1, 0.36), (0.05, -0.14, 0.3), sag=0.04, r=0.008)
    pipe(p["graphite"], (0, -0.22, 0.32), (0.04, -0.3, 0.46), r=0.006, verts=4)  # antenna
    ball(p["red_glow"], 0.012, (0.04, -0.3, 0.46), seg=4, rings=3)
    for k, s in enumerate((-1, 1)):
        wheel(p, (s * 0.19, -0.1, 0.1), 0.1, part=f"zwheel_{k}")
    pipe(p["zsteel"], (0, 0.2, 0.17), (0, 0.26, 0.07), r=0.02, verts=6)  # castor fork
    wheel(p, (0, 0.26, 0.065), 0.065, w=0.05, part="zwheel_2")


def dronecombat(p):
    """Drone de combat: a squat rusted bug on four stout armoured legs, a twin machine gun on a turret ring."""
    shell(p["zsteel"], 0.21, (0, 0.05, 0.36), scale=(1.15, 1.2, 0.6))
    box(p["zrust"], (0.18, 0.16, 0.14), (0, -0.21, 0.36), rot=(0.2, 0, 0))
    eyes(p, 0, -0.3, 0.38, n=3, r=0.02, spread=0.05)
    box(p["team"], (0.12, 0.14, 0.03), (0, 0.14, 0.48))
    cyl(p["zsteel"], 0.1, 0.05, (0, -0.02, 0.48), verts=8)  # turret ring
    gun(p, (0, -0.02, 0.55), length=0.3, barrels=2, r=0.022)
    stout_legs(p, [((0.13, -0.11, 0.32), (0.27, -0.17, 0.38), (0.31, -0.21, 0)), ((0.13, 0.11, 0.32), (0.27, 0.17, 0.38), (0.31, 0.21, 0))], 0.028)


def quadripode(p):
    """Quadripode: a plated body carried high on four armoured legs standing under it like a heavy dog,
    broad clawed feet, exhausts at the back, a gun at the front."""
    z = 0.6
    shell(p["zsteel"], 0.24, (0, 0.05, z), scale=(0.95, 1.45, 0.5))
    box(p["zrust"], (0.22, 0.2, 0.16), (0, -0.3, z), rot=(0.15, 0, 0))
    eyes(p, 0, -0.41, z + 0.02, n=2, r=0.026, spread=0.1)
    box(p["team"], (0.09, 0.36, 0.03), (0, 0.08, z + 0.13))
    for s in (-1, 1):
        pipe(p["graphite"], (s * 0.08, 0.32, z), (s * 0.1, 0.48, z + 0.16), r=0.03, verts=6)  # exhaust
        cyl(p["orange_glow"], 0.024, 0.02, (s * 0.1, 0.48, z + 0.17), rot=(0.9, 0, 0), verts=6)
        cable(p, (s * 0.16, -0.12, z), (s * 0.16, 0.2, z), sag=0.05, r=0.01)
    gun(p, (0, -0.32, z + 0.14), length=0.32)
    stout_legs(p, [((0.17, -0.2, 0.55), (0.31, -0.28, 0.62), (0.33, -0.32, 0)), ((0.17, 0.2, 0.55), (0.31, 0.28, 0.62), (0.33, 0.32, 0))], 0.042)


def hexapode(p):
    """Hexapode: a heavy crab tank, overlapping armour plates over six armoured legs folded under rusted
    side skirts, a head with a sensor cluster, an asymmetric mast, a twin heavy gun."""
    z = 0.62
    shell(p["zsteel"], 0.36, (0, 0.05, z), scale=(1, 1.35, 0.55), seg=10, rings=5)
    for k in range(4):  # overlapping dorsal plates
        y = -0.24 + k * 0.17
        box(p["zrust"] if k % 2 else p["zsteel"], (0.5 - abs(k - 1.5) * 0.06, 0.2, 0.05), (0, y, z + 0.2 - abs(k - 1.5) * 0.03), rot=(0.25, 0, 0))
    box(p["team"], (0.3, 0.12, 0.04), (0, 0.38, z + 0.18), rot=(0.4, 0, 0))
    box(p["zrust"], (0.3, 0.24, 0.2), (0, -0.42, z - 0.04), rot=(0.15, 0, 0))  # head
    eyes(p, 0, -0.55, z - 0.02, n=3, r=0.03, spread=0.08)
    pipe(p["zsteel"], (0.12, -0.4, z + 0.06), (0.2, -0.5, z + 0.4), r=0.015, verts=4)  # mast, one side only
    ball(p["red_glow"], 0.03, (0.2, -0.5, z + 0.4), seg=6, rings=4)
    gun(p, (0, -0.35, z + 0.3), length=0.38, barrels=2, r=0.03)
    for s in (-1, 1):
        box(p["zrust"], (0.06, 0.9, 0.22), (s * 0.4, 0.03, 0.56), rot=(0, s * 0.25, 0))  # side skirt
        for k in range(3):
            box(p["zsteel"], (0.07, 0.04, 0.24), (s * 0.42, -0.3 + k * 0.3, 0.56), rot=(0, s * 0.25, 0))
        cable(p, (s * 0.2, -0.3, z + 0.18), (s * 0.3, 0.25, z + 0.16), sag=0.12, r=0.014)
    stout_legs(p, [((0.3, y, 0.52), (0.5, y * 1.05, 0.56), (0.54, y * 1.15, 0)) for y in (-0.3, 0.02, 0.34)], 0.05)


def coleoptere(p):
    """Coléoptère: an armoured flying beetle, its wing cases closed into a hull, two heavy thrusters at the
    back, lift fans and armour skirts below, a twin gun under the head."""
    shell(p["zsteel"], 0.3, (0, 0.05, 0.5), scale=(1, 1.45, 0.62), seg=10, rings=5)
    box(p["zrust"], (0.26, 0.22, 0.2), (0, -0.44, 0.5), rot=(0.15, 0, 0))
    eyes(p, 0, -0.56, 0.52, n=3, r=0.026, spread=0.08)
    for s in (-1, 1):
        o = shell(p["team"], 0.32, (s * 0.15, 0.08, 0.64), scale=(0.55, 1.3, 0.3), seg=8, rings=4)  # wing case
        o.rotation_euler = (0, s * 0.25, 0)
        cyl(p["zsteel"], 0.1, 0.32, (s * 0.24, 0.45, 0.48), rot=(math.pi / 2, 0, 0), verts=10)  # thruster
        cyl(p["orange_glow"], 0.075, 0.02, (s * 0.24, 0.62, 0.48), rot=(math.pi / 2, 0, 0), verts=10)
        ring(p["zsteel"], 0.1, 0.025, (s * 0.2, -0.1, 0.24), seg=12)  # lift fan
        cyl(p["cyan_glow"], 0.08, 0.02, (s * 0.2, -0.1, 0.24), verts=10)
        box(p["zrust"], (0.04, 0.5, 0.12), (s * 0.31, 0.0, 0.42))  # armour skirt
        cable(p, (s * 0.12, -0.1, 0.42), (s * 0.2, -0.1, 0.27), sag=0.03, r=0.01)
    gun(p, (0, -0.32, 0.32), length=0.34, barrels=2, r=0.028)


def lander_leg(p, a, body_r, top, foot_r, bottom=0.0, r=0.06):
    """A lander leg splayed out at angle `a`: a jacked primary strut from the top of the descent stage down to
    a dish footpad, two braces from the bottom of the stage, like an insect standing on the ground."""
    c, s_ = math.cos(a), math.sin(a)
    hip = Vector((c * body_r, s_ * body_r, top))
    foot = Vector((c * foot_r, s_ * foot_r, bottom + r * 2))
    piston(p, hip, foot, r=r)
    knee = hip.lerp(foot, 0.62)
    for da in (-0.35, 0.35):
        q = Vector((math.cos(a + da) * body_r * 0.9, math.sin(a + da) * body_r * 0.9, top - (top - bottom) * 0.45))
        pipe(p["zrust"], q, knee, r=r * 0.45, verts=4)
    ball(p["zsteel"], r * 1.4, knee, seg=6, rings=3)
    cyl(p["zsteel"], r * 4, r * 1.2, (foot.x, foot.y, bottom + r * 0.6), r2=r * 2.6, verts=8)  # footpad
    return hip, foot


def rcs(p, loc, yaw, r=0.05):
    """A reaction thruster quad: a block with four small nozzles pointing up, down and to both sides."""
    loc = Vector(loc)
    box(p["zsteel"], (r * 2, r * 2, r * 2), loc, rot=(0, 0, yaw))
    out = Vector((math.cos(yaw), math.sin(yaw), 0))
    side = Vector((-out.y, out.x, 0))
    for d in (Vector((0, 0, 1)), Vector((0, 0, -1)), side, -side):
        q = loc + d * r * 1.6
        o = cone(p["graphite"], r * 0.7, r * 1.4, q, verts=6)
        o.rotation_mode = "QUATERNION"
        o.rotation_quaternion = (-d).to_track_quat("Z", "Y")


def pipes_tanks(p, z):
    """The previous design's coolant tanks, flanged pipes, cable bundle and exhaust stacks, at stage height z."""
    for y in (-0.9, -0.25):
        cyl(p["zrust"], 0.22, 0.9, (1.75, y, z), rot=(math.pi / 2, 0, 0.1), verts=10)
        for t in (-0.3, 0.3):
            cyl(p["zsteel"], 0.235, 0.05, (1.75, y + t, z), rot=(math.pi / 2, 0, 0.1), verts=10)
        pipe(p["zcopper"], (1.75, y, z + 0.22), (1.35, y + 0.1, z + 0.55), r=0.04, verts=6)
    for dx in (-1.1, -0.8):
        run = [(dx, -2.3, 0.15), (dx, -1.9, z), (dx + 0.1, -1.4, z + 0.5), (dx + 0.2, -0.95, z + 0.95)]
        for u, v in zip(run, run[1:]):
            pipe(p["zcopper"], u, v, r=0.06, verts=6)
            d = (Vector(v) - Vector(u)).normalized()
            pipe(p["zsteel"], Vector(u) - d * 0.04, Vector(u) + d * 0.04, r=0.095, verts=6)
    for k, dy in enumerate((0.3, 0.48, 0.66)):
        cable(p, (1.0, dy, z + 1.2), (2.45, dy + 0.15, 0.08), sag=-0.12 - 0.03 * k, r=0.045)
    for k in range(6):
        a = k / 6 * math.tau + 0.1
        cable(p, (math.cos(a) * 1.5, math.sin(a) * 1.5, z - 0.3), (math.cos(a + 0.35) * 2.45, math.sin(a + 0.35) * 2.45, 0.05), sag=0.2, r=0.05)


def intelligence(p):
    """Intelligence centrale: an armoured lunar lander come down to nest. On a landing pad and four splayed,
    jacked legs, an octagonal descent stage clad in riveted steel and rust plates; on it a faceted carapace for
    a cabin, a red eye cluster, masts and a dish. Coolant tanks and flanged pipes on its flanks, cable bundles
    and live wires spilling into the creep."""
    cyl(p["zdark"], 2.3, 0.12, (0, 0, 0.06), verts=8)
    cone(p["graphite"], 0.75, 0.7, (0, 0, 0.6), rot=(math.pi, 0, 0), verts=12)
    cyl(p["purple_glow"], 0.45, 0.04, (0, 0, 0.27), verts=12)
    o = cyl(p["zsteel"], 1.55, 0.95, (0, 0, 1.3), verts=8)
    o.rotation_euler = (0, 0, math.pi / 8)
    for k in range(8):  # plates on each face, alternating rust, and corner posts
        a = k / 8 * math.tau + math.pi / 8
        a2 = k / 8 * math.tau
        box(p["zrust"] if k % 3 == 0 else p["zsteel"], (0.06, 0.95, 0.75), (math.cos(a) * 1.46, math.sin(a) * 1.46, 1.3), rot=(0, 0, a))
        box(p["zrust"], (0.12, 0.12, 1.0), (math.cos(a2) * 1.5, math.sin(a2) * 1.5, 1.3), rot=(0, 0, a2))
    for z in (0.83, 1.77):
        cyl(p["zsteel"], 1.5, 0.06, (0, 0, z), verts=8)
    for k in (1, 3):
        a = k / 4 * math.tau + math.pi / 4
        box(p["team"], (0.08, 0.6, 0.4), (math.cos(a) * 1.52, math.sin(a) * 1.52, 1.3), rot=(0, 0, a))
    ring(p["cyan_glow"], 1.55, 0.03, (0, 0, 0.9), seg=24)
    for k in range(4):
        lander_leg(p, k / 4 * math.tau + math.pi / 4, 1.3, 1.65, 2.25, r=0.09)
    # Cabin: two faceted shells instead of the box, eyes at the front, masts.
    o = shell(p["zrust"], 1.05, (0, 0.1, 2.05), scale=(1.0, 1.1, 0.45), seg=10, rings=5)
    ring(p["cyan_glow"], 1.02, 0.03, (0, 0.1, 2.0), seg=20)
    o = shell(p["zsteel"], 0.75, (0.1, 0.2, 2.45), scale=(0.95, 1.1, 0.5), seg=10, rings=5)
    o.rotation_euler = (0, 0, 0.3)
    eyes(p, 0.05, -0.95, 2.15, n=3, r=0.1, spread=0.26)
    for s, h in ((-1, 1.1), (1, 0.8)):
        a, b = Vector((s * 0.35, -0.5, 2.6)), Vector((s * 0.75, -1.2, 2.6 + h))
        pipe(p["zsteel"], a, b, r=0.04, verts=4)
        ball(p["red_glow"], 0.06, b, seg=6, rings=4)
    pipe(p["zsteel"], (-0.5, 0.6, 2.6), (-0.75, 0.8, 3.3), r=0.04, verts=6)
    o = cone(p["zsteel"], 0.38, 0.14, (-0.78, 0.83, 3.35), verts=10)
    o.rotation_euler = (0.6, -0.5, 0)
    for x, y in ((1.0, -0.5), (-1.0, -0.5)):
        rcs(p, (x * 1.0, y, 2.3), math.atan2(y, x), r=0.07)
    pipes_tanks(p, 1.3)


def pod(p):
    """Pod: a small lander, a foil-wrapped octagonal stage on four jacked legs, a riveted cell canister on top
    with copper coils and a cyan charge seam, a thruster quad and a beacon mast."""
    cone(p["graphite"], 0.28, 0.3, (0, 0, 0.3), rot=(math.pi, 0, 0), verts=10)  # engine bell
    cyl(p["purple_glow"], 0.17, 0.03, (0, 0, 0.16), verts=10)
    cyl(p["zfoil"], 0.58, 0.42, (0, 0, 0.66), verts=8, name="zfoil_body").rotation_euler = (0, 0, math.pi / 8)
    for k in range(8):
        a = k / 8 * math.tau
        box(p["zrust"], (0.05, 0.05, 0.44), (math.cos(a) * 0.54, math.sin(a) * 0.54, 0.66), rot=(0, 0, a))
    cyl(p["zsteel"], 0.55, 0.04, (0, 0, 0.88), verts=8)
    box(p["team"], (0.05, 0.35, 0.25), (0.52, 0.22, 0.66), rot=(0, 0, math.pi / 8))
    for k in range(4):
        lander_leg(p, k / 4 * math.tau + math.pi / 4, 0.48, 0.82, 0.92, r=0.04)
    # The cell canister: a squat riveted drum, rusted bands, copper coils, the charge seam.
    cyl(p["zsteel"], 0.4, 0.4, (0, 0.08, 1.1), verts=8)
    box(p["zsteel"], (0.42, 0.2, 0.32), (0, -0.33, 1.05), rot=(-0.4, 0, 0))  # sloped face
    cyl(p["red_glow"], 0.07, 0.02, (0, -0.42, 1.1), rot=(math.radians(65), 0, math.pi / 2), verts=3)  # window
    for z in (0.92, 1.28):
        cyl(p["zrust"], 0.42, 0.05, (0, 0.08, z), verts=8)
    ring(p["zcopper"], 0.41, 0.022, (0, 0.08, 1.07), seg=16)
    ring(p["zcopper"], 0.41, 0.022, (0, 0.08, 1.13), seg=16)
    box(p["cyan_glow"], (0.03, 0.03, 0.3), (0.3, -0.22, 1.1), rot=(0, 0, 0.8))  # seam
    cyl(p["zsteel"], 0.32, 0.08, (0, 0.08, 1.34), r2=0.24, verts=8)
    rcs(p, (0.45, 0.32, 1.25), math.atan2(0.32, 0.45), r=0.04)
    rcs(p, (-0.45, 0.32, 1.25), math.atan2(0.32, -0.45), r=0.04)
    pipe(p["zsteel"], (-0.1, 0.2, 1.38), (-0.15, 0.25, 1.75), r=0.02, verts=4)  # beacon mast
    ball(p["red_glow"], 0.05, (-0.15, 0.25, 1.77), seg=6, rings=4)
    cable(p, (-0.3, -0.2, 1.0), (-0.85, -0.45, 0.04), sag=0.05, r=0.035)


def assimilateur(p):
    """Assimilateur: a steel spider clamped over the energy well on three jacked legs, a pump body with copper
    coils drinking the light, pipes running down."""
    cyl(p["graphite"], 1.25, 0.2, (0, 0, 0.1), verts=9)
    for k in range(3):
        a = k / 3 * math.tau + 0.3
        joint_leg(p, (math.cos(a) * 0.5, math.sin(a) * 0.5, 1.4), (math.cos(a) * 1.25, math.sin(a) * 1.25, 1.7), (math.cos(a) * 1.35, math.sin(a) * 1.35, 0.15), r=0.09)
        box(p["team"], (0.08, 0.35, 0.3), (math.cos(a) * 0.95, math.sin(a) * 0.95, 1.55), rot=(0, 0.6, a))
        b = a + math.pi / 3
        pipe(p["zrust"], (math.cos(b) * 0.4, math.sin(b) * 0.4, 1.2), (math.cos(b) * 0.55, math.sin(b) * 0.55, 0.2), r=0.06, verts=6)
        cyl(p["zsteel"], 0.11, 0.06, (math.cos(b) * 0.55, math.sin(b) * 0.55, 0.23), verts=6)  # flange into the well
        cyl(p["zsteel"], 0.09, 0.06, (math.cos(b) * 0.4, math.sin(b) * 0.4, 1.18), verts=6)
    shell(p["zsteel"], 0.55, (0, 0, 1.45), scale=(1, 1, 0.75), seg=10, rings=5)
    cyl(p["purple_glow"], 0.16, 1.2, (0, 0, 0.7), verts=10)  # drawn energy
    for z in (1.05, 1.13, 1.21):
        ring(p["zcopper"], 0.24, 0.035, (0, 0, z), seg=12)
    ring(p["cyan_glow"], 0.5, 0.03, (0, 0, 1.3), seg=18)
    cone(p["zsteel"], 0.15, 0.5, (0.15, 0.1, 2.05), verts=6)
    ball(p["red_glow"], 0.05, (0.15, 0.1, 2.32), seg=6, rings=4)


def plateforme(p):
    """Plate-forme: an assembly deck of riveted, rust-stained steel plates on a jacked frame, hazard edges,
    two robot arms welding a socle, coolant pipes and cable trays along its edges."""
    box(p["zsteel"], (2.8, 2.8, 0.25), (0, 0, 0.12))
    for i, x in enumerate((-0.825, -0.275, 0.275, 0.825)):  # deck plates, a few worn to rust, seams between
        for j, y in enumerate((-0.825, -0.275, 0.275, 0.825)):
            box(p["zrust"] if (i * 7 + j * 3) % 5 == 0 else p["zdark"], (0.52, 0.52, 0.12), (x, y, 0.3))
    for k in range(5):  # bolt strips along the seams
        c = -1.1 + k * 0.55
        for t in (-1.0, -0.5, 0.0, 0.5, 1.0):
            cyl(p["zsteel"], 0.025, 0.02, (c, t, 0.37), verts=6)
    for k in range(4):  # landing neon lines
        box(p["cyan_glow"], (1.8, 0.04, 0.02), (0, -0.75 + k * 0.5, 0.37))
    for s in (-1, 1):
        box(p["hazard"], (0.15, 2.6, 0.03), (s * 1.27, 0, 0.26))
        box(p["zrust"], (0.04, 2.8, 0.18), (s * 1.42, 0, 0.12))  # rusted skirt
        for y in (-1.2, -0.4, 0.4, 1.2):  # side ribs
            box(p["zsteel"], (0.06, 0.08, 0.24), (s * 1.43, y, 0.12))
    for sx in (-1, 1):  # corner jacks holding the deck level
        for sy in (-1, 1):
            piston(p, (sx * 1.25, sy * 1.25, 0.02), (sx * 1.25, sy * 1.25, 0.3), r=0.07)
            cyl(p["zsteel"], 0.14, 0.04, (sx * 1.25, sy * 1.25, 0.02), verts=6)  # foot pad
    box(p["team"], (2.82, 0.2, 0.27), (0, 1.3, 0.13))
    for k, (x, y, h, reach) in enumerate(((-1.1, 1.0, 1.6, 1.2), (1.15, 0.9, 1.1, 0.8))):
        cyl(p["zrust"], 0.2, 0.4, (x, y, 0.55), verts=8)
        cyl(p["zsteel"], 0.24, 0.05, (x, y, 0.36), verts=8)  # mounting flange
        # Each arm is animated (zarm_<k>, its forearm zarm_<k>_tip with the welding spark) while a socle is built.
        joint_leg(p, (x, y, 0.75), (x * 0.8, y - reach * 0.3, 0.75 + h), (x * 0.3, y - reach, 0.9), r=0.07, part=f"zarm_{k}")
        ball(p["orange_glow"], 0.08, (x * 0.3, y - reach, 0.85), seg=6, rings=4, name=f"zarm_{k}_tip")  # welding spark
    # Coolant pipes along the back and left edges, flanged, feeding the arm bases.
    run = [(-1.35, -1.2, 0.42), (-1.35, 0.75, 0.42), (-1.1, 0.75, 0.42)]
    for a, b in zip(run, run[1:]):
        pipe(p["zcopper"], a, b, r=0.045, verts=6)
    for q in run[:2]:
        cyl(p["zsteel"], 0.075, 0.05, q, rot=(math.pi / 2, 0, 0), verts=6)
    pipe(p["zcopper"], (1.35, -1.2, 0.42), (1.35, 0.7, 0.42), r=0.045, verts=6)
    for y in (-1.2, -0.25, 0.7):
        cyl(p["zsteel"], 0.075, 0.05, (1.35, y, 0.42), rot=(math.pi / 2, 0, 0), verts=6)
    pipe(p["zcopper"], (1.35, 0.7, 0.42), (1.15, 0.9, 0.55), r=0.045, verts=6)
    box(p["zdark"], (2.4, 0.3, 0.06), (0, -1.38, 0.3))  # cable tray at the front
    for x in (-0.9, -0.3, 0.3, 0.9):
        box(p["zsteel"], (0.04, 0.32, 0.1), (x, -1.38, 0.32))
    cable(p, (-1.3, 1.25, 0.3), (0.1, -0.1, 0.6), sag=0.2, r=0.035)
    cable(p, (1.3, -1.35, 0.33), (1.15, 0.9, 0.75), sag=0.12, r=0.03)
    cable(p, (-1.0, -1.38, 0.33), (-1.1, 1.0, 0.75), sag=0.1, r=0.025)


def armement(p):
    """Centre d'armement: an armoured hive block of rusted plates, vents, a rack of barrels on its back and a
    twin gun being tested on its flank."""
    box(p["zsteel"], (2.5, 2.2, 1.0), (0, 0.1, 0.5))
    shell(p["zrust"], 1.1, (0, 0.1, 1.0), scale=(1.1, 0.95, 0.5), seg=10, rings=5)
    for k in range(5):
        cyl(p["graphite"], 0.07, 1.6, (-0.8 + k * 0.4, 0.75, 1.55), rot=(math.radians(70), 0, 0), verts=6)  # barrels
    box(p["team"], (2.52, 0.12, 0.4), (0, -1.0, 0.6))
    box(p["hazard"], (2.52, 0.13, 0.08), (0, -1.0, 0.86))
    for x in (-0.9, -0.3, 0.3):
        box(p["cyan_glow"], (0.3, 0.03, 0.05), (x, -1.0, 0.98))
    for k in range(4):  # vents
        box(p["graphite"], (0.04, 0.5, 0.06), (-1.27, -0.2, 0.3 + k * 0.12))
    cyl(p["zsteel"], 0.3, 0.3, (0.9, -0.5, 1.5), verts=8)
    gun(p, (0.9, -0.5, 1.75), length=0.7, barrels=2, r=0.05)
    cable(p, (-1.2, -0.6, 0.9), (-1.4, -1.3, 0.05), sag=0.15, r=0.07)
    cable(p, (0.6, -0.4, 1.1), (0.85, -0.45, 1.55), sag=0.08, r=0.03)


def tourelle(p):
    """Tourelle: a steel tower on three clawed, jacked feet, its head a twin heavy machine gun with an ammo box
    and a red sensor eye."""
    for k in range(3):
        a = k / 3 * math.tau + 0.5
        joint_leg(p, (math.cos(a) * 0.25, math.sin(a) * 0.25, 0.9), (math.cos(a) * 0.7, math.sin(a) * 0.7, 1.0), (math.cos(a) * 0.85, math.sin(a) * 0.85, 0.05), r=0.06)
    cyl(p["zrust"], 0.25, 1.0, (0, 0, 0.6), verts=6, r2=0.18)
    box(p["team"], (0.3, 0.06, 0.3), (0, 0.24, 0.7))
    shell(p["zsteel"], 0.32, (0, 0, 1.35), scale=(1, 1.2, 0.7))
    gun(p, (0, -0.2, 1.4), length=0.75, barrels=2, r=0.04)
    box(p["hazard"], (0.22, 0.22, 0.16), (-0.3, 0.1, 1.35))  # ammo box
    eyes(p, 0.18, -0.32, 1.55, n=1, r=0.05)


# Provisional sketches of the Z.doc buildings the game did not have, until they get their own design sheets.
def centresocles(p):
    """Centre de socles (sketch): a low hangar under a gantry crane holding a bare socle frame, legs folded."""
    box(p["zsteel"], (2.7, 2.7, 0.3), (0, 0, 0.15))
    box(p["zdark"], (2.0, 2.0, 0.1), (0, 0, 0.35))
    for s in (-1, 1):  # gantry pillars and beam
        for t in (-1, 1):
            box(p["zrust"], (0.18, 0.18, 1.8), (s * 1.15, t * 1.05, 1.0))
        box(p["zsteel"], (0.2, 2.3, 0.2), (s * 1.15, 0, 1.95))
    box(p["hazard"], (2.5, 0.22, 0.16), (0, 0.2, 2.1))  # crane bridge
    cyl(p["graphite"], 0.03, 0.8, (0, 0.2, 1.6), verts=6)
    box(p["zsteel"], (0.9, 0.7, 0.3), (0, 0.2, 1.05))  # socle hull on the hook
    for s in (-1, 1):
        for t in (-1, 1):
            joint_leg(p, (s * 0.4, 0.2 + t * 0.3, 0.95), (s * 0.7, 0.2 + t * 0.5, 1.05), (s * 0.75, 0.2 + t * 0.55, 0.45), r=0.04)
    box(p["team"], (2.72, 0.2, 0.32), (0, -1.3, 0.16))
    for x in (-0.8, 0, 0.8):
        box(p["cyan_glow"], (0.4, 0.03, 0.04), (x, -1.4, 0.26))
    cable(p, (-1.15, 1.05, 1.8), (-0.3, 0.2, 1.1), sag=0.2, r=0.03)


def centrerecherche(p):
    """Centre de recherche (sketch): a stack of server blocks with glowing slots, a dish and an antenna mast."""
    box(p["zsteel"], (2.6, 2.4, 0.9), (0, 0.1, 0.45))
    box(p["zdark"], (1.8, 1.6, 0.7), (-0.2, 0.3, 1.25))
    for k in range(6):  # server slots
        box(p["cyan_glow"], (1.5, 0.03, 0.04), (-0.2, -0.51, 1.0 + k * 0.08))
    for k in range(4):
        box(p["cyan_glow"], (0.04, 0.03, 0.5), (-1.0 + k * 0.6, -1.11, 0.45))
    cyl(p["zrust"], 0.08, 0.5, (0.9, -0.6, 1.15), verts=6)  # dish on a post
    shell(p["zsteel"], 0.45, (0.9, -0.6, 1.45), scale=(1, 1, 0.35), seg=10, rings=4)
    cyl(p["graphite"], 0.02, 0.4, (0.9, -0.6, 1.65), verts=5)
    cyl(p["zsteel"], 0.035, 1.4, (-0.9, 0.7, 2.3), verts=6)  # antenna mast
    ball(p["red_glow"], 0.06, (-0.9, 0.7, 3.0), seg=6, rings=4)
    box(p["team"], (2.62, 0.18, 0.3), (0, 1.25, 0.3))
    cable(p, (-1.2, -1.0, 0.8), (-1.4, -1.4, 0.05), sag=0.15, r=0.05)


def optimisation(p):
    """Centre d'optimisation (sketch): a squat reactor block under a tall upright ring with a glowing core."""
    box(p["zsteel"], (2.6, 2.6, 0.6), (0, 0, 0.3))
    cyl(p["zdark"], 0.9, 0.5, (0, 0, 0.85), verts=10)
    for s in (-1, 1):  # ring supports
        box(p["zrust"], (0.2, 0.3, 1.2), (s * 1.0, 0, 1.3))
    ring(p["zsteel"], 1.0, 0.12, (0, 0, 2.0), rot=(math.pi / 2, 0, 0), seg=24)
    ring(p["cyan_glow"], 0.85, 0.03, (0, 0, 2.0), rot=(math.pi / 2, 0, 0), seg=24)
    ball(p["cyan_glow"], 0.3, (0, 0, 2.0), seg=10, rings=6)
    for k in range(4):  # coils around the base
        a = k / 4 * math.tau + 0.4
        cyl(p["zcopper"], 0.15, 0.5, (math.cos(a) * 1.0, math.sin(a) * 1.0, 0.85), verts=8)
    box(p["team"], (2.62, 0.18, 0.3), (0, -1.25, 0.3))
    cable(p, (0.9, 0.9, 1.0), (0.4, 0.2, 1.1), sag=0.1, r=0.04)



def centrek(p):
    """Centre K (sketch): an armoured bunker stacked with kit crates, under a long electromagnetic cannon (Canon IEM)."""
    box(p["zsteel"], (2.7, 2.7, 0.8), (0, 0, 0.4))
    box(p["zdark"], (2.0, 1.6, 0.5), (0, 0.3, 1.05))
    for k in range(4):  # kit crates
        box(p["hazard"] if k % 2 else p["zrust"], (0.35, 0.35, 0.3), (-1.0 + k * 0.45, -1.05, 0.95))
    cyl(p["zsteel"], 0.45, 0.3, (0.2, 0.3, 1.45), verts=10)  # turret ring
    cyl(p["zdark"], 0.12, 2.2, (0.2, -0.6, 1.75), rot=(math.radians(80), 0, 0), verts=8)  # barrel
    for k in range(5):  # coils along it
        ring(p["zcopper"], 0.17, 0.04, (0.2, -0.05 - k * 0.3, 1.7 - k * 0.05), rot=(math.radians(80), 0, 0), seg=10)
    ball(p["cyan_glow"], 0.1, (0.2, -1.65, 1.95), seg=8, rings=4)
    box(p["team"], (2.72, 0.18, 0.3), (0, 1.3, 0.3))
    cable(p, (-1.2, 1.0, 0.8), (-0.3, 0.6, 1.3), sag=0.15, r=0.05)



def zespion(p):
    """Espion Z (sketch): a levitating sensor probe, a riveted ball with a red eye, antennae and three stabiliser fins."""
    ball(p["zsteel"], 0.28, (0, 0, 0.6), scale=(1, 1, 0.8), seg=12, rings=8)
    ring(p["zrust"], 0.3, 0.04, (0, 0, 0.6), seg=16)
    box(p["team"], (0.3, 0.06, 0.08), (0, 0.27, 0.62))
    eyes(p, 0.0, -0.27, 0.62, n=1, r=0.07)
    for k in range(3):
        a = k / 3 * math.tau + 0.3
        box(p["zdark"], (0.04, 0.22, 0.12), (math.cos(a) * 0.3, math.sin(a) * 0.3, 0.45), rot=(0, 0, a))
    cyl(p["graphite"], 0.012, 0.35, (0.08, 0.05, 0.95), verts=5)
    cyl(p["graphite"], 0.012, 0.25, (-0.1, 0.08, 0.9), verts=5)
    ball(p["red_glow"], 0.03, (0.08, 0.05, 1.13), seg=6, rings=4)
    cone(p["cyan_glow"], 0.12, 0.15, (0, 0, 0.33), rot=(math.pi, 0, 0), verts=8)  # levitation glow



def octopode(p):
    """Octopode (sketch): a massive walking fortress on eight heavy legs, stacked armour, a turret with a long gun."""
    z = 0.95
    shell(p["zsteel"], 0.55, (0, 0.05, z), scale=(1.1, 1.35, 0.55), seg=12, rings=6)
    for k in range(5):  # dorsal plates
        y = -0.4 + k * 0.2
        box(p["zrust"] if k % 2 else p["zsteel"], (0.8 - abs(k - 2) * 0.1, 0.22, 0.06), (0, y, z + 0.3 - abs(k - 2) * 0.04), rot=(0.25, 0, 0))
    box(p["team"], (0.5, 0.15, 0.05), (0, 0.6, z + 0.25), rot=(0.4, 0, 0))
    box(p["zrust"], (0.45, 0.3, 0.28), (0, -0.66, z - 0.05), rot=(0.15, 0, 0))  # head
    eyes(p, 0, -0.82, z - 0.02, n=4, r=0.04, spread=0.1)
    cyl(p["zsteel"], 0.26, 0.2, (0, -0.05, z + 0.42), verts=10)  # turret
    gun(p, (0, -0.25, z + 0.5), length=0.7, barrels=2, r=0.05)
    stout_legs(p, [((0.45, y, 0.8), (0.8, y * 1.05, 0.88), (0.86, y * 1.15, 0)) for y in (-0.5, -0.17, 0.17, 0.5)], 0.07)


def mastodonte(p):
    """Mastodonte (sketch): a heavy flying hull, four lift fans, two big thrusters, a belly gun turret."""
    shell(p["zsteel"], 0.55, (0, 0.05, 0.75), scale=(1.2, 1.5, 0.5), seg=12, rings=6)
    box(p["team"], (0.6, 0.18, 0.05), (0, 0.55, 0.98), rot=(0.3, 0, 0))
    box(p["zrust"], (0.4, 0.3, 0.25), (0, -0.78, 0.72), rot=(0.15, 0, 0))
    eyes(p, 0, -0.93, 0.74, n=3, r=0.04, spread=0.1)
    for sx in (-1, 1):
        cyl(p["zsteel"], 0.16, 0.5, (sx * 0.4, 0.8, 0.72), rot=(math.pi / 2, 0, 0), verts=10)  # thruster
        cyl(p["orange_glow"], 0.12, 0.03, (sx * 0.4, 1.06, 0.72), rot=(math.pi / 2, 0, 0), verts=10)
        for sy in (-1, 1):
            ring(p["zsteel"], 0.18, 0.035, (sx * 0.62, sy * 0.4, 0.55), seg=14)  # lift fan
            cyl(p["cyan_glow"], 0.15, 0.02, (sx * 0.62, sy * 0.4, 0.55), verts=10)
    cyl(p["zdark"], 0.18, 0.12, (0, -0.2, 0.42), verts=10)
    gun(p, (0, -0.4, 0.38), length=0.5, barrels=2, r=0.04)


def barge(p):
    """Barge (sketch): a flat flying cargo hull with an open hold, four lift fans and a small cockpit."""
    box(p["zsteel"], (1.0, 1.5, 0.22), (0, 0, 0.6))
    box(p["zdark"], (0.8, 1.1, 0.06), (0, 0.1, 0.72))  # hold floor
    for sx in (-1, 1):
        box(p["zrust"], (0.06, 1.1, 0.2), (sx * 0.43, 0.1, 0.8))  # hold walls
        for sy in (-1, 1):
            ring(p["zsteel"], 0.16, 0.03, (sx * 0.6, sy * 0.55, 0.55), seg=12)
            cyl(p["cyan_glow"], 0.13, 0.02, (sx * 0.6, sy * 0.55, 0.55), verts=10)
    box(p["zrust"], (0.4, 0.3, 0.25), (0, -0.82, 0.78))  # cockpit
    box(p["cyan_glow"], (0.3, 0.02, 0.08), (0, -0.98, 0.84))
    box(p["team"], (1.02, 0.15, 0.1), (0, 0.76, 0.6))



# ------------------------------------------------------------------ Z socle weapons: one module per weapon, the same on every socle
# Convention (render/units.ts WEAPON_MOUNTS mounts them): origin at the centre of the mounting ring's underside, the
# ring 0.64 across, weapon pointing -Y (glTF +Z, the socle's forward). A Meshy model replacing one (zw_<weapon>.glb)
# keeps that pivot, that ring size and that forward, and the code stays as it is.
def zmount(p):
    """The common ring every weapon module sits on: a steel collar with a cyan light and a team-colour band."""
    cyl(p["steel"], 0.32, 0.06, (0, 0, 0.03), verts=16)
    for k in range(4):  # four small lights, not a ring: a glowing ring outshone the weapon under the bloom
        a = k * math.pi / 2 + math.pi / 4
        box(p["cyan_glow"], (0.05, 0.05, 0.03), (math.cos(a) * 0.29, math.sin(a) * 0.29, 0.07))
    box(p["team"], (0.5, 0.06, 0.03), (0, 0.27, 0.075))
    cyl(p["rust"], 0.22, 0.1, (0, 0, 0.13), verts=12)


def zw_laser(p):
    """Laser: one long slim barrel with cooling fins, a glowing cyan lens at its tip."""
    zmount(p)
    box(p["rust"], (0.3, 0.34, 0.2), (0, 0.04, 0.28))
    cyl(p["steel"], 0.05, 0.62, (0, -0.42, 0.3), rot=(math.pi / 2, 0, 0), verts=10)
    for y in (-0.22, -0.32, -0.42):
        cyl(p["dark"], 0.09, 0.03, (0, y, 0.3), rot=(math.pi / 2, 0, 0), verts=10)
    cyl(p["cyan_glow"], 0.075, 0.06, (0, -0.74, 0.3), rot=(math.pi / 2, 0, 0), verts=12)


def zw_flammes(p):
    """Flamethrower: a short wide nozzle with a flame at its mouth, two round fuel tanks behind."""
    zmount(p)
    box(p["rust"], (0.26, 0.28, 0.18), (0, 0, 0.26))
    cyl(p["steel"], 0.09, 0.34, (0, -0.28, 0.27), rot=(math.pi / 2, 0, 0), verts=10, r2=0.12)
    cone(p["orange_glow"], 0.11, 0.2, (0, -0.52, 0.27), rot=(-math.pi / 2, 0, 0), verts=8)
    for x in (-0.12, 0.12):
        ball(p["bronze"], 0.11, (x, 0.18, 0.36), scale=(1, 1, 1.3))


def zw_roquettes(p):
    """Rocket launcher: a square box pod, a grid of six tubes with red warheads facing forward."""
    zmount(p)
    box(p["rust"], (0.42, 0.4, 0.3), (0, -0.02, 0.32))
    for x in (-0.13, 0, 0.13):
        for z in (0.26, 0.38):
            cyl(p["dark"], 0.05, 0.04, (x, -0.23, z), rot=(math.pi / 2, 0, 0), verts=8)
            cone(p["red_glow"], 0.04, 0.08, (x, -0.27, z), rot=(-math.pi / 2, 0, 0), verts=6)


def zw_dechiqueteur(p):
    """Shredder: two big serrated saw discs side by side at the front, a gear drive behind."""
    zmount(p)
    box(p["rust"], (0.3, 0.26, 0.2), (0, 0.06, 0.27))
    for x in (-0.13, 0.13):
        cyl(p["steel"], 0.2, 0.04, (x, -0.24, 0.3), rot=(0, math.pi / 2, 0), verts=12)
        for k in range(8):
            a = k * math.pi / 4
            cone(p["chrome"], 0.035, 0.08, (x, -0.24 + math.cos(a) * 0.22, 0.3 + math.sin(a) * 0.22), rot=(a - math.pi / 2, 0, 0), verts=4)
    cyl(p["bronze"], 0.09, 0.32, (0, -0.08, 0.3), rot=(0, math.pi / 2, 0), verts=8)


def zw_jetsonique(p):
    """Sonic jet: a wide horn opening forward, cyan rings glowing inside its mouth."""
    zmount(p)
    box(p["rust"], (0.22, 0.22, 0.18), (0, 0.08, 0.27))
    cyl(p["steel"], 0.07, 0.42, (0, -0.2, 0.3), rot=(math.pi / 2, 0, 0), verts=12, r2=0.24)
    for r, y in ((0.2, -0.4), (0.13, -0.36), (0.07, -0.32)):
        cyl(p["cyan_glow"], r, 0.015, (0, y, 0.3), rot=(math.pi / 2, 0, 0), verts=16, r2=r - 0.02)


def zw_arc(p):
    """Electric arc: a Tesla tower, a copper coil topped by a sphere crackling cyan."""
    zmount(p)
    cyl(p["dark"], 0.08, 0.5, (0, 0, 0.4), verts=10)
    for z in (0.24, 0.32, 0.4, 0.48):
        cyl(p["bronze"], 0.13, 0.04, (0, 0, z), verts=12)
    ball(p["cyan_glow"], 0.13, (0, 0, 0.72))
    for x in (-0.16, 0.16):
        cone(p["cyan_glow"], 0.02, 0.18, (x, -0.04, 0.7), rot=(0, x * 6, 0), verts=4)


def zw_canonx04(p):
    """X-04 cannon: one very thick short barrel with a muzzle brake, recoil springs on a heavy armoured breech."""
    zmount(p)
    box(p["rust"], (0.4, 0.4, 0.28), (0, 0.06, 0.3))
    cyl(p["steel"], 0.12, 0.5, (0, -0.36, 0.32), rot=(math.pi / 2, 0, 0), verts=12)
    box(p["dark"], (0.32, 0.1, 0.2), (0, -0.62, 0.32))
    for x in (-0.14, 0.14):
        cyl(p["bronze"], 0.04, 0.3, (x, -0.2, 0.42), rot=(math.pi / 2, 0, 0), verts=8)


def zw_reparateur(p):
    """Repairer: an articulated arm ending in a welding torch with a green repair light, and a gripper."""
    zmount(p)
    box(p["rust"], (0.24, 0.24, 0.16), (0, 0.06, 0.25))
    box(p["steel"], (0.08, 0.08, 0.38), (0, -0.04, 0.47), rot=(0.5, 0, 0))
    box(p["steel"], (0.07, 0.34, 0.07), (0, -0.28, 0.64))
    cone(p["green_glow"], 0.06, 0.14, (0, -0.5, 0.62), rot=(-math.pi / 2, 0, 0), verts=8)
    for x in (-0.06, 0.06):
        box(p["dark"], (0.03, 0.12, 0.03), (x, -0.4, 0.58))


def zw_accumulateur(p):
    """Accumulator: a big glowing cyan core in an open steel cage, copper bars, a stubby emitter forward."""
    zmount(p)
    ball(p["cyan_glow"], 0.18, (0, 0.02, 0.38))
    for a in range(4):
        x, y = math.cos(a * math.pi / 2 + math.pi / 4) * 0.2, math.sin(a * math.pi / 2 + math.pi / 4) * 0.2
        box(p["steel"], (0.04, 0.04, 0.42), (x, y + 0.02, 0.38))
    cyl(p["bronze"], 0.24, 0.04, (0, 0.02, 0.2), verts=8)  # open at the top: the core shows from above
    cyl(p["dark"], 0.06, 0.24, (0, -0.28, 0.38), rot=(math.pi / 2, 0, 0), verts=8)


def zw_mitrailleuse(p):
    """The free default machine gun: twin barrels in vented jackets with muzzle brakes, on a yoke, a receiver fed by an
    ammunition box and its belt, a small shield, a sight and two rear handles."""
    zmount(p)
    cyl(p["rust"], 0.16, 0.08, (0, 0, 0.21), verts=12)  # turntable
    for x in (-0.13, 0.13):  # yoke
        box(p["rust"], (0.04, 0.18, 0.16), (x, 0.02, 0.3))
    box(p["steel"], (0.17, 0.3, 0.13), (0, 0.03, 0.33))  # receiver
    box(p["dark"], (0.13, 0.22, 0.03), (0, 0.05, 0.41))  # top cover
    box(p["steel"], (0.3, 0.025, 0.17), (0, -0.13, 0.35))  # shield
    for x in (-0.05, 0.05):
        cyl(p["steel"], 0.038, 0.3, (x, -0.29, 0.34), rot=(math.pi / 2, 0, 0), verts=10)  # jacket
        for y in (-0.19, -0.27, -0.35):
            cyl(p["dark"], 0.044, 0.018, (x, y, 0.34), rot=(math.pi / 2, 0, 0), verts=10)  # vents
        cyl(p["dark"], 0.018, 0.14, (x, -0.5, 0.34), rot=(math.pi / 2, 0, 0), verts=8)  # barrel
        cyl(p["steel"], 0.03, 0.06, (x, -0.58, 0.34), rot=(math.pi / 2, 0, 0), verts=8)  # muzzle brake
        cyl(p["orange_glow"], 0.014, 0.012, (x, -0.612, 0.34), rot=(math.pi / 2, 0, 0), verts=8)
    box(p["bronze"], (0.11, 0.15, 0.12), (0.19, 0.06, 0.3))  # ammunition box
    for k in range(3):  # its belt, up into the receiver
        box(p["dark"], (0.03, 0.035, 0.022), (0.155 - k * 0.03, 0.0, 0.37 + k * 0.012))
    box(p["dark"], (0.03, 0.05, 0.05), (0, -0.07, 0.44))  # sight
    box(p["cyan_glow"], (0.02, 0.02, 0.012), (0, -0.09, 0.47))
    for x in (-0.06, 0.06):  # handles
        cyl(p["dark"], 0.015, 0.09, (x, 0.22, 0.32), verts=6)


def zsupport_assimilateur(p):
    """The Assimilateur's weapon mount: a superstructure in the building's own dark steel and rust, clear of its glass
    tank. Five thin posts stand on pads on its rim and carry an open ring above the dome, braced by three spokes to the
    plate the weapon sits on, with a team-colour band and four lights. Measured on the model (render/units.ts mount):
    the rim's top is 0.25 of its width below the dome's top, 0.34 out from the dome's axis, all round the side the
    camera sees; the back of the model is open, so no post stands there. Sized to the building's width (1 across), its
    origin on top of the dome (ZSUPPORTS in render/units.ts)."""
    R, low, ring = 0.34, -0.25, 0.035
    for deg in (300, 345, 30, 75, 120):  # in the game's frame, from +X towards +Z; Blender's Y is the game's -Z
        a = -math.radians(deg)
        c, s = math.cos(a), math.sin(a)
        box(p["zrust"], (0.09, 0.075, 0.022), (c * R, s * R, low + 0.011), rot=(0, 0, a))  # pad on the rim
        box(p["zdark"], (0.05, 0.05, 0.035), (c * R, s * R, low + 0.039), rot=(0, 0, a))  # its shoe
        box(p["zdark"], (0.032, 0.032, ring - low - 0.05), (c * R, s * R, (ring + low + 0.05) / 2), rot=(0, 0, a))  # post
        box(p["cyan_glow"], (0.012, 0.012, 0.045), (c * (R + 0.018), s * (R + 0.018), ring - 0.06), rot=(0, 0, a))
    for k in range(18):  # the ring, open in its middle: the dome shows through
        a = k * math.pi / 9
        box(p["zdark"], (0.045, 2 * R * math.sin(math.pi / 18) + 0.01, 0.032), (math.cos(a) * R, math.sin(a) * R, ring), rot=(0, 0, a))
    for k in range(3):  # spokes
        a = k * 2 * math.pi / 3 + math.pi / 6
        box(p["zrust"], (R - 0.1, 0.035, 0.028), (math.cos(a) * (R + 0.1) / 2, math.sin(a) * (R + 0.1) / 2, ring), rot=(0, 0, a))
    cyl(p["team"], 0.12, 0.02, (0, 0, ring), verts=16)
    cyl(p["zsteel"], 0.105, 0.025, (0, 0, ring + 0.02), verts=16)
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        box(p["cyan_glow"], (0.02, 0.02, 0.012), (math.cos(a) * 0.095, math.sin(a) * 0.095, ring + 0.035), rot=(0, 0, a))


def zsupport_tourelle(p):
    """The Tourelle's weapon mount: an armoured sleeve over its cap with a team-colour band and four lights, a steel
    plate on top. Sized to the tower's width (1 across), its origin on top of the cap."""
    cyl(p["rust"], 0.3, 0.12, (0, 0, 0.0), verts=16, r2=0.27)
    cyl(p["team"], 0.306, 0.03, (0, 0, -0.005), verts=16)
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        box(p["cyan_glow"], (0.04, 0.04, 0.025), (math.cos(a) * 0.28, math.sin(a) * 0.28, 0.035), rot=(0, 0, a))
    cyl(p["steel"], 0.24, 0.025, (0, 0, 0.0725), verts=16)


ZWEAPONS = {f"zw_{k}": f for k, f in [("laser", zw_laser), ("flammes", zw_flammes), ("roquettes", zw_roquettes), ("dechiqueteur", zw_dechiqueteur),
            ("jetsonique", zw_jetsonique), ("arc", zw_arc), ("canonx04", zw_canonx04), ("reparateur", zw_reparateur),
            ("accumulateur", zw_accumulateur), ("mitrailleuse", zw_mitrailleuse)]}
ZWEAPONS.update({"zsupport_assimilateur": zsupport_assimilateur, "zsupport_tourelle": zsupport_tourelle})

MODELS = {
    "baliste": baliste, "espion": espion, "dragon": dragon, "voyageur": voyageur, "behemoth": behemoth,
    "orbecommandement": orbecommandement, "trone": trone, "deflecteur": deflecteur, "pylonesanglant": pylonesanglant,
    "scarabee": scarabee,
    "cuve": cuve,
    "marche": marche,
    "serf": serf, "auxiliaire": auxiliaire, "legionnaire": legionnaire, "soigneur": soigneur,
    "conseil": conseil, "grenier": grenier, "caserne": caserne, "mine": mine, "minerai": minerai, "puits": puits,
    "minerai_1": minerai_1, "minerai_2": minerai_2, "minerai_3": minerai_3,
    "moissonneur": moissonneur, "archer": archer, "creature": creature, "druide": druide,
    "obelisque": obelisque, "emetteur": emetteur, "reservepsy": reservepsy, "portail": portail, "recepteur": recepteur,
    "drone": drone, "dronecombat": dronecombat, "quadripode": quadripode, "hexapode": hexapode, "coleoptere": coleoptere,
    "intelligence": intelligence, "pod": pod, "assimilateur": assimilateur, "plateforme": plateforme, "armement": armement, "tourelle": tourelle,
    "centresocles": centresocles, "centrerecherche": centrerecherche, "optimisation": optimisation, "centrek": centrek, "zespion": zespion, "octopode": octopode, "mastodonte": mastodonte, "barge": barge,
    **ZWEAPONS,
}


# ------------------------------------------------------------------ export

def paint(o):
    """Hand-painted look baked into vertex colours: dark feet, lit tops, light edge wear, uneven strokes."""
    me = o.data
    if "Col" in me.color_attributes:
        me.color_attributes.remove(me.color_attributes["Col"])
    col = me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    zs = [v.co.z for v in me.vertices]
    z0, z1 = min(zs), max(zs)
    span = max(z1 - z0, 1e-3)
    for poly in me.polygons:
        n = poly.normal
        verts = [me.vertices[i].co for i in poly.vertices]
        edges = [(verts[i] - verts[(i + 1) % len(verts)]).length for i in range(len(verts))]
        axes = sorted((abs(n.x), abs(n.y), abs(n.z)))
        # Thin slanted faces are the bevels: paint them as worn, light-catching edges.
        bevel = min(edges) < 0.06 and axes[2] < 0.97 and axes[1] > 0.2
        rnd = ((poly.index * 7919) % 1000) / 1000
        stroke = 0.94 + rnd * 0.12
        warm = (rnd - 0.5) * 0.06
        slot = o.material_slots[poly.material_index].name if poly.material_index < len(o.material_slots) else ""
        stone = slot.startswith(("boulder", "rock"))
        steel = slot.startswith(("zsteel", "zrust"))
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            z = me.vertices[vi].co.z
            h = (z - z0) / span
            shade = (0.72 + 0.34 * h) * stroke
            if stone:
                # Stone: strata, speckled grit, and darker hollows.
                co = me.vertices[vi].co
                shade *= 0.6 + 0.14 * math.sin(co.z * 22 + co.x * 3) + 0.28 * (((vi * 2654435761) % 1000) / 1000)
            if n.z > 0.7:
                shade += 0.1
            if bevel:
                shade += 0.28
            if steel:
                # Rust: stains that gather low and run down in streaks, worn bright metal on the edges.
                co = me.vertices[vi].co
                streak = 0.5 + 0.5 * math.sin(co.x * 31 + co.y * 17 + math.sin(co.z * 9) * 2)
                grain = ((vi * 2654435761) % 1000) / 1000
                rust = min(1, max(0, (1 - h) * 0.7 + streak * 0.35 + grain * 0.3 - 0.55 - (0.4 if bevel else 0)))
                col.data[li].color = (min(1, shade), min(1, shade * (1 - 0.42 * rust)), min(1, shade * (1 - 0.65 * rust)), 1)
                continue
            col.data[li].color = (min(1, shade * (1 + warm)), min(1, shade), min(1, shade * (1 - warm)), 1)
    me.color_attributes.active_color = col


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = name
    box_uv(o)
    paint(o)  # parts keep their own flat or smooth shading
    return o


def build(name, fn):
    """Joins the model into a body plus its animated parts; returns all of them."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()
    JOINTS.clear()
    fn(palette())
    parts = []
    for part, pivot in JOINTS.items():
        pieces = [o for o in bpy.context.scene.objects if o.type == "MESH" and o not in parts and o.name.split(".")[0] == part]
        if not pieces:
            continue
        o = join(pieces, part)
        bpy.context.scene.cursor.location = pivot
        bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
        parts.append(o)
    # Z legs: each shin hangs from its femur, so it follows the femur and bends at the knee.
    by_name = {o.name: o for o in parts}
    for o in parts:
        upper = o.name.replace("zshin_", "zleg_") if o.name.startswith("zshin_") else o.name[: -len("_tip")] if o.name.endswith("_tip") else None
        if upper in by_name:
            femur = by_name[upper]
            world = o.matrix_world.copy()
            o.parent = femur
            o.matrix_world = world
    # Graffiti quads stay separate objects, so the game can paint a different tag on each.
    tags = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.name.split(".")[0] == "tag"]
    for i, t in enumerate(tags):
        t.name = f"tag_{i}"
    rest = [o for o in bpy.context.scene.objects if o.type == "MESH" and o not in parts and o not in tags]
    body = join(rest, name)
    return [body, *parts, *tags]


# Models baked with a texture in Blender (Cycles): the stone gets rock (grain, colour drift, cracks, and their relief),
# the insides their own detail (geodes: crystal facets and points, agate bands; wells: a swirling, rippling energy
# surface, glowing veins in the floor). By model: which materials are stone.
ROCKY = {"minerai": {"rock_geode"}, "minerai_1": {"rock_geode"}, "minerai_2": {"rock_geode"}, "minerai_3": {"rock_geode"}, "puits": {"rock", "boulder"},
         "rocks_a": {"boulder"}, "rocks_b": {"boulder"}, "pebbles": {"boulder"},
         # Mars desert scenery: one atlas for its five pieces; the alien tree's bark.
         "mars": {"rock_mars", "rock_mars_pale", "rock_mars_dark", "bone"}, "dead_tree": {"alien_bark"}}
#: Doodads baked together into the shared "mars" atlas (and its HD file, public/hd/mars.ktx2).
MARS = ("yardang", "hoodoos", "mesa", "fossil", "pillars")
INSIDE = {"geode_lining", "geode_core", "geode_band", "purple_glow", "purple_deep"}
#: Texture shipped in the .glb, and the HD one (public/hd/<name>.ktx2, with `basisu` installed).
ROCK_SIZE, ROCK_HD = 512, 2048
#: The scenery's big stones: larger plates and grain than the geodes' small shells.
ROCK_SCALE = {"rocks_a": 0.6, "rocks_b": 0.6, "pebbles": 0.8, "mars": 0.7, "dead_tree": 1.6}


def rock_detail(nt, scale=1.0):
    """Procedural rock as shader nodes: (colour multiplier around 1, height). `scale` below 1: larger plates and grain."""
    n = nt.nodes.new
    L = nt.links.new
    tc = n("ShaderNodeTexCoord")
    if scale != 1.0:
        sm = n("ShaderNodeVectorMath"); sm.operation = "SCALE"; sm.inputs["Scale"].default_value = scale
        L(tc.outputs["Object"], sm.inputs[0])
        tc = type("Coords", (), {"outputs": {"Object": sm.outputs[0]}})()
    grain = n("ShaderNodeTexNoise"); grain.inputs["Scale"].default_value = 60; grain.inputs["Detail"].default_value = 6
    drift = n("ShaderNodeTexNoise"); drift.inputs["Scale"].default_value = 6; drift.inputs["Detail"].default_value = 3
    warp = n("ShaderNodeTexNoise"); warp.inputs["Scale"].default_value = 14
    vor = n("ShaderNodeTexVoronoi"); vor.feature = "DISTANCE_TO_EDGE"; vor.inputs["Scale"].default_value = 6
    for t in (grain, drift, warp):
        L(tc.outputs["Object"], t.inputs["Vector"])
    # Cracks: voronoi edges, warped so they wander.
    w = n("ShaderNodeVectorMath"); w.operation = "MULTIPLY_ADD"; w.inputs[1].default_value = (0.06, 0.06, 0.06)
    L(warp.outputs["Color"], w.inputs[0]); L(tc.outputs["Object"], w.inputs[2]); L(w.outputs[0], vor.inputs["Vector"])
    crack = n("ShaderNodeMapRange"); crack.inputs["From Max"].default_value = 0.035
    L(vor.outputs["Distance"], crack.inputs["Value"])
    g = n("ShaderNodeMapRange"); g.inputs["To Min"].default_value = 0.82; g.inputs["To Max"].default_value = 1.12
    L(grain.outputs["Fac"], g.inputs["Value"])
    c = n("ShaderNodeMapRange"); c.inputs["To Min"].default_value = 0.62
    L(crack.outputs["Result"], c.inputs["Value"])
    k = n("ShaderNodeMath"); k.operation = "MULTIPLY"; L(g.outputs["Result"], k.inputs[0]); L(c.outputs["Result"], k.inputs[1])
    tint = n("ShaderNodeMix"); tint.data_type = "RGBA"
    tint.inputs[6].default_value = (1.06, 1.0, 0.92, 1); tint.inputs[7].default_value = (0.92, 0.97, 1.05, 1)
    L(drift.outputs["Fac"], tint.inputs["Factor"])
    col = n("ShaderNodeMix"); col.data_type = "RGBA"; col.blend_type = "MULTIPLY"; col.inputs["Factor"].default_value = 1
    L(tint.outputs[2], col.inputs[6]); L(k.outputs[0], col.inputs[7])
    h = n("ShaderNodeMath"); h.operation = "MULTIPLY_ADD"; h.inputs[1].default_value = 0.35
    L(grain.outputs["Fac"], h.inputs[0]); L(crack.outputs["Result"], h.inputs[2])
    return col.outputs[2], h.outputs[0]


def _node(nt, kind, **inputs):
    x = nt.nodes.new(kind)
    for k, v in inputs.items():
        if k.startswith("_"):
            setattr(x, k[1:], v)
        else:
            x.inputs[k].default_value = v
    return x


def _range(nt, src, a, b, lo=0.0, hi=1.0):
    r = _node(nt, "ShaderNodeMapRange")
    r.inputs["From Min"].default_value, r.inputs["From Max"].default_value = lo, hi
    r.inputs["To Min"].default_value, r.inputs["To Max"].default_value = a, b
    nt.links.new(src, r.inputs["Value"])
    return r.outputs["Result"]


def _math(nt, op, *args):
    x = _node(nt, "ShaderNodeMath", _operation=op)
    for i, a in enumerate(args):
        if isinstance(a, (int, float)):
            x.inputs[i].default_value = a
        else:
            nt.links.new(a, x.inputs[i])
    return x.outputs[0]


def inside_detail(nt, name):
    """An inside's detail as shader nodes: (colour multiplier, height, glow multiplier or None)."""
    L = nt.links.new
    co = nt.nodes.new("ShaderNodeTexCoord").outputs["Object"]
    if name in ("geode_lining", "geode_core"):
        # Crystal facets: voronoi cells, each its own brightness, raised to a point at its seed; tiny bright points.
        s = 20 if name == "geode_lining" else 14
        cells = _node(nt, "ShaderNodeTexVoronoi", Scale=s, Randomness=0.9); L(co, cells.inputs["Vector"])
        points = _node(nt, "ShaderNodeTexVoronoi", Scale=s * 3.2); L(co, points.inputs["Vector"])
        alb = _math(nt, "MULTIPLY", _range(nt, cells.outputs["Color"], 0.5, 1.5), _range(nt, points.outputs["Distance"], 2.4, 1.0, 0.0, 0.1))
        return alb, _math(nt, "MULTIPLY_ADD", cells.outputs["Distance"], -1.0, 1.0), None
    if name == "geode_band":
        # Agate: fine layered bands along the height, warped.
        w = _node(nt, "ShaderNodeTexWave", Scale=70, Distortion=6, Detail=3, _bands_direction="Z"); L(co, w.inputs["Vector"])
        return _range(nt, w.outputs["Fac"], 0.6, 1.2), w.outputs["Fac"], None
    # A well's energy: a domain-warped swirl, rings rippling out from its centre, finer on the crystals.
    warp = _node(nt, "ShaderNodeTexNoise", Scale=3.5, Detail=4); L(co, warp.inputs["Vector"])
    v = _node(nt, "ShaderNodeVectorMath", _operation="MULTIPLY_ADD"); v.inputs[1].default_value = (0.5, 0.5, 0.5)
    L(warp.outputs["Color"], v.inputs[0]); L(co, v.inputs[2])
    swirl = _node(nt, "ShaderNodeTexNoise", Scale=7, Detail=6, Distortion=2.5); L(v.outputs[0], swirl.inputs["Vector"])
    rings = _node(nt, "ShaderNodeTexWave", Scale=4.5, Distortion=3, _wave_type="RINGS", _rings_direction="SPHERICAL"); L(v.outputs[0], rings.inputs["Vector"])
    mix = _math(nt, "MULTIPLY_ADD", rings.outputs["Fac"], 0.4, _math(nt, "MULTIPLY", swirl.outputs["Fac"], 0.6))
    glow = _range(nt, mix, 0.55, 1.45, 0.3, 0.75)
    return glow, rings.outputs["Fac"], glow


def floor_veins(nt):
    """Violet veins wandering through a well's stone floor: an emission mask."""
    co = nt.nodes.new("ShaderNodeTexCoord").outputs["Object"]
    warp = _node(nt, "ShaderNodeTexNoise", Scale=9); nt.links.new(co, warp.inputs["Vector"])
    v = _node(nt, "ShaderNodeVectorMath", _operation="MULTIPLY_ADD"); v.inputs[1].default_value = (0.08, 0.08, 0.08)
    nt.links.new(warp.outputs["Color"], v.inputs[0]); nt.links.new(co, v.inputs[2])
    vor = _node(nt, "ShaderNodeTexVoronoi", Scale=4, _feature="DISTANCE_TO_EDGE"); nt.links.new(v.outputs[0], vor.inputs["Vector"])
    return _range(nt, vor.outputs["Distance"], 1.0, 0.0, 0.0, 0.025)


def _jpeg(img, name, chroma):
    """The image as a JPEG of quality 85 (full-resolution colour when `chroma`: normal and glow maps carry their detail
    in it; the exporter's own JPEGs halve it), loaded back packed. Without cjpeg, the image itself."""
    if not shutil.which("cjpeg"):
        return img
    png = os.path.join(bpy.app.tempdir, name + ".png")
    jpg = os.path.join(bpy.app.tempdir, name + ".jpg")
    img.filepath_raw = png; img.file_format = "PNG"; img.save()
    subprocess.run(["cjpeg", "-quality", "85", *(["-sample", "1x1"] if chroma else []), "-outfile", jpg, png], check=True)
    out = bpy.data.images.load(jpg, check_existing=False)
    out.colorspace_settings.name = img.colorspace_settings.name
    out.pack()
    return out


def rock_texture(objs, name):
    """UVs for the whole model, then baked with Cycles: a colour map (the stone: its rock detail, times the material's
    own colour as glTF's factor, as in the approved trial; the insides: their colour times their detail), a normal map
    and, for a well, a glow map. The game merges a field's materials into one mesh (models.ts, oneGeode): they share
    the maps."""
    rocky = ROCKY[name]
    kind_of = lambda m: "rock" if m.name.split(".")[0] in rocky else "inside" if m.name.split(".")[0] in INSIDE else ""
    for o in objs:
        # One UV set only: a body joined from primitives carries theirs, and the first set is the one exported first
        # (TEXCOORD_0, the one the game reads).
        for layer in list(o.data.uv_layers):
            o.data.uv_layers.remove(layer)
        o.data.uv_layers.new(name="UVMap")
        bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.01)
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")
    glowing = name == "puits"
    images = {}
    for key, colour in (("albedo", (1, 1, 1, 1)), ("normal", (0.5, 0.5, 1, 1)), ("glow", (0, 0, 0, 1))):
        if key != "glow" or glowing:
            images[key] = bpy.data.images.new(f"{name}_{key}", ROCK_HD, ROCK_HD, alpha=False)
            images[key].generated_color = colour
    mats = {s.material for o in objs for s in o.material_slots}
    saved = {}
    for m in mats:
        nt = m.node_tree
        pb = nt.nodes["Principled BSDF"]
        out = next(x for x in nt.nodes if x.type == "OUTPUT_MATERIAL")
        saved[m] = out.inputs["Surface"].links[0].from_socket
        alb, emi, diffuse = (nt.nodes.new(k) for k in ("ShaderNodeEmission", "ShaderNodeEmission", "ShaderNodeBsdfDiffuse"))
        a = _node(nt, "ShaderNodeMix", _data_type="RGBA", _blend_type="MULTIPLY", Factor=1.0)
        e = _node(nt, "ShaderNodeMix", _data_type="RGBA", _blend_type="MULTIPLY", Factor=1.0)
        a.inputs[6].default_value = (1, 1, 1, 1) if kind_of(m) == "rock" else pb.inputs["Base Color"].default_value
        e.inputs[6].default_value = pb.inputs["Emission Color"].default_value
        a.inputs[7].default_value = e.inputs[7].default_value = (1, 1, 1, 1)
        nt.links.new(a.outputs[2], alb.inputs["Color"]); nt.links.new(e.outputs[2], emi.inputs["Color"])
        height, glow, strength = None, None, 0.6
        if kind_of(m) == "rock":
            # The stone as in the approved trial: the detail alone, its colour from the material (glTF's factor).
            detail, height = rock_detail(nt, ROCK_SCALE.get(name, 1.0))
            nt.links.new(detail, a.inputs[7])
            if glowing and m.name.split(".")[0] == "rock":
                glow = floor_veins(nt)
                e.inputs[6].default_value = (*linear(0x7A30FF), 1)
        elif kind_of(m) == "inside":
            detail, height, glow = inside_detail(nt, m.name.split(".")[0])
            nt.links.new(detail, a.inputs[7])
            strength = 1.0
        if glow is not None:
            nt.links.new(glow, e.inputs[7])
        else:
            e.inputs[6].default_value = (0, 0, 0, 1)  # only the well's glow is mapped; the rest keep their own
        if height is not None:
            bump = _node(nt, "ShaderNodeBump", Strength=strength, Distance=0.02)
            nt.links.new(height, bump.inputs["Height"]); nt.links.new(bump.outputs["Normal"], diffuse.inputs["Normal"])
        target = nt.nodes.new("ShaderNodeTexImage")
        m["_bake"] = (alb.name, emi.name, diffuse.name, target.name, out.name)
        m["_glow"] = glow is not None
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 8
    scene.cycles.device = "CPU"
    for key, img in images.items():
        for m in mats:
            alb, emi, diffuse, target, out = (m.node_tree.nodes[k] for k in m["_bake"])
            target.image = img
            m.node_tree.nodes.active = target
            m.node_tree.links.new({"albedo": alb, "glow": emi, "normal": diffuse}[key].outputs[0], out.inputs["Surface"])
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.bake(type="NORMAL" if key == "normal" else "EMIT", normal_space="TANGENT", margin=4, use_clear=False)
    # Each bake to a file first (a generated image is regenerated, blank, when its settings change), then the HD
    # colour map, then the shipped size.
    for key, img in images.items():
        path = os.path.join(bpy.app.tempdir, f"{name}_{key}_hd.png")
        img.filepath_raw = path; img.file_format = "PNG"; img.save()
        images[key] = bpy.data.images.load(path, check_existing=False)
        if key == "normal":
            images[key].colorspace_settings.name = "Non-Color"
    if os.environ.get("ROCK_KEEP"):
        shutil.copy(os.path.join(bpy.app.tempdir, f"{name}_albedo_hd.png"), os.path.join(os.environ["ROCK_KEEP"], f"{name}_albedo_2048.png"))
    hd = shutil.which("basisu") and os.path.abspath(os.environ.get("ROCK_HD_OUT", "public/hd"))
    if hd:
        os.makedirs(hd, exist_ok=True)
        src = os.path.join(bpy.app.tempdir, f"{name}_albedo_hd.png")
        subprocess.run(["basisu", "-ktx2", "-mipmap", "-etc1s", "-q", "255", "-file", src, "-output_file", os.path.join(hd, name + ".ktx2")], check=True, stdout=subprocess.DEVNULL, cwd=bpy.app.tempdir)
    for key in list(images):
        img = images[key]
        img.scale(ROCK_SIZE, ROCK_SIZE)
        images[key] = _jpeg(img, f"{name}_{key}", key != "albedo")
        if images[key] is img:
            img.pack()
    for m in mats:
        nt = m.node_tree
        alb, emi, diffuse, target, out = (nt.nodes[k] for k in m["_bake"])
        for x in (alb, emi, diffuse, target):
            nt.nodes.remove(x)
        nt.links.new(saved[m], out.inputs["Surface"])
        glow = m["_glow"]
        del m["_bake"], m["_glow"]
        if not kind_of(m):
            continue
        pb = nt.nodes["Principled BSDF"]
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = images["albedo"]
        if kind_of(m) == "rock":
            # Factor times texture: the exporter writes the colour as baseColorFactor.
            f = _node(nt, "ShaderNodeMix", _data_type="RGBA", _blend_type="MULTIPLY", Factor=1.0)
            f.inputs[6].default_value = pb.inputs["Base Color"].default_value
            nt.links.new(t.outputs["Color"], f.inputs[7]); nt.links.new(f.outputs[2], pb.inputs["Base Color"])
        else:
            nt.links.new(t.outputs["Color"], pb.inputs["Base Color"])
        tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = images["normal"]
        nm = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(tn.outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs["Normal"], pb.inputs["Normal"])
        if glow:
            te = nt.nodes.new("ShaderNodeTexImage"); te.image = images["glow"]
            nt.links.new(te.outputs["Color"], pb.inputs["Emission Color"])
            pb.inputs["Emission Strength"].default_value = 1.5


def export(objs, path, images="JPEG"):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True, export_vertex_color="ACTIVE", export_image_format=images, export_jpeg_quality=85)


def icon(objs, path):
    """Renders a transparent 128px icon from the game's camera angle."""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = scene.render.resolution_y = int(os.environ.get("ICON_SIZE", 128))
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    corners = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    centre = sum(corners, Vector()) / len(corners)
    radius = max((c - centre).length for c in corners)
    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = radius * 1.65
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    direction = Vector((math.sin(math.radians(45)) * math.cos(math.radians(35)), -math.cos(math.radians(45)) * math.cos(math.radians(35)), math.sin(math.radians(35))))
    # Look at the model's front-right, like the in-game camera sees a unit walking towards it.
    direction = Vector((direction.x, -abs(direction.y), direction.z))
    cam.location = centre + direction * (radius * 4)
    cam.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 6
    sun.rotation_euler = (math.radians(40), math.radians(-20), math.radians(30))
    scene.collection.objects.link(sun)
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.3
    scene.world = world
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def export_doodads(path):
    """All scenery pieces in one file, one named mesh each, laid side by side."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()
    p = palette()
    mars = []
    for i, (name, fn) in enumerate(DOODADS.items()):
        before = set(bpy.context.scene.objects)
        fn(p)
        parts = [o for o in bpy.context.scene.objects if o not in before]
        bpy.ops.object.select_all(action="DESELECT")
        for o in parts:
            o.select_set(True)
        bpy.context.view_layer.objects.active = parts[0]
        bpy.ops.object.join()
        o = bpy.context.active_object
        o.name = name
        o.data.name = name
        # The joined object takes the active part's transform: bake it, or a rotated first part tips the prop over.
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        if name in MARS:
            paint(o)
            mars.append(o)
            continue
        if name in ROCKY:
            # Weathered stone: shaded smooth, its own copy of the stone material, then its rock texture baked.
            for slot in o.material_slots:
                slot.material = slot.material.copy()
            paint(o)
            rock_texture([o], name)
            continue
        bpy.ops.object.shade_flat()
        paint(o)
    # The Mars pieces: their own copies of the materials (the bones keep theirs), one shared atlas.
    copies = {}
    for o in mars:
        for slot in o.material_slots:
            slot.material = copies.setdefault(slot.material.name, slot.material.copy())
    if mars:
        rock_texture(mars, "mars")
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True, export_vertex_color="ACTIVE")
    print(f"DOODADS {len(DOODADS)}")


os.makedirs(OUT, exist_ok=True)
os.makedirs(ICONS, exist_ok=True)
for name, fn in MODELS.items():
    if ONLY and name not in ONLY:
        continue
    objs = build(name, fn)
    if name in ROCKY:
        rock_texture(objs, name)
    # Baked textures are JPEGs already (rock_texture): kept as they are.
    export(objs, os.path.join(OUT, f"{name}.glb"), "AUTO" if name in ROCKY and shutil.which("cjpeg") else "JPEG")
    icon(objs, os.path.join(ICONS, f"{name}.png"))
    print(f"MODEL {name}: {sum(len(o.data.polygons) for o in objs)} faces, parts {[o.name for o in objs[1:]]}")
for name, fn in DRESS.items():
    if ONLY and f"{name}-dress" not in ONLY:
        continue
    objs = dress(name, fn)
    export(objs, os.path.join(OUT, f"{name}-dress.glb"))
    print(f"DRESS {name}: {sum(len(o.data.polygons) for o in objs)} faces")
if not ONLY or "doodads" in ONLY:
    export_doodads(os.path.join(OUT, "doodads.glb"))
