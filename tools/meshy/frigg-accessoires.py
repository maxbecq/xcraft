# Frigg A3 (validée 14/12) : accessoires rigides refaits d'après leurs planches (méthode Thor, étape 2).
#   bâton : tourné sur la silhouette de la vue de face, 8 pans ; clés et ailes : silhouette extrudée.
#   Peinture : la planche elle-même, projetée (face) ; fond gris remplacé par la couleur voisine.
# Lancement :
#   Blender -b --factory-startup -P tools/meshy/frigg-accessoires.py -- <dossier accessoires> <sortie>
# Sorties : frigg-baton.glb, frigg-cles.glb, frigg-ailes.glb (hauteur 1, base au sol, centrés), plus un .blend.
import bpy, bmesh, sys, os, math
import numpy as np

SWEEP = 30
SRC, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
os.makedirs(OUT, exist_ok=True)


def load(path):
    im = bpy.data.images.load(path)
    w, h = im.size
    a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1, :, :3]  # rangée 0 = haut
    bg = np.median(np.concatenate([a[:5].reshape(-1, 3), a[-5:].reshape(-1, 3)]), 0)
    mask = np.abs(a - bg).sum(2) > 45 / 255
    return a, mask


def shift(m, dy, dx):
    o = np.zeros_like(m)
    h, w = m.shape[:2]
    o[max(dy, 0):h + min(dy, 0), max(dx, 0):w + min(dx, 0)] = m[max(-dy, 0):h + min(-dy, 0), max(-dx, 0):w + min(-dx, 0)]
    return o


def erode(m, n):
    for _ in range(n):
        m = m & shift(m, 1, 0) & shift(m, -1, 0) & shift(m, 0, 1) & shift(m, 0, -1)
    return m


def dilate(m, n):
    for _ in range(n):
        m = m | shift(m, 1, 0) | shift(m, -1, 0) | shift(m, 0, 1) | shift(m, 0, -1)
    return m


def grow(seed, within):
    """Reconstruction géodésique : tout ce de `within` qui est relié à `seed`."""
    m = seed & within
    while True:
        n = dilate(m, 4) & within
        if (n == m).all(): return m
        m = n


def bleed(rgb, keep, n=24):
    """Remplace les texels hors de `keep` par la moyenne des voisins gardés (bords pris au cœur de la couleur)."""
    rgb = rgb.copy(); k = keep.copy()
    for _ in range(n):
        acc = np.zeros_like(rgb); cnt = np.zeros(k.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            kk = shift(k, dy, dx); acc += shift(rgb * k[..., None], dy, dx); cnt += kk
        new = (~k) & (cnt > 0)
        rgb[new] = acc[new] / cnt[new][:, None]; k = k | new
    return rgb


def image(name, rgb):
    h, w = rgb.shape[:2]
    im = bpy.data.images.new(name, w, h, alpha=False)
    px = np.ones((h, w, 4), np.float32); px[..., :3] = rgb[::-1]
    im.pixels = px.ravel(); im.pack()
    return im


def material(name, img):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = img
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Metallic'].default_value = 0; b.inputs['Roughness'].default_value = 1
    return m


def crop(a, mask, x0, x1, y0, y1, pad=6):
    x0, y0 = max(x0 - pad, 0), max(y0 - pad, 0)
    return a[y0:y1 + pad, x0:x1 + pad], mask[y0:y1 + pad, x0:x1 + pad]


def finish(obj, name, img):
    obj.data.materials.append(material(name, img))
    # hauteur 1, base à z = 0, centré en x/y
    bpy.context.view_layer.update()
    v = np.array([obj.matrix_world @ c.co for c in obj.data.vertices])
    lo, hi = v.min(0), v.max(0); s = 1 / (hi[2] - lo[2])
    for c in obj.data.vertices:
        c.co.x = (c.co.x - (lo[0] + hi[0]) / 2) * s; c.co.y = (c.co.y - (lo[1] + hi[1]) / 2) * s; c.co.z = (c.co.z - lo[2]) * s
    print('PIECE', name, 'faces', len(obj.data.polygons), 'larg/haut', round((hi[0] - lo[0]) * s, 3), round((hi[1] - lo[1]) * s, 3))


# ---------------------------------------------------------------- bâton
def baton():
    a, m = load(f'{SRC}/baton.png')
    rgb, mk = crop(a, m, 313, 386, 28, 993)
    h, w = mk.shape
    tex = bleed(rgb, erode(mk, 2))
    rows = []
    for y in range(h):
        xs = np.where(mk[y])[0]
        if len(xs): rows.append((y, xs[0], xs[-1] + 1))
    c = np.median([(l + r) / 2 for _, l, r in rows])
    prof = [(y, max((r - l) / 2, 0.5)) for y, l, r in rows]
    # garde les anneaux où le rayon change (pas les tronçons droits)
    keep = [prof[0]]
    for i in range(1, len(prof) - 1):
        if abs(prof[i][1] - keep[-1][1]) >= 0.8 or abs(prof[i + 1][1] - prof[i][1]) >= 0.8: keep.append(prof[i])
    keep.append(prof[-1])
    N = 8
    bm = bmesh.new(); uv = bm.loops.layers.uv.new()
    rings = []
    for y, r in keep:
        rings.append([bm.verts.new(((r * math.sin(2 * math.pi * k / N)), (-r * math.cos(2 * math.pi * k / N)), h - y)) for k in range(N)])
    def uvof(vx, z): return ((c + vx) / w, z / h)
    for A, B in zip(rings, rings[1:]):
        for k in range(N):
            f = bm.faces.new((A[k], A[(k + 1) % N], B[(k + 1) % N], B[k]))
            for lp in f.loops: lp[uv].uv = uvof(lp.vert.co.x, lp.vert.co.z)
    for R, rev in ((rings[0], True), (rings[-1], False)):
        f = bm.faces.new(R[::-1] if rev else R)
        for lp in f.loops: lp[uv].uv = uvof(lp.vert.co.x, lp.vert.co.z)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('baton'); bm.to_mesh(me)
    ob = bpy.data.objects.new('baton', me); bpy.context.collection.objects.link(ob)
    for p in me.polygons: p.use_smooth = False
    finish(ob, 'baton', image('frigg_baton', tex))
    return ob


# ---------------------------------------------------------------- pièces plates extrudées
def plate(name, rgb, mk, depth, cell=3):
    """Silhouette `mk` en plaque d'épaisseur `depth` (en pixels), peinture projetée de face."""
    h, w = mk.shape
    gh, gw = h // cell, w // cell
    g = mk[:gh * cell, :gw * cell].reshape(gh, cell, gw, cell).mean((1, 3)) > 0.5
    bm = bmesh.new(); uv = bm.loops.layers.uv.new()
    V = {}
    def vert(i, j, side):
        k = (i, j, side)
        if k not in V: V[k] = bm.verts.new((j * cell, side * depth / 2, h - i * cell))
        return V[k]
    for i in range(gh):
        for j in range(gw):
            if not g[i, j]: continue
            bm.faces.new((vert(i, j, -1), vert(i + 1, j, -1), vert(i + 1, j + 1, -1), vert(i, j + 1, -1)))
            bm.faces.new((vert(i, j, 1), vert(i, j + 1, 1), vert(i + 1, j + 1, 1), vert(i + 1, j, 1)))
            for (di, dj), (a1, b1), (a2, b2) in (((-1, 0), (i, j + 1), (i, j)), ((1, 0), (i + 1, j), (i + 1, j + 1)),
                                                   ((0, -1), (i, j), (i + 1, j)), ((0, 1), (i + 1, j + 1), (i, j + 1))):
                ii, jj = i + di, j + dj
                if 0 <= ii < gh and 0 <= jj < gw and g[ii, jj]: continue
                bm.faces.new((vert(a1, b1, -1), vert(a2, b2, -1), vert(a2, b2, 1), vert(a1, b1, 1)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.dissolve_limit(bm, angle_limit=0.01, verts=bm.verts, edges=bm.edges)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for f in bm.faces:
        for lp in f.loops: lp[uv].uv = (lp.vert.co.x / w, lp.vert.co.z / h)
    me = bpy.data.meshes.new(name); bm.to_mesh(me)
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    return ob


def cles():
    a, m = load(f'{SRC}/cles.png')
    rgb, mk = crop(a, m, 253, 566, 38, 771)
    ob = plate('cles', rgb, mk, depth=22)
    finish(ob, 'cles', image('frigg_cles', bleed(rgb, erode(mk, 2))))
    return ob


def ailes():
    a, m = load(f'{SRC}/ailes.png')
    rgb, mk = crop(a, m, 45, 844, 100, 575)
    # plumes : gris clair peu saturé ; le bandeau violet et la gemme d'or restent sur le corps
    mx, mn = rgb.max(2), rgb.min(2)
    sat = (mx - mn) / np.maximum(mx, 1e-3)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    violet = (b > g + 0.06) & (sat > 0.3); dore = (r > 0.5) & (r - b > 0.3) & (g > 0.3) & (sat > 0.45)
    bande = dilate(violet | dore, 5)  # bandeau violet et or, avec leur trait sombre
    mk = erode(dilate(mk, 10), 10)  # plumes à l'ombre du même gris que le fond : on referme la silhouette
    plume = mk & ~bande
    # une seule pièce par aile : ce qui touche la pointe (pixel le plus haut de chaque moitié)
    w2 = plume.shape[1] // 2; seed = np.zeros_like(plume)
    for sl in (slice(0, w2), slice(w2, None)):
        sub = plume[:, sl]; ys, xs = np.nonzero(sub); i = ys.argmin()
        seed[ys[i], xs[i] + (sl.start or 0)] = True
    plume = grow(seed, plume)
    plume = ~grow(np.pad(np.zeros((plume.shape[0] - 2, plume.shape[1] - 2), bool), 1, constant_values=True) & ~plume, ~plume)  # trous bouchés
    h, w = plume.shape
    tex = image('frigg_ailes', bleed(rgb, erode(plume, 2)))
    obs = []
    for side, sl in ((-1, slice(0, w // 2 - 40)), (1, slice(w // 2 + 40, w))):
        part = np.zeros_like(plume); part[:, sl] = plume[:, sl]
        ob = plate(f'aile{side}', rgb, part, depth=14)
        # racine (bas, côté centre) ; l'aile s'ouvre vers l'arrière de ~45° (vue de profil de la planche)
        xs = np.where(part.any(0))[0]; root = xs[-1] if side < 0 else xs[0]
        ang = math.radians(SWEEP)  # le devant est -y : l'extrémité de l'aile part vers +y
        for v in ob.data.vertices:
            dx = v.co.x - root
            v.co.x = root + dx * math.cos(ang); v.co.y += abs(dx) * math.sin(ang)
        obs.append(ob)
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]; bpy.ops.object.join()
    ob = obs[0]; ob.name = ob.data.name = 'ailes'
    finish(ob, 'ailes', tex)
    return ob


def export(ob, path):
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB', export_yup=True)


bpy.ops.wm.read_factory_settings(use_empty=True)
pieces = [baton(), cles(), ailes()]
for i, ob in enumerate(pieces):
    export(ob, f'{OUT}/frigg-{ob.name}.glb')
    ob.location.x = i * 0.6
bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/frigg-accessoires.blend')
