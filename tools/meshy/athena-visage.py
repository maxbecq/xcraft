"""Athena's face given a texture of its own (the user, 15/12: « La netteté du visage est toujours problématique », then
« OK » to a face texture apart): Meshy's 2K atlas gave her face some 90 texels across.
render: her paint seen flat from the front in a fixed frame (FRAME), the image a sharper repaint is made from.
apply:  the front of her face given its own material, its UVs her front view in that same frame, its texture the
        repaint (SIZE²), faded into the flat render towards the region's rim and round her eyes, so the seam and the
        eyes' glow stay Meshy's.
Usage: Blender -b --factory-startup -P athena-visage.py -- render base.glb plat.png
       Blender -b --factory-startup -P athena-visage.py -- apply base.glb plat.png net.png out.glb"""
import os, sys, bpy, numpy as np

args = sys.argv[sys.argv.index("--") + 1:]
mode = args[0]
SIZE = 1024
FRAME = dict(x=0.007, z=2.95, s=0.36)  # (her nose's x; chin to brow)
X0, Z0 = FRAME["x"] - FRAME["s"] / 2, FRAME["z"] - FRAME["s"] / 2
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=args[1])
body = max((o for o in bpy.context.scene.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))

if mode == "render":
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "FLAT"; sc.display.shading.color_type = "TEXTURE"
    sc.view_settings.view_transform = "Standard"
    sc.render.resolution_x = sc.render.resolution_y = SIZE
    sc.render.film_transparent = True
    for m in bpy.data.materials:
        b = m.node_tree and next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if b and b.inputs["Base Color"].links: m.node_tree.nodes.active = b.inputs["Base Color"].links[0].from_node
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = "ORTHO"; cam.data.ortho_scale = FRAME["s"]
    cam.location = (FRAME["x"], -10, FRAME["z"]); cam.rotation_euler = (np.pi / 2, 0, 0)
    sc.render.filepath = args[2]
    bpy.ops.render.render(write_still=True)
    sys.exit(0)

plat_p, net_p, dst = args[2:5]
def load(p):
    im = bpy.data.images.load(p); w, h = im.size
    a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)
    if (w, h) != (SIZE, SIZE):  # (nearest, the repaint being asked at the same size)
        ys = (np.arange(SIZE) * h / SIZE).astype(int); xs = (np.arange(SIZE) * w / SIZE).astype(int); a = a[ys][:, xs]
    return a
plat, net = load(plat_p), load(net_p)
MZ, SMILE_Z, SMILE_PX = 2.915, 0.0035, 10.0  # (her mouth's line; the corners' lift, in metres and in the paint's pixels)
# (v10: the paint's mouth corners lifted as her lips are: each column of the mouth's box read lower down)
mr_, mc_ = int((MZ - Z0) / FRAME["s"] * SIZE), int((FRAME["x"] - X0) / FRAME["s"] * SIZE)
for c_ in range(mc_ - 160, mc_ + 161):
    t_ = np.clip((abs(c_ - mc_) / SIZE * FRAME["s"] - 0.012) / 0.03, 0, 1) ** 2
    if t_ == 0: continue
    rows = np.arange(mr_ - 40, mr_ + 41)
    sh = SMILE_PX * t_ * np.clip(1 - np.abs(rows - mr_) / 40, 0, 1)
    src = rows - sh; i0 = np.floor(src).astype(int); f_ = (src - i0)[:, None]
    net[rows, c_] = net[i0, c_] * (1 - f_) + net[i0 + 1, c_] * f_
# (and her brows' inner ends raised a little, a frown no more)
BZ, BROW_PX = 3.075, 6.0
br_ = int((BZ - Z0) / FRAME["s"] * SIZE)
for c_ in range(mc_ - 130, mc_ + 131):
    t_ = np.clip(1 - (abs(c_ - mc_) / SIZE * FRAME["s"] - 0.015) / 0.07, 0, 1) ** 2
    if t_ == 0: continue
    rows = np.arange(br_ - 45, br_ + 46)
    sh = BROW_PX * t_ * np.clip(1 - np.abs(rows - br_) / 45, 0, 1)
    src = rows - sh; i0 = np.floor(src).astype(int); f_ = (src - i0)[:, None]
    net[rows, c_] = net[i0, c_] * (1 - f_) + net[i0 + 1, c_] * f_
me = body.data
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
co = co @ np.array(body.matrix_world)[:3, :3].T + np.array(body.matrix_world)[:3, 3]
vil = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", vil)
# her paint at each vertex, to leave out the eyes' glow and the hair
uvl = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", uvl); uvl = uvl.reshape(-1, 2)
base = next(n.image for n in me.materials[0].node_tree.nodes if n.type == "TEX_IMAGE" and n.image.size[0] > 1000
            and me.materials[0].node_tree.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node == n)
W, H = base.size
bp = np.empty(W * H * 4, np.float32); base.pixels.foreach_get(bp); bp = bp.reshape(H, W, 4)
lc = bp[np.clip((uvl[:, 1] * H).astype(int), 0, H - 1), np.clip((uvl[:, 0] * W).astype(int), 0, W - 1), :3]
glow = (lc[:, 2] > 0.55) & (lc[:, 2] > lc[:, 0] + 0.2)
hair = (lc[:, 2] >= lc[:, 0]) & (lc.max(1) < 0.35)  # (dark and blue; her brows and lashes, dark but brown, stay in)
me.calc_loop_triangles() if hasattr(me, "calc_loop_triangles") else None
nrm = np.empty(len(me.polygons) * 3); me.polygons.foreach_get("normal", nrm); nrm = nrm.reshape(-1, 3)
ls = np.empty(len(me.polygons), int); me.polygons.foreach_get("loop_start", ls)
lt = np.empty(len(me.polygons), int); me.polygons.foreach_get("loop_total", lt)
# the region: her face's front, skin, below the mask, inside an oval round her nose
cen = np.array([co[vil[s:s + t]].mean(0) for s, t in zip(ls, lt)])
RX, RZ = 0.125, 0.17
ex, ez = (cen[:, 0] - FRAME["x"]) / RX, (cen[:, 2] - 2.955) / RZ
mouth = (np.abs(cen[:, 0] - FRAME["x"]) < 0.05) & (np.abs(cen[:, 2] - 2.915) < 0.025) & (cen[:, 1] < -0.1)  # (her lips' folds face any way)
inreg = (ex ** 2 + ez ** 2 < 1) & ((nrm[:, 1] < 0.3) | mouth) & (cen[:, 2] < 3.1)
# (v8: its sides, facing away, kept Meshy's marks: « cicatrice », « taches ». Now in too, unless the front view shows
# hair or nothing there)
pi_ = np.clip(((cen[:, 0] - X0) / FRAME["s"] * SIZE).astype(int), 0, SIZE - 1); pj_ = np.clip(((cen[:, 2] - Z0) / FRAME["s"] * SIZE).astype(int), 0, SIZE - 1)
pc_ = plat[pj_, pi_]
seen = (pc_[:, 3] > 0.5) & ~((pc_[:, 2] >= pc_[:, 0]) & (pc_[:, :3].max(1) < 0.35))  # (Meshy's dark marks count as seen)
inreg &= seen | mouth
pskin = np.array([hair[s:s + t].mean() < 0.5 and glow[s:s + t].mean() < 0.5 for s, t in zip(ls, lt)])  # (v8: the rims round her eyes left out kept marks)
# (v9: the whites of her eyes keep Meshy's paint and glow: projected from the front, their jagged rims drew spikes)
white = (lc.min(1) > 0.7) & (co[vil, 2] > 2.99)  # (not the light on her nose: a held point there made a notch)
pwhite = np.array([white[s:s + t].any() for s, t in zip(ls, lt)])
# (v9b: round her eyes, v8's rule: only the faces turned to the front are repainted, the rims folded into her eyes
# keep Meshy's lashes and eyeliner; projected, they drew spikes)
ev = co[vil[(glow | white) & (co[vil, 2] > 2.98) & (co[vil, 2] < 3.06) & (co[vil, 1] < -0.08) & (np.abs(co[vil, 0] - FRAME["x"]) < 0.12)]]
deye = np.full(len(cen), 9.0)
for e in ev[:: max(1, len(ev) // 600)]: deye = np.minimum(deye, np.linalg.norm(cen - e, axis=1))
eyebox = deye < 0.022
ez_ = np.median(ev[:, 2]) if len(ev) else 3.0  # (her eyes' middle height)
pglow = np.array([glow[s:s + t].any() for s, t in zip(ls, lt)])
reg = inreg & pskin & ~pwhite & ~(eyebox & (pglow | (nrm[:, 1] >= -0.05)))
reg &= ~((deye < 0.014) & (np.abs(cen[:, 0] - FRAME["x"]) > 0.075) & (cen[:, 2] > ez_))
# (v11: the run of her brows to her temples painted too, not Meshy's)
reg |= pskin & (np.abs(cen[:, 0] - FRAME["x"]) > 0.06) & (np.abs(cen[:, 0] - FRAME["x"]) < 0.13) & (cen[:, 2] > 3.02) & (cen[:, 2] < 3.09) & (cen[:, 1] < -0.04) & (deye > 0.014) & seen  # (her eyes' outer corners, over the lid, all Meshy's as in v8)
ring = eyebox & ~reg & ~pwhite  # (held as they are by the smoothing)
# (v10: « la lueur des yeux doit être unie », « cils mal faits », « glitch sur les sourcils »: her eyes one flat glow,
# the rim over them one dark liner, the rest of the ring (Meshy's shards by her temples) her smoothed skin)
pe_ = np.array([(glow | white)[s:s + t].mean() for s, t in zip(ls, lt)])
peye = eyebox & (pe_ >= 0.5) & (cen[:, 1] < -0.08)
liner = ring & ~peye & (deye < 0.006) & (cen[:, 2] > ez_ - 0.004)
spare = ring & ~peye & ~liner & inreg
eyes_ = (peye | ring | (eyebox & pwhite)) & (np.abs(cen[:, 0] - FRAME["x"]) < 0.12) & (cen[:, 1] < -0.05)  # (painted from the front: outline in the paint)
reg |= spare | eyes_
print("face polygons", int(reg.sum()), flush=True)
# the blend: the repaint inside, the flat render at the rim and round the eyes (in the frame's pixels)
yy, xx = np.mgrid[0:SIZE, 0:SIZE] + 0.5
fx = X0 + xx / SIZE * FRAME["s"]; fz = Z0 + yy / SIZE * FRAME["s"]  # (image rows bottom up, as Blender's pixels)
r = np.sqrt(((fx - FRAME["x"]) / RX) ** 2 + ((fz - 2.955) / RZ) ** 2)
m = np.clip((1.04 - r) / 0.08, 0, 1)
gv = co[np.unique(vil[np.repeat(glow, 1)])] if glow.any() else np.zeros((0, 3))
gv = gv[(np.abs(gv[:, 0] - FRAME["x"]) < 0.12) & (gv[:, 2] > 2.9) & (gv[:, 2] < 3.1) & (gv[:, 1] < -0.1)]
for e in gv[:: max(1, len(gv) // 400)]:
    d = np.hypot(fx - e[0], fz - e[2])
    m = np.minimum(m, np.clip((d - 0.002) / 0.004, 0, 1))  # (v8's: Meshy's paint by her eyes, as on the rims)
alpha = plat[..., 3:4]
# the repaint's skin brought to Meshy's tone (the seam with the rest of her head)
sk_ = (r < 0.8) & (alpha[..., 0] > 0.5) & (plat[..., 0] > plat[..., 2] + 0.08) & (net[..., 0] > net[..., 2] + 0.08)
shift = plat[sk_, :3].mean(0) - net[sk_, :3].mean(0)
net = net.copy(); net[..., :3] += shift
print("tone shift", np.round(shift, 3), flush=True)
# (v9: the sides of her cheeks, seen at a slant, took the face's outline from the front view, a dark line: the skin
# run out over the hair and background round the face first)
out = (alpha[..., 0] < 0.5) | ((plat[..., 2] >= plat[..., 0]) & (plat[..., :3].max(-1) < 0.35))
for _ in range(6):  # (and its own edge pixels, half background)
    out = out | np.roll(out, 1, 0) | np.roll(out, -1, 0) | np.roll(out, 1, 1) | np.roll(out, -1, 1)
col = np.where(out[..., None], 0, net[..., :3]); wgt = (~out).astype(np.float32)
for _ in range(60):
    sc_ = sum(np.roll(np.roll(col, a_, 0), b_, 1) for a_ in (-2, 0, 2) for b_ in (-2, 0, 2))
    sw_ = sum(np.roll(np.roll(wgt, a_, 0), b_, 1) for a_ in (-2, 0, 2) for b_ in (-2, 0, 2))
    g_ = (wgt == 0) & (sw_ > 0)
    if not g_.any(): break
    col[g_] = sc_[g_] / sw_[g_][:, None]; wgt[g_] = 1
net[..., :3] = col
face = net[..., :3] * m[..., None] + plat[..., :3] * (1 - m[..., None])
# (v10: her eyes painted: Meshy's whites, their outline smoothed, one glow; a dark liner over them)
def blur(a_, k_, n_):
    for _ in range(n_): a_ = sum(np.roll(np.roll(a_, i_, 0), j_, 1) for i_ in (-k_, 0, k_) for j_ in (-k_, 0, k_)) / 9
    return a_
ebox = (np.abs(fx - FRAME["x"]) < 0.12) & (fz > 2.975) & (fz < 3.07)
E0 = (ebox & (plat[..., 3] > 0.5) & (plat[..., :3].min(-1) > 0.62)).astype(np.float32)
E1 = blur(E0, 2, 6)
Em = np.clip((E1 - 0.45) / 0.1, 0, 1)  # (a soft edge, one pixel or two)
Em = np.maximum.reduce([np.roll(Em, -k_, 0) for k_ in range(0, 5)])  # (down over the lower rim's grey sliver)
up = np.zeros_like(Em)
for k_ in range(1, 8): up = np.maximum(up, np.roll(Em, k_, 0) * (1 - k_ / 9))
Lm = np.clip(blur(np.clip(up - Em, 0, 1), 1, 2) * 1.6, 0, 1) * ebox
glowc = np.median(plat[E0 > 0.5, :3], 0) if (E0 > 0.5).any() else np.array([0.85, 0.95, 1.0])
print("eye glow", np.round(glowc, 3), "eye pixels", int(E0.sum()), flush=True)
face = face * (1 - Lm[..., None]) + np.array([0.05, 0.034, 0.028]) * Lm[..., None]
face = face * (1 - Em[..., None])  # (unlit: their glow alone, one colour)
# (v9: the slanting sides by her eyes, projected from the front, stretched her eyeliner into dark slashes: they take the
# right half, the same skin with its features smoothed away)
lum = face.sum(-1)
w_ = (lum > 0.85 * np.median(lum[~out])) & (Em < 0.01) & (Lm < 0.01) & ~out & (face[..., 0] > face[..., 2] + 0.12)  # (skin only, not her eyes' white)
sc_, sw_ = face * w_[..., None], w_.astype(np.float32)
for _ in range(12):
    sc_ = sum(np.roll(np.roll(sc_, a_, 0), b_, 1) for a_ in (-4, 0, 4) for b_ in (-4, 0, 4)) / 9
    sw_ = sum(np.roll(np.roll(sw_, a_, 0), b_, 1) for a_ in (-4, 0, 4) for b_ in (-4, 0, 4)) / 9
plain = np.where(sw_[..., None] > 1e-3, sc_ / np.maximum(sw_, 1e-3)[..., None], face)
# (v11: « compléter les sourcils ici, et faire la même chose sur l'autre oeil »: each brow ran out short of her temple.
# Each carried on outward along its own line, tapering and bending down a little, on both halves of the paint)
PXM = SIZE / FRAME["s"]  # (pixels a metre)
sk_l = face.sum(-1)[(~out) & (face[..., 0] > face[..., 2] + 0.12)]
dark = face.sum(-1) < 0.5 * np.median(sk_l)
bbox = (np.abs(fx - FRAME["x"]) > 0.015) & (np.abs(fx - FRAME["x"]) < 0.1) & (fz > 3.025) & (fz < 3.1) & (Em < 0.01) & (Lm < 0.01)
Bm = dark & bbox & (face[..., 0] > face[..., 2] + 0.01)  # (brown, not her blue-black hair)
bcol = np.median(face[Bm], 0) if Bm.sum() > 50 else np.array([0.12, 0.09, 0.08])
# (the brows themselves on the plain half too: the slanting faces at their outer ends take that half, brows blurred out)
bw = blur(Bm.astype(np.float32), 1, 2)
bw = np.clip(bw * 2.5, 0, 1)[..., None] * bbox[..., None]
plain = plain * (1 - bw) + face * bw
BEXT = 0.026  # (how far each brow is carried on, metres)
for sgn in (-1, 1):
    cols = [c_ for c_ in range(SIZE) if sgn * (fx[0, c_] - FRAME["x"]) > 0.015 and Bm[:, c_].any()]
    if len(cols) < 20: continue
    cols = sorted(cols, key=lambda c_: sgn * (fx[0, c_] - FRAME["x"]))
    run_ = [cols[0]]
    for c_ in cols[1:]:  # (the brow itself: its columns unbroken from its inner end)
        if abs(c_ - run_[-1]) > 3: break
        run_.append(c_)
    cols = run_
    tail = cols[-int(0.012 * PXM):]  # (its last 12 mm)
    cz_ = np.array([np.nonzero(Bm[:, c_])[0].mean() for c_ in tail]); th_ = np.array([Bm[:, c_].sum() for c_ in tail])
    a_, b_ = np.polyfit(np.array(tail, float), cz_, 1)
    c0, r0, t0 = tail[-1], cz_[-1], max(2.0, np.median(th_[-6:]))
    n_ = int(BEXT * PXM)
    for k_ in range(1, n_ + 1):
        c_ = c0 + sgn * k_
        if not (0 <= c_ < SIZE): break
        f_ = k_ / n_
        rc = r0 + a_ * sgn * k_ - 0.25 * (k_ ** 2) / n_  # (its line, bending down towards her temple)
        th = t0 * (1 - f_) ** 0.8 + 0.6
        rows = np.arange(int(rc - th - 2), int(rc + th + 3))
        rows = rows[(rows >= 0) & (rows < SIZE)]
        w_b = np.clip(th / 2 + 0.6 - np.abs(rows - rc), 0, 1)[:, None] * 0.95
        for img_ in (face, plain):
            img_[rows, c_] = img_[rows, c_] * (1 - w_b) + bcol * w_b
    print("brow carried on", "left" if sgn < 0 else "right", n_, "px from", c0, flush=True)
both = np.concatenate([face, plain], 1)
img = bpy.data.images.new("athena_visage", 2 * SIZE, SIZE)
img.pixels.foreach_set(np.concatenate([both, np.ones((SIZE, 2 * SIZE, 1))], 2).astype(np.float32).ravel()); img.pack()
# its material: the body's, its texture swapped
mat = me.materials[0].copy(); mat.name = "visage"
nt = mat.node_tree
tn = nt.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node
tn.image = img
uvf = me.uv_layers.new(name="visage")
for n in nt.nodes:
    if n.type == "TEX_IMAGE": n.interpolation = "Linear"
uvn = nt.nodes.new("ShaderNodeUVMap"); uvn.uv_map = "visage"
nt.links.new(uvn.outputs["UV"], tn.inputs["Vector"])
em = nt.nodes["Principled BSDF"].inputs["Emission Color"]
for l in list(em.links): nt.links.remove(l)  # (no glow inside the region: the eyes are left out of it)
em.default_value = (0, 0, 0, 1); nt.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 0
eimg = bpy.data.images.new("athena_yeux", 2 * SIZE, SIZE)
ep_ = np.concatenate([glowc * Em[..., None], np.zeros((SIZE, SIZE, 3))], 1)
eimg.pixels.foreach_set(np.concatenate([ep_, np.ones((SIZE, 2 * SIZE, 1))], 2).astype(np.float32).ravel()); eimg.pack()
etn = nt.nodes.new("ShaderNodeTexImage"); etn.image = eimg; etn.interpolation = "Linear"
nt.links.new(uvn.outputs["UV"], etn.inputs["Vector"]); nt.links.new(etn.outputs["Color"], em)
nt.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 0.8  # (v9b's pale blue, not white)
me.materials.append(mat); mi = len(me.materials) - 1
# (v9: « taches », « bouton sur le nez »: Meshy's grain is in her mesh and its normals, not in the paint: her face's
# skin smoothed, its rim, her lips and the whites of her eyes held, its normals renewed there)
held = np.zeros(len(co), bool)
# (and the skin round it, to her cheeks' sides: a fold there showed as a slash)
zone = reg | (pskin & ~pwhite & ~pglow & (np.abs(cen[:, 0] - FRAME["x"]) < 0.15) & (cen[:, 2] > 2.85) & (cen[:, 2] < 3.06) & (cen[:, 1] < -0.02))
# (v9b: and her jaw and neck, their facets seen at 3/4 under her ear: skin only, not the collar)
sk = (lc[:, 0] > lc[:, 2] + 0.12) & (lc.max(1) > 0.3)
psk = np.array([sk[s:s + t].all() for s, t in zip(ls, lt)])
neck = psk & ~pglow & ~pwhite & ~zone & (np.abs(cen[:, 0] - FRAME["x"]) < 0.16) & (cen[:, 2] > 2.77) & (cen[:, 2] < 2.95) & (cen[:, 1] < 0.08)
zone |= neck
held[vil[~np.repeat(zone, lt) | white]] = True
# (v10: « texture sale » round her mouth: the folds of her lips' seam smoothed with the rest, not held)
held[vil[np.repeat(peye | (ring & ~spare & ~((cen[:, 2] < ez_ - 0.012) & ~pwhite)), lt)]] = True  # (under the eyes' outer corners free: a fold held there showed as a dark slash at 3/4)
cn = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get("vector", cn); cn = cn.reshape(-1, 3)
# (her mesh is split at its seams: the copies of a point move as one)
lo = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", lo); lo = lo.reshape(-1, 3)
_, grp = np.unique(np.round(lo / 5e-4), axis=0, return_inverse=True); grp = grp.ravel(); G = grp.max() + 1  # (her midline seam: its sides a hair apart)
gheld = np.zeros(G, bool); np.logical_or.at(gheld, grp, held)
ed = np.empty(len(me.edges) * 2, int); me.edges.foreach_get("vertices", ed); ge = grp[ed.reshape(-1, 2)]
ge = ge[ge[:, 0] != ge[:, 1]]
gp = np.zeros((G, 3)); np.add.at(gp, grp, lo); gp /= np.bincount(grp, minlength=G)[:, None]
deg = np.bincount(ge.ravel(), minlength=G).astype(float)
# (her neck smoothed along its skin only: shrunk, the collar's inside showed through)
gneck = np.zeros(G, bool); gneck[grp[vil[np.repeat(neck, lt)]]] = True
pn0 = np.empty(len(me.polygons) * 3); me.polygons.foreach_get("normal", pn0); pn0 = pn0.reshape(-1, 3)
gn0 = np.zeros((G, 3)); np.add.at(gn0, grp[vil], np.repeat(pn0, lt, 0)); gn0 /= np.maximum(np.linalg.norm(gn0, axis=1), 1e-9)[:, None]
# (v10: « le nez est bizarrement aplati… c'est juste la petite pointe qu'il fallait raboter »: her nose kept out of it)
gnose = (np.abs(gp[:, 0] - FRAME["x"]) < 0.03) & (gp[:, 2] > 2.925) & (gp[:, 2] < 3.0) & (gp[:, 1] < -0.14)
for _ in range(6):
    acc = np.zeros((G, 3)); np.add.at(acc, ge[:, 0], gp[ge[:, 1]]); np.add.at(acc, ge[:, 1], gp[ge[:, 0]])
    mv = ~gheld & ~gnose & (deg > 0)
    dl = np.zeros((G, 3)); dl[mv] = 0.5 * (acc[mv] / deg[mv, None] - gp[mv])
    dl[gneck] -= (dl[gneck] * gn0[gneck]).sum(1)[:, None] * gn0[gneck]
    gp += dl
# (« bouton sur le nez »: a knot of small faces on her bridge, smoothed further there alone)
knot = ~gheld & (deg > 0) & (np.linalg.norm(gp - [FRAME["x"], -0.177, 2.965], axis=1) < 0.007)
for _ in range(4):
    acc = np.zeros((G, 3)); np.add.at(acc, ge[:, 0], gp[ge[:, 1]]); np.add.at(acc, ge[:, 1], gp[ge[:, 0]])
    gp[knot] = 0.5 * gp[knot] + 0.5 * acc[knot] / deg[knot, None]
# (v10: a fold under each eye's outer corner, a dark sliver at 3/4 and in profile: smoothed further there)
cheek = ~gheld & (deg > 0) & (np.abs(np.abs(gp[:, 0] - FRAME["x"]) - 0.075) < 0.02) & (gp[:, 2] > 2.9) & (gp[:, 2] < 2.97) & (gp[:, 1] < -0.06)
for _ in range(10):
    acc = np.zeros((G, 3)); np.add.at(acc, ge[:, 0], gp[ge[:, 1]]); np.add.at(acc, ge[:, 1], gp[ge[:, 0]])
    gp[cheek] = 0.5 * gp[cheek] + 0.5 * acc[cheek] / deg[cheek, None]
print("cheek points", int(cheek.sum()), flush=True)
# (v10: « glitch sur les sourcils »: Meshy's spikes by her temples, past her brows' ends, folded back to their neighbours)
gw_ = np.zeros(G, bool); gw_[grp[vil[glow | white]]] = True
gde = np.full(G, 9.0)
for e in ev: gde = np.minimum(gde, np.linalg.norm(gp - e, axis=1))
tz = (gde > 0.015) & (np.abs(gp[:, 0] - FRAME["x"]) > 0.075) & (np.abs(gp[:, 0] - FRAME["x"]) < 0.14) & (gp[:, 2] > 3.03) & (gp[:, 2] < 3.1) & (gp[:, 1] < -0.04) & ~gw_ & (deg > 0)
nsp = 0
for _ in range(6):
    acc = np.zeros((G, 3)); np.add.at(acc, ge[:, 0], gp[ge[:, 1]]); np.add.at(acc, ge[:, 1], gp[ge[:, 0]])
    lap = acc / np.maximum(deg, 1)[:, None] - gp
    sp_ = tz & (np.linalg.norm(lap, axis=1) > 0.006)
    nsp += int(sp_.sum()); gp[sp_] += 0.8 * lap[sp_]
print("temple spikes", nsp, len(ev), flush=True)
# (v11: « avancer cette pointe, mais reculer celle qui est juste au dessus »: in profile her tip (z 2.953) the most
# forward point, the knot over it (z 2.966) set back, as a real nose's tip over its supratip)
NTIP, NSUP = (2.953, 0.006, 0.006), (2.967, 0.0035, 0.007)  # (height, how far, its spread)
ndx = gp[:, 0] - FRAME["x"]
nsel = (np.abs(ndx) < 0.03) & (gp[:, 1] < -0.14) & (gp[:, 2] > 2.93) & (gp[:, 2] < 2.99)
wx = np.exp(-(ndx / 0.013) ** 2)
ndy = -NTIP[1] * np.exp(-((gp[:, 2] - NTIP[0]) / NTIP[2]) ** 2) + NSUP[1] * np.exp(-((gp[:, 2] - NSUP[0]) / NSUP[2]) ** 2)
gp[nsel, 1] += (ndy * wx)[nsel]
nsm = nsel & ~gheld & (deg > 0) & (wx > 0.2)
for _ in range(3):  # (its tip rounded, not a point)
    acc = np.zeros((G, 3)); np.add.at(acc, ge[:, 0], gp[ge[:, 1]]); np.add.at(acc, ge[:, 1], gp[ge[:, 0]])
    gp[nsm] = 0.6 * gp[nsm] + 0.4 * acc[nsm] / deg[nsm, None]
print("nose reshaped", int(nsel.sum()), flush=True)
gm_ = np.zeros(G, bool); gm_[grp[vil[np.repeat(mouth, lt)]]] = True; gm_ &= ~gheld & (deg > 0)
for _ in range(14):
    acc = np.zeros((G, 3)); np.add.at(acc, ge[:, 0], gp[ge[:, 1]]); np.add.at(acc, ge[:, 1], gp[ge[:, 0]])
    gp[gm_] = 0.5 * gp[gm_] + 0.5 * acc[gm_] / deg[gm_, None]
# (v10: « une expression plus sereine, avec un très léger sourire »: her mouth's corners lifted a little)
adx = np.abs(gp[:, 0] - FRAME["x"])
wsm = np.clip((adx - 0.012) / 0.03, 0, 1) ** 2 * np.clip(1 - np.abs(gp[:, 2] - MZ) / 0.02, 0, 1) * (adx < 0.06) * (gp[:, 1] < -0.1) * ~gheld
gp[:, 2] += SMILE_Z * wsm
print("mouth points", int(gm_.sum()), "smile points", int((wsm > 0).sum()), flush=True)
lo = gp[grp]; me.vertices.foreach_set("co", lo.astype(np.float32).ravel()); me.update()
free = np.nonzero(~gheld)[0]
pn = np.empty(len(me.polygons) * 3); me.polygons.foreach_get("normal", pn); pn = pn.reshape(-1, 3)
pa = np.empty(len(me.polygons)); me.polygons.foreach_get("area", pa)
gn = np.zeros((G, 3)); np.add.at(gn, grp[vil], np.repeat(pn * pa[:, None], lt, 0))  # (smooth across her seams)
gn /= np.maximum(np.linalg.norm(gn, axis=1), 1e-9)[:, None]; vn = gn[grp]
lr = np.repeat(zone, lt); cn[lr] = vn[vil[lr]]
me.normals_split_custom_set(cn.tolist())
print("face vertices smoothed", len(free), flush=True)
# (her paint projected from the smoothed face: projected first, her brows were bent with it)
co = lo @ np.array(body.matrix_world)[:3, :3].T + np.array(body.matrix_world)[:3, 3]
fu = np.stack([(co[vil, 0] - X0) / FRAME["s"] / 2, (co[vil, 2] - Z0) / FRAME["s"]], 1)
side = (((nrm[:, 1] > -0.55) & ~mouth & (np.abs(cen[:, 0] - FRAME["x"]) > 0.04))) & ~eyes_ & ~((spare | (deye < 0.012)) & (np.abs(cen[:, 0] - FRAME["x"]) < 0.075))  # (outer corners: the liner's wing stretched there)
# (v10: her lids painted from the front, as her eyes)
fu[np.repeat(side, lt), 0] += 0.5
print("slanting polygons on the plain half", int((side & reg).sum()), flush=True)
# (the other polygons keep a copy of their atlas UVs on this layer, unused by their material)
lreg = np.repeat(reg, lt)
uvf.data.foreach_set("uv", np.where(lreg[:, None], fu, uvl).astype(np.float32).ravel())
for i in np.nonzero(reg)[0]: me.polygons[int(i)].material_index = mi
me.update()
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=92,
                          export_apply=True, export_attributes=True)
print("face texture applied", SIZE, flush=True)
