"""The newer city's matter and light, for blockout.py's `render` picture: worn metal and concrete, wet slabs and
asphalt with puddles, signs with invented characters, moving-picture screens, a violet mist down the chasm. All of it
procedural, so the ground stays exactly where the map has it."""
import math

import bpy

GROUND = {"asphalt": ((0.030, 0.030, 0.037), 0.0), "plaza": ((0.100, 0.095, 0.112), 1.0), "deck2": ((0.145, 0.132, 0.158), 1.0), "kerb": ((0.20, 0.19, 0.21), 0.0)}
WALLS = {"wall": (0.080, 0.066, 0.072), "wall2": (0.055, 0.055, 0.068), "roof": (0.095, 0.098, 0.118), "clutter": (0.115, 0.108, 0.120), "tank": (0.13, 0.085, 0.07), "awning": (0.12, 0.025, 0.02), "deepfloor": (0.02, 0.02, 0.03), "deepwall": (0.03, 0.03, 0.04), "seam": (0.02, 0.02, 0.025), "front": (0.20, 0.165, 0.18), "front2": (0.11, 0.095, 0.12), "glass": (0.02, 0.025, 0.04), "span": (0.24, 0.20, 0.21)}
NEON = {"red": (1.0, 0.045, 0.02), "white": (1.0, 0.78, 0.58), "cyan": (0.03, 0.65, 1.0), "magenta": (1.0, 0.05, 0.45), "green": (0.05, 1.0, 0.4)}


class Tree:
    """A material's nodes, with the few operations used here."""

    def __init__(self, m):
        self.nodes, self.links = m.node_tree.nodes, m.node_tree.links
        self.nodes.clear()
        self.out = self.nodes.new("ShaderNodeOutputMaterial")
        self.geo = self.nodes.new("ShaderNodeNewGeometry")
        self.place = self.geo.outputs["Position"]

    def node(self, kind, inputs=(), out=0, **settings):
        n = self.nodes.new(kind)
        for k, v in settings.items():
            setattr(n, k, v)
        for k, v in dict(inputs).items():
            if isinstance(v, bpy.types.NodeSocket):
                self.links.new(v, n.inputs[k])
            else:
                n.inputs[k].default_value = v
        return n.outputs[out]

    def math(self, op, a, b=0.0):
        return self.node("ShaderNodeMath", {0: a, 1: b}, operation=op)

    def scaled(self, v, by):
        return self.node("ShaderNodeVectorMath", {0: v, 1: by}, operation="MULTIPLY")

    def noise(self, v, scale, detail=4.0):
        return self.node("ShaderNodeTexNoise", {"Vector": v, "Scale": scale, "Detail": detail})

    def range(self, v, a, b, c=0.0, d=1.0):
        return self.node("ShaderNodeMapRange", {"Value": v, "From Min": a, "From Max": b, "To Min": c, "To Max": d})

    def mix(self, f, a, b, blend="MIX"):
        n = self.nodes.new("ShaderNodeMix")
        n.data_type, n.blend_type = "RGBA", blend
        for i, v in ((0, f), (6, a), (7, b)):
            if isinstance(v, bpy.types.NodeSocket):
                self.links.new(v, n.inputs[i])
            else:
                n.inputs[i].default_value = v if i == 0 else (*v[:3], 1)
        return n.outputs[2]

    def wall(self):
        """A point on a wall of any direction: along it, up it."""
        along = self.node("ShaderNodeVectorMath", {0: self.geo.outputs["True Normal"], 1: (0, 0, 1)}, operation="CROSS_PRODUCT")
        u = self.node("ShaderNodeVectorMath", {0: along, 1: self.place}, out=1, operation="DOT_PRODUCT")
        z = self.node("ShaderNodeSeparateXYZ", {0: self.place}, out=2)
        return self.node("ShaderNodeCombineXYZ", {0: u, 1: z})

    def end(self, shader, deep, most):
        """The mist: thicker towards the chasm's bottom, in drifts."""
        z = self.node("ShaderNodeSeparateXYZ", {0: self.place}, out=2)
        depth = self.range(z, -1.5, deep, 0.0, most)
        drift = self.range(self.noise(self.place, 0.16, 3.0), 0.35, 0.7, 0.65, 1.35)
        haze = self.node("ShaderNodeEmission", {"Color": (0.082, 0.045, 0.112, 1)})
        f = self.node("ShaderNodeClamp", {0: self.math("MULTIPLY", depth, drift), 2: 0.93})
        mixed = self.node("ShaderNodeMixShader", {0: f, 1: shader, 2: haze})
        self.links.new(mixed, self.out.inputs["Surface"])


def dress_materials(materials, deep):
    for m in materials:
        t = Tree(m)
        name = m.name
        if name in GROUND:
            colour, slabs = GROUND[name]
            tile = t.node("ShaderNodeVectorMath", {0: t.place}, operation="FLOOR")
            each = t.node("ShaderNodeTexWhiteNoise", {0: tile}, noise_dimensions="2D")
            grime = t.noise(t.place, 0.8, 8.0)
            grain = t.noise(t.place, 9.0 if slabs else 26.0, 6.0)
            tone = t.math("MULTIPLY", t.range(grime, 0.3, 0.7, 0.55, 1.3), t.range(grain, 0.3, 0.7, 0.8, 1.2))
            if slabs:
                tone = t.math("MULTIPLY", tone, t.range(each, 0, 1, 0.78, 1.18))
            base = t.mix(1.0, colour, t.node("ShaderNodeCombineXYZ", {0: tone, 1: tone, 2: tone}), "MULTIPLY")
            wet = t.range(t.noise(t.place, 0.6, 6.0), 0.5, 0.72)  # puddles
            rough = t.math("ADD", t.math("MULTIPLY", t.math("SUBTRACT", 1.0, wet), t.range(grain, 0.3, 0.7, 0.16, 0.3)), 0.16)
            bump = t.node("ShaderNodeBump", {"Strength": t.range(wet, 0, 1, 0.3 if slabs else 0.16, 0.02), "Distance": 0.03, "Height": grain})
            shader = t.node("ShaderNodeBsdfPrincipled", {"Base Color": base, "Roughness": rough, "Normal": bump, "IOR": 1.8})
        elif name in WALLS:
            on = t.wall()
            streak = t.noise(t.scaled(on, (6.0, 0.7, 1.0)), 1.0, 6.0)
            patch = t.noise(t.place, 1.7, 8.0)
            plates = t.nodes.new("ShaderNodeTexBrick")
            t.links.new(on, plates.inputs["Vector"])
            for k, v in {"Scale": 1.0, "Mortar Size": 0.012, "Brick Width": 0.55, "Row Height": 0.36, "Color1": (0.75, 0.75, 0.75, 1), "Color2": (1.2, 1.2, 1.2, 1), "Mortar": (0.25, 0.25, 0.25, 1)}.items():
                plates.inputs[k].default_value = v
            tone = t.math("MULTIPLY", t.range(streak, 0.3, 0.7, 0.4, 1.7), t.range(patch, 0.3, 0.7, 0.6, 1.5))
            base = t.mix(1.0, WALLS[name], t.node("ShaderNodeCombineXYZ", {0: tone, 1: tone, 2: tone}), "MULTIPLY")
            if name in ("wall", "wall2", "clutter", "roof", "tank"):
                base = t.mix(t.range(patch, 0.52, 0.72, 0, 0.75), base, (0.13, 0.05, 0.022))  # rust
            if name in ("wall", "wall2"):
                base = t.mix(1.0, base, plates.outputs[0], "MULTIPLY")
            bump = t.node("ShaderNodeBump", {"Strength": 0.5, "Distance": 0.03, "Height": patch})
            shader = t.node("ShaderNodeBsdfPrincipled", {"Base Color": base, "Roughness": t.range(patch, 0.3, 0.7, 0.35, 0.7), "Metallic": 0.35, "Normal": bump})
        elif name in ("window", "shop"):
            on = t.wall()
            size = (0.3, 0.42, 1) if name == "window" else (0.45, 2, 1)
            each = t.node("ShaderNodeTexWhiteNoise", {0: t.node("ShaderNodeVectorMath", {0: t.node("ShaderNodeVectorMath", {0: on, 1: size}, operation="DIVIDE")}, operation="FLOOR")}, noise_dimensions="2D")
            inside = t.noise(on, 14.0 if name == "window" else 7.0, 3.0)
            colour = t.mix(each, (1.0, 0.33, 0.07), (1.0, 0.52, 0.20))
            power = t.math("MULTIPLY", t.range(inside, 0.3, 0.7, 0.3, 1.5), t.range(each, 0, 1, 0.3, 1.5) if name == "window" else 1.0)
            shader = t.node("ShaderNodeEmission", {"Color": colour, "Strength": power})
        elif name in NEON:
            # invented characters: upright strokes and level strokes, drawn by chance
            on = t.wall()
            stroke = lambda size: t.node("ShaderNodeTexWhiteNoise", {0: t.node("ShaderNodeVectorMath", {0: on, 1: size}, operation="SNAP")}, noise_dimensions="2D")
            lit = t.math("GREATER_THAN", t.math("MAXIMUM", stroke((0.055, 0.21, 1)), stroke((0.17, 0.055, 1))), 0.66)
            shader = t.node("ShaderNodeEmission", {"Color": (*NEON[name], 1), "Strength": t.range(lit, 0, 1, 0.1, 0.85 if name == "white" else 1.6)})
        elif name == "screen":
            on = t.wall()
            colour = t.mix(t.range(t.noise(on, 0.9, 2.0), 0.35, 0.6), (0.01, 0.03, 0.14), (0.40, 0.04, 0.05))
            colour = t.mix(t.range(t.noise(on, 1.7, 3.0), 0.54, 0.70), colour, (1.0, 0.50, 0.20))
            lines = t.range(t.node("ShaderNodeTexWave", {"Vector": on, "Scale": 9.0}, out=1, bands_direction="Y"), 0, 1, 0.45, 1.0)
            shader = t.node("ShaderNodeEmission", {"Color": colour, "Strength": t.math("MULTIPLY", lines, 0.6)})
        elif name == "mark":
            worn = t.range(t.noise(t.place, 5.0, 6.0), 0.35, 0.6, 0.25, 1.0)
            shader = t.node("ShaderNodeBsdfPrincipled", {"Base Color": t.mix(worn, (0.05, 0.045, 0.04), (0.62, 0.40, 0.10)), "Roughness": 0.4})
        else:  # rim, lamp
            shader = t.node("ShaderNodeEmission", {"Color": (1.0, 0.42, 0.10, 1), "Strength": 0.7 if name == "rim" else 1.6})
        t.end(shader, deep, 0.35 if shader.node.type == "EMISSION" else 0.5 if name == "span" else 0.62)  # lights pierce the mist; the bridges stand nearer


def steam():
    """A plume on a card: thick at its foot, torn by noise, gone at its edges."""
    m = bpy.data.materials.new("steam")
    m.use_nodes = True
    t = Tree(m)
    on = t.nodes.new("ShaderNodeTexCoord").outputs["Generated"]
    split = t.nodes.new("ShaderNodeSeparateXYZ")
    t.links.new(on, split.inputs[0])
    torn = t.range(t.node("ShaderNodeTexNoise", {"Vector": t.scaled(t.place, (1.0, 1.0, 0.6)), "Scale": 1.3, "Detail": 6.0, "Distortion": 0.8}), 0.42, 0.75)
    side = t.range(t.math("ABSOLUTE", t.math("SUBTRACT", split.outputs[0], 0.5)), 0.12, 0.5, 1, 0)
    ends = t.math("MULTIPLY", t.range(split.outputs[1], 0.0, 0.15), t.range(split.outputs[1], 0.3, 1.0, 1, 0))
    f = t.math("MULTIPLY", t.math("MULTIPLY", torn, side), t.math("MULTIPLY", ends, 0.75))
    clear, glow = t.nodes.new("ShaderNodeBsdfTransparent").outputs[0], t.node("ShaderNodeEmission", {"Color": (0.24, 0.15, 0.25, 1)})
    t.links.new(t.node("ShaderNodeMixShader", {0: f, 1: clear, 2: glow}), t.out.inputs["Surface"])
    return m


def finish(scene, lamps, plumes, glows, facing):
    """Traced light, pools of it at `lamps` (map tiles), smaller coloured ones down the chasm at `glows`, steam at
    `plumes`, on cards `facing` the camera."""
    card = bpy.data.meshes.new("plume")
    card.from_pydata([(-1.3, 0, 0), (1.3, 0, 0), (1.3, 4.2, 0), (-1.3, 4.2, 0)], [], [(0, 1, 2, 3)])
    card.materials.append(steam())
    for x, z, h in plumes:
        o = bpy.data.objects.new("plume", card)
        o.location, o.rotation_euler, o.visible_shadow = (x, -z, h), facing, False
        scene.collection.objects.link(o)
    light = bpy.data.lights.new("street", "POINT")
    light.energy, light.color, light.shadow_soft_size = 60, (1.0, 0.62, 0.5), 0.9
    light.specular_factor = 0.05
    for x, z in lamps:
        o = bpy.data.objects.new("street", light)
        o.location = (x, -z, 3.2)
        scene.collection.objects.link(o)
    tints = {}
    for x, z, h, tint in glows:
        if tint not in tints:
            tints[tint] = bpy.data.lights.new(tint, "POINT")
            tints[tint].energy, tints[tint].color, tints[tint].shadow_soft_size = 22, (1.0, 0.55, 0.25) if tint == "amber" else NEON[tint], 0.3
        o = bpy.data.objects.new("glow", tints[tint])
        o.location = (x, -z, h)
        scene.collection.objects.link(o)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 96
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 5
    scene.cycles.sample_clamp_indirect = 4
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "METAL"
    scene.cycles.device = "GPU"
