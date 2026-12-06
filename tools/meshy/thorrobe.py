"""A decoration on the front of Thor's robe, to try (06/12, the user: "tester une décoration pour sa robe, visible sur
le devant … motifs un peu futuristes", after xcraft-revues/dieux/canon-david/thor/references-robe: a black armour
piped in gold, angular plates in chevrons on the chest, an apron of broad geometric plates with round studs down a
middle line). Taken as a spirit, in Thor's own colours, not copied line for line.
The robe and the skin are the same ivory in the texture, so the motif is not found by colour: it is drawn here in the
model's own frame (x from the body's middle, height z), thrown from the front onto the faces that look forwards (the
cape's aside), and baked as a mask into the atlas; the look is then laid over the texture through that mask.
The look (the user chose it of three, 06/12: "J'aime bien le look C"): the plates a dark steel grey, piped and
studded in gold. The first apron, a narrow band widening to a point, read as a necktie ("ça ressemble trop à une
cravate"): four shapes to try in its place, --shape=
  1  one broad apron over the skirt's front, its foot a wide chevron
  2  plates fitted together as on the reference: a middle plate, a tasset each side, a broad lower plate
  3  an armour skirt of four chevron lames, cloth showing between them
  4  a straight apron with a level foot, a side panel joined to it each side and a flared foot plate
Usage: Blender -b --factory-startup -P thorrobe.py -- in.glb out.glb --shape=1|2|3|4 [--motif=motif.png]"""
import sys, math, bpy, numpy as np

args = sys.argv[sys.argv.index("--") + 1:]
SHAPE = int(next((a.split("=", 1)[1] for a in args if a.startswith("--shape=")), "2"))
MOTIF = next((a.split("=", 1)[1] for a in args if a.startswith("--motif=")), None)
src, dst = [a for a in args if not a.startswith("--")][:2]
CX, ZC, SPAN, S = 0.105, 2.2, 4.4, 2048  # the motif's square: SPAN metres about (CX, ZC), S texels

# --- the motif, one half (x >= 0 from the middle), mirrored: plates (closed, piped all round but along the middle),
# further lines (x, z), studs (x, z, r). The skirt's front is some 0.34 wide a side under the belt, 0.6 at z 0.6; the
# belt's lower edge is a V, 2.12 at the middle, 2.24 by x 0.2: the plates start just under it.
# chest: a diamond on the breastbone, a yoke line up to the brooches, a band of plates between two chevrons
LINES = [[(0.0, 3.08), (0.075, 2.98), (0.0, 2.88)], [(0.075, 2.98), (0.2, 2.95), (0.36, 3.05)], [(0.16, 2.87), (0.15, 2.73)]]
STUDS = [(0.0, 2.98, 0.03)]
PANELS = [[(0.0, 2.8), (0.16, 2.87), (0.37, 2.84), (0.35, 2.68), (0.15, 2.73), (0.0, 2.66)]]
TOP = [(0.0, 2.07), (0.13, 2.17)]  # under the belt's point
if SHAPE == 1:
    PANELS += [TOP + [(0.29, 2.2), (0.36, 1.5), (0.43, 0.66), (0.0, 0.44)]]
    LINES += [[(0.0, 1.98), (0.0, 1.8)], [(0.0, 1.64), (0.0, 0.52)],
              [(0.06, 1.72), (0.24, 1.9), (0.3, 2.1)], [(0.0, 1.3), (0.2, 1.42), (0.365, 1.4)],
              [(0.2, 1.42), (0.24, 0.9)], [(0.0, 0.78), (0.24, 0.9), (0.41, 0.84)]]
    STUDS += [(0.0, 1.72, 0.062)]
elif SHAPE == 2:
    PANELS += [TOP + [(0.2, 2.19), (0.235, 1.6), (0.0, 1.36)],
               [(0.245, 2.2), (0.36, 2.22), (0.44, 1.42), (0.32, 1.26), (0.28, 1.56)],
               [(0.0, 1.27), (0.245, 1.5), (0.29, 1.2), (0.42, 1.3), (0.47, 0.72), (0.26, 0.6), (0.0, 0.5)]]
    LINES += [[(0.0, 1.98), (0.0, 1.86)], [(0.0, 1.7), (0.0, 1.43)], [(0.06, 1.78), (0.22, 1.9)],
              [(0.0, 1.14), (0.0, 1.02)], [(0.0, 0.86), (0.0, 0.57)], [(0.06, 0.94), (0.28, 1.06), (0.44, 1.0)], [(0.28, 1.06), (0.26, 0.6)]]
    STUDS += [(0.0, 1.78, 0.058), (0.0, 0.94, 0.058)]
elif SHAPE == 3:
    xo = lambda z: 0.27 + (2.2 - z) * 0.14  # the lames' ends, widening with the skirt
    for zc in (2.05, 1.63, 1.21, 0.79):
        PANELS += [[(0.0, zc), (xo(zc + 0.13), zc + 0.13), (xo(zc - 0.17), zc - 0.17), (0.0, zc - 0.3)]]
        LINES += [[(0.0, zc - 0.21), (0.0, zc - 0.3)]] if zc < 2 else [[(0.0, zc - 0.24), (0.0, zc - 0.3)]]
    STUDS += [(0.0, 1.9, 0.05)]
else:
    PANELS += [TOP + [(0.2, 2.19), (0.25, 0.62), (0.0, 0.62)],
               [(0.245, 2.2), (0.36, 2.22), (0.47, 1.3), (0.34, 1.12), (0.275, 1.2)],
               [(0.25, 0.94), (0.43, 1.02), (0.47, 0.7), (0.25, 0.62)]]
    LINES += [[(0.0, 1.98), (0.0, 1.84)], [(0.0, 1.68), (0.0, 0.7)], [(0.06, 1.76), (0.21, 1.86)],
              [(0.0, 1.34), (0.225, 1.44)], [(0.0, 0.94), (0.24, 0.94)]]
    STUDS += [(0.0, 1.76, 0.058)]
for q in PANELS: LINES += [[a, b] for a, b in zip(q, q[1:] + q[:1]) if a[0] or b[0]]
PANELS += [[(-x, z) for x, z in q] for q in PANELS]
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
print("->", dst, SHAPE)
