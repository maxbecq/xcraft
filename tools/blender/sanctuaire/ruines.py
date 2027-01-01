"""The Sanctuaire's three ruins (backlog 690), built from their 2D boards: every stone is traced on the board, in its own
pixels, and put back in space through the game's camera, which never turns (src/camera.ts: orthographic, 35 down, 45 round).
The board itself is then the paint, light included, each point taking the pixel it was traced from.

blender -b --factory-startup -P ruines.py -- <basilique|racines|porte> <board.png> <out folder>
Writes <name>.glb (not packed), <name>.blend and <name>-vue.png, the model alone at the board's own framing.
"""
import math, os, sys
import bpy
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

NAME, BOARD, OUT = sys.argv[sys.argv.index('--') + 1:][:3]
SIN, COS, R2 = math.sin(math.radians(35)), math.cos(math.radians(35)), math.sqrt(2)
# px: the board's pixels per tile; zoom/off: the traces below were read on a doubled crop; origin: the ground pixel at (0,0)
SETUP = {
    'basilique': dict(px=93.2, off=(400, 200), origin=(840, 660)),
    'racines': dict(px=77.57, off=(300, 100), origin=(770, 560)),
    'porte': dict(px=77.57, off=(300, 200), origin=(745, 560)),
}[NAME]
S, OFF, ORG = SETUP['px'], SETUP['off'], SETUP['origin']
img = bpy.data.images.load(os.path.abspath(BOARD))
W, H = img.size

# --- board to space (x east, y up, z south, as in the game)
def uv(p):
    """A trace's offset from the origin, in tiles along the screen."""
    return (p[0] / 2 + OFF[0] - ORG[0]) / S, (ORG[1] - p[1] / 2 - OFF[1]) / S
def at(p, y):
    """The point seen at p, y high."""
    u, v = uv(p)
    d, s = R2 * u, -R2 * (v - y * COS) / SIN
    return Vector(((s + d) / 2, y, (s - d) / 2))
def over(p, foot):
    """The point seen at p whose depth is that of the ground seen at foot (the ray's point nearest above it)."""
    _, v = uv(p)
    g = at(foot, 0)
    return at(p, (v + (g.x + g.z) / R2 * SIN) / COS)
def onwall(p, a, b):
    """The point seen at p on the upright plane through the ground points a and b."""
    n = Vector((b.z - a.z, 0, a.x - b.x))
    p0, p1 = at(p, 0), at(p, 1)
    t = n.dot(a - p0) / n.dot(p1 - p0)
    return p0 + (p1 - p0) * t
def board(v):
    """Where a point falls on the board, in its pixels."""
    return ORG[0] + S * (v.x - v.z) / R2, ORG[1] - S * (-(v.x + v.z) / R2 * SIN + v.y * COS)

verts, faces, traced = [], [], []
def add(vs, fs):
    n = len(verts)
    verts.extend(vs)
    faces.extend(tuple(i + n for i in f) for f in fs)
def prism(ring, push, far=None):
    n = len(ring)
    far = far or [v + push for v in ring]
    tri = [tuple(t) for t in tessellate_polygon([ring])]
    add(ring + far, tri + [tuple(i + n for i in t) for t in tri] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)])
def wall(foot, ring, thick, top={}):
    """An upright wall: its near face traced on the plane through the two foot pixels, `thick` away from the camera; `top`:
    where the far edge of its top is seen, by the near edge's pixel."""
    a, b = at(foot[0], 0), at(foot[1], 0)
    n = Vector((b.z - a.z, 0, a.x - b.x)).normalized()
    if n.x + n.z > 0: n = -n
    far = [onwall(top[p], a + n * thick, b + n * thick) if p in top else onwall(p, a, b) + n * thick for p in ring]
    prism([onwall(p, a, b) for p in ring], n * thick, far)
def slab(ring, y, thick):
    """A flat stone: its top traced, y high, `thick` deep."""
    prism([at(p, y) for p in ring], Vector((0, -thick, 0)))
def box(edge, tall, left, right, base=0.0):
    """A block by its nearest upright edge: the pixel of its foot, then its height and its two faces' widths, in pixels."""
    c = at(edge, base)
    k = 2 * S / R2
    l, r, t = left / k, right / k, tall / (2 * S * COS)
    ring = [c, c - Vector((l, 0, 0)), c - Vector((l, 0, r)), c - Vector((0, 0, r))]
    prism([v + Vector((0, t, 0)) for v in ring], Vector((0, -t - 0.1, 0)))
def strip(a, b):
    n = len(a)
    add(a + b, [(i, i + 1, i + 1 + n, i + n) for i in range(n - 1)])
def tube(path, r0, r1, sides=7):
    pts = [at(p[:2], p[2]) for p in path]
    # rounded between its traced points
    fine = []
    for i in range(len(pts) - 1):
        p = [pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, len(pts) - 1)]]
        for k in range(3):
            t = k / 3
            fine.append(0.5 * (2 * p[1] + (p[2] - p[0]) * t + (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * t * t + (3 * p[1] - p[0] - 3 * p[2] + p[3]) * t ** 3))
    fine.append(pts[-1])
    rings = []
    for i, c in enumerate(fine):
        d = (fine[min(i + 1, len(fine) - 1)] - fine[max(i - 1, 0)]).normalized()
        a = d.cross(Vector((0, 1, 0))) if abs(d.y) < 0.95 else d.cross(Vector((1, 0, 0)))
        a.normalize()
        e = d.cross(a)
        r = r0 + (r1 - r0) * i / (len(fine) - 1)
        rings.append([c + (a * math.cos(q) + e * math.sin(q)) * r for q in (2 * math.pi * k / sides for k in range(sides))])
    for p, q in zip(rings, rings[1:]): strip(p + p[:1], q + q[:1])
def drum(a, b, r, sides=18):
    a, b = at(a, r), at(b, r)
    d = (b - a).normalized()
    e = d.cross(Vector((0, 1, 0))).normalized()
    f = e.cross(d)
    prism([a + (e * math.cos(q) + f * math.sin(q)) * r for q in (2 * math.pi * k / sides for k in range(sides))], b - a)

# the west wall and its three arches, its near face
wall([(200, 1030), (968, 696)], [
    (200, 1030), (202, 775), (305, 705), (310, 680), (410, 622), (440, 635), (515, 577), (600, 527), (700, 480), (740, 437), (835, 398), (955, 345),
    (962, 400), (972, 410), (968, 700), (905, 755), (905, 560), (885, 520), (850, 497), (815, 505), (785, 545), (768, 590), (768, 795), (682, 852),
    (682, 670), (668, 635), (640, 617), (605, 625), (570, 665), (548, 720), (548, 895), (458, 950), (458, 800), (440, 755), (410, 735), (375, 750),
    (345, 785), (325, 830), (325, 975)], 0.4,
    {(202, 775): (152, 752), (305, 705): (245, 711), (310, 680): (262, 689), (410, 622): (362, 607), (440, 635): (368, 585), (515, 577): (415, 551), (600, 527): (497, 513),
     (700, 480): (600, 469), (740, 437): (706, 409), (835, 398): (790, 363), (955, 345): (905, 300)})
slab([(845, 392), (905, 300), (975, 262), (1092, 262), (1062, 310), (1035, 350), (962, 392)], 2.05, 0.3)
# the front sill, the stones left on it, the corner
wall([(200, 1040), (800, 1310)], [(200, 1040), (200, 1006), (345, 1055), (668, 1222), (668, 1252)], 0.3)
box((270, 1025), 30, 62, 52); box((338, 1062), 32, 62, 34)
wall([(660, 1245), (803, 1310)], [(660, 1245), (665, 1130), (715, 1108), (722, 1125), (770, 1142), (776, 1178), (803, 1188), (803, 1310)], 0.4)
# the east wall, in steps
wall([(803, 1310), (1345, 995)], [
    (803, 1310), (803, 1187), (868, 1150), (955, 1102), (968, 1088), (968, 1052), (1050, 1005), (1085, 992), (1185, 966), (1195, 958), (1200, 915),
    (1255, 882), (1262, 852), (1340, 808), (1345, 995)], 0.36)
# the apse: its hollow side, its broken rim, its round back
rim_in = [((960, 395), (968, 704)), ((1035, 350), (1034, 686)), ((1060, 310), (1070, 678)), ((1110, 262), (1110, 668)), ((1180, 250), (1180, 666)), ((1235, 280), (1230, 700)),
          ((1290, 330), (1290, 740)), ((1325, 385), (1340, 780)), ((1345, 440), (1370, 840)), ((1340, 520), (1370, 900)), ((1300, 600), (1300, 970))]
rim_out = [((960, 262), (960, 640)), ((1030, 258), (1030, 620)), ((1092, 262), (1092, 610)), ((1098, 195), (1110, 608)), ((1145, 165), (1170, 610)), ((1250, 190), (1250, 640)),
           ((1340, 250), (1350, 680)), ((1400, 325), (1410, 720)), ((1445, 410), (1460, 780)), ((1475, 480), (1484, 830)), ((1487, 525), (1490, 880))]
ri, ro = [over(*k) for k in rim_in], [over(*k) for k in rim_out]
strip(ri, ro)
strip(ri, [at(k[1], 0) for k in rim_in])
strip(ro, [at(k[1], 0) for k in rim_out])
ledge = [((1340, 612), (1345, 995)), ((1400, 600), (1410, 975)), ((1450, 565), (1460, 935)), ((1487, 525), (1496, 890))]
le = [over(*k) for k in ledge]
strip(le, [at(k[1], 0) for k in ledge])
strip([ri[10], ri[9], ro[8], ro[10]], le)
wall([(1300, 972), (1345, 995)], [(1300, 972), (1300, 600), (1340, 612), (1345, 995)], 0.3)
# fallen blocks
box((1305, 1082), 46, 42, 78); box((895, 1307), 28, 42, 38); box((1030, 1268), 28, 48, 40); box((107, 975), 28, 38, 40); box((160, 1040), 26, 88, 30)
skirt = [(40, 1030), (100, 895), (190, 760), (330, 640), (560, 520), (800, 470), (1100, 430), (1400, 560), (1535, 800), (1520, 950), (1400, 1075), (1310, 1115), (1150, 1130), (1060, 1285), (900, 1335), (800, 1355), (560, 1260), (300, 1120)]
mound = 0.0

# --- the earth it stands in: the board's own ground, fading out at its rim, a little raised under the stones
import numpy as np
px = np.empty(W * H * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(H, W, 4)
yy, xx = np.mgrid[0:H, 0:W]
ring = [(p[0] / 2 + OFF[0], H - (p[1] / 2 + OFF[1])) for p in skirt]
inside = np.zeros((H, W), bool)
for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
    if y0 == y1: continue
    inside ^= ((yy < y0) != (yy < y1)) & (xx < (x1 - x0) * (yy - y0) / (y1 - y0) + x0)
def blur(a, r):
    k = np.ones(2 * r + 1) / (2 * r + 1)
    for _ in range(3):
        a = np.apply_along_axis(np.convolve, 0, a, k, 'same'); a = np.apply_along_axis(np.convolve, 1, a, k, 'same')
    return a
FADE = 14
soft = np.clip(blur(inside.astype(np.float32), FADE) * 2 - 1, 0, 1)  # nothing of it past the traced rim
if mound:  # a ragged rim, never an even oval: worn away in patches and tufts, the moss holding on longest
    rng = np.random.default_rng(690)
    def patches(r):
        n = blur(rng.random((H, W)).astype(np.float32), r)
        return np.clip((n - n.mean()) / (4 * n.std()) + 0.5, 0, 1)
    moss = np.clip((px[..., 1] - np.maximum(px[..., 0], px[..., 2])) * 8, 0, 1)
    wide, deep, hold = (34, 0.95, 0.1) if NAME == 'racines' else (24, 0.6, 0.3)  # the door's earth is thin under its steps: less worn
    worn = 0.6 * patches(16) + 0.35 * patches(4) + 0.2 * patches(1) - hold * moss
    edge = np.clip(blur(inside.astype(np.float32), wide) * 2 - 1, 0, 1)
    soft = np.minimum(soft, np.clip((edge - deep * np.clip(worn, 0, 1)) / 0.1, 0, 1))
px[..., 3] = soft
pts = [board(v) for v in verts]
x0, x1 = min(p[0] for p in pts + [(r[0], 0) for r in ring]) - 4, max(p[0] for p in pts + [(r[0], 0) for r in ring]) + 4
top = min(min(p[1] for p in pts), H - max(r[1] for r in ring)) - 4
bot = max(max(p[1] for p in pts), H - min(r[1] for r in ring)) + 4
x0, x1, top, bot = max(0, int(x0)), min(W, int(x1)), max(0, int(top)), min(H, int(bot))
crop = px[H - bot:H - top, x0:x1].copy()
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from peinture import as_lit
lit = crop.copy(); lit[..., :3] = as_lit(crop[..., :3].reshape(-1, 3)).reshape(crop[..., :3].shape)
game = bpy.data.images.new(NAME + '-jeu', x1 - x0, bot - top, alpha=True); game.alpha_mode = 'CHANNEL_PACKED'
game.pixels.foreach_set(lit.astype(np.float32).ravel()); game.filepath_raw = os.path.join(OUT, NAME + '-jeu.png'); game.file_format = 'PNG'; game.save()
tex = bpy.data.images.new(NAME, x1 - x0, bot - top, alpha=True); tex.alpha_mode = 'CHANNEL_PACKED'
tex.pixels.foreach_set(crop.ravel()); tex.filepath_raw = os.path.join(OUT, NAME + '-peinture.png'); tex.file_format = 'PNG'; tex.save()
tex = bpy.data.images.load(tex.filepath_raw); tex.alpha_mode = 'CHANNEL_PACKED'
def texel(v):
    p = board(v)
    return (p[0] - x0) / (x1 - x0), 1 - (p[1] - top) / (bot - top)

for o in list(bpy.data.objects): bpy.data.objects.remove(o)
def material(name, blend):
    m = bpy.data.materials.new(name); m.use_nodes = True
    t = m.node_tree; t.nodes.clear()
    i, e, o = t.nodes.new('ShaderNodeTexImage'), t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeOutputMaterial')
    i.image = tex; i.extension = 'EXTEND'
    t.links.new(i.outputs[0], e.inputs[0])
    if blend:
        mix, clear = t.nodes.new('ShaderNodeMixShader'), t.nodes.new('ShaderNodeBsdfTransparent')
        t.links.new(i.outputs[1], mix.inputs[0]); t.links.new(clear.outputs[0], mix.inputs[1]); t.links.new(e.outputs[0], mix.inputs[2]); t.links.new(mix.outputs[0], o.inputs[0])
        m.surface_render_method = 'BLENDED'
    else: t.links.new(e.outputs[0], o.inputs[0])
    return m
def mesh(name, vs, fs, mat):
    me = bpy.data.meshes.new(name); me.from_pydata([(v.x, -v.z, v.y) for v in vs], [], fs); me.validate()
    l = me.uv_layers.new(name='UVMap')
    for loop in me.loops:
        c = me.vertices[loop.vertex_index].co
        l.data[loop.index].uv = texel(Vector((c.x, c.z, -c.y)))
    me.materials.append(mat); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    return o
stone = mesh('pierre', verts, faces, material('pierre', False))
import bmesh
b = bmesh.new(); b.from_mesh(stone.data); bmesh.ops.recalc_face_normals(b, faces=b.faces); bmesh.ops.triangulate(b, faces=b.faces); b.to_mesh(stone.data)
g = [at(((r[0] - OFF[0]) * 2, (H - r[1] - OFF[1]) * 2), 0) for r in ring]
gx, gz = (min(v.x for v in g), max(v.x for v in g)), (min(v.z for v in g), max(v.z for v in g))
N = 14 if mound else 1
earth = []
def soft_at(v):
    p = board(v); i, j = int(min(max(p[0], 0), W - 1)), int(min(max(H - p[1], 0), H - 1))
    return float(wide[j, i])
wide = np.clip(blur(inside.astype(np.float32), 50) * 2 - 1, 0, 1)
for j in range(N + 1):
    for i in range(N + 1):
        v = Vector((gx[0] + (gx[1] - gx[0]) * i / N, 0, gz[0] + (gz[1] - gz[0]) * j / N))
        v.y = 0.04 + mound * soft_at(v)
        earth.append(v)
cells = [(j * (N + 1) + i, (j + 1) * (N + 1) + i, (j + 1) * (N + 1) + i + 1, j * (N + 1) + i + 1) for j in range(N) for i in range(N)]
cells = [c for c in cells if N == 1 or any(float(soft[int(min(max(H - board(earth[k])[1], 0), H - 1)), int(min(max(board(earth[k])[0], 0), W - 1))]) > 0 for k in c)]
ground = mesh('terre', earth, cells, material('terre', True))

lo, hi = [min(v[i] for v in verts) for i in range(3)], [max(v[i] for v in verts) for i in range(3)]
print(f'{NAME}: {sum(len(f) - 2 for f in faces)} triangles de pierre, {len(cells) * 2} de terre ; x {lo[0]:.2f} a {hi[0]:.2f}, z {lo[2]:.2f} a {hi[2]:.2f}, haut {hi[1]:.2f} ; peinture {x1 - x0}x{bot - top}')
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.abspath(OUT), NAME + '.blend'))
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, NAME + '.glb'), export_format='GLB', export_normals=False, export_yup=True)

# --- the model alone, framed as the board: magenta where nothing stands
sc = bpy.context.scene
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); bpy.context.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(W, H) / S
c = at(((W / 2 - OFF[0]) * 2, (H / 2 - OFF[1]) * 2), 0)
d = Vector((COS / R2, SIN, COS / R2))
p = c + d * 60
cam.location = (p.x, -p.z, p.y); cam.rotation_euler = (math.radians(55), 0, math.radians(45))
sc.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in sc.render.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'
sc.render.resolution_x, sc.render.resolution_y = W, H
sc.view_settings.view_transform = 'Standard'; sc.render.film_transparent = True
sc.render.filepath = os.path.join(os.path.abspath(OUT), NAME + '-vue.png'); bpy.ops.render.render(write_still=True)
