"""Apollon B's detached pieces (the user, 15/12: « détacher de la planche 2D tous les accessoires qui pourraient être mal
modélisés … pour les modéliser à part et ensuite les réassocier au corps avec Blender »), made from their own sheets
(xcraft-revues/dieux/apollon/b-3d-1512/accessoires/<piece>.png, codex-imagegen: front, strict profile, 3/4 side by side),
the way Thor's helmet wings were (tools/meshy/thorarmure.py): each piece is the sheet's own outline, a slab thick where
the profile is thick, its faces painted with the sheet itself projected across, matte. From the front it is the sheet.
- arc: the lyre-bow, its limbs one slab (front outline, the profile's width for depth), its strings thin gold rods drawn
  on the sheet's thin lines; its origin in the middle of its red grip, upright (z), its face to -y;
- carquois: the quiver, a body of revolution (the front's width row by row, its paint projected from the front), its
  arrows two crossed slabs (front and profile outlines); its origin at its body's middle, upright;
- laurier: the wreath leaf by leaf on a ring (the head), in the sheet's golds, its origin at the ring's centre.
Usage: Blender -b --factory-startup -P apollon_b_pieces.py -- <accessoires dir> <out dir> [arc carquois laurier]
Writes <out>/<piece>.glb and <out>/<piece>.blend (the editable source)."""
import sys, math, os, bpy, bmesh, numpy as np

args = sys.argv[sys.argv.index("--") + 1:]
SRC, OUT = args[:2]
WHICH = args[2:] or ["arc", "carquois", "laurier"]
os.makedirs(OUT, exist_ok=True)
# sizes in the game's units, Apollon 3.5 high (models.ts) as on board B
SIZE = {"arc": 2.6, "carquois": 1.25, "laurier": 0.5}


def load(name):
    im = bpy.data.images.load(os.path.join(SRC, name + ".png"))
    w, h = im.size
    a = np.array(im.pixels[:], np.float32).reshape(h, w, 4)[::-1, :, :3].copy()  # rows top down
    bpy.data.images.remove(im)
    return a


def fgmask(a):
    mx, mn = a.max(-1), a.min(-1)
    sat = (mx - mn) / np.maximum(mx, 1e-6)
    corners = np.concatenate([a[:20, :20].reshape(-1, 3), a[-20:, -20:].reshape(-1, 3)])
    bgv = np.median(corners.mean(-1))
    return (sat > 0.16) | (np.abs(a.mean(-1) - bgv) > 0.1)


def erode(m, k=1):
    for _ in range(k):
        m = m & np.roll(m, 1, 0) & np.roll(m, -1, 0) & np.roll(m, 1, 1) & np.roll(m, -1, 1)
    return m


def dilate(m, k=1):
    for _ in range(k):
        m = m | np.roll(m, 1, 0) | np.roll(m, -1, 0) | np.roll(m, 1, 1) | np.roll(m, -1, 1)
    return m


def clean(m, k=1):  # small specks off
    return dilate(erode(m, k), k) & m


def panels(m):
    """The sheet's three views: runs of columns holding the piece, left to right (front, profile, 3/4)."""
    cols = m.sum(0) > 3
    runs, s = [], None
    for x, c in enumerate(cols):
        if c and s is None: s = x
        if not c and s is not None: runs.append((s, x)); s = None
    if s is not None: runs.append((s, len(cols)))
    runs = [r for r in runs if r[1] - r[0] > 12]
    # merge runs closer than 15 px (a piece's own gaps)
    out = [list(runs[0])]
    for r in runs[1:]:
        if r[0] - out[-1][1] < 15: out[-1][1] = r[1]
        else: out.append(list(r))
    return out


def box(m, rad):
    h, w = m.shape
    c = np.pad(m.astype(np.float32), rad + 1).cumsum(0).cumsum(1)
    n = 2 * rad + 1
    return (c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n])[:h, :w] / n / n


def paint_image(name, crop, keep):
    """The sheet's crop as the piece's own image, its edge texels (the background's grey half in) filled from inside."""
    h, w, _ = crop.shape
    k = erode(keep, 2)
    col = crop * k[..., None]; wt = k.astype(np.float32)
    for _ in range(60):
        if wt.min() > 0: break
        sc = sum(np.roll(np.roll(col, a, 0), b, 1) for a in (-1, 0, 1) for b in (-1, 0, 1))
        sw = sum(np.roll(np.roll(wt, a, 0), b, 1) for a in (-1, 0, 1) for b in (-1, 0, 1))
        g = (wt == 0) & (sw > 0)
        col[g] = sc[g] / sw[g][:, None]; wt[g] = 1
    img = bpy.data.images.new(name, w, h)
    px = np.ones((h, w, 4), np.float32); px[..., :3] = np.where(k[..., None], crop, col)
    img.pixels.foreach_set(px[::-1].ravel()); img.pack()
    return img


def material(name, img=None, colour=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Metallic"].default_value = 0.0; b.inputs["Roughness"].default_value = 1.0
    if img is not None:
        t = m.node_tree.nodes.new("ShaderNodeTexImage"); t.image = img
        m.node_tree.links.new(t.outputs["Color"], b.inputs["Base Color"])
    if colour is not None: b.inputs["Base Color"].default_value = (*colour, 1)
    return m


def slab(bm, uvl, mask, place, thick, uvof, G=4, wall_uv=None):
    """A slab on the mask's grid cells (G px): place(px, py) -> (x, z) on the slab's plane, thick(px, py) -> (front, back)
    offsets along its normal, uvof(px, py) -> uv. Walls where a cell has no neighbour, painted by wall_uv(px, py)."""
    H, W = mask.shape
    rows, cols = np.arange(0, H + 1, G), np.arange(0, W + 1, G)
    cell = np.zeros((len(rows) - 1, len(cols) - 1), bool)
    for i in range(len(rows) - 1):
        for j in range(len(cols) - 1):
            cell[i, j] = mask[rows[i]:rows[i + 1], cols[j]:cols[j + 1]].mean() > 0.45
    ms = box(mask, 2)

    def snap(px, py):  # the outline's corners onto the mask's half-way edge
        x, y = float(px), float(py)
        for _ in range(8):
            cx, cy = int(min(W - 2, max(1, round(x)))), int(min(H - 2, max(1, round(y))))
            gx, gy = (ms[cy, cx + 1] - ms[cy, cx - 1]) / 2, (ms[cy + 1, cx] - ms[cy - 1, cx]) / 2
            g2 = gx * gx + gy * gy
            if g2 < 1e-6: break
            st = (0.5 - ms[cy, cx]) / g2
            dx, dy = st * gx, st * gy
            n = math.hypot(dx, dy)
            if n > G * 0.4: dx, dy = dx * G * 0.4 / n, dy * G * 0.4 / n
            x, y = x + dx, y + dy
        return x, y

    def edge(i, j):
        return any(not (0 <= a < cell.shape[0] and 0 <= b < cell.shape[1] and cell[a, b])
                   for a, b in ((i - 1, j - 1), (i - 1, j), (i, j - 1), (i, j)))
    F, B, P = {}, {}, {}

    def vert(i, j):
        if (i, j) not in F:
            px, py = snap(cols[j], rows[i]) if edge(i, j) else (float(cols[j]), float(rows[i]))
            f, b = thick(px, py)
            F[(i, j)] = bm.verts.new(place(px, py, f)); B[(i, j)] = bm.verts.new(place(px, py, b))
            P[(i, j)] = (px, py)
        return F[(i, j)], B[(i, j)]

    def face(vs, uvs):
        try: fc = bm.faces.new(vs)
        except ValueError: return
        for l, u in zip(fc.loops, uvs): l[uvl].uv = u
        fc.smooth = True
    for i in range(cell.shape[0]):
        for j in range(cell.shape[1]):
            if not cell[i, j]: continue
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            f_ = [vert(*c)[0] for c in q]; b_ = [vert(*c)[1] for c in q]
            pts = [P[c] for c in q]
            face(f_[::-1], [uvof(*p) for p in pts[::-1]]); face(b_, [uvof(*p) for p in pts])
            for (a, b), (di, dj) in (((0, 1), (0, -1)), ((1, 2), (1, 0)), ((2, 3), (0, 1)), ((3, 0), (-1, 0))):
                ni, nj = i + di, j + dj
                if 0 <= ni < cell.shape[0] and 0 <= nj < cell.shape[1] and cell[ni, nj]: continue
                mid = ((pts[a][0] + pts[b][0]) / 2, (pts[a][1] + pts[b][1]) / 2)
                u = (wall_uv or uvof)(*mid)
                face([f_[a], f_[b], b_[b], b_[a]][::-1], [u] * 4)


def nearest_inside(mask):
    """wall_uv helper: a point's nearest texel deep inside the mask (its own colour, not the outline's grey)."""
    deep = erode(mask, 4)
    if deep.sum() < 50: deep = erode(mask, 2)
    ys, xs = np.nonzero(deep)
    ys, xs = ys[::2], xs[::2]

    def f(px, py):
        k = int(np.argmin((xs - px) ** 2 + (ys - py) ** 2))
        return float(xs[k]) + 0.5, float(ys[k]) + 0.5
    return f


def finish(name, objs):
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, name + ".blend"))
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + ".glb"), export_format="GLB", use_selection=True,
                              export_image_format="AUTO")
    print("->", name, sum(len(o.data.polygons) for o in objs), "faces", flush=True)


def new_object(name, bm, mat):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o


def arc():
    a = load("arc"); m = clean(fgmask(a), 1)
    (f0, f1), (p0, p1) = panels(m)[:2]
    fr, pr = m[:, f0:f1], m[:, p0:p1]
    body = dilate(erode(fr, 4), 5) & fr  # the strings (2-4 px lines) off
    string = fr & ~dilate(body, 1)
    lab = np.zeros(body.shape, np.int32); nl = 0
    for y0, x0 in zip(*np.nonzero(body)):
        if lab[y0, x0]: continue
        nl += 1; st = [(y0, x0)]; lab[y0, x0] = nl
        while st:
            y, x = st.pop()
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < body.shape[0] and 0 <= xx < body.shape[1] and body[yy, xx] and not lab[yy, xx]:
                    lab[yy, xx] = nl; st.append((yy, xx))
    body = lab == np.argmax(np.bincount(lab.ravel())[1:]) + 1  # its largest piece: string stubs by the grip off
    rows = np.nonzero(body.any(1))[0]; r0, r1 = rows.min(), rows.max()
    s = SIZE["arc"] / (r1 - r0)
    # the grip: its red, middle of it
    crop = a[:, f0:f1]
    mx, mn = crop.max(-1), crop.min(-1)
    red = body & (crop[..., 0] > crop[..., 1] * 1.6) & (mx < 0.7) & ((mx - mn) / np.maximum(mx, 1e-6) > 0.4)
    gy, gx = np.nonzero(red)
    cx, cy = gx.mean(), gy.mean()
    print("bow rows", r0, r1, "scale", round(s, 5), "grip", round(cx, 1), round(cy, 1), flush=True)
    # its depth: the profile's width at the same share of its height
    prow = np.nonzero(pr.any(1))[0]; q0, q1 = prow.min(), prow.max()
    pw = erode(pr, 1).sum(1).astype(np.float32)
    pw = np.convolve(pw, np.ones(5) / 5, mode="same")
    din = box(body, 3)

    def thick(px, py):
        t = (py - r0) / (r1 - r0)
        w_ = pw[int(np.clip(q0 + t * (q1 - q0), 0, len(pw) - 1))]
        half = max(0.012, 0.5 * w_ * s * 0.9)
        taper = 0.45 + 0.55 * float(din[int(np.clip(py, 0, din.shape[0] - 1)), int(np.clip(px, 0, din.shape[1] - 1))])
        return -half * taper, half * taper  # front toward -y
    img = paint_image("apollon_arc", crop, body)
    H, W = body.shape
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap")
    slab(bm, uvl, body, lambda px, py, d: ((px - cx) * s, d, (cy - py) * s), thick,
         lambda px, py: (px / W, 1 - py / H), G=4, wall_uv=None)
    # walls on their nearest deep texel: gold on the limbs, red on the grip
    near = nearest_inside(body)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = new_object("arc", bm, material("arc", img))
    # walls: re-uv the faces whose normal lies in the slab's plane
    uvd = o.data.uv_layers.active.data
    for pl in o.data.polygons:
        if abs(pl.normal.y) < 0.5:
            c = pl.center
            px, py = c.x / s + cx, cy - c.z / s
            u = near(px, py)
            for li in pl.loop_indices: uvd[li].uv = (u[0] / W, 1 - u[1] / H)
    # the strings: the thin lines left once the limbs are off, grouped row by row; the rows holding the usual number of
    # them give each string's x by row, a straight line x(y) fitted through each, then run out to the limbs
    def groups(r):
        xs = np.nonzero(string[r])[0]
        if not len(xs): return []
        g, cur = [], [xs[0]]
        for x in xs[1:]:
            if x - cur[-1] <= 2: cur.append(x)
            else: g.append(float(np.mean(cur))); cur = [x]
        g.append(float(np.mean(cur))); return g
    span = range(int(r0 + 0.15 * (r1 - r0)), int(r0 + 0.85 * (r1 - r0)))
    per = {r: groups(r) for r in span}
    counts = np.bincount([len(v) for v in per.values()])
    n = int(np.argmax(counts[1:]) + 1) if len(counts) > 1 else 0
    lines = []
    for k in range(n):
        ys = np.array([r for r, v in per.items() if len(v) == n], np.float64)
        xs = np.array([per[int(r)][k] for r in ys])
        lines.append(np.polyfit(ys, xs, 1))
    print("strings", n, "rows used", int(counts[n]) if n else 0, [np.round(l, 3).tolist() for l in lines], flush=True)
    gold = np.median(crop[string], 0) if string.any() else np.array([0.9, 0.7, 0.3])
    smat = material("corde", colour=tuple(float(c) for c in gold))
    objs = [o]
    for k in range(n):
        ln = lines[k]
        rm = (r0 + r1) / 2
        ends = []
        for sg in (-1, 1):
            r = rm
            for _ in range(2000):
                r2 = r + sg
                xx = int(round(np.polyval(ln, r2)))
                if not (0 <= int(r2) < H and 0 <= xx < W) or body[int(r2), xx]: break
                r = r2
            ends.append(np.array([np.polyval(ln, r), r]))
        P0 = np.array([(ends[0][0] - cx) * s, 0.0, (cy - ends[0][1]) * s])
        P1 = np.array([(ends[1][0] - cx) * s, 0.0, (cy - ends[1][1]) * s])
        L = np.linalg.norm(P1 - P0)
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.007, depth=L, location=(P0 + P1) / 2)
        c = bpy.context.active_object; c.name = f"corde{k}"
        v = (P1 - P0) / L
        c.rotation_mode = "QUATERNION"
        from mathutils import Vector
        c.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(Vector(v.tolist()))
        c.data.materials.append(smat)
        objs.append(c)
    bpy.ops.object.select_all(action="DESELECT")
    for c in objs[1:]: c.select_set(True)
    o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.join()
    finish("arc", [o])


def carquois():
    a = load("carquois"); m = clean(fgmask(a), 1)
    (f0, f1), (p0, p1) = panels(m)[:2]
    fr, pr = m[:, f0:f1], m[:, p0:p1]
    crop, pcrop = a[:, f0:f1], a[:, p0:p1]
    rows = np.nonzero(fr.any(1))[0]; r0, r1 = rows.min(), rows.max()
    s = SIZE["carquois"] / (r1 - r0)
    def solid_run(mk):  # the body: the longest run of rows filled from edge to edge (the arrows' bundle has gaps)
        w = mk.sum(1); ok = np.zeros(len(w), bool)
        for r in np.nonzero(w)[0]:
            xs = np.nonzero(mk[r])[0]; ok[r] = w[r] >= 0.97 * (xs.max() - xs.min() + 1) and w[r] > 0.75 * w.max()
        best, cur = (0, 0), None
        for r, o_ in enumerate(list(ok) + [False]):
            if o_ and cur is None: cur = r
            if not o_ and cur is not None:
                if r - cur > best[1] - best[0]: best = (cur, r - 1)
                cur = None
        return best
    b0, b1 = solid_run(fr)
    print("quiver rows", r0, r1, "body", b0, b1, flush=True)
    # the body of revolution
    left = np.array([np.nonzero(fr[r])[0].min() if fr[r].any() else 0 for r in range(fr.shape[0])])
    right = np.array([np.nonzero(fr[r])[0].max() if fr[r].any() else 0 for r in range(fr.shape[0])])
    cxs = (left[b0:b1] + right[b0:b1]) / 2; cx = float(np.median(cxs))
    cz = (b0 + b1) / 2
    H, W = fr.shape
    keep = fr.copy(); keep[:b0] = False
    img = paint_image("apollon_carquois", crop, keep)
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap")
    N, STEP = 24, 4
    ring_rows = list(range(b0 + 1, b1 - 1, STEP)) + [b1 - 1]
    rings = []
    for r in ring_rows:
        rad = (right[r] - left[r]) / 2
        ring = []
        for k in range(N + 1):
            th = 2 * math.pi * k / N
            x, y = rad * math.sin(th), -rad * math.cos(th)  # th 0 faces -y (the front)
            v = bm.verts.new(((x) * s, y * s, (cz - r) * s))
            ring.append((v, ((cx + x) / W, 1 - r / H)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for k in range(N):
            vs = [rings[i][k], rings[i + 1][k], rings[i + 1][k + 1], rings[i][k + 1]]
            f = bm.faces.new([v for v, _ in vs])
            for l, (_, u) in zip(f.loops, vs): l[uvl].uv = u
            f.smooth = True
    # the caps: its gold rims' texel at the bottom, a dark inside at the top
    for ring, inward in ((rings[0], True), (rings[-1], False)):
        f = bm.faces.new([v for v, _ in ring[:-1]])
        r = ring_rows[0] + 3 if inward else ring_rows[-1] - 3
        for l in f.loops: l[uvl].uv = (cx / W, 1 - r / H)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = new_object("carquois", bm, material("carquois", img))
    # the top's inside dark: its face its own dark material
    dark = material("carquois_fond", colour=(0.08, 0.03, 0.02))
    o.data.materials.append(dark)
    top = max(o.data.polygons, key=lambda p: p.center.z)
    top.material_index = 1
    # the arrows: two crossed slabs, the front's outline and the profile's, above the body
    am = fr.copy(); am[b0 + 2:] = False
    pm = pr.copy()
    pb0 = solid_run(pr)[0]
    pm[pb0 + 2:] = False
    pleft = np.array([np.nonzero(pr[r])[0].min() if pr[r].any() else 0 for r in range(pr.shape[0])])
    pright = np.array([np.nonzero(pr[r])[0].max() if pr[r].any() else 0 for r in range(pr.shape[0])])
    pcx = float(np.median((pleft[pb0:] + pright[pb0:])[:50] / 2))
    aimg = paint_image("apollon_fleches", crop, am)
    pimg = paint_image("apollon_fleches_profil", pcrop, pm)
    objs = [o]
    for nm, mk, ccx, im, off, side in (("fleches", am, cx, aimg, 0, False), ("fleches_profil", pm, pcx, pimg, pb0 - b0, True)):
        bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap")
        Hh, Ww = mk.shape
        if side:
            place = lambda px, py, d, c=ccx, o_=off: (d, (px - c) * s, (cz - py + o_) * s)
        else:
            place = lambda px, py, d, c=ccx: ((px - c) * s, d, (cz - py) * s)
        slab(bm, uvl, mk, place, lambda px, py: (-0.008, 0.008), lambda px, py, Ww=Ww, Hh=Hh: (px / Ww, 1 - py / Hh), G=3,
             wall_uv=None)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        objs.append(new_object(nm, bm, material(nm, im)))
    bpy.ops.object.select_all(action="DESELECT")
    for x in objs: x.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.join()
    finish("carquois", [o])


def laurier():
    """The wreath made leaf by leaf (its sheet's front wrapped round the head stood edge on at the sides): two branches
    from the front of the brow round to the back, open there, the back higher as on the sheet's profile, pairs of
    pointed leaves along each, pointing back and out; each leaf painted as the sheet's are, a light half and a dark half
    either side of its rib, in the sheet's own golds (its leaves' dark, mid and light by percentile)."""
    a = load("laurier"); m = clean(fgmask(a), 1)
    (f0, f1) = panels(m)[0]
    fr, crop = m[:, f0:f1], a[:, f0:f1]
    g = crop[erode(fr, 3)]
    v = g.max(-1)
    pick = lambda q: g[np.argsort(v)[int(q * (len(v) - 1))]]
    dark, mid, light = pick(0.12), pick(0.5), pick(0.93)
    print("wreath golds", [np.round(c, 3).tolist() for c in (dark, mid, light)], flush=True)
    # the leaf's paint: u across (0 its left edge, 1 its right), v along (0 its base, 1 its tip)
    TW, TH = 64, 128
    uu, vv = np.meshgrid((np.arange(TW) + 0.5) / TW, (np.arange(TH) + 0.5) / TH)
    side = np.where(uu < 0.5, 1.0, 0.0)  # its left half lit
    rim = np.clip(np.abs(uu - 0.5) * 2, 0, 1) ** 3  # darker toward its edges
    rib = np.exp(-((uu - 0.5) / 0.04) ** 2)
    t = 0.25 + 0.55 * side - 0.25 * rim + 0.2 * vv * side
    col = np.where(t[..., None] < 0.5, dark + (mid - dark) * (t[..., None] / 0.5),
                   mid + (light - mid) * ((t[..., None] - 0.5) / 0.5))
    col = col * (1 - 0.35 * rib[..., None]) + dark * 0.35 * rib[..., None]  # the rib a dark crease
    col = np.clip(col * (0.85 + 0.15 * vv[..., None]), 0, 1)  # its base in the stem's shade
    px = np.ones((TH, TW, 4), np.float32); px[..., :3] = col
    img = bpy.data.images.new("apollon_laurier", TW, TH); img.pixels.foreach_set(px.ravel()); img.pack()
    R = 0.5 * SIZE["laurier"] * 0.96
    RISE = 0.07  # the back higher (the sheet's profile, some 16 degrees across the head)
    def stem(th, sg):
        return np.array([sg * R * math.sin(th), -R * math.cos(th), RISE * (1 - math.cos(th))])
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap")
    def leaf(base, along, out, L, W):
        """A pointed leaf from base along `along`, its face to `out`, bent a little outward, 6 rows x 3 across."""
        across = np.cross(out, along); across /= np.linalg.norm(across)
        rows = []
        for i in range(7):
            t = i / 6
            w = W * math.sin(math.pi * min(1.0, t * 1.05)) ** 0.8 * (1 - 0.15 * t)
            c = base + along * L * t + out * (0.08 * L * t * t)
            rows.append([c - across * w, c + out * 0.006, c + across * w])
        T = 0.004
        for i in range(6):
            for j in range(2):
                q = [rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]]
                uv = [(j / 2, i / 6), ((j + 1) / 2, i / 6), ((j + 1) / 2, (i + 1) / 6), (j / 2, (i + 1) / 6)]
                for k_, sgn in ((0, 1), (1, -1)):
                    vs = [bm.verts.new((p + sgn * out * (T if k_ == 0 else -T) * 0 + (out * T if k_ == 0 else -out * T)).tolist()) for p in q]
                    f = bm.faces.new(vs if k_ == 0 else vs[::-1])
                    for l, u_ in zip(f.loops, uv if k_ == 0 else uv[::-1]): l[uvl].uv = u_
                    f.smooth = True
    N = 15
    for sg in (-1, 1):
        for i in range(N):
            th = math.radians(3 + 150 * i / (N - 1))
            p = stem(th, sg)
            q = stem(th + 0.02, sg)
            tang = (q - p) / np.linalg.norm(q - p)
            radial = np.array([sg * math.sin(th), -math.cos(th), 0.0])
            up = np.array([0, 0, 1.0])
            L = 0.12 - 0.05 * i / (N - 1); W = L * 0.3
            for k_, lift in enumerate((1.0, -0.12)):  # (upper ones steep as on the sheet: flatter, they stuck out as horns)
                d = tang * math.cos(lift) + up * math.sin(lift); d /= np.linalg.norm(d)
                o_ = radial - d * float(radial @ d); o_ /= np.linalg.norm(o_)
                base = p + up * (0.004 if lift > 0 else -0.004) + tang * (0.01 * k_) + radial * 0.006
                leaf(base, d, o_, L, W)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = new_object("laurier", bm, material("laurier", img))
    # the stems: a thin dark-gold tube each side
    sm = material("laurier_tige", colour=tuple(float(c) for c in dark))
    objs = [o]
    for sg in (-1, 1):
        cu = bpy.data.curves.new(f"tige{sg}", "CURVE"); cu.dimensions = "3D"; cu.bevel_depth = 0.005
        sp = cu.splines.new("POLY"); ths = np.linspace(math.radians(2), math.radians(160), 24)
        sp.points.add(len(ths) - 1)
        for pt, th in zip(sp.points, ths): pt.co = (*stem(th, sg), 1)
        co_ = bpy.data.objects.new(f"tige{sg}", cu); bpy.context.scene.collection.objects.link(co_)
        cu.materials.append(sm)
        bpy.context.view_layer.objects.active = co_; co_.select_set(True)
        bpy.ops.object.convert(target="MESH"); objs.append(bpy.context.active_object)
    bpy.ops.object.select_all(action="DESELECT")
    for x in objs: x.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.join()
    finish("laurier", [o])


for name in WHICH:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    {"arc": arc, "carquois": carquois, "laurier": laurier}[name]()
