"""The desert's angular rocks lightened for the planets that lay their cliffs' own picture on them (decor.ts ofTheCliff: the
Moon, the volcano, the violet gardens): public/models/rochers-paroi.glb, no picture in it, and the two they share,
public/textures/rochers-usure.webp (their worn edges and hollows, one grey) and rochers-usure-n.webp (their relief, not loaded on phones).
- the great ones as they are, less the faces no one sees: neither from the game's fixed angle nor from the sun, whichever
  way the rock is turned;
- the small ones (gres_pierres, and gres_debris: gres_groupe as fallen stones) seven to nine sides a stone, their gravel gone.
blender -b -P tools/blender/rochers_paroi.py"""
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public')
LOOK = [math.radians(a) for a in (35, 45, 60, 85)]  # the camera's height over the ground, and the suns'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'models/rochers-gres.glb'))
sc = bpy.context.scene
forms = {o.name: o for o in sc.objects if o.type == 'MESH'}
images = {im.name.split('.')[0]: im for im in bpy.data.images}

with open(os.path.join(ROOT, 'textures/rochers-usure-n.webp'), 'wb') as f:
    f.write(images['normal'].packed_file.data)
colour = images['colour']
W, H = colour.size
px = np.array(colour.pixels[:], dtype=np.float32).reshape(H, W, 4)[:, :, :3]
lin = np.where(px <= 0.04045, px / 12.92, ((px + 0.055) / 1.055) ** 2.4)
worn = np.clip((lin @ np.array([0.3, 0.59, 0.11], dtype=np.float32)) / 0.17, 0.25, 1.7) / 1.7


def grey(uv):
    return worn[min(H - 1, max(0, int(uv.y * H))), min(W - 1, max(0, int(uv.x * W)))]


def unseen(bm):
    """The faces no ray leaves for the camera or the sun from, all round."""
    tree = BVHTree.FromBMesh(bm)
    out = []
    ways = [Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))) for e in LOOK for a in (k * math.tau / 32 for k in range(32))]
    for f in bm.faces:
        c = f.calc_center_median()
        at = [c] + [c.lerp(v.co, t) for v in f.verts for t in (0.5, 0.92)] + [(a.co + b.co) / 2 * 0.94 + c * 0.06 for a, b in ((f.verts[0], f.verts[1]), (f.verts[1], f.verts[2]), (f.verts[2], f.verts[0]))]
        seen = any(w.dot(f.normal) > 0.01 and any(p.z > -0.02 and tree.ray_cast(p + f.normal * 0.002, w)[0] is None for p in at) for w in ways)
        if not seen:
            out.append(f)
    bmesh.ops.delete(bm, geom=out, context='FACES')


def loose(bm):
    left, parts = set(bm.verts), []
    while left:
        heap, part = [left.pop()], []
        while heap:
            v = heap.pop()
            part.append(v)
            for e in v.link_edges:
                o = e.other_vert(v)
                if o in left:
                    left.remove(o)
                    heap.append(o)
        parts.append(part)
    return parts


def small(src, name, sides_max, gravel):
    """Its stones wider than gravel, each a block of so many sides, its foot among them."""
    bm = bmesh.new()
    bm.from_mesh(src.data)
    uv = bm.loops.layers.uv.active
    faces = [(f.normal.copy(), f.calc_center_median(), f.calc_area(), [l[uv].uv.copy() for l in f.loops]) for f in bm.faces]
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    out = bmesh.new()
    n = 0
    for part in loose(bm):
        size = [max(v.co[k] for v in part) - min(v.co[k] for v in part) for k in range(3)]
        if max(size) < gravel:
            continue
        n += 1
        tmp = bmesh.new()
        for v in part:
            tmp.verts.new(v.co)
        hull = bmesh.ops.convex_hull(tmp, input=tmp.verts)
        bmesh.ops.delete(tmp, geom=[v for v in tmp.verts if not v.link_faces], context='VERTS')
        # Its broadest sides, the largest first, each well turned from the others (its foot's always): a block cut by them alone.
        sides = [(Vector((0, 0, -1)), -min(v.co.z for v in tmp.verts))]
        for near in (0.62, 0.8, 0.92):
            for f in sorted(tmp.faces, key=lambda f: -sum(o.calc_area() for o in tmp.faces if o.normal.dot(f.normal) > 0.94)):
                if len(sides) < sides_max and all(f.normal.dot(d) < near for d, _ in sides):
                    like = [o for o in tmp.faces if o.normal.dot(f.normal) > 0.94]
                    sides.append((f.normal.copy(), sum(f.normal.dot(o.calc_center_median()) * o.calc_area() for o in like) / sum(o.calc_area() for o in like)))
        mid = sum((v.co for v in tmp.verts), Vector()) / len(tmp.verts)
        cut = bmesh.new()
        bmesh.ops.create_cube(cut, size=max(size) * 1.15)
        bmesh.ops.translate(cut, verts=cut.verts, vec=mid)
        for d, far in sides:
            bmesh.ops.bisect_plane(cut, geom=cut.verts[:] + cut.edges[:] + cut.faces[:], plane_co=d * far, plane_no=d, clear_outer=True)
            bmesh.ops.convex_hull(cut, input=cut.verts)  # closed again
            bmesh.ops.dissolve_limit(cut, angle_limit=0.02, verts=cut.verts, edges=cut.edges)
        me = bpy.data.meshes.new('t')
        cut.to_mesh(me)
        out.from_mesh(me)
    bmesh.ops.triangulate(out, faces=out.faces)
    bmesh.ops.recalc_face_normals(out, faces=out.faces)
    unseen(out)
    # Each face as light or dark as the old one it stands for: its uv all at one point of that one.
    lay = out.loops.layers.uv.new('UVMap')
    for f in out.faces:
        c = f.calc_center_median()
        best = min(faces, key=lambda o: (o[1] - c).length + 0.6 * (1 - o[0].dot(f.normal)) - 0.4 * min(o[2], 0.05))
        mid = sum(best[3], Vector((0, 0))) / 3
        for l in f.loops:
            l[lay].uv = mid
        f.smooth = False
    me = bpy.data.meshes.new(name)
    out.to_mesh(me)
    print('FORM', name, n, 'stones', len(src.data.polygons), '->', len(me.polygons))
    return me


made = {'gres_pierres': small(forms['gres_pierres'], 'gres_pierres', 7, 0.12), 'gres_debris': small(forms['gres_groupe'], 'gres_debris', 9, 0.16)}
for name in ('gres_bloc', 'gres_groupe', 'gres_pointes', 'gres_tas', 'gres_ronds'):
    ob = forms[name]
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    k = len(bm.faces)
    shape = [d.vector.copy() for d in ob.data.corner_normals]
    unseen(bm)
    me = ob.data.copy()
    bm.to_mesh(me)
    print('FORM', name, k, '->', len(me.polygons))
    made[name] = me
rot = forms['gres_bloc'].matrix_world.copy()
for o in list(sc.objects):
    bpy.data.objects.remove(o)
mat = bpy.data.materials.new('paroi')
mat.use_nodes = True
mat.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.9
for name, me in made.items():
    me.materials.clear()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    ob.matrix_world = rot
    sc.collection.objects.link(ob)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, 'models/rochers-paroi.glb'), export_format='GLB', use_selection=True, export_yup=True)

sc.view_settings.view_transform = 'Raw'
sc.render.image_settings.file_format = 'WEBP'
sc.render.image_settings.color_mode = 'RGB'
sc.render.image_settings.quality = 82
im = bpy.data.images.new('usure', W, H, float_buffer=False)
im.colorspace_settings.name = 'Non-Color'
im.pixels = np.stack([worn, worn, worn, np.ones_like(worn)], axis=-1).ravel()
im.save_render(os.path.join(ROOT, 'textures/rochers-usure.webp'), scene=sc)
