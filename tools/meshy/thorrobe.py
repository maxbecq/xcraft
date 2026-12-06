"""A decoration on the front of Thor's robe, to try (06/12, the user: "tester une décoration pour sa robe, visible sur
le devant … motifs un peu futuristes", after xcraft-revues/dieux/canon-david/thor/references-robe: a black armour
piped in gold, angular plates in chevrons on the chest, a tabard of geometric panels with round studs down a middle
line). Taken as a spirit, in Thor's own colours, not copied line for line.
The robe and the skin are the same ivory in the texture, so the motif is not found by colour: it is drawn here in the
model's own frame (x from the body's middle, height z), thrown from the front onto the faces that look forwards (the
cape's aside), and baked as a mask into the atlas; the look is then laid over the texture through that mask:
  A  engraved, tone on tone: the lines a darker ivory with a light lip, the panels hardly shaded
  B  gold piping: the lines and studs in the model's own gold
  C  marked panels: the tabard and chest plates in a dark steel blue, piped and studded in gold
Usage: Blender -b --factory-startup -P thorrobe.py -- in.glb out.glb --look=A|B|C [--motif=motif.png]"""
import sys, math, bpy, numpy as np

args = sys.argv[sys.argv.index("--") + 1:]
LOOK = next((a.split("=", 1)[1] for a in args if a.startswith("--look=")), "B")
MOTIF = next((a.split("=", 1)[1] for a in args if a.startswith("--motif=")), None)
src, dst = [a for a in args if not a.startswith("--")][:2]
CX, ZC, SPAN, S = 0.105, 2.2, 4.4, 2048  # the motif's square: SPAN metres about (CX, ZC), S texels

# --- the motif, one half (x >= 0 from the middle), mirrored: polylines (x, z), studs (x, z, r), filled panels
TAB = [(0.17, 2.21), (0.21, 1.62), (0.27, 1.5), (0.31, 0.78), (0.2, 0.6), (0.0, 0.4)]  # the tabard's edge
LINES = [
    # chest: a diamond on the breastbone, two chevrons of plates under it, a yoke line up to the brooches
    [(0.0, 3.08), (0.075, 2.98), (0.0, 2.88)],
    [(0.075, 2.98), (0.2, 2.95), (0.36, 3.05)],
    [(0.0, 2.8), (0.16, 2.87), (0.37, 2.84)],
    [(0.0, 2.66), (0.15, 2.73), (0.35, 2.68)],
    [(0.16, 2.87), (0.15, 2.73)],
    # the tabard: its edge twice, a middle line broken by the studs, angular panels off them
    TAB,
    [(0.125, 2.15), (0.165, 1.6), (0.225, 1.47), (0.26, 0.8), (0.18, 0.67), (0.0, 0.49)],
    [(0.0, 2.08), (0.0, 1.86)], [(0.0, 1.7), (0.0, 1.26)], [(0.0, 1.1), (0.0, 0.62)],
    [(0.055, 1.78), (0.165, 1.9)], [(0.055, 1.78), (0.19, 1.62)],
    [(0.055, 1.18), (0.235, 1.3)], [(0.055, 1.18), (0.245, 1.02)],
    [(0.0, 0.84), (0.12, 0.92), (0.26, 0.82)],
    # the skirt's sides: a seam falling from the belt, stepped once
    [(0.3, 2.24), (0.36, 1.66), (0.44, 1.55), (0.56, 0.42)],
    [(0.36, 1.66), (0.47, 1.76)],
]
STUDS = [(0.0, 1.78, 0.062), (0.0, 1.18, 0.062), (0.0, 2.98, 0.03)]
PLATE = [(0.0, 2.8), (0.16, 2.87), (0.37, 2.84), (0.35, 2.68), (0.15, 2.73), (0.0, 2.66)]  # between the chevrons
PANELS = [TAB + [(-x, z) for x, z in TAB[-2::-1]], PLATE, [(-x, z) for x, z in PLATE]]
LW, EDGE = 0.0095, 0.007  # half a line's breadth, and the dark rim outside it (the line's value falls across it)

yy, xx = np.mgrid[0:S, 0:S]
X = (xx + 0.5) / S * SPAN - SPAN / 2; Z = (yy + 0.5) / S * SPAN - SPAN / 2 + ZC  # row 0 is the bottom
AX = np.abs(X)
def seg(a, b):
    ax, az = a; bx, bz = b; dx, dz = bx - ax, bz - az
    t = np.clip(((AX - ax) * dx + (Z - az) * dz) / (dx * dx + dz * dz), 0, 1)
    return np.hypot(AX - ax - t * dx, Z - az - t * dz)
def inside(poly):
    r = np.zeros(X.shape, bool)
    for (x0, z0), (x1, z1) in zip(poly, poly[1:] + poly[:1]):
        if z0 == z1: continue
        r ^= ((z0 > Z) != (z1 > Z)) & (X < x0 + (Z - z0) * (x1 - x0) / (z1 - z0))
    return r
d = np.full(X.shape, 9.0, np.float32)
for pl in LINES:
    for a, b in zip(pl, pl[1:]): d = np.minimum(d, seg(a, b))
stud = np.full(X.shape, 9.0, np.float32)
for sx, sz, sr in STUDS: stud = np.minimum(stud, np.hypot(AX - sx, Z - sz) - sr)
soft = lambda dist, w: np.clip((w - dist) / 0.003 + 0.5, 0, 1)
fall = lambda dist: np.clip((LW + EDGE - dist) / EDGE, 0, 1)  # 1 on the line, down to 0 across its rim
line = np.maximum(fall(d) * (stud > 0), fall(np.abs(stud)))  # the lines, and each stud's rim
disc = soft(stud, -LW)  # each stud's face, inside its rim
panel = np.zeros(X.shape, np.float32)
for p in PANELS: panel = np.maximum(panel, inside(p))
motif = np.stack([line, panel, disc, np.ones_like(line)], -1).astype(np.float32)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]
mat = body.data.materials[0]; bsdf = mat.node_tree.nodes["Principled BSDF"]
atlas = bsdf.inputs["Base Color"].links[0].from_node.image
W, H = atlas.size
A = np.array(atlas.pixels[:], np.float32).reshape(H, W, 4)
mimg = bpy.data.images.new("motif", S, S, alpha=False, float_buffer=True); mimg.colorspace_settings.name = 'Non-Color'
mimg.pixels = motif.ravel(); mimg.update()
if MOTIF: mimg.filepath_raw = MOTIF; mimg.file_format = 'PNG'; mimg.save()

# --- the mask, baked: the motif thrown from the front on what faces forwards, the cape aside
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 4; sc.cycles.device = 'CPU'
bk = bpy.data.materials.new("bake"); bk.use_nodes = True; nt = bk.node_tree; N, L = nt.nodes, nt.links
for n in list(N): N.remove(n)
out = N.new("ShaderNodeOutputMaterial"); em = N.new("ShaderNodeEmission"); L.new(em.outputs[0], out.inputs[0])
tc = N.new("ShaderNodeTexCoord"); geo = N.new("ShaderNodeNewGeometry")
mp = N.new("ShaderNodeMapping"); mp.vector_type = 'POINT'; L.new(tc.outputs["Object"], mp.inputs[0])
# (x, y, z) -> (u, v) = ((x - CX) / SPAN + 0.5, (z - ZC) / SPAN + 0.5): z turned into the v axis
mp.inputs["Rotation"].default_value = (-math.pi / 2, 0, 0)
mp.inputs["Scale"].default_value = (1 / SPAN, 1 / SPAN, 1 / SPAN)
mp.inputs["Location"].default_value = (0.5 - CX / SPAN, 0.5 - ZC / SPAN, 0)
ti = N.new("ShaderNodeTexImage"); ti.image = mimg; ti.extension = 'CLIP'; L.new(mp.outputs[0], ti.inputs[0])
sep = N.new("ShaderNodeSeparateXYZ"); L.new(geo.outputs["Normal"], sep.inputs[0])
front = N.new("ShaderNodeMapRange"); L.new(sep.outputs["Y"], front.inputs[0])
front.inputs[1].default_value = -0.12; front.inputs[2].default_value = -0.3; front.inputs[3].default_value = 0; front.inputs[4].default_value = 1
cape = N.new("ShaderNodeAttribute"); cape.attribute_name = "_CAPE"
keep = N.new("ShaderNodeMath"); keep.operation = 'LESS_THAN'; L.new(cape.outputs["Fac"], keep.inputs[0]); keep.inputs[1].default_value = 0.5
both = N.new("ShaderNodeMath"); both.operation = 'MULTIPLY'; L.new(front.outputs[0], both.inputs[0]); L.new(keep.outputs[0], both.inputs[1])
mul = N.new("ShaderNodeMix"); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs[0].default_value = 1.0
L.new(ti.outputs[0], mul.inputs[6]); L.new(both.outputs[0], mul.inputs[7]); L.new(mul.outputs[2], em.inputs[0])
tgt = N.new("ShaderNodeTexImage"); N.active = tgt
tgt.image = bpy.data.images.new("mask", W, H, alpha=False, float_buffer=True); tgt.image.colorspace_settings.name = 'Non-Color'
saved = list(body.data.materials); body.data.materials.clear(); body.data.materials.append(bk)
bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); bpy.context.view_layer.objects.active = body
sc.render.bake.use_clear = True; sc.render.bake.margin = 2; sc.render.bake.target = 'IMAGE_TEXTURES'
bpy.ops.object.bake(type='EMIT')
M = np.array(tgt.image.pixels[:], np.float32).reshape(H, W, 4)
body.data.materials.clear()
for s in saved: body.data.materials.append(s)

# --- the look, over the texture through the mask (in the texture's own values)
rim, pn, dc = (np.clip(M[..., i], 0, 1)[..., None] for i in range(3))
ln = np.clip((rim - 0.6) / 0.3, 0, 1); rim = np.clip((rim - 0.05) / 0.35, 0, 1)  # the line itself, and line plus rim
print("mask: lines %.4f panels %.4f studs %.5f of the atlas" % (ln.mean(), pn.mean(), dc.mean()))
rgb = A[..., :3]; mx = rgb.max(-1); mn = rgb.min(-1); sat = (mx - mn) / (mx + 1e-6)
hue = np.degrees(np.arctan2(math.sqrt(3) * (rgb[..., 1] - rgb[..., 2]), 2 * rgb[..., 0] - rgb[..., 1] - rgb[..., 2])) % 360
GOLD = np.median(rgb[(sat > 0.62) & (hue > 36) & (hue < 62) & (mx > 0.25)], 0)  # the model's own gold
print("gold", GOLD)
C = rgb.copy()
if LOOK == "A":
    lip = np.roll(ln, (3, -3), (0, 1))  # the line again, a little off: its lit lip
    C = C * (1 - 0.06 * pn)
    C = np.clip(C * (1 + 0.14 * lip * (1 - ln)), 0, 1)
    C = C * (1 - 0.45 * ln) * (1 - 0.3 * dc)
else:
    if LOOK == "C":
        # a grey hardly blue: bluer (b over 1.5 r) and the game's team mask would repaint it in the team colour
        STEEL = np.array([0.15, 0.165, 0.21], np.float32)
        C = C * (1 - pn) + STEEL * (0.85 + 0.3 * rgb.mean(-1, keepdims=True)) * pn  # the cloth's own shading kept under it
    C = C * (1 - dc) + GOLD * 0.8 * dc
    C = C * (1 - rim) + GOLD * 0.42 * rim  # a dark bronze rim, or gold on ivory hardly shows
    C = C * (1 - ln) + np.clip(GOLD * 1.12, 0, 1) * ln
A[..., :3] = C
atlas.pixels = A.ravel(); atlas.update(); atlas.pack()
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85,
                          export_apply=True, export_attributes=True)
print("->", dst, LOOK)
