"""The strange world's plants (public/models/plantes-etrange.glb), bodies no garden has (the user, 24/12: « Je veux des
formes de plantes plus alien. », five kept of the six on the board): coiling crooks with a pod, ribbed membranes, hollow
sponge pipes, a creeping vine with nodules, drooping bells with hanging threads. Colours, veins and pores are painted
here; the shade is baked over them from above (no side: each plant is turned its own way in the game), the ground's own
darkness at their feet included, into one picture.
blender -b -P tools/blender/plantes.py -- OUT.glb [SHEET.png FIGURE.glb TEXTURES_DIR]"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from plantes_base import *

out, *rest = sys.argv[sys.argv.index('--') + 1:]
kinds(('stem', 'pod', 'fan', 'skin', 'flesh', 'tongue', 'pipe', 'hole', 'vine', 'node', 'bell', 'thread'))

P = {}
g = rough(5, 16, 1)
P['stem'] = ramp(0.25 + 0.45 * ribs(4, 3) * step(0, 0.3, V) + 0.4 * (g - 0.5) + 0.25 * V, (0.015, 0.05, 0.05), (0.04, 0.14, 0.09), (0.13, 0.30, 0.14), (0.42, 0.52, 0.24))
P['stem'] = over(P['stem'], (0.30, 0.05, 0.16), 0.75 * step(0.55, 1, V + (g - 0.5) * 0.4))
g = rough(6, 9, 5)
P['pod'] = ramp(0.2 + 0.55 * np.sin(math.pi * V) ** 0.7 * (0.45 + 0.55 * ribs(5, 7)) + 0.35 * (g - 0.5), (0.06, 0.0, 0.03), (0.30, 0.015, 0.09), (0.62, 0.05, 0.17), (0.95, 0.42, 0.45))
P['pod'] = over(P['pod'], (0.05, 0.0, 0.03), step(0.9, 1.0, ribs(2.5, 7, 0.01)) * step(0.1, 0.3, V) * step(0.95, 0.75, V))
g = rough(10, 10, 9)
fold = ribs(9, 13, 0.004)
twigs = np.abs(((V * 13 + np.abs((U * 9 + 0.5) % 1 - 0.5) * 3.4 + g * 1.2) % 1) - 0.5) * 2
P['fan'] = ramp(0.02 + 0.80 * V ** 1.5 + 0.3 * (g - 0.5) - 0.20 * step(0.7, 0.95, twigs), (0.10, 0.02, 0.15), (0.34, 0.07, 0.36), (0.72, 0.20, 0.58), (0.98, 0.62, 0.84))
P['fan'] = over(P['fan'], (0.13, 0.02, 0.17), 0.85 * step(0.86, 0.97, fold))
P['fan'] = over(P['fan'], (0.99, 0.72, 0.88), 0.7 * step(0.80, 0.86, fold) * step(0.92, 0.87, fold) * step(0.1, 0.5, V))
P['fan'] = over(P['fan'], (1.0, 0.80, 0.90), 0.9 * step(0.90, 0.97, V + (g - 0.5) * 0.08))
g = rough(6, 8, 17)
P['skin'] = ramp(0.1 + 0.5 * V + 0.5 * (g - 0.5) + 0.2 * ribs(5, 19, 0.03), (0.02, 0.05, 0.05), (0.05, 0.16, 0.11), (0.16, 0.34, 0.17), (0.50, 0.58, 0.30))
P['skin'] = over(P['skin'], (0.36, 0.05, 0.18), 0.8 * step(0.35, 0.75, spots(26, 0.03, 0.07, 21) + 0.5))
g = rough(8, 10, 23)
P['flesh'] = ramp(-0.1 + 0.78 * V ** 1.6 + 0.35 * (g - 0.5) + 0.12 * ribs(10, 25, 0.02), (0.05, 0.0, 0.03), (0.32, 0.01, 0.09), (0.68, 0.06, 0.19), (0.98, 0.48, 0.50))
P['flesh'] = over(P['flesh'], (0.10, 0.0, 0.05), 0.7 * step(0.1, 0.5, spots(26, 0.02, 0.05, 27, v0=0.3)))
P['tongue'] = ramp(0.25 + 0.5 * V + 0.35 * (rough(5, 20, 29) - 0.5) + 0.2 * (0.5 + 0.5 * np.sin(V * 130)), (0.24, 0.02, 0.12), (0.60, 0.10, 0.30), (0.92, 0.38, 0.55), (1.0, 0.75, 0.78))
g = rough(6, 12, 31)
pore = spots(13, 0.07, 0.13, 33, 2.2, 0.16, 0.86)
P['pipe'] = ramp(0.12 + 0.5 * V + 0.6 * (g - 0.5) + 0.12 * ribs(6, 35, 0.04), (0.015, 0.08, 0.06), (0.06, 0.25, 0.16), (0.24, 0.50, 0.32), (0.70, 0.84, 0.62))
P['pipe'] = over(P['pipe'], (0.80, 0.92, 0.70), 0.8 * step(-0.35, -0.05, pore) * (0.4 + 0.6 * step(0.35, 0.65, g + 0.1)))
P['pipe'] = over(P['pipe'], (0.01, 0.05, 0.05), step(0.0, 0.25, pore))
P['pipe'] = over(P['pipe'], (0.84, 0.94, 0.74), 0.7 * step(0.94, 0.985, V))
P['hole'] = ramp(V ** 1.5 + 0.2 * (g - 0.5), (0.004, 0.015, 0.02), (0.02, 0.08, 0.07), (0.10, 0.30, 0.20), (0.55, 0.74, 0.50))
g = rough(5, 30, 41)
P['vine'] = ramp(0.35 + 0.8 * (g - 0.5) + 0.25 * np.sin(V * 190 + g * 6) * 0.5, (0.04, 0.01, 0.05), (0.16, 0.04, 0.13), (0.34, 0.12, 0.24), (0.62, 0.36, 0.44))
g = rough(6, 6, 43)
P['node'] = ramp(0.0 + 0.85 * V + 0.35 * (g - 0.5), (0.03, 0.10, 0.08), (0.10, 0.34, 0.22), (0.42, 0.68, 0.44), (0.88, 0.95, 0.74))
P['node'] = over(P['node'], (0.34, 0.03, 0.15), step(0.72, 0.86, V + (g - 0.5) * 0.12))
g = rough(8, 8, 47)
P['bell'] = ramp(0.86 - 0.62 * V + 0.35 * (g - 0.5) + 0.22 * ribs(12, 49, 0.01) - 0.1, (0.12, 0.02, 0.18), (0.42, 0.09, 0.42), (0.76, 0.26, 0.64), (1.0, 0.72, 0.86))
P['bell'] = over(P['bell'], (0.16, 0.02, 0.22), 0.75 * step(0.35, 0.75, spots(16, 0.05, 0.11, 51, 1.6, 0.45, 0.95) + 0.4))
P['bell'] = over(P['bell'], (0.10, 0.01, 0.15), 0.8 * step(0.12, 0.05, V) * step(0.03, 0.05, V))
P['thread'] = ramp(0.95 - 0.8 * V + 0.25 * (rough(3, 24, 53) - 0.5), (0.30, 0.05, 0.32), (0.66, 0.18, 0.52), (0.95, 0.55, 0.76), (1.0, 0.82, 0.90))
# (Deeper and less even than laid down: grime in broad patches, every foot dark.)
for i, k in enumerate(P):
    P[k] = np.clip(P[k], 0, 1) ** 1.12 * (0.62 + 0.62 * rough(5, 7, 100 + i))[..., None] * (U * 0 + 1 if k in ('bell', 'thread', 'hole') else 0.45 + 0.55 * step(0, 0.35, V))[..., None]
# As the game shows them (its light darkens the deep greens to black and burns the pinks): lifted, or dulled.
for k, (power, gain) in {'stem': (0.62, 1.05), 'pod': (0.72, 1.05), 'fan': (0.66, 1.0), 'pipe': (0.66, 1.05), 'hole': (0.85, 1.0), 'vine': (0.62, 1.0), 'node': (0.66, 1.05), 'bell': (0.95, 0.72), 'thread': (0.9, 0.75)}.items():
    P[k] = np.clip(P[k], 0, 1) ** power * gain
# (Its warm sun turns jade to olive and garnet to scarlet: both laid down colder.)
for k, tint in {'pipe': (0.60, 0.88, 1.0), 'node': (0.64, 0.88, 0.98), 'stem': (0.72, 0.94, 0.86), 'pod': (0.50, 0.40, 0.95)}.items():
    P[k] = P[k] * np.array(tint)
for k in ('pipe', 'node'): # milky: its darks and its lights nearer one pale blue-green, the pores left dark
    P[k] = over(P[k], (0.30, 0.52, 0.47), 0.42 * step(0.08, 0.3, P[k][..., 1]))
grey = (P['bell'] @ np.array([0.3, 0.59, 0.11]))[..., None]
P['bell'] = P['bell'] * 0.72 + grey * np.array([0.34, 0.26, 0.34])
# The bells a blue cyan, away from the ground's turquoise veins (the user, 24/12: « Pour les ombrelles, je vote cyan. »).
HUE = (0.0, 0.03, 0.09), (0.0, 0.22, 0.42), (0.03, 0.56, 0.82), (0.62, 0.94, 1.0)
for k, (dark, light) in {'bell': (0.05, 0.42), 'thread': (0.10, 0.62), 'flesh': (0.0, 0.5)}.items():
    P[k] = ramp((P[k] @ np.array([0.3, 0.59, 0.11]) - dark) / (light - dark), *HUE)

forms = {}
f = forms['etr_crosse'] = Form()
f.crook((-0.05, 0.02, -0.03), 0.65, 0.86, 0.058, 0.25)
f.crook((0.10, 0.12, -0.03), 0.95, 0.50, 0.046, 0.18)
f.crook((-0.14, -0.06, -0.03), 3.8, 0.60, 0.048, 0.19)
f.crook((0.06, -0.14, -0.03), 0.3, 0.24, 0.036, 0.12)
f = forms['etr_membrane'] = Form()
f.fan((0, 0.05, -0.03), -0.85, 0.74, 1.12, 0.35)
f.fan((0.20, -0.06, -0.03), -0.15, 0.50, 1.05, 0.40, 7)
f.fan((-0.12, -0.20, -0.03), -1.6, 0.42, 1.10, 0.40, 7)
f = forms['etr_eponge'] = Form()
for x, y, h, r, lean in ((0, 0.03, 0.82, 0.125, 0.05), (0.21, 0.02, 0.56, 0.10, 0.12), (-0.18, -0.06, 0.62, 0.105, 0.10), (0.05, -0.20, 0.36, 0.09, 0.10), (-0.08, 0.20, 0.44, 0.085, 0.12), (0.24, -0.20, 0.20, 0.065, 0.07)):
    f.pipe((x, y, -0.04), math.atan2(y, x + 0.001), h, r, lean)
f = forms['etr_liane'] = Form()
for turn, long, bends in ((-0.3, 1.05, 1.1), (1.5, 0.75, 1.3), (2.75, 0.95, 0.9), (4.3, 0.90, 1.2)):
    f.vine((math.cos(turn) * 0.05, math.sin(turn) * 0.05, 0), turn, long, 0.062, bends, 0.16)
for x, y, s in ((0, 0, 1.5), (0.10, -0.07, 1.1), (-0.09, -0.06, 1.2)):
    f.ball((x, y, -0.02), 0.075 * s, 0.27 * s, 'node', Vector((x, y, 0.25)), 8, 5)
f = forms['etr_meduse'] = Form()
f.jelly((0, 0, -0.03), 0.6, 0.98, 0.33, 0.12)
f.jelly((0.05, -0.12, -0.03), -0.75, 0.52, 0.20, 0.30)
f.jelly((-0.08, 0.02, -0.03), 3.6, 0.36, 0.15, 0.32)
# (Ribbed membranes and sponge pipes: made, so the other forms keep their throws of the dice, then left out. The user, 24/12:
# « Finalement pas fana de ces plantes là. », « Ces plantes là sont à retirer leur look est trop basique. »)
del forms['etr_membrane'], forms['etr_eponge']

objs = bake(P, forms, out, 'plantes-etrange')
if not rest:
    sys.exit()
sheet, figure, pictures = rest

# ---- the sheet, from the game's camera (45°, 35° down, no perspective) ----
view = Vector((math.cos(math.radians(-45)) * math.cos(math.radians(35)), math.sin(math.radians(-45)) * math.cos(math.radians(35)), math.sin(math.radians(35))))
right, far = Vector((math.sqrt(0.5), math.sqrt(0.5), 0)), Vector((-math.sqrt(0.5), math.sqrt(0.5), 0))
for k, ob in enumerate(objs):
    ob.location = right * ((k % 3) * 1.75 - 1.75) + far * (1.15 - 2.3 * (k // 3))
old = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=figure)
new = [o for o in bpy.data.objects if o not in old]
bpy.context.view_layer.update()
box = [o.matrix_world @ Vector(c) for o in new if o.type == 'MESH' for c in o.bound_box]
low, high = min(p.z for p in box), max(p.z for p in box)
hold = bpy.data.objects.new('figure', None)
sc.collection.objects.link(hold)
for o in new:
    if o.parent is None:
        o.parent = hold
hold.scale = [0.95 / (high - low)] * 3
hold.rotation_euler.z = math.radians(45)
hold.location = right * 0.88 + far * 0.0 + Vector((0, 0, -low * 0.95 / (high - low)))
bpy.ops.mesh.primitive_plane_add(size=16)
s = bpy.data.materials.new('sol')
s.use_nodes = True
N, L = s.node_tree.nodes, s.node_tree.links
t, m, c = N.new('ShaderNodeTexImage'), N.new('ShaderNodeMapping'), N.new('ShaderNodeTexCoord')
t.image = bpy.data.images.load(pictures + '/etrange-sol.jpg')
m.inputs['Scale'].default_value = (0.2, 0.2, 0.2)
tint = N.new('ShaderNodeMix')
tint.data_type, tint.blend_type = 'RGBA', 'MULTIPLY'
tint.inputs[0].default_value = 1
tint.inputs[7].default_value = (0.42, 0.42, 0.60, 1)
L.new(c.outputs['Object'], m.inputs[0]); L.new(m.outputs[0], t.inputs[0]); L.new(t.outputs[0], tint.inputs[6])
L.new(tint.outputs[2], N['Principled BSDF'].inputs['Base Color'])
N['Principled BSDF'].inputs['Roughness'].default_value = 0.95
bpy.context.object.data.materials.append(s)
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
sun.data.energy, sun.data.angle = 3.4, 0.05
sun.rotation_euler = Vector((-22, 12, 40)).to_track_quat('Z', 'Y').to_euler()
sc.collection.objects.link(sun)
sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.72, 0.78, 1, 1)
sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.75
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
cam.data.type, cam.data.ortho_scale = 'ORTHO', 5.5
cam.location = view * 20 + Vector((0, 0, 0.35))
cam.rotation_euler = view.to_track_quat('Z', 'Y').to_euler()
sc.collection.objects.link(cam)
sc.camera = cam
sc.render.engine = 'CYCLES'
sc.cycles.samples, sc.cycles.use_denoising = 24, True
sc.view_settings.view_transform = 'Standard'
sc.render.resolution_x, sc.render.resolution_y = 1650, 1150
sc.render.filepath = sheet
bpy.ops.render.render(write_still=True)
