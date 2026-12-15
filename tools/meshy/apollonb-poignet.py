"""Apollon B: the bow hand's bracer made clean where the common fist comes out of it (the user on v9g, 16/12: « Brassard à
nettoyer. », « Le brassard n'est pas propre. »). After godfist.py (run with --keep=_FORE, the fist set 4.5 cm inside the
bracer), Meshy's bracer ends in a ragged rim and the fist's cuff (Odin's glove cut at its wrist) pokes out through it
in flaps. Here:
- the bracer's last BAND along the forearm made a round tube about the forearm's line, its rim a little proud, nothing
  of it past its end;
- the fist, where it is still inside the bracer, drawn in within the tube, easing out to its own shape just past the
  bracer's end: the hand comes out of the bracer as from a sleeve.
Usage: Blender -b --factory-startup -P apollonb-poignet.py -- in.glb pose.json out.glb
  pose.json: apollonb-pose.py --godfist's (elbow, wrist = 4.5 cm inside the bracer's end)."""
import sys, json, bpy, numpy as np

src, pj, dst = sys.argv[sys.argv.index("--") + 1:][:3]
INSIDE = 0.045  # (apollonb-pose.py: the wrist given to godfist.py, this far inside the bracer's end)
BAND = 0.05     # the bracer's length made round, back from its end
RIM = 0.012     # its rim, the last of it, a little proud
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = bpy.data.objects["corps"]; me = o.data
M = np.array(o.matrix_world); Mi = np.linalg.inv(M)
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
J = json.load(open(pj))
E, W = np.array(J["elbow"]), np.array(J["wrist"])
f = (W - E) / np.linalg.norm(W - E)
END = float((W - E) @ f) + INSIDE

pi = next(i for i, m in enumerate(me.materials) if m.name.startswith("poing"))
fist = np.zeros(len(V), bool)
for p in me.polygons:
    if p.material_index == pi: fist[list(p.vertices)] = True
fo = np.zeros(len(V), np.float32)
if "_FORE" in me.attributes: me.attributes["_FORE"].data.foreach_get("value", fo)

al = (V - E) @ f
q = (V - E) - np.outer(al, f)
rad = np.linalg.norm(q, axis=1); dirn = q / np.maximum(rad, 1e-9)[:, None]
near = rad < 0.14
br = near & ~fist & (fo > 0.5) & (al > END - BAND) & (al < END + 0.06)
R = float(np.median(rad[br & (al < END - RIM)]))
br |= near & ~fist & (al > END - 0.03) & (al < END + 0.06) & (rad < 0.12)  # (bits of the old hand left at its rim)
# the tube: round, eased in from the bracer's own shape over its first centimetre, the rim proud by 6 mm
w = np.clip((al - (END - BAND)) / 0.01, 0, 1)
target = R + 0.006 * (al > END - RIM)
nr = rad + (target - rad) * w
na = np.minimum(al, END)
V[br] = E + np.outer(na[br], f) + dirn[br] * nr[br][:, None]
# the fist, where it is inside the bracer, drawn in within the tube: each slice of it across the forearm scaled whole
# about the forearm's line (clamping each vertex to a radius creased it); past the bracer's end it keeps its own shape
# (drawn in further out, the hand's heel crumpled, seen from above)
fi = (rad < 0.25) & fist & (al < END + 0.012) & (al > END - 0.2)  # (wider than `near`: a flap of its cuff stood out past 14 cm)
allow = 0.82 * R + np.clip((al - END) / 0.012, 0, 1) * 0.07  # (eased over 1.2 cm; 0.82 R: the tube's faces are coarse, their
# chords well inside R, and a flap of its cuff came through them)
sl = np.round(al / 0.004).astype(int)
rmax = {k: rad[fi & (np.abs(sl - k) <= 1)].max() for k in np.unique(sl[fi])}
idx = np.nonzero(fi)[0]
sc = np.array([min(1.0, allow[i] / max(rmax[sl[i]], 1e-6)) for i in idx])
sq = idx[sc < 1]
V[idx] = E + np.outer(al[idx], f) + q[idx] * sc[:, None]
print("bracer round to", round(R, 3), ":", int(br.sum()), "vertices; fist drawn inside it:", len(sq), flush=True)

me.vertices.foreach_set("co", (V @ Mi[:3, :3].T + Mi[:3, 3]).ravel()); me.update()

# Its paint (the user on v9h, 16/12: « encore une passe de nettoyage en bas de la manche », « la continuité de la bordure
# de la manche doit être assurée »): Meshy's atlas, laid on the tube's faces, left its gold edge broken and gold patches
# hanging below it, its gold and red parting along Meshy's own triangles. The bracer's end, PAINT long, gets a paint of
# its own, laid by its length along the forearm only (so the same all round it, no seam, its rules straight rings): its
# red, a dark rule, then the gold edge all round, lit along its middle, its lip darker. Not on the forearm's skin.
PAINT, GOLD = 0.09, 0.02
def texels(mat):
    bs_ = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    im = bs_.inputs["Base Color"].links[0].from_node.image  # (not the glow map, another image node)
    w_, h_ = im.size; px = np.empty(w_ * h_ * 4, np.float32); im.pixels.foreach_get(px); return px.reshape(h_, w_, 4)
uvl = me.uv_layers.active.data
uv = np.empty(len(me.loops) * 2); uvl.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
lv = np.empty(len(me.loops), np.int64); me.loops.foreach_get("vertex_index", lv)
mi = np.empty(len(me.polygons), np.int64); me.polygons.foreach_get("material_index", mi)
ls = np.empty(len(me.polygons), np.int64); me.polygons.foreach_get("loop_start", ls)
lt = np.empty(len(me.polygons), np.int64); me.polygons.foreach_get("loop_total", lt)
tube = np.zeros(len(V), bool); tube[br] = True
tube |= near & ~fist & (fo > 0.5) & (al > END - PAINT - 0.002)
atl = texels(me.materials[0]); ha, wa = atl.shape[:2]
def sample(m_):
    t = uv[m_]; return atl[np.clip((t[:, 1] % 1) * ha, 0, ha - 1).astype(int), np.clip((t[:, 0] % 1) * wa, 0, wa - 1).astype(int), :3]
lit_ = lambda c: np.median(c[c @ [0.3, 0.59, 0.11] >= np.percentile(c @ [0.3, 0.59, 0.11], 50)], 0)
behind = near & ~fist & (fo > 0.5) & (al > END - PAINT - 0.04) & (al < END - PAINT + 0.03)
cb = sample(behind[lv]); hue = (cb[:, 0] > 2.5 * cb[:, 1])  # (the red alone, not its gold)
# (its median, Meshy's shading in it: its lit half, the red parted from Meshy's in steps)
red = np.median(cb[hue], 0) if hue.sum() > 20 else np.array([0.55, 0.12, 0.08])
gold = np.array([0.95, 0.62, 0.15])  # (the board's bracer gold; read off the atlas it took the skin's yellow)
SPAN = 0.3  # (the texture's height, metres back from the bracer's end: every face painted within it, no wrap)
NV = 2048; vv = (np.arange(NV) + 0.5) / NV; x_ = vv * SPAN - (SPAN - PAINT)
g0 = PAINT - GOLD
col = red * (0.9 + 0.06 * np.sin(x_ * 900) * np.sin(x_ * 230) + 0.04 * np.sin(x_ * 61))[:, None]  # the red, mottled
gw = np.clip((x_ - g0) / GOLD, 0, 1)
gl = gold * (0.8 + 0.3 * np.exp(-((gw - 0.55) / 0.25) ** 2) + 0.03 * np.sin(x_ * 700))[:, None]  # lit along its middle
col[x_ >= g0] = gl[x_ >= g0]
col[(x_ > g0 - 0.002) & (x_ < g0)] *= 0.45   # the dark rule
col[x_ > PAINT - 0.0015] *= 0.7              # its lip
img = bpy.data.images.new("brassard", 8, NV); img.pixels.foreach_set(np.concatenate([np.repeat(np.clip(col, 0, 1)[:, None, :], 8, 1), np.ones((NV, 8, 1))], -1).ravel().astype(np.float32)); img.pack()
bm_ = bpy.data.materials.new("brassard"); bm_.use_nodes = True; nt = bm_.node_tree
bs = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"); bs.inputs["Roughness"].default_value = 1.0; bs.inputs["Metallic"].default_value = 0.0
tx = nt.nodes.new("ShaderNodeTexImage"); tx.image = img; tx.interpolation = "Closest"; tx.extension = "EXTEND"; nt.links.new(tx.outputs["Color"], bs.inputs["Base Color"])
me.materials.append(bm_); bi = len(me.materials) - 1
n_ = 0
for k in range(len(me.polygons)):
    vs = lv[ls[k]:ls[k] + lt[k]]
    if mi[k] != 0: continue
    if not br[vs].any() and not ((~fist & (rad < 0.1))[vs].all() and (al[vs] > END - 0.1).any() and (al[vs] < END + 0.01).all()): continue
    # (Meshy's long faces from the rim, or from within 10 cm, far back: painted too, red where they leave it; the
    # old wrist's gold left on them showed in teeth)
    c_ = sample(np.isin(np.arange(len(lv)), np.arange(ls[k], ls[k] + lt[k]))).mean(0)
    if c_[2] > 0.3 * c_[0] and not br[vs].any() and (al[vs] < END - 0.03).any(): continue  # (the forearm's skin, behind the bracer)
    mi[k] = bi; n_ += 1
    for j in range(ls[k], ls[k] + lt[k]):
        uv[j] = (0.5, np.clip((min(al[lv[j]], END) - (END - SPAN)) / SPAN, 0.001, 0.9995))  # (not clipped at PAINT: the
        # long faces' gold edge went in teeth)
me.polygons.foreach_set("material_index", mi); uvl.foreach_set("uv", uv.ravel()); me.update()
print("bracer painted anew:", n_, "red from", int(hue.sum()), "of", len(cb), "faces; red", np.round(red, 2).tolist(), "gold", np.round(gold, 2).tolist(), flush=True)
# (the trial skin, APOLLON_PEAU=marbre: the fist's own image marbled as his skin, by each texel's place on it)
sys.path.insert(0, __import__("os").path.dirname(__import__("os").path.abspath(__file__)))
import apollonb_marbre
if apollonb_marbre.ON:
    pm = me.materials[pi]; pn = next(n for n in pm.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    fim = pn.inputs["Base Color"].links[0].from_node.image; fw, fh = fim.size
    fpx = np.empty(fw * fh * 4, np.float32); fim.pixels.foreach_get(fpx); fpx = fpx.reshape(fh, fw, 4)
    rr, cc_, pl = apollonb_marbre.raster_places(me, [p.index for p in me.polygons if p.material_index == pi], fw, fh, M)
    lum = fpx[rr, cc_, :3] @ np.array([0.3, 0.59, 0.11])
    fpx[rr, cc_, :3] = apollonb_marbre.marble(pl, lum / np.median(lum))
    fim.pixels.foreach_set(fpx.ravel()); fim.update(); fim.pack()
    print("fist marbled:", len(rr), "texels", flush=True)

bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="AUTO", export_apply=True,
                          export_attributes=True)
print("->", dst, flush=True)
