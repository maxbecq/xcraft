"""Apollon v4's cape opened at the back (the user, 05/12: a black hole there): Meshy closed the drawing's opening with a
thin slab painted night blue, which read as a hole; it goes, so his back and legs show between the cape's two halves as
in the ChatGPT back view. A stray slab inside his back goes too.
blender -b -P tools/meshy/apollonclean.py -- in.glb out.glb [halfwidth=0.27]"""
import bpy, sys, bmesh
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
src, dst = args[:2]
HALF = float(args[2]) if len(args) > 2 else 0.27
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = bpy.data.objects['apollon']
img = next(n for n in o.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE').image
W, H = img.size
px = np.array(img.pixels[:], np.float32).reshape(H, W, 4)
bm = bmesh.new(); bm.from_mesh(o.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
uv = bm.loops.layers.uv.active

def colour(f):
    u = sum((l[uv].uv for l in f.loops), start=type(f.loops[0][uv].uv)((0, 0))) / len(f.loops)
    return px[min(int(u.y % 1 * H), H - 1), min(int(u.x % 1 * W), W - 1), :3]

# parts: the body, and any small piece apart
faces = set(bm.faces); parts = []
while faces:
    f0 = faces.pop(); st = [f0]; comp = [f0]
    while st:
        f = st.pop()
        for e in f.edges:
            for g in e.link_faces:
                if g in faces: faces.remove(g); st.append(g); comp.append(g)
    parts.append(comp)
parts.sort(key=len, reverse=True)
stray = [f for p in parts[1:] for f in p]
bmesh.ops.delete(bm, geom=stray, context='FACES')
# the slab between the cape's halves: night-blue faces behind his back, in the middle
slab = []
for f in bm.faces:
    c = f.calc_center_median()
    if abs(c.x) < HALF and c.y > 0.38 and 0.25 < c.z < 2.1:
        r, g, b = colour(f)
        if max(r, g, b) < 0.5 and b > r and b > 0.9 * g: slab.append(f)
        elif abs(c.x) < 0.24 and c.y > 0.4 and c.z < 1.6: slab.append(f)  # its paler lower end, behind his calves
bmesh.ops.delete(bm, geom=slab, context='FACES')
# and the scraps the cut left hanging (pieces apart from the body)
faces = set(bm.faces); scraps = []
while faces:
    f0 = faces.pop(); st = [f0]; comp = [f0]
    while st:
        f = st.pop()
        for e in f.edges:
            for g in e.link_faces:
                if g in faces: faces.remove(g); st.append(g); comp.append(g)
    if len(comp) < 150: scraps += comp
bmesh.ops.delete(bm, geom=scraps, context='FACES')
print('scraps', len(scraps))
loose = [v for v in bm.verts if not v.link_faces]
bmesh.ops.delete(bm, geom=loose, context='VERTS')
# the cut edges stay open, as a cloth's: the skin is drawn on both sides (models.ts TWO_SIDED)
print('stray faces', len(stray), 'slab faces', len(slab), 'open edges', sum(e.is_boundary for e in bm.edges))
bm.to_mesh(o.data); bm.free()
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=90)
print('DONE')
