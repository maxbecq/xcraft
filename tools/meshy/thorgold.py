"""Thor's gold parts reworked, and a matte variant with the light painted in (06/12, the user: « travailler sur les
parties dorées : décorations science-fiction, donner du grain, de la réverbération. Jouer sur les textures comme sur
le matériau » ; and his note: a texture on a matte material, its light and reflections painted in, with the sci-fi
details of the reference helmet).
Runs on thorhelmet.py's output (its steel helmet already baked into the body's atlas, its metallicRoughness map shared).
  --look=A  the worn steel kept; the gold (found in the atlas by hue and saturation) gets engraved sci-fi panel grooves,
            studs, a fine grain and lighter edges in its colour, and in the material metal 1, a low roughness with a
            grain in it, rougher grooves: the game's lights and environment do the shine.
  --look=B  as A, plus plate grooves and studs on the steel helmet; then the gold and the helmet get their light painted
            into the colour (a key light from the upper left front, a sky/ground reflection, a sharp highlight), and in
            the material metal 0, rough: the look holds whatever the game's lighting.
The decorations are drawn in the model's own space and baked (Cycles, emission) into the atlas, then laid over it only
where the mask says gold (or helmet steel, for B), so the rest of the body is untouched.
Usage: Blender -b --factory-startup -P thorgold.py -- in.glb out.glb --look=A|B"""
import sys, math, bpy, numpy as np

args = sys.argv[sys.argv.index("--") + 1:]
LOOK = next((a.split("=", 1)[1] for a in args if a.startswith("--look=")), "A")
src, dst = [a for a in args if not a.startswith("--")][:2]
RECT = (0.9385, 0.1340, 0.9950, 0.1905)  # the helmet's steel in the atlas (thorhelmet.py)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = next(o for o in bpy.data.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0].node_tree
            and "Principled BSDF" in o.data.materials[0].node_tree.nodes)
mat = body.data.materials[0]; bsdf = mat.node_tree.nodes["Principled BSDF"]
atlas = bsdf.inputs["Base Color"].links[0].from_node.image
mrnode = bsdf.inputs["Roughness"].links[0].from_node
while mrnode.type != 'TEX_IMAGE': mrnode = mrnode.inputs[0].links[0].from_node
mr_img = mrnode.image
W, H = atlas.size
A0 = np.array(atlas.pixels[:], np.float32).reshape(H, W, 4)

# --- the masks, in the atlas: gold by hue and saturation; the helmet's steel by its square
r, g, b = A0[..., 0], A0[..., 1], A0[..., 2]; mx = A0[..., :3].max(-1); mn = A0[..., :3].min(-1)
sat = (mx - mn) / (mx + 1e-6); hue = np.degrees(np.arctan2(math.sqrt(3) * (g - b), 2 * r - g - b)) % 360
gold = (sat > 0.62) & (hue > 36) & (hue < 62) & (mx > 0.25)
vv, uu = np.mgrid[0:H, 0:W]; u = (uu + 0.5) / W; v = (vv + 0.5) / H  # pixels' row 0 is v = 0 in Blender
steel = (u > RECT[0]) & (u < RECT[2]) & (v > RECT[1]) & (v < RECT[3]) & (mx > 0.06)
print("gold %.3f steel %.4f of the atlas" % (gold.mean(), steel.mean()))

# --- the shader to bake: colour, and roughness / metalness, of the decorated metal
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 8; sc.cycles.device = 'CPU'
bk = bpy.data.materials.new("bake"); bk.use_nodes = True; nt = bk.node_tree; N, L = nt.nodes, nt.links
for n in list(N): N.remove(n)
out = N.new("ShaderNodeOutputMaterial"); em = N.new("ShaderNodeEmission"); L.new(em.outputs[0], out.inputs[0])
tc = N.new("ShaderNodeTexCoord"); geo = N.new("ShaderNodeNewGeometry")
def node(t, **kw):
    n = N.new(t)
    for k, val in kw.items():
        if k in n.inputs: n.inputs[k].default_value = val
        else: setattr(n, k, val)
    return n
def link(x, sock):
    if isinstance(x, (int, float)): sock.default_value = x
    elif isinstance(x, tuple): sock.default_value = (*x, 1) if len(sock.default_value) == 4 else x
    else: L.new(x, sock)
def m(op, a, b=None, clamp=False):
    n = node("ShaderNodeMath", operation=op); n.use_clamp = clamp; link(a, n.inputs[0])
    if b is not None: link(b, n.inputs[1])
    return n.outputs[0]
def vm(op, a, b=None):
    n = node("ShaderNodeVectorMath", operation=op); link(a, n.inputs[0])
    if b is not None: link(b, n.inputs[1])
    return n.outputs["Value"] if op in ('DOT_PRODUCT', 'LENGTH') else n.outputs[0]
def mix(a, b, f):
    n = node("ShaderNodeMix", data_type='RGBA', blend_type='MIX'); link(f, n.inputs[0]); link(a, n.inputs[6]); link(b, n.inputs[7])
    return n.outputs[2]
def mul(a, b):
    n = node("ShaderNodeMix", data_type='RGBA', blend_type='MULTIPLY'); n.inputs[0].default_value = 1.0; link(a, n.inputs[6]); link(b, n.inputs[7])
    return n.outputs[2]
uvn = node("ShaderNodeUVMap", uv_map="UVMap")
src_tex = node("ShaderNodeTexImage"); src_tex.image = atlas; L.new(uvn.outputs[0], src_tex.inputs[0]); albedo = src_tex.outputs[0]
P = tc.outputs["Object"]
# sci-fi panels: rectangular cells (Manhattan Voronoi), their seams as engraved grooves; studs at a finer cell's heart
def grooves(scale, width):
    vo = node("ShaderNodeTexVoronoi", feature='F1', distance='MANHATTAN', Randomness=0.55); vo.inputs["Scale"].default_value = scale; L.new(P, vo.inputs["Vector"])
    v2 = node("ShaderNodeTexVoronoi", feature='F2', distance='MANHATTAN', Randomness=0.55); v2.inputs["Scale"].default_value = scale; L.new(P, v2.inputs["Vector"])
    d = m('SUBTRACT', v2.outputs["Distance"], vo.outputs["Distance"])
    return m('SUBTRACT', 1.0, m('DIVIDE', d, width, clamp=True), clamp=True)  # 1 in the groove, 0 off it
def studs(scale, radius):
    vo = node("ShaderNodeTexVoronoi", feature='F1', distance="EUCLIDEAN", Randomness=0.0); vo.inputs["Scale"].default_value = scale; L.new(P, vo.inputs["Vector"])
    return m('SUBTRACT', 1.0, m('DIVIDE', vo.outputs["Distance"], radius, clamp=True), clamp=True)
groove = grooves(7.0, 0.05)
stud = m('GREATER_THAN', studs(22.0, 0.16), 0.01)
# grain: a fine noise, and a coarser mottling
gn = node("ShaderNodeTexNoise"); gn.inputs["Scale"].default_value = 420.0; gn.inputs["Detail"].default_value = 6; L.new(P, gn.inputs["Vector"])
mn_ = node("ShaderNodeTexNoise"); mn_.inputs["Scale"].default_value = 14.0; mn_.inputs["Detail"].default_value = 4; L.new(P, mn_.inputs["Vector"])
grain = m('SUBTRACT', gn.outputs[0], 0.5)
mottle = m('SUBTRACT', mn_.outputs[0], 0.5)
# edges catch the light
bev = node("ShaderNodeBevel", samples=6); bev.inputs["Radius"].default_value = 0.01
edge = m('MULTIPLY', m('SUBTRACT', 0.985, vm('DOT_PRODUCT', bev.outputs[0], geo.outputs["Normal"])), 14.0, clamp=True)
# the gold: the atlas's own, deepened towards a warm saturated gold, mottled and grained
gold_c = mix(albedo, (0.95, 0.66, 0.18), 0.25)
gold_c = mul(gold_c, mix((0.86, 0.86, 0.86), (1.14, 1.14, 1.14), m('ADD', m('MULTIPLY', grain, 1.2), m('ADD', 0.5, mottle), clamp=False)))
gold_c = mix(gold_c, (0.98, 0.80, 0.42), m('MULTIPLY', edge, 0.6, clamp=True))
gold_c = mix(gold_c, (0.22, 0.12, 0.03), m('MULTIPLY', groove, 0.8))
gold_c = mix(gold_c, (1.0, 0.86, 0.55), m('MULTIPLY', stud, 0.8))
gold_rough = m('ADD', m('ADD', 0.24, m('MULTIPLY', grain, 0.22)), m('MULTIPLY', groove, 0.4))
# the helmet's steel (B only): plates and studs over the baked worn steel
steel_c = mix(albedo, (0.05, 0.05, 0.06), m('MULTIPLY', grooves(11.0, 0.05), 0.8))
steel_c = mix(steel_c, (0.80, 0.82, 0.86), m('MULTIPLY', m('GREATER_THAN', studs(26.0, 0.14), 0.01), 0.7))
# painted light (B): a key light from the upper left front, a sky/ground reflection for the metal, a sharp highlight
Nn = geo.outputs["Normal"]
Lk = vm('NORMALIZE', (-0.55, -0.65, 0.75)); V = vm('NORMALIZE', (0.0, -1.0, 0.35))
Hh = vm('NORMALIZE', vm('ADD', Lk, V))
ndl = m('MAXIMUM', vm('DOT_PRODUCT', Nn, Lk), 0.0)
spec = m('POWER', m('MAXIMUM', vm('DOT_PRODUCT', Nn, Hh), 0.0), 48.0)
# reflected view ray's height: sky above, a dark warm ground below, a bright band at the horizon
Rz = m('SUBTRACT', m('MULTIPLY', m('MULTIPLY', vm('DOT_PRODUCT', Nn, V), 2.0), vm('DOT_PRODUCT', Nn, (0.0, 0.0, 1.0))), 0.335)
env = node("ShaderNodeValToRGB"); link(m('ADD', m('MULTIPLY', Rz, 0.5), 0.5, clamp=True), env.inputs[0])
# a face turned to the viewer reflects just under the horizon: there the bright band, so the metal reads lit, not dark
cr = env.color_ramp; cr.elements[0].position = 0.0; cr.elements[0].color = (0.22, 0.16, 0.11, 1); cr.elements[1].position = 1.0; cr.elements[1].color = (0.85, 0.9, 1.0, 1)
e2 = cr.elements.new(0.22); e2.color = (0.45, 0.36, 0.27, 1); e3 = cr.elements.new(0.33); e3.color = (1.25, 1.2, 1.1, 1)
e4 = cr.elements.new(0.5); e4.color = (0.6, 0.62, 0.66, 1)
def painted(c, spec_col, k_env):
    lit = mul(c, mix((0.42, 0.42, 0.46), (1.3, 1.26, 1.18), ndl))
    refl = mul(c, env.outputs[0])
    lit = mix(lit, refl, k_env)
    add = node("ShaderNodeMix", data_type='RGBA', blend_type='ADD'); link(m('MULTIPLY', spec, 1.3, clamp=True), add.inputs[0]); L.new(lit, add.inputs[6]); link(spec_col, add.inputs[7])
    return add.outputs[2]
gold_p = painted(gold_c, (1.0, 0.92, 0.7), 0.45)
steel_p = mul(painted(steel_c, (1.0, 1.0, 1.0), 0.5), (1.3, 1.3, 1.3))  # the game's own light dims a matte surface: start brighter

def bake(color_socket, img):
    for l in list(em.inputs[0].links): L.remove(l)
    L.new(color_socket, em.inputs[0])
    tgt = node("ShaderNodeTexImage"); tgt.image = img; N.active = tgt
    sc.render.bake.use_clear = True; sc.render.bake.margin = 4; sc.render.bake.target = 'IMAGE_TEXTURES'
    bpy.ops.object.bake(type='EMIT')
    N.remove(tgt)
    return np.array(img.pixels[:], np.float32).reshape(img.size[1], img.size[0], 4)
saved = [s for s in body.data.materials]
body.data.materials.clear(); body.data.materials.append(bk)
for p in body.data.polygons: p.material_index = 0
bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); bpy.context.view_layer.objects.active = body
def newimg(name, s, noncolor=False):
    im = bpy.data.images.new(name, s, s, alpha=False, float_buffer=True)
    if noncolor: im.colorspace_settings.name = 'Non-Color'
    return im
C = W
col_gold = bake(gold_p if LOOK == "B" else gold_c, newimg("cg", C))
col_steel = bake(steel_p, newimg("cs", C)) if LOOK == "B" else None
comb = node("ShaderNodeCombineColor"); link(0.0, comb.inputs[0]); L.new(gold_rough, comb.inputs[1]); link(1.0, comb.inputs[2])
MRS = 2048
mr_gold = bake(comb.outputs[0], newimg("mg", MRS, True))
body.data.materials.clear()
for s in saved: body.data.materials.append(s)

# --- lay the bakes over the atlas, through the masks
A = A0.copy()
A[gold, :3] = col_gold[gold, :3]
if LOOK == "B": A[steel, :3] = col_steel[steel, :3]
atlas.pixels = A.ravel(); atlas.update()
mr0 = np.array(mr_img.pixels[:], np.float32).reshape(mr_img.size[1], mr_img.size[0], 4)
k = MRS // mr0.shape[0]
MR = np.repeat(np.repeat(mr0, k, 0), k, 1) if k > 1 else mr0
gs = gold[::W // MRS, ::W // MRS]; ss = steel[::W // MRS, ::W // MRS]
MR[gs, :3] = mr_gold[gs, :3]
if LOOK == "B":  # the light is in the colour: the metal goes matte
    MR[gs | ss, 1] = 0.85; MR[gs | ss, 2] = 0.0
mr_img.scale(MRS, MRS); mr_img.pixels = MR.ravel(); mr_img.update()
atlas.pack(); mr_img.pack()
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85,
                          export_apply=True, export_attributes=True)
print("->", dst, LOOK)
