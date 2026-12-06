"""Frigg's Artefacterie, piste A2.2 « Cadre de métier » (the user, 05/12): Rodin Low Poly (fal) from the board's face,
side and back views (xcraft-revues/dieux/batiments/artefacterie), its glb kept there as artefacterie-A2-2-rodin-1.glb.
Corrected to the board, then put in the game's form (as normalize.py, but the added parts keep their own materials):
- the frame's pane, painted with earth, becomes a dark see-through glass; a cyan edge (4 rods) round it;
- Rodin's ring lay flat before the pane: an upright ring floats in its middle instead; a grey stub by the frame removed;
- Rodin hung a banner on the outer face of each pillar: kept (removed, they leave a hole and their painted shadow), and a
  copy laid on the right pillar's front, as on the board;
- the depth (Blender Y) times K, so it does not read flat side-on (the user took K 1.8);
- FOOTPRINT wide, feet at 0, the textured material named meshy (the team skin), the glows *_lueur (fableLights).
The banner's red then turns to the blue the team paint reads: tools/meshy/teamred.py.
Usage: Blender -b --factory-startup -P tools/meshy/artefacterie.py -- rodin.glb out.glb K FOOTPRINT
"""
import bpy, bmesh, sys, math
src, dst, K, FOOT = sys.argv[-4], sys.argv[-3], float(sys.argv[-2]), float(sys.argv[-1])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = next(x for x in bpy.context.scene.objects if x.type == 'MESH')
m = o.data
img = next(n.image for n in m.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE'); W, H = img.size; px = img.pixels[:]
bm = bmesh.new(); bm.from_mesh(m); uv = bm.loops.layers.uv.active; bm.faces.ensure_lookup_table()
def inside(f, lo, hi):
    return all(lo[i] - 1e-3 <= v.co[i] <= hi[i] + 1e-3 for v in f.verts for i in range(3))
def col(f):
    u = sum(l[uv].uv.x for l in f.loops) / len(f.loops); v = sum(l[uv].uv.y for l in f.loops) / len(f.loops)
    i = (int(v % 1 * H) * W + int(u % 1 * W)) * 4; return px[i:i + 3]
def red(f):
    r, g, b = col(f)
    return r > 0.3 and r > 2 * g and r > 2 * b
# bannières : morceaux détachés qui portent du rouge, ou tenus dans la zone de la barre et de la toile
seen, banner = set(), {1: [], -1: []}
for f in bm.faces:
    if f.index in seen: continue
    st, c = [f], []; seen.add(f.index)
    while st:
        g = st.pop(); c.append(g)
        for e in g.edges:
            for h in e.link_faces:
                if h.index not in seen: seen.add(h.index); st.append(h)
    vs = [v.co for g in c for v in g.verts]
    mn = [min(v[i] for v in vs) for i in range(3)]; mx = [max(v[i] for v in vs) for i in range(3)]
    zone = mn[2] > -0.26 and mx[2] < 0.45 and ((mn[0] > 0.7 and mx[0] < 0.93) or (mx[0] < -0.7 and mn[0] > -0.93))
    if zone or any(red(g) for g in c): banner[1 if mn[0] > 0 else -1] += c
print('banner', len(banner[1]), len(banner[-1]))
ring = [f for f in bm.faces if inside(f, (-0.09, -0.21, -0.125), (0.09, -0.035, -0.08))]
stub = [f for f in bm.faces if inside(f, (0.265, -0.075, 0.085), (0.30, 0.11, 0.245))]
bmesh.ops.delete(bm, geom=ring + stub, context='FACES')
# La planche a sa bannière sur la face avant du pilier droit. Rodin en a mis une sur la face extérieure de chaque pilier,
# sans pierre ni texture propre derrière (les retirer laisse un trou et leur ombre peinte) : on les garde, et on pose
# sur la face avant une copie de celle du pilier droit. Sa toile suit la face extérieure inclinée : x_face(z) ~ 0,747 en
# haut (z 0,356), ~0,85 en bas. La copie est plaquée verticale sur la face avant (y = -0,218), épaisseur gardée, largeur
# (Y) devenue X autour de l'axe du haut du pilier (x 0,61), barre raccourcie (0,6) à la largeur de la face.
cx, yc, yf = 0.61, -0.03, -0.218
dup = bmesh.ops.duplicate(bm, geom=[f for f in banner[1]])['geom']
for v in [g for g in dup if isinstance(g, bmesh.types.BMVert)]:
    xs = 0.747 + 0.172 * (0.356 - v.co.z)
    k = 0.6 if v.co.z > 0.35 else 1.0
    v.co.x, v.co.y = cx + k * (v.co.y - yc), yf - max(0.0, v.co.x - xs)
bm.faces.ensure_lookup_table()
pane = [f for f in bm.faces if inside(f, (-0.183, -0.092, -0.703), (0.183, -0.082, 0.463))]
print('pane', len(pane))
for v in bm.verts: v.co.y *= K
def mat(name, col, strength, alpha=1.0):
    t = bpy.data.materials.new(name); t.use_nodes = True
    b = t.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Emission Color'].default_value = (*col, 1)
    b.inputs['Emission Strength'].default_value = strength; b.inputs['Roughness'].default_value = 0.3
    if alpha < 1: b.inputs['Alpha'].default_value = alpha; t.blend_method = 'BLEND'
    return t
m.materials.append(mat('artefacterie_vitre', (0.12, 0.2, 0.24), 0.15, 0.45))
for f in pane: f.material_index = 1
bm.to_mesh(m); bm.free()
y0 = -0.087 * K  # plan de la vitre après épaississement
bpy.ops.mesh.primitive_torus_add(major_radius=0.085, minor_radius=0.014, major_segments=24, minor_segments=8,
                                 location=(0, y0, -0.12), rotation=(math.pi / 2, 0, 0))
r = bpy.context.object; r.name = 'anneau'; r.data.materials.append(mat('artefacterie_anneau_lueur', (0.0, 0.75, 0.85), 1.5))
edge = mat('artefacterie_cadre_lueur', (0.0, 0.75, 0.85), 1.5)
parts = [r]
w, d = 0.012, 0.02 * K  # liseré au bord intérieur du cadre, qui dépasse la vitre des deux côtés
for loc, dim in [((0, y0, 0.462 - w / 2), (0.364, d, w)), ((0, y0, -0.702 + w / 2), (0.364, d, w)),
                 ((0.182 - w / 2, y0, -0.12), (w, d, 1.164)), ((-0.182 + w / 2, y0, -0.12), (w, d, 1.164))]:
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); c = bpy.context.object; c.scale = dim
    bpy.ops.object.transform_apply(scale=True); c.data.materials.append(edge); parts.append(c)
bpy.ops.object.select_all(action='DESELECT'); [x.select_set(True) for x in parts]; o.select_set(True)
bpy.context.view_layer.objects.active = o
bpy.ops.object.join()
# The game's form: FOOTPRINT wide (X, its long side), centred, feet at 0; Rodin's "Shaded" texture as base colour.
xs = [v.co.x for v in o.data.vertices]; ys = [v.co.y for v in o.data.vertices]; zs = [v.co.z for v in o.data.vertices]
s = FOOT / (max(xs) - min(xs))
cx, cy, z0 = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2, min(zs)
for v in o.data.vertices:
    v.co.x, v.co.y, v.co.z = (v.co.x - cx) * s, (v.co.y - cy) * s, (v.co.z - z0) * s
skin = o.data.materials[0]
skin.name = 'meshy'
bsdf = next(n for n in skin.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
if not bsdf.inputs['Base Color'].is_linked and bsdf.inputs['Emission Color'].is_linked:
    skin.node_tree.links.new(bsdf.inputs['Emission Color'].links[0].from_socket, bsdf.inputs['Base Color'])
    skin.node_tree.links.remove(bsdf.inputs['Emission Color'].links[0])
    bsdf.inputs['Emission Strength'].default_value = 0
    bsdf.inputs['Roughness'].default_value = 0.8
for img in bpy.data.images:
    if img.size[0] > 1024:
        img.scale(1024, 1024)
        img.pack()
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=85)
print('faces', len(o.data.polygons), 'size', [round((max(c) - min(c)), 3) for c in ([v.co.x for v in o.data.vertices], [v.co.y for v in o.data.vertices], [v.co.z for v in o.data.vertices])])
